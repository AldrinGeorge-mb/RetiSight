"""Configurable clinical pipeline and security settings stored in MongoDB."""

from copy import deepcopy
from typing import Any

from pymongo.database import Database

from app.audit import write_audit
from app.config import get_settings
from app.errors import AppError
from app.security import utc_now

SETTINGS_DOC_ID = "system_settings"
VALID_TILE_SIZES = ("4x4", "8x8", "16x16")
DISEASE_KEYS = ("DR", "Glaucoma", "AMD", "HR")


def default_settings() -> dict[str, Any]:
    """Return safe default clinical settings aligned with the frontend UI."""
    app_settings = get_settings()
    return {
        "iqaThreshold": 65,
        "claheEnabled": True,
        "claheClipLimit": 2.0,
        "claheTileSize": "8x8",
        "diseaseThresholds": {
            "DR": 50,
            "Glaucoma": 50,
            "AMD": 50,
            "HR": 50,
        },
        "tierCutoffs": {
            "moderate": 35,
            "high": 70,
        },
        "sessionTimeoutMinutes": app_settings.session_idle_minutes,
        "modelFaultSimulated": False,
        "maxFileSizeMb": 10,
    }


def get_system_settings(db: Database) -> dict[str, Any]:
    """Return current settings merged over safe defaults."""
    base = default_settings()
    doc = db["settings"].find_one({"_id": SETTINGS_DOC_ID})
    if not doc:
        return base

    for key in (
        "iqaThreshold",
        "claheEnabled",
        "claheClipLimit",
        "claheTileSize",
        "sessionTimeoutMinutes",
        "modelFaultSimulated",
        "maxFileSizeMb",
    ):
        if key in doc:
            base[key] = doc[key]

    if isinstance(doc.get("diseaseThresholds"), dict):
        for d in DISEASE_KEYS:
            if d in doc["diseaseThresholds"]:
                base["diseaseThresholds"][d] = doc["diseaseThresholds"][d]

    if isinstance(doc.get("tierCutoffs"), dict):
        for k in ("moderate", "high"):
            if k in doc["tierCutoffs"]:
                base["tierCutoffs"][k] = doc["tierCutoffs"][k]

    return base


def _validate_settings(merged: dict[str, Any]) -> None:
    field_errors: dict[str, str] = {}

    iqa = merged.get("iqaThreshold")
    if not isinstance(iqa, (int, float)) or isinstance(iqa, bool) or not (0 <= iqa <= 100):
        field_errors["iqaThreshold"] = "IQA threshold must be between 0 and 100."

    clip = merged.get("claheClipLimit")
    if not isinstance(clip, (int, float)) or isinstance(clip, bool) or not (1.0 <= float(clip) <= 10.0):
        field_errors["claheClipLimit"] = "CLAHE clip limit must be between 1.0 and 10.0."

    tile = merged.get("claheTileSize")
    if tile not in VALID_TILE_SIZES:
        field_errors["claheTileSize"] = f"CLAHE tile size must be one of: {', '.join(VALID_TILE_SIZES)}."

    if not isinstance(merged.get("claheEnabled"), bool):
        field_errors["claheEnabled"] = "claheEnabled must be a boolean."

    if not isinstance(merged.get("modelFaultSimulated"), bool):
        field_errors["modelFaultSimulated"] = "modelFaultSimulated must be a boolean."

    timeout = merged.get("sessionTimeoutMinutes")
    if not isinstance(timeout, int) or isinstance(timeout, bool) or not (1 <= timeout <= 120):
        field_errors["sessionTimeoutMinutes"] = "Session timeout must be an integer between 1 and 120 minutes."

    max_mb = merged.get("maxFileSizeMb")
    if not isinstance(max_mb, (int, float)) or isinstance(max_mb, bool) or not (1 <= max_mb <= 50):
        field_errors["maxFileSizeMb"] = "Max file size must be between 1 and 50 MB."

    thresholds = merged.get("diseaseThresholds", {})
    for d in DISEASE_KEYS:
        val = thresholds.get(d)
        if not isinstance(val, (int, float)) or isinstance(val, bool) or not (0 <= val <= 100):
            field_errors[f"diseaseThresholds.{d}"] = f"{d} threshold must be between 0 and 100."

    cutoffs = merged.get("tierCutoffs", {})
    mod_val = cutoffs.get("moderate")
    high_val = cutoffs.get("high")
    if not isinstance(mod_val, (int, float)) or isinstance(mod_val, bool) or not (0 <= mod_val <= 100):
        field_errors["tierCutoffs.moderate"] = "Moderate cutoff must be between 0 and 100."
    if not isinstance(high_val, (int, float)) or isinstance(high_val, bool) or not (0 <= high_val <= 100):
        field_errors["tierCutoffs.high"] = "High cutoff must be between 0 and 100."
    if (
        isinstance(mod_val, (int, float))
        and isinstance(high_val, (int, float))
        and not isinstance(mod_val, bool)
        and not isinstance(high_val, bool)
        and mod_val >= high_val
    ):
        field_errors["tierCutoffs"] = "Moderate risk cutoff must be strictly lower than high risk cutoff."

    if field_errors:
        raise AppError(422, "VALIDATION_ERROR", "System settings failed validation.", field_errors=field_errors)


def update_system_settings(
    db: Database,
    payload: dict[str, Any],
    *,
    admin: dict[str, Any],
    ip: str,
) -> dict[str, Any]:
    """Validate and persist updated clinical/system settings, recording an audit entry."""
    current = get_system_settings(db)
    merged = deepcopy(current)

    for key in (
        "iqaThreshold",
        "claheEnabled",
        "claheClipLimit",
        "claheTileSize",
        "sessionTimeoutMinutes",
        "modelFaultSimulated",
        "maxFileSizeMb",
    ):
        if key in payload and payload[key] is not None:
            merged[key] = payload[key]

    if isinstance(payload.get("diseaseThresholds"), dict):
        for d in DISEASE_KEYS:
            if d in payload["diseaseThresholds"] and payload["diseaseThresholds"][d] is not None:
                merged["diseaseThresholds"][d] = payload["diseaseThresholds"][d]

    if isinstance(payload.get("tierCutoffs"), dict):
        for k in ("moderate", "high"):
            if k in payload["tierCutoffs"] and payload["tierCutoffs"][k] is not None:
                merged["tierCutoffs"][k] = payload["tierCutoffs"][k]

    _validate_settings(merged)

    db["settings"].update_one(
        {"_id": SETTINGS_DOC_ID},
        {
            "$set": {
                **merged,
                "updated_at": utc_now(),
                "updated_by": str(admin["_id"]),
            }
        },
        upsert=True,
    )

    write_audit(
        db,
        action="SETTINGS_UPDATED",
        status="200 OK",
        details=(
            f"Updated config (IQA>={merged['iqaThreshold']}, CLAHE={merged['claheEnabled']}, "
            f"Fault={merged['modelFaultSimulated']})"
        ),
        record_type="settings",
        record_id="SYSTEM_CONFIG",
        user=admin,
        ip=ip,
    )
    return merged

