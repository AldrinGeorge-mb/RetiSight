"""Authentication and RBAC FastAPI dependencies."""

from collections.abc import Callable
from datetime import timedelta
from typing import Any

from fastapi import Depends, Request
from pymongo.database import Database

from app.audit import write_audit
from app.config import get_settings
from app.db import get_db
from app.errors import AppError
from app.security import hash_token, utc_now


def get_client_ip(request: Request) -> str:
    """Extract client IP address for audit logging."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client and request.client.host:
        return request.client.host
    return "-"


def _extract_bearer_token(request: Request) -> str:
    auth_header = request.headers.get("Authorization", "")
    scheme, _, token = auth_header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise AppError(401, "AUTH_TOKEN_INVALID", "Authentication token is required.")
    return token.strip()


def get_current_session_user(
    request: Request,
    db: Database = Depends(get_db),
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Validate Bearer session token, enforce idle expiry and active account status."""
    raw_token = _extract_bearer_token(request)
    token_hash = hash_token(raw_token)
    ip = get_client_ip(request)
    now = utc_now()

    session = db["sessions"].find_one({"token_hash": token_hash})
    if not session:
        write_audit(
            db,
            action="AUTH_TOKEN_INVALID",
            status="401 Unauthorized",
            details="Presented session token was not found or already revoked",
            record_type="session",
            record_id="-",
            ip=ip,
        )
        raise AppError(401, "AUTH_TOKEN_INVALID", "Session expired or invalid token. Please sign in again.")

    user = db["users"].find_one({"_id": session["user_id"]})

    if session["expires_at"] <= now:
        db["sessions"].delete_one({"_id": session["_id"]})
        write_audit(
            db,
            action="AUTH_SESSION_EXPIRED",
            status="401 Unauthorized",
            details="Rejected request using an expired session token",
            record_type="session",
            record_id=str(session["user_id"]),
            user=user,
            ip=ip,
        )
        raise AppError(401, "AUTH_TOKEN_EXPIRED", "Session expired due to inactivity. Please sign in again.")

    if not user:
        db["sessions"].delete_one({"_id": session["_id"]})
        write_audit(
            db,
            action="AUTH_TOKEN_INVALID",
            status="401 Unauthorized",
            details="Session references a missing user record",
            record_type="user",
            record_id=str(session["user_id"]),
            ip=ip,
        )
        raise AppError(401, "AUTH_TOKEN_INVALID", "Session invalid. Please sign in again.")

    if not user.get("is_active", False):
        db["sessions"].delete_many({"user_id": user["_id"]})
        write_audit(
            db,
            action="AUTH_DEACTIVATED_REJECTED",
            status="403 Forbidden",
            details="Deactivated account session terminated and rejected",
            record_type="user",
            record_id=str(user["_id"]),
            user=user,
            ip=ip,
        )
        raise AppError(403, "ACCOUNT_DEACTIVATED", "This account has been deactivated by an Administrator.")

    settings = get_settings()
    new_expiry = now + timedelta(minutes=settings.session_idle_minutes)
    db["sessions"].update_one({"_id": session["_id"]}, {"$set": {"expires_at": new_expiry}})
    session["expires_at"] = new_expiry

    return user, session


def get_current_user(
    session_user: tuple[dict[str, Any], dict[str, Any]] = Depends(get_current_session_user),
) -> dict[str, Any]:
    """Return the authenticated, active user document."""
    user, _ = session_user
    return user


def require_roles(*allowed_roles: str) -> Callable[..., dict[str, Any]]:
    """Dependency factory enforcing RS-REQ-68 RBAC role checks."""

    def _role_guard(
        request: Request,
        user: dict[str, Any] = Depends(get_current_user),
        db: Database = Depends(get_db),
    ) -> dict[str, Any]:
        if user.get("role") not in allowed_roles:
            write_audit(
                db,
                action="RBAC_FORBIDDEN",
                status="403 Forbidden",
                details=f"{user.get('role')} attempted restricted endpoint {request.method} {request.url.path}",
                record_type="rbac",
                record_id=request.url.path,
                user=user,
                ip=get_client_ip(request),
            )
            raise AppError(
                403,
                "AUTH_FORBIDDEN",
                f"HTTP 403 Forbidden: {user.get('role')} is not authorized to perform this action.",
            )
        return user

    return _role_guard

