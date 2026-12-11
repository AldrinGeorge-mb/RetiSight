"""Authentication routes: login, logout, and current session user."""

from datetime import timedelta
from typing import Any

from fastapi import APIRouter, Depends, Request
from pymongo.database import Database

from app.audit import write_audit
from app.config import get_settings
from app.db import get_db
from app.deps import get_client_ip, get_current_session_user
from app.errors import AppError
from app.schemas import LoginRequest, LoginResponse, MeResponse, UserOut
from app.security import (
    DUMMY_PASSWORD_HASH,
    generate_session_token,
    hash_token,
    serialize_user,
    utc_now,
    verify_password,
)
from app.services.settings_service import get_system_settings

router = APIRouter(prefix="/auth", tags=["auth"])

DEMO_QUICK_LOGIN_EMAILS = frozenset(
    {
        "worker@retisight.org",
        "doctor@retisight.org",
        "admin@retisight.org",
    }
)
MAX_FAILED_LOGINS = 5
LOCKOUT_MINUTES = 15


@router.post("/login", response_model=LoginResponse)
def login(
    payload: LoginRequest,
    request: Request,
    db: Database = Depends(get_db),
) -> LoginResponse:
    """Authenticate a user with credentials (or demo quick-login when DEMO_MODE=true)."""
    settings = get_settings()
    ip = get_client_ip(request)
    now = utc_now()
    user = db["users"].find_one({"email": payload.email})

    if payload.isDemoQuickLogin:
        if not settings.demo_mode:
            write_audit(
                db,
                action="AUTH_DEMO_BLOCKED",
                status="403 Forbidden",
                details="Demo quick-login rejected because DEMO_MODE is disabled",
                record_type="auth",
                record_id=payload.email,
                user=user,
                user_email=payload.email,
                ip=ip,
            )
            raise AppError(403, "AUTH_FORBIDDEN", "Demo quick-login is disabled outside demo mode.")

        if payload.email not in DEMO_QUICK_LOGIN_EMAILS or not user:
            write_audit(
                db,
                action="AUTH_LOGIN_FAILED",
                status="401 Unauthorized",
                details="Unknown demo quick-login account attempted",
                record_type="auth",
                record_id=payload.email,
                user_email=payload.email,
                ip=ip,
            )
            raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Invalid email or password.")

        locked_until = user.get("locked_until")
        if locked_until is not None and locked_until > now:
            write_audit(
                db,
                action="AUTH_LOGIN_BLOCKED",
                status="423 Locked",
                details="Blocked quick-login while account is temporarily locked",
                record_type="user",
                record_id=str(user["_id"]),
                user=user,
                ip=ip,
            )
            raise AppError(
                423,
                "ACCOUNT_LOCKED",
                "Account temporarily locked due to repeated failed login attempts. Try again later.",
            )

        if not user.get("is_active", False):
            write_audit(
                db,
                action="AUTH_LOGIN_BLOCKED",
                status="403 Forbidden",
                details="Deactivated account attempted demo quick-login",
                record_type="user",
                record_id=str(user["_id"]),
                user=user,
                ip=ip,
            )
            raise AppError(403, "ACCOUNT_DEACTIVATED", "This account has been deactivated by an Administrator.")
    else:
        if not user:
            verify_password(payload.password, DUMMY_PASSWORD_HASH)
            write_audit(
                db,
                action="AUTH_LOGIN_FAILED",
                status="401 Unauthorized",
                details="Unknown email login attempt",
                record_type="auth",
                record_id=payload.email,
                user_email=payload.email,
                ip=ip,
            )
            raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Invalid email or password.")

        locked_until = user.get("locked_until")
        current_failures = int(user.get("failed_login_count", 0))
        if locked_until is not None:
            if locked_until > now:
                write_audit(
                    db,
                    action="AUTH_LOGIN_BLOCKED",
                    status="423 Locked",
                    details="Blocked login attempt while account is temporarily locked",
                    record_type="user",
                    record_id=str(user["_id"]),
                    user=user,
                    ip=ip,
                )
                raise AppError(
                    423,
                    "ACCOUNT_LOCKED",
                    "Account temporarily locked due to repeated failed login attempts. Try again later.",
                )
            current_failures = 0
            db["users"].update_one(
                {"_id": user["_id"]},
                {"$set": {"failed_login_count": 0, "locked_until": None}},
            )

        if not verify_password(payload.password, user.get("password_hash", "")):
            new_failures = current_failures + 1
            update_fields: dict[str, Any] = {"failed_login_count": new_failures}
            if new_failures >= MAX_FAILED_LOGINS:
                update_fields["locked_until"] = now + timedelta(minutes=LOCKOUT_MINUTES)
                audit_action = "AUTH_ACCOUNT_LOCKED"
                audit_details = (
                    f"Account locked for {LOCKOUT_MINUTES} minutes after {new_failures} consecutive failed logins"
                )
            else:
                audit_action = "AUTH_LOGIN_FAILED"
                audit_details = f"Incorrect password supplied ({new_failures}/{MAX_FAILED_LOGINS})"

            db["users"].update_one({"_id": user["_id"]}, {"$set": update_fields})
            write_audit(
                db,
                action=audit_action,
                status="401 Unauthorized",
                details=audit_details,
                record_type="user",
                record_id=str(user["_id"]),
                user=user,
                ip=ip,
            )
            raise AppError(401, "AUTH_INVALID_CREDENTIALS", "Invalid email or password.")

        if not user.get("is_active", False):
            write_audit(
                db,
                action="AUTH_LOGIN_BLOCKED",
                status="403 Forbidden",
                details="Deactivated account attempted sign-in",
                record_type="user",
                record_id=str(user["_id"]),
                user=user,
                ip=ip,
            )
            raise AppError(403, "ACCOUNT_DEACTIVATED", "This account has been deactivated by an Administrator.")

    raw_token = generate_session_token()
    token_hash = hash_token(raw_token)
    expires_at = now + timedelta(minutes=settings.session_idle_minutes)

    db["sessions"].insert_one(
        {
            "token_hash": token_hash,
            "user_id": user["_id"],
            "created_at": now,
            "expires_at": expires_at,
        }
    )
    db["users"].update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "failed_login_count": 0,
                "locked_until": None,
                "last_login_at": now,
            }
        },
    )
    user["last_login_at"] = now

    write_audit(
        db,
        action="AUTH_DEMO_LOGIN" if payload.isDemoQuickLogin else "AUTH_LOGIN",
        status="200 OK",
        details=f"{user['role']} signed in",
        record_type="user",
        record_id=str(user["_id"]),
        user=user,
        ip=ip,
    )

    return LoginResponse(
        access_token=raw_token,
        token_type="bearer",
        expires_in_seconds=settings.session_idle_minutes * 60,
        session_timeout_minutes=settings.session_idle_minutes,
        user=UserOut(**serialize_user(user)),
    )


@router.post("/logout")
def logout(
    request: Request,
    session_user: tuple[dict[str, Any], dict[str, Any]] = Depends(get_current_session_user),
    db: Database = Depends(get_db),
) -> dict[str, str]:
    """Revoke the active session token immediately."""
    user, session = session_user
    db["sessions"].delete_one({"_id": session["_id"]})
    write_audit(
        db,
        action="AUTH_LOGOUT",
        status="200 OK",
        details="User logged out cleanly",
        record_type="user",
        record_id=str(user["_id"]),
        user=user,
        ip=get_client_ip(request),
    )
    return {"message": "Logged out"}


@router.get("/me", response_model=MeResponse)
def get_me(
    session_user: tuple[dict[str, Any], dict[str, Any]] = Depends(get_current_session_user),
    db: Database = Depends(get_db),
) -> MeResponse:
    """Return the authenticated user's profile, remaining session lifetime, and clinical settings."""
    user, session = session_user
    settings = get_settings()
    remaining = max(0, int((session["expires_at"] - utc_now()).total_seconds()))
    return MeResponse(
        user=UserOut(**serialize_user(user)),
        remaining_seconds=remaining,
        session_timeout_minutes=settings.session_idle_minutes,
        settings=get_system_settings(db),
    )

