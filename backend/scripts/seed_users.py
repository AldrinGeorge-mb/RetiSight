"""Idempotent MongoDB index and demo user seeder (PyMongo + stdlib only)."""

import os
from pathlib import Path
import sys

# Ensure backend/ is importable when invoked as `python scripts/seed_users.py`
BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.config import get_settings, load_dotenv_into_environ  # noqa: E402
from app.db import close_client, ensure_indexes, get_db  # noqa: E402
from app.security import hash_password, utc_now  # noqa: E402


def _get_seed_password(env_key: str) -> str:
    pw = os.environ.get(env_key) or os.environ.get("SEED_DEFAULT_PASSWORD")
    if not pw:
        raise RuntimeError(
            f"Missing password environment variable '{env_key}' (or 'SEED_DEFAULT_PASSWORD')."
        )
    return pw


SEED_ACCOUNTS = [
    {
        "_id": "usr_worker_01",
        "full_name": "Priya Nair, RN",
        "email": "worker@retisight.org",
        "password_env": "SEED_WORKER_PASSWORD",
        "role": "Healthcare Worker",
        "facility": "Rural Community Clinic - Wardha",
    },
    {
        "_id": "usr_doctor_01",
        "full_name": "Dr. Arvind Menon, MD",
        "email": "doctor@retisight.org",
        "password_env": "SEED_DOCTOR_PASSWORD",
        "role": "Ophthalmologist",
        "facility": "Regional Eye Institute Tele-Hub",
    },
    {
        "_id": "usr_admin_01",
        "full_name": "Sanjay Kulkarni",
        "email": "admin@retisight.org",
        "password_env": "SEED_ADMIN_PASSWORD",
        "role": "Administrator",
        "facility": "RetiSight Central Operations",
    },
    {
        "_id": "usr_worker_02",
        "full_name": "Kiran Deshmukh, CHW",
        "email": "kiran.chw@retisight.org",
        "password_env": "SEED_CHW_PASSWORD",
        "role": "Healthcare Worker",
        "facility": "Primary Health Center - Hingna",
    },
]


def seed() -> None:
    """Create indexes and insert missing clinical seed accounts idempotently."""
    load_dotenv_into_environ()
    settings = get_settings()
    db = get_db()
    ensure_indexes(db)

    now = utc_now()
    inserted = 0
    skipped = 0

    try:
        for account in SEED_ACCOUNTS:
            email = account["email"].strip().lower()
            existing = db["users"].find_one({"email": email})
            if existing:
                skipped += 1
                print(f"SKIP  {email} (already exists as {existing['_id']})")
                continue

            password = _get_seed_password(account["password_env"])
            doc = {
                "_id": account["_id"],
                "full_name": account["full_name"],
                "email": email,
                "password_hash": hash_password(password),
                "role": account["role"],
                "facility": account["facility"],
                "is_active": True,
                "failed_login_count": 0,
                "locked_until": None,
                "last_login_at": None,
                "created_at": now,
                "created_by": "seed_script",
            }
            db["users"].insert_one(doc)
            inserted += 1
            print(f"SEED  {email} ({account['role']})")

        print(
            f"Done seeding database '{settings.db_name}': {inserted} inserted, {skipped} existing."
        )
    finally:
        close_client()


if __name__ == "__main__":
    seed()

