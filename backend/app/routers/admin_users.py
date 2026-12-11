"""Administrator-only user management and immutable audit log read routes."""

from typing import Any
import uuid

from fastapi import APIRouter, Depends, Query, Request
from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.audit import read_audit_logs, write_audit
from app.db import get_db
from app.deps import get_client_ip, require_roles
from app.errors import AppError
from app.schemas import AuditLogOut, CreateUserRequest, UpdateUserRequest, UserOut
from app.security import hash_password, serialize_user, utc_now

router = APIRouter(prefix="/admin", tags=["admin"])
require_admin = require_roles("Administrator")


@router.get("/users", response_model=list[UserOut])
def list_users(
    _admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> list[UserOut]:
    """List all clinical users ordered newest first."""
    docs = db["users"].find({}).sort("created_at", DESCENDING)
    return [UserOut(**serialize_user(doc)) for doc in docs]


@router.post("/users", response_model=UserOut)
def create_user(
    payload: CreateUserRequest,
    request: Request,
    admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> UserOut:
    """Provision a new clinical user account (Administrator only)."""
    if db["users"].find_one({"email": payload.email}):
        raise AppError(409, "EMAIL_EXISTS", "An account with this email already exists.")

    now = utc_now()
    user_doc: dict[str, Any] = {
        "_id": f"usr_{uuid.uuid4().hex[:12]}",
        "full_name": payload.name,
        "email": payload.email,
        "password_hash": hash_password(payload.password),
        "role": payload.role,
        "facility": payload.facility or "RetiSight Clinic",
        "is_active": True,
        "failed_login_count": 0,
        "locked_until": None,
        "last_login_at": None,
        "created_at": now,
        "created_by": str(admin["_id"]),
    }

    try:
        db["users"].insert_one(user_doc)
    except DuplicateKeyError as exc:
        raise AppError(409, "EMAIL_EXISTS", "An account with this email already exists.") from exc

    write_audit(
        db,
        action="ACCOUNT_CREATED",
        status="200 OK",
        details=f"Created {user_doc['role']} account for {user_doc['email']}",
        record_type="user",
        record_id=str(user_doc["_id"]),
        user=admin,
        ip=get_client_ip(request),
    )
    return UserOut(**serialize_user(user_doc))


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: str,
    payload: UpdateUserRequest,
    request: Request,
    admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> UserOut:
    """Update a user's name, role, facility, or active status (Administrator only)."""
    target = db["users"].find_one({"_id": user_id})
    if not target:
        raise AppError(404, "USER_NOT_FOUND", "User not found.")

    is_self = str(target["_id"]) == str(admin["_id"])
    if is_self and payload.active is False:
        raise AppError(
            400,
            "CANNOT_MODIFY_SELF",
            "Administrator cannot deactivate their own active account.",
        )
    if is_self and payload.role is not None and payload.role != "Administrator":
        raise AppError(
            400,
            "CANNOT_MODIFY_SELF",
            "Administrator cannot demote their own account.",
        )

    target_is_active_admin = target.get("role") == "Administrator" and bool(target.get("is_active", False))
    would_deactivate = payload.active is False
    would_demote = payload.role is not None and payload.role != "Administrator"
    if target_is_active_admin and (would_deactivate or would_demote):
        active_admin_count = db["users"].count_documents({"role": "Administrator", "is_active": True})
        if active_admin_count <= 1:
            raise AppError(
                400,
                "LAST_ADMIN",
                "Cannot demote or deactivate the last active Administrator.",
            )

    updates: dict[str, Any] = {}
    if payload.name is not None:
        updates["full_name"] = payload.name
    if payload.role is not None:
        updates["role"] = payload.role
    if payload.facility is not None:
        updates["facility"] = payload.facility
    if payload.active is not None:
        updates["is_active"] = payload.active

    if updates:
        db["users"].update_one({"_id": user_id}, {"$set": updates})

    updated = db["users"].find_one({"_id": user_id})
    if not updated:
        raise AppError(404, "USER_NOT_FOUND", "User not found.")

    if payload.active is False:
        db["sessions"].delete_many({"user_id": user_id})

    ip = get_client_ip(request)
    old_role = target.get("role")
    old_active = bool(target.get("is_active", False))
    new_role = updated.get("role")
    new_active = bool(updated.get("is_active", False))

    if payload.active is not None and new_active != old_active:
        action = "ACCOUNT_ACTIVATED" if new_active else "ACCOUNT_DEACTIVATED"
        verb = "Activated" if new_active else "Deactivated"
        write_audit(
            db,
            action=action,
            status="200 OK",
            details=f"{verb} account {updated['email']}",
            record_type="user",
            record_id=user_id,
            user=admin,
            ip=ip,
        )

    if payload.role is not None and new_role != old_role:
        write_audit(
            db,
            action="ROLE_CHANGED",
            status="200 OK",
            details=f"Changed role for {updated['email']}: {old_role} -> {new_role}",
            record_type="user",
            record_id=user_id,
            user=admin,
            ip=ip,
        )

    profile_changed = (
        (payload.name is not None and payload.name != target.get("full_name"))
        or (payload.facility is not None and payload.facility != target.get("facility"))
    )
    if profile_changed or (
        (payload.active is None or new_active == old_active)
        and (payload.role is None or new_role == old_role)
    ):
        write_audit(
            db,
            action="ACCOUNT_EDITED",
            status="200 OK",
            details=f"Edited user {updated['email']} (Role: {new_role}, Active: {new_active})",
            record_type="user",
            record_id=user_id,
            user=admin,
            ip=ip,
        )

    return UserOut(**serialize_user(updated))


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    search: str | None = Query(default=None),
    user: str | None = Query(default=None),
    role: str | None = Query(default=None),
    action: str | None = Query(default=None),
    dateFrom: str | None = Query(default=None),
    dateTo: str | None = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=200, ge=1, le=500),
    _admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> list[AuditLogOut]:
    """Read-only endpoint returning immutable audit logs filtered for the Admin Console."""
    entries = read_audit_logs(
        db,
        search=search,
        user=user,
        role=role,
        action=action,
        date_from=dateFrom,
        date_to=dateTo,
        skip=skip,
        limit=limit,
    )
    return [AuditLogOut(**entry) for entry in entries]

