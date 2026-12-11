"""Stage 5 (A3): Screening history, specialist review queue, overrides, and reports."""

from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse
from pymongo import DESCENDING
from pymongo.database import Database

from app.audit import _parse_date_bound, write_audit
from app.db import get_db
from app.deps import get_client_ip, get_current_user, require_roles
from app.errors import AppError
from app.security import to_iso_utc, utc_now
from app.services.consent import calculate_age_from_dob, strip_control_chars

router = APIRouter(prefix="/screenings", tags=["screenings"])
require_ophthalmologist = require_roles("Ophthalmologist")

TIER_TO_STATUS = {
    "High": "Referral Recommended",
    "Moderate": "Moderate Risk - Monitor",
    "Low": "Low Risk - No Significant Finding",
}
STATUS_TO_TIER = {v: k for k, v in TIER_TO_STATUS.items()}


def _is_non_assessable(doc: dict[str, Any]) -> bool:
    if doc.get("status") in ("rejected", "failed"):
        return True
    iqa = doc.get("iqa") or {}
    return not bool(iqa.get("accepted", False))


def _enrich_screening(doc: dict[str, Any], patients_by_id: dict[str, dict[str, Any]]) -> dict[str, Any]:
    patient = patients_by_id.get(doc.get("patient_id", ""), {})
    patient_dob = patient.get("date_of_birth") or patient.get("dob")

    consent_raw = dict(doc.get("consent") or {})
    if "confirmed_at" in consent_raw and not isinstance(consent_raw["confirmed_at"], str):
        consent_raw["confirmed_at"] = to_iso_utc(consent_raw["confirmed_at"])

    non_assessable = _is_non_assessable(doc)
    raw_triage = dict(doc.get("triage") or {})
    raw_review = dict(doc.get("review") or {})

    if non_assessable:
        probabilities = None
        triage = {
            "ai_status": "Not Assessable",
            "risk_tier": "Not Assessable",
            "effective_status": "Not Assessable",
            "effective_tier": "Not Assessable",
            "overridden": False,
            "override_details": None,
        }
        review = {
            "status": "Not Assessable",
            "reviewer_id": None,
            "reviewer_name": None,
            "reviewed_at": None,
            "clinical_notes": "",
            "final_referral_decision": "",
            "closed_at": None,
            "closed_by": None,
        }
    else:
        probabilities = doc.get("probabilities")
        override_details = raw_triage.get("override_details")
        if isinstance(override_details, dict):
            override_details = dict(override_details)
            if "overridden_at" in override_details and not isinstance(override_details["overridden_at"], str):
                override_details["overridden_at"] = to_iso_utc(override_details["overridden_at"])
        triage = {
            "ai_status": raw_triage.get("ai_status", "Low Risk - No Significant Finding"),
            "risk_tier": raw_triage.get("risk_tier", "Low"),
            "effective_status": raw_triage.get("effective_status", raw_triage.get("ai_status", "Low Risk - No Significant Finding")),
            "effective_tier": raw_triage.get("effective_tier", raw_triage.get("risk_tier", "Low")),
            "overridden": bool(raw_triage.get("overridden", False)),
            "override_details": override_details,
        }
        review = {
            "status": raw_review.get("status", "Pending Specialist Review"),
            "reviewer_id": raw_review.get("reviewer_id"),
            "reviewer_name": raw_review.get("reviewer_name"),
            "reviewed_at": (
                raw_review["reviewed_at"]
                if isinstance(raw_review.get("reviewed_at"), str)
                else to_iso_utc(raw_review.get("reviewed_at"))
            ),
            "clinical_notes": raw_review.get("clinical_notes", ""),
            "final_referral_decision": raw_review.get("final_referral_decision", ""),
            "closed_at": (
                raw_review["closed_at"]
                if isinstance(raw_review.get("closed_at"), str)
                else to_iso_utc(raw_review.get("closed_at"))
            ),
            "closed_by": raw_review.get("closed_by"),
        }

    return {
        "id": str(doc["_id"]),
        "patient_id": doc.get("patient_id", ""),
        "patient_name": patient.get("full_name", "Unknown Patient"),
        "patient_dob": patient_dob,
        "patient_age": calculate_age_from_dob(patient_dob),
        "patient_gender": patient.get("gender", "Unknown"),
        "patient_phone": patient.get("phone", ""),
        "patient_medical_history": patient.get("medical_history", ""),
        "eye_side": doc.get("eye_side", doc.get("eye", "")),
        "status": "rejected" if non_assessable and doc.get("status") != "failed" else doc.get("status", "completed"),
        "created_at": to_iso_utc(doc.get("created_at")),
        "created_by": doc.get("created_by", ""),
        "created_by_name": doc.get("created_by_name", ""),
        "consent": consent_raw,
        "iqa": doc.get("iqa", {}),
        "probabilities": probabilities,
        "triage": triage,
        "review": review,
        "override": doc.get("override"),
        "model_versions": doc.get("model_versions", {}),
        "image_meta": doc.get("image_meta", {}),
        "image_uris": doc.get("image_uris", {}),
        "heatmap_uris": doc.get("heatmap_uris", {}),
        "report_uri": doc.get("report_uri"),
    }


def _check_screening_read_access(
    db: Database,
    user: dict[str, Any],
    screening_doc: dict[str, Any],
    request: Request,
) -> dict[str, Any]:
    """Verify role scope for reading a single screening and return its patient doc."""
    patient = db["patients"].find_one({"_id": screening_doc.get("patient_id")}) or {}
    if user.get("role") == "Healthcare Worker":
        uid = str(user["_id"])
        owns_patient = patient.get("registered_by") == uid
        owns_screening = screening_doc.get("created_by") == uid
        if not (owns_patient or owns_screening):
            write_audit(
                db,
                action="RBAC_FORBIDDEN",
                status="403 Forbidden",
                details="Healthcare Worker attempted to view another worker's screening",
                record_type="screening",
                record_id=str(screening_doc["_id"]),
                user=user,
                ip=get_client_ip(request),
            )
            raise AppError(
                403,
                "FORBIDDEN_SCREENING_SCOPE",
                "You can only view screenings for your own patients.",
            )
    return patient


@router.get("")
def list_screenings(
    request: Request,
    queueOnly: bool = Query(default=False),
    reviewStatus: str | None = Query(default=None),
    eyeSide: str | None = Query(default=None),
    triageTier: str | None = Query(default=None),
    search: str | None = Query(default=None),
    dateFrom: str | None = Query(default=None),
    dateTo: str | None = Query(default=None),
    user: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> list[dict[str, Any]]:
    """List screenings for Screening History or Teleophthalmology Review Queue."""
    role = user.get("role")
    if queueOnly and role == "Healthcare Worker":
        write_audit(
            db,
            action="RBAC_FORBIDDEN",
            status="403 Forbidden",
            details="Healthcare Worker attempted to access the specialist review queue",
            record_type="rbac",
            record_id=request.url.path,
            user=user,
            ip=get_client_ip(request),
        )
        raise AppError(
            403,
            "AUTH_FORBIDDEN",
            "HTTP 403 Forbidden: Healthcare Worker is not authorized to access the review queue.",
        )

    mongo_query: dict[str, Any] = {}
    if role == "Healthcare Worker":
        uid = str(user["_id"])
        own_patient_ids = [
            str(p["_id"]) for p in db["patients"].find({"registered_by": uid}, {"_id": 1})
        ]
        mongo_query["$or"] = [
            {"patient_id": {"$in": own_patient_ids}},
            {"created_by": uid},
        ]

    start_dt = _parse_date_bound(dateFrom, end_of_day=False)
    end_dt = _parse_date_bound(dateTo, end_of_day=True)
    if start_dt or end_dt:
        ts_filter: dict[str, Any] = {}
        if start_dt:
            ts_filter["$gte"] = start_dt
        if end_dt:
            ts_filter["$lte"] = end_dt
        mongo_query["created_at"] = ts_filter

    raw_docs = list(db["screenings"].find(mongo_query).sort("created_at", DESCENDING))
    patient_ids = list({doc.get("patient_id", "") for doc in raw_docs if doc.get("patient_id")})
    patients_by_id = {
        str(p["_id"]): p for p in db["patients"].find({"_id": {"$in": patient_ids}})
    }

    enriched = [_enrich_screening(doc, patients_by_id) for doc in raw_docs]

    if queueOnly:
        enriched = [
            item
            for item in enriched
            if item["iqa"].get("accepted") and item["review"].get("status") != "Not Assessable"
        ]

    if reviewStatus and reviewStatus != "ALL":
        enriched = [item for item in enriched if item["review"].get("status") == reviewStatus]

    if eyeSide and eyeSide != "ALL":
        enriched = [item for item in enriched if item.get("eye_side") == eyeSide]

    if triageTier and triageTier != "ALL":
        enriched = [item for item in enriched if item["triage"].get("effective_tier") == triageTier]

    if search and search.strip():
        q = search.strip().lower()
        enriched = [
            item
            for item in enriched
            if q in item["id"].lower()
            or q in item["patient_id"].lower()
            or q in item["patient_name"].lower()
        ]

    return enriched


@router.get("/{screening_id}")
def get_screening_detail(
    screening_id: str,
    request: Request,
    user: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Fetch full screening detail with role scoping and audit logging."""
    doc = db["screenings"].find_one({"_id": screening_id})
    if not doc:
        raise AppError(404, "SCREENING_NOT_FOUND", f"Screening {screening_id} not found.")

    patient = _check_screening_read_access(db, user, doc, request)
    write_audit(
        db,
        action="SCREENING_VIEWED",
        status="200 OK",
        details=f"Viewed screening session {screening_id}",
        record_type="screening",
        record_id=screening_id,
        user=user,
        ip=get_client_ip(request),
    )
    return _enrich_screening(doc, {str(patient.get("_id", "")): patient})


@router.get("/{screening_id}/report")
def download_screening_report(
    screening_id: str,
    request: Request,
    user: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> FileResponse:
    """Return the stored PDF report if report_uri exists on disk, else 404."""
    doc = db["screenings"].find_one({"_id": screening_id})
    if not doc:
        raise AppError(404, "SCREENING_NOT_FOUND", f"Screening {screening_id} not found.")

    _check_screening_read_access(db, user, doc, request)
    ip = get_client_ip(request)
    report_uri = doc.get("report_uri")

    if isinstance(report_uri, str) and report_uri.strip():
        report_path = Path(report_uri.strip())
        if report_path.is_file():
            safe_filename = f"RetiSight_Report_{doc.get('patient_id', 'RS-PT')}_{doc.get('eye_side', 'OD')}.pdf"
            write_audit(
                db,
                action="REPORT_DOWNLOADED",
                status="200 OK",
                details=f"Downloaded stored report {safe_filename}",
                record_type="screening",
                record_id=screening_id,
                user=user,
                ip=ip,
            )
            return FileResponse(path=str(report_path), media_type="application/pdf", filename=safe_filename)

    write_audit(
        db,
        action="REPORT_DOWNLOAD_MISSING",
        status="404 Not Found",
        details=f"No stored PDF report available for {screening_id}",
        record_type="screening",
        record_id=screening_id,
        user=user,
        ip=ip,
    )
    raise AppError(
        404,
        "REPORT_NOT_FOUND",
        f"No generated PDF report is stored on the server for screening {screening_id}.",
    )


@router.post("/{screening_id}/report-audit")
def log_report_download(
    screening_id: str,
    payload: dict[str, Any],
    request: Request,
    user: dict[str, Any] = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> dict[str, bool]:
    """Audit client-side print/PDF export triggered from ReportModal."""
    doc = db["screenings"].find_one({"_id": screening_id})
    if not doc:
        raise AppError(404, "SCREENING_NOT_FOUND", f"Screening {screening_id} not found.")

    _check_screening_read_access(db, user, doc, request)
    filename = strip_control_chars(str((payload or {}).get("filename", ""))) or f"{screening_id}.pdf"
    write_audit(
        db,
        action="REPORT_DOWNLOADED",
        status="200 OK",
        details=f"Exported standardized report {filename}",
        record_type="screening",
        record_id=screening_id,
        user=user,
        ip=get_client_ip(request),
    )
    return {"logged": True}


@router.post("/{screening_id}/review")
def submit_specialist_review(
    screening_id: str,
    payload: dict[str, Any],
    request: Request,
    specialist: dict[str, Any] = Depends(require_ophthalmologist),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Ophthalmologist-only review, triage override, and case closure (RS-REQ-61, 65, 66)."""
    doc = db["screenings"].find_one({"_id": screening_id})
    if not doc:
        raise AppError(404, "SCREENING_NOT_FOUND", f"Screening {screening_id} not found.")

    if _is_non_assessable(doc):
        raise AppError(400, "NOT_ASSESSABLE_CASE", "Cannot clinically review an IQA-rejected or failed screening.")

    if not isinstance(payload, dict):
        raise AppError(422, "VALIDATION_ERROR", "Review payload must be a JSON object.")

    now = utc_now()
    ip = get_client_ip(request)
    existing_triage = dict(doc.get("triage") or {})
    existing_review = dict(doc.get("review") or {})

    clinical_notes = strip_control_chars(
        str(payload.get("clinical_notes", existing_review.get("clinical_notes", "")))
    )
    referral_decision = strip_control_chars(
        str(payload.get("final_referral_decision", existing_review.get("final_referral_decision", "")))
    )
    override_reason = strip_control_chars(str(payload.get("override_reason", "")))
    close_case = bool(payload.get("close_case", False))
    requested_review_status = payload.get("review_status")

    updated_triage = dict(existing_triage)
    override_record = doc.get("override")

    raw_override = payload.get("override_tier")
    if raw_override is not None and str(raw_override).strip():
        raw_str = strip_control_chars(str(raw_override))
        if raw_str in TIER_TO_STATUS:
            new_tier = raw_str
            new_status = TIER_TO_STATUS[raw_str]
        elif raw_str in STATUS_TO_TIER:
            new_tier = STATUS_TO_TIER[raw_str]
            new_status = raw_str
        else:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "override_tier must be High, Moderate, or Low.",
                field_errors={"override_tier": "Must be High, Moderate, or Low."},
            )

        current_effective_tier = existing_triage.get("effective_tier", existing_triage.get("risk_tier", "Low"))
        ai_status = existing_triage.get("ai_status", "Low Risk - No Significant Finding")

        if new_tier != current_effective_tier:
            prev_status = existing_triage.get("effective_status", ai_status)
            reason_text = override_reason or clinical_notes or "Specialist clinical judgment"
            is_overridden = new_status != ai_status

            override_details = {
                "original_status": ai_status,
                "new_status": new_status,
                "original_tier": existing_triage.get("risk_tier", "Low"),
                "new_tier": new_tier,
                "overridden_by": str(specialist["_id"]),
                "overridden_by_name": specialist.get("full_name", ""),
                "overridden_at": now,
                "reason": reason_text,
            }
            override_record = {
                "by": str(specialist["_id"]),
                "by_name": specialist.get("full_name", ""),
                "at": now,
                "from_status": prev_status,
                "to_status": new_status,
                "reason": reason_text,
            }
            updated_triage.update(
                {
                    "effective_status": new_status,
                    "effective_tier": new_tier,
                    "overridden": is_overridden,
                    "override_details": override_details if is_overridden else None,
                }
            )
            write_audit(
                db,
                action="TRIAGE_OVERRIDE",
                status="200 OK",
                details=f"{prev_status} -> {new_status}",
                record_type="screening",
                record_id=screening_id,
                user=specialist,
                ip=ip,
            )

    if close_case:
        next_review_status = "Closed"
    elif requested_review_status in ("Pending Specialist Review", "Reviewed", "Closed"):
        next_review_status = str(requested_review_status)
    else:
        next_review_status = "Reviewed"

    updated_review = {
        **existing_review,
        "status": next_review_status,
        "reviewer_id": str(specialist["_id"]),
        "reviewer_name": specialist.get("full_name", ""),
        "reviewed_at": now,
        "clinical_notes": clinical_notes,
        "final_referral_decision": referral_decision,
        "closed_at": now if next_review_status == "Closed" else existing_review.get("closed_at"),
        "closed_by": specialist.get("full_name", "") if next_review_status == "Closed" else existing_review.get("closed_by"),
    }

    db["screenings"].update_one(
        {"_id": screening_id},
        {
            "$set": {
                "triage": updated_triage,
                "review": updated_review,
                "override": override_record,
            }
        },
    )

    write_audit(
        db,
        action="CASE_CLOSED" if next_review_status == "Closed" else "SPECIALIST_REVIEWED",
        status="200 OK",
        details=f"{specialist.get('full_name', '')} saved review ({next_review_status})",
        record_type="screening",
        record_id=screening_id,
        user=specialist,
        ip=ip,
    )

    updated_doc = db["screenings"].find_one({"_id": screening_id})
    patient = db["patients"].find_one({"_id": doc.get("patient_id")}) or {}
    return _enrich_screening(updated_doc or doc, {str(patient.get("_id", "")): patient})

