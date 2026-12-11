"""Append-only audit log writer and read-only query helper (RS-REQ-81, RS-REQ-82)."""

from datetime import datetime, timedelta, timezone
import re
from typing import Any
import uuid

from pymongo import DESCENDING
from pymongo.database import Database

from app.security import to_iso_utc, utc_now


def _parse_date_bound(raw: str | None, *, end_of_day: bool = False) -> datetime | None:
    if not raw or not raw.strip():
        return None
    cleaned = raw.strip()
    try:
        if len(cleaned) == 10:
            dt = datetime.fromisoformat(cleaned).replace(tzinfo=timezone.utc)
            if end_of_day:
                dt = dt + timedelta(days=1) - timedelta(microseconds=1)
            return dt
        dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def write_audit(
    db: Database,
    *,
    action: str,
    status: str,
    details: str,
    record_type: str = "auth",
    record_id: str = "-",
    user: dict[str, Any] | None = None,
    user_id: str | None = None,
    user_email: str | None = None,
    user_name: str | None = None,
    role: str | None = None,
    ip: str = "-",
) -> dict[str, Any]:
    """Insert an immutable audit event. No update or delete helper exists anywhere."""
    resolved_user_id = user_id if user_id is not None else (str(user["_id"]) if user else None)
    resolved_email = user_email if user_email is not None else (user.get("email", "anonymous") if user else "anonymous")
    resolved_name = user_name if user_name is not None else (user.get("full_name", "Unauthenticated") if user else "Unauthenticated")
    resolved_role = role if role is not None else (user.get("role", "Anonymous") if user else "Anonymous")

    doc: dict[str, Any] = {
        "_id": f"AUD-{uuid.uuid4().hex[:10].upper()}",
        "timestamp": utc_now(),
        "user_id": resolved_user_id,
        "user_email": resolved_email,
        "user_name": resolved_name,
        "role": resolved_role,
        "action": action,
        "record_type": record_type,
        "record_id": str(record_id or "-"),
        "ip": ip or "-",
        "status": status,
        "details": details,
    }
    db["audit_logs"].insert_one(doc)
    return doc


def serialize_audit_log(doc: dict[str, Any]) -> dict[str, Any]:
    """Format a MongoDB audit_logs document for the Admin Console UI."""
    record_id = str(doc.get("record_id", "-"))
    return {
        "id": str(doc["_id"]),
        "timestamp": to_iso_utc(doc.get("timestamp")) or "",
        "user_id": doc.get("user_id"),
        "user_email": doc.get("user_email", "anonymous"),
        "user_name": doc.get("user_name", "Unauthenticated"),
        "role": doc.get("role", "Anonymous"),
        "action": doc.get("action", ""),
        "record_type": doc.get("record_type", "auth"),
        "record_id": record_id,
        "target_id": record_id,
        "ip": doc.get("ip", "-"),
        "status": doc.get("status", ""),
        "details": doc.get("details", ""),
    }


def read_audit_logs(
    db: Database,
    *,
    search: str | None = None,
    user: str | None = None,
    role: str | None = None,
    action: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    skip: int = 0,
    limit: int = 200,
) -> list[dict[str, Any]]:
    """Read-only query over immutable audit logs, newest first."""
    query: dict[str, Any] = {}
    if role and role != "ALL":
        query["role"] = role
    if action and action != "ALL":
        query["action"] = action
    if user and user.strip():
        u_regex = {"$regex": re.escape(user.strip()), "$options": "i"}
        query["$and"] = query.get("$and", []) + [
            {"$or": [{"user_email": u_regex}, {"user_name": u_regex}, {"user_id": u_regex}]}
        ]

    start_dt = _parse_date_bound(date_from, end_of_day=False)
    end_dt = _parse_date_bound(date_to, end_of_day=True)
    if start_dt or end_dt:
        ts_filter: dict[str, Any] = {}
        if start_dt:
            ts_filter["$gte"] = start_dt
        if end_dt:
            ts_filter["$lte"] = end_dt
        query["timestamp"] = ts_filter

    if search and search.strip():
        pattern = re.escape(search.strip())
        regex = {"$regex": pattern, "$options": "i"}
        query["$and"] = query.get("$and", []) + [
            {
                "$or": [
                    {"user_email": regex},
                    {"user_name": regex},
                    {"record_id": regex},
                    {"action": regex},
                    {"details": regex},
                ]
            }
        ]

    cursor = (
        db["audit_logs"]
        .find(query)
        .sort("timestamp", DESCENDING)
        .skip(max(0, skip))
        .limit(max(1, min(limit, 500)))
    )
    return [serialize_audit_log(doc) for doc in cursor]

