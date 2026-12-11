"""Shared clinical data sanitization, DOB age derivation, and consent gate helpers."""

from datetime import date, datetime, timezone
import re
from typing import Any

from pymongo.database import Database

from app.errors import AppError

CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")


def strip_control_chars(value: str) -> str:
    """Remove ASCII control characters and trim surrounding whitespace."""
    return CONTROL_CHARS_RE.sub("", value).strip()


def calculate_age_from_dob(dob_str: str | None) -> int | None:
    """Derive current age in whole years from YYYY-MM-DD date of birth."""
    if not dob_str:
        return None
    try:
        dob = date.fromisoformat(dob_str.strip())
    except ValueError:
        return None
    today = datetime.now(timezone.utc).date()
    age = today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    return max(0, age)


def require_consent(
    db: Database,
    patient_id: str,
    consent_payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Enforce RS-REQ-41 informed consent confirmation before image capture/screening.

    Other tracks (imaging/upload) call this helper before accepting an upload.
    Raises HTTP 422 CONSENT_REQUIRED if consent is missing or unconfirmed.
    """
    patient = db["patients"].find_one({"_id": patient_id})
    if not patient:
        raise AppError(422, "INVALID_PATIENT", "Selected patient record does not exist.")

    candidate = consent_payload
    if candidate is None:
        latest = db["screenings"].find_one(
            {"patient_id": patient_id, "consent.confirmed": True},
            sort=[("created_at", -1)],
        )
        candidate = latest.get("consent") if latest else None

    if not isinstance(candidate, dict) or candidate.get("confirmed") is not True:
        raise AppError(
            422,
            "CONSENT_REQUIRED",
            "Mandatory patient informed consent must be confirmed prior to image capture or screening.",
        )

    confirmed_by = str(candidate.get("confirmed_by", "")).strip()
    confirmed_at = candidate.get("confirmed_at")
    if not confirmed_by or not confirmed_at:
        raise AppError(
            422,
            "CONSENT_REQUIRED",
            "Informed consent record must include confirming clinician and timestamp.",
        )

    return {
        "confirmed": True,
        "confirmed_by": confirmed_by,
        "confirmed_by_id": candidate.get("confirmed_by_id"),
        "confirmed_at": confirmed_at,
    }

