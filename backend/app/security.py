"""Stdlib-only password hashing, session token generation, and serialization helpers."""

import base64
from datetime import datetime, timezone
import hashlib
import hmac
import os
import secrets
from typing import Any

PBKDF2_ITERATIONS = 600_000
SALT_BYTES = 16
HASH_PREFIX = "pbkdf2_sha256"
# Valid pre-derived dummy hash used on unknown-email login attempts for timing parity
DUMMY_PASSWORD_HASH = (
    "pbkdf2_sha256$600000$AAAAAAAAAAAAAAAAAAAAAA=="
    "$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
)


def utc_now() -> datetime:
    """Return the current timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def to_iso_utc(dt: datetime | None) -> str | None:
    """Serialize a datetime to an ISO-8601 UTC string."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


def hash_password(password: str) -> str:
    """Hash a plaintext password using PBKDF2-HMAC-SHA256 with a 16-byte random salt."""
    salt = os.urandom(SALT_BYTES)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    salt_b64 = base64.b64encode(salt).decode("ascii")
    digest_b64 = base64.b64encode(digest).decode("ascii")
    return f"{HASH_PREFIX}${PBKDF2_ITERATIONS}${salt_b64}${digest_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2-HMAC-SHA256 hash."""
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4:
        return False
    prefix, iter_str, salt_b64, expected_b64 = parts
    if prefix != HASH_PREFIX:
        return False
    try:
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64.encode("ascii"), validate=True)
    except (ValueError, TypeError):
        return False
    computed = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    computed_b64 = base64.b64encode(computed).decode("ascii")
    return hmac.compare_digest(computed_b64, expected_b64)


def generate_session_token() -> str:
    """Generate a high-entropy opaque session token."""
    return secrets.token_urlsafe(32)


def hash_token(raw_token: str) -> str:
    """Return the SHA-256 hex digest of a session token."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def serialize_user(user_doc: dict[str, Any]) -> dict[str, Any]:
    """Convert a MongoDB user document into the safe frontend user contract."""
    return {
        "id": str(user_doc["_id"]),
        "name": user_doc["full_name"],
        "full_name": user_doc["full_name"],
        "email": user_doc["email"],
        "role": user_doc["role"],
        "facility": user_doc.get("facility", ""),
        "active": bool(user_doc.get("is_active", False)),
        "created_at": to_iso_utc(user_doc.get("created_at")),
        "last_login": to_iso_utc(user_doc.get("last_login_at")),
    }

