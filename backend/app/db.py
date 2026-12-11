"""Synchronous PyMongo client, database handle, and index management."""

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database

from app.config import get_settings

_client: MongoClient | None = None


def get_client() -> MongoClient:
    """Return a singleton tz-aware MongoClient configured from os.environ."""
    global _client
    if _client is None:
        settings = get_settings()
        _client = MongoClient(
            settings.mongo_uri,
            tz_aware=True,
            serverSelectionTimeoutMS=10000,
        )
    return _client


def get_db() -> Database:
    """Return the configured MongoDB database instance."""
    settings = get_settings()
    return get_client()[settings.db_name]


def close_client() -> None:
    """Close the MongoClient connection pool if initialized."""
    global _client
    if _client is not None:
        _client.close()
        _client = None


def ensure_indexes(db: Database) -> None:
    """Create required unique, query, and TTL indexes idempotently."""
    db["users"].create_index([("email", ASCENDING)], unique=True, name="uq_users_email")
    db["users"].create_index([("role", ASCENDING), ("is_active", ASCENDING)], name="idx_users_role_active")

    db["sessions"].create_index([("token_hash", ASCENDING)], unique=True, name="uq_sessions_token_hash")
    db["sessions"].create_index([("user_id", ASCENDING)], name="idx_sessions_user_id")
    db["sessions"].create_index([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_sessions_expires_at")

    db["audit_logs"].create_index([("timestamp", DESCENDING)], name="idx_audit_timestamp_desc")
    db["audit_logs"].create_index([("action", ASCENDING), ("role", ASCENDING)], name="idx_audit_action_role")

    db["patients"].create_index([("pseudonymous_id", ASCENDING)], unique=True, name="uq_patients_pseudonymous_id")
    db["patients"].create_index([("registered_by", ASCENDING), ("created_at", DESCENDING)], name="idx_patients_reg_created")

    db["screenings"].create_index([("patient_id", ASCENDING), ("created_at", DESCENDING)], name="idx_screenings_patient_created")
    db["screenings"].create_index([("created_by", ASCENDING), ("created_at", DESCENDING)], name="idx_screenings_creator_created")
    db["screenings"].create_index([("review.status", ASCENDING), ("created_at", DESCENDING)], name="idx_screenings_review_status")


create_indexes = ensure_indexes

