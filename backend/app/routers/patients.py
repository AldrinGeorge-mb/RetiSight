"""Stage 4 (A2): Pseudonymous patient registration, search, and update routes."""

from datetime import date, datetime, timezone
import re
import secrets
from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from pymongo import DESCENDING
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from app.audit import _parse_date_bound, write_audit
from app.db import get_db
from app.deps import get_client_ip, require_roles
from app.errors import AppError
from app.security import to_iso_utc, utc_now
from app.services.consent import calculate_age_from_dob, strip_control_chars

router = APIRouter(prefix="/patients", tags=["patients"])
require_patient_access = require_roles("Healthcare Worker", "Administrator")

VALID_GENDERS = ("Female", "Male", "Other")
PHONE_FORMAT_RE = re.compile(r"^[0-9+\-\s()]{7,20}$")


def _generate_pseudonymous_id(db: Database) -> str:
    """Generate a unique RS-PT-XXXXXX pseudonymous identifier with no PII."""
    for _ in range(25):
        candidate = f"RS-PT-{100000 + secrets.randbelow(900000)}"
        if not db["patients"].find_one({"_id": candidate}, {"_id": 1}):
            return candidate
    raise AppError(500, "ID_GENERATION_FAILED", "Unable to allocate a unique pseudonymous patient ID.")


def _validate_patient_payload(payload: dict[str, Any]) -> dict[str, str]:
    """Validate and sanitize every patient text field before MongoDB insertion (RS-REQ-03)."""
    if not isinstance(payload, dict):
        raise AppError(422, "VALIDATION_ERROR", "Invalid patient payload.")

    field_errors: dict[str, str] = {}

    full_name = strip_control_chars(str(payload.get("full_name", "")))
    if len(full_name) < 2 or len(full_name) > 120:
        field_errors["full_name"] = "Full name is required (2-120 characters)."

    raw_dob = strip_control_chars(str(payload.get("dob") or payload.get("date_of_birth") or ""))
    if not raw_dob:
        field_errors["dob"] = "Date of birth is required."
    else:
        try:
            parsed_dob = date.fromisoformat(raw_dob)
            today = datetime.now(timezone.utc).date()
            if parsed_dob > today:
                field_errors["dob"] = "Date of birth cannot be in the future."
            elif today.year - parsed_dob.year > 130:
                field_errors["dob"] = "Date of birth is out of valid range."
        except ValueError:
            field_errors["dob"] = "Date of birth must be a valid YYYY-MM-DD date."

    gender = strip_control_chars(str(payload.get("gender", "")))
    if gender not in VALID_GENDERS:
        field_errors["gender"] = f"Gender must be one of: {', '.join(VALID_GENDERS)}."

    phone = strip_control_chars(str(payload.get("phone", "")))
    digits_only = re.sub(r"\D", "", phone)
    if not PHONE_FORMAT_RE.match(phone) or len(digits_only) < 7 or len(digits_only) > 15:
        field_errors["phone"] = "Valid contact phone number is required (7-15 digits)."

    address = strip_control_chars(str(payload.get("address", "")))
    if len(address) > 300:
        field_errors["address"] = "Address must not exceed 300 characters."

    medical_history = strip_control_chars(str(payload.get("medical_history", "")))
    if len(medical_history) > 2000:
        field_errors["medical_history"] = "Medical history must not exceed 2000 characters."

    if field_errors:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Patient validation failed.",
            field_errors=field_errors,
        )

    return {
        "full_name": full_name,
        "date_of_birth": raw_dob,
        "gender": gender,
        "phone": phone,
        "address": address,
        "medical_history": medical_history,
    }


def _serialize_patient(doc: dict[str, Any], screening_count: int = 0) -> dict[str, Any]:
    dob_str = doc.get("date_of_birth") or doc.get("dob")
    return {
        "id": str(doc["_id"]),
        "pseudonymous_id": doc.get("pseudonymous_id", str(doc["_id"])),
        "full_name": doc.get("full_name", ""),
        "dob": dob_str,
        "date_of_birth": dob_str,
        "age": calculate_age_from_dob(dob_str),
        "gender": doc.get("gender", ""),
        "phone": doc.get("phone", ""),
        "address": doc.get("address", ""),
        "medical_history": doc.get("medical_history", ""),
        "created_by": doc.get("registered_by", ""),
        "created_by_name": doc.get("registered_by_name", ""),
        "created_at": to_iso_utc(doc.get("created_at")),
        "updated_at": to_iso_utc(doc.get("updated_at")),
        "screening_count": screening_count,
    }


def _count_screenings_map(db: Database, patient_ids: list[str]) -> dict[str, int]:
    if not patient_ids:
        return {}
    pipeline = [
        {"$match": {"patient_id": {"$in": patient_ids}}},
        {"$group": {"_id": "$patient_id", "count": {"$sum": 1}}},
    ]
    return {row["_id"]: int(row["count"]) for row in db["screenings"].aggregate(pipeline)}


def _enforce_patient_scope(
    db: Database,
    user: dict[str, Any],
    patient_doc: dict[str, Any],
    request: Request,
) -> None:
    if user.get("role") == "Healthcare Worker" and patient_doc.get("registered_by") != str(user["_id"]):
        write_audit(
            db,
            action="RBAC_FORBIDDEN",
            status="403 Forbidden",
            details="Healthcare Worker attempted to access another worker's patient record",
            record_type="patient",
            record_id=str(patient_doc["_id"]),
            user=user,
            ip=get_client_ip(request),
        )
        raise AppError(403, "FORBIDDEN_PATIENT_SCOPE", "You can only access your own registered patients.")


@router.get("")
def list_patients(
    search: str | None = Query(default=None),
    dateFrom: str | None = Query(default=None),
    dateTo: str | None = Query(default=None),
    user: dict[str, Any] = Depends(require_patient_access),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List/search patients scoped by role (Worker: own; Admin: all)."""
    query: dict[str, Any] = {}
    if user.get("role") == "Healthcare Worker":
        query["registered_by"] = str(user["_id"])

    if search and search.strip():
        regex = {"$regex": re.escape(search.strip()), "$options": "i"}
        query["$or"] = [
            {"pseudonymous_id": regex},
            {"full_name": regex},
            {"phone": regex},
        ]

    start_dt = _parse_date_bound(dateFrom, end_of_day=False)
    end_dt = _parse_date_bound(dateTo, end_of_day=True)
    if start_dt or end_dt:
        ts_filter: dict[str, Any] = {}
        if start_dt:
            ts_filter["$gte"] = start_dt
        if end_dt:
            ts_filter["$lte"] = end_dt
        query["created_at"] = ts_filter

    docs = list(db["patients"].find(query).sort("created_at", DESCENDING))
    counts = _count_screenings_map(db, [str(d["_id"]) for d in docs])
    return [_serialize_patient(d, counts.get(str(d["_id"]), 0)) for d in docs]


@router.post("")
def create_patient(
    payload: dict[str, Any],
    request: Request,
    user: dict[str, Any] = Depends(require_patient_access),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Register a new pseudonymous patient record (RS-REQ-01 to 04)."""
    cleaned = _validate_patient_payload(payload)
    now = utc_now()
    pseudonymous_id = _generate_pseudonymous_id(db)

    doc: dict[str, Any] = {
        "_id": pseudonymous_id,
        "pseudonymous_id": pseudonymous_id,
        "full_name": cleaned["full_name"],
        "date_of_birth": cleaned["date_of_birth"],
        "gender": cleaned["gender"],
        "phone": cleaned["phone"],
        "address": cleaned["address"],
        "medical_history": cleaned["medical_history"],
        "registered_by": str(user["_id"]),
        "registered_by_name": user.get("full_name", ""),
        "created_at": now,
        "updated_at": now,
        "demo": False,
    }

    try:
        db["patients"].insert_one(doc)
    except DuplicateKeyError:
        pseudonymous_id = _generate_pseudonymous_id(db)
        doc["_id"] = pseudonymous_id
        doc["pseudonymous_id"] = pseudonymous_id
        db["patients"].insert_one(doc)

    write_audit(
        db,
        action="PATIENT_CREATED",
        status="200 OK",
        details=f"Registered pseudonymous patient {pseudonymous_id}",
        record_type="patient",
        record_id=pseudonymous_id,
        user=user,
        ip=get_client_ip(request),
    )
    return _serialize_patient(doc, screening_count=0)


@router.get("/{patient_id}")
def get_patient(
    patient_id: str,
    request: Request,
    user: dict[str, Any] = Depends(require_patient_access),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Fetch a single patient record with role scoping and audit logging."""
    doc = db["patients"].find_one({"_id": patient_id})
    if not doc:
        raise AppError(404, "PATIENT_NOT_FOUND", f"Patient {patient_id} not found.")

    _enforce_patient_scope(db, user, doc, request)

    count = db["screenings"].count_documents({"patient_id": patient_id})
    write_audit(
        db,
        action="PATIENT_VIEWED",
        status="200 OK",
        details=f"Viewed patient record {patient_id}",
        record_type="patient",
        record_id=patient_id,
        user=user,
        ip=get_client_ip(request),
    )
    return _serialize_patient(doc, screening_count=count)


@router.put("/{patient_id}")
def update_patient(
    patient_id: str,
    payload: dict[str, Any],
    request: Request,
    user: dict[str, Any] = Depends(require_patient_access),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Update a patient's demographic/clinical fields; pseudonymous ID remains immutable."""
    existing = db["patients"].find_one({"_id": patient_id})
    if not existing:
        raise AppError(404, "PATIENT_NOT_FOUND", f"Patient {patient_id} not found.")

    _enforce_patient_scope(db, user, existing, request)

    cleaned = _validate_patient_payload(payload)
    now = utc_now()
    db["patients"].update_one(
        {"_id": patient_id},
        {
            "$set": {
                "full_name": cleaned["full_name"],
                "date_of_birth": cleaned["date_of_birth"],
                "gender": cleaned["gender"],
                "phone": cleaned["phone"],
                "address": cleaned["address"],
                "medical_history": cleaned["medical_history"],
                "updated_at": now,
            }
        },
    )

    updated = db["patients"].find_one({"_id": patient_id})
    if not updated:
        raise AppError(404, "PATIENT_NOT_FOUND", f"Patient {patient_id} not found.")

    count = db["screenings"].count_documents({"patient_id": patient_id})
    write_audit(
        db,
        action="PATIENT_UPDATED",
        status="200 OK",
        details=f"Updated demographic/clinical profile for {patient_id}",
        record_type="patient",
        record_id=patient_id,
        user=user,
        ip=get_client_ip(request),
    )
    return _serialize_patient(updated, screening_count=count)

