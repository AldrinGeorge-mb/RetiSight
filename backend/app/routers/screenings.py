"""Stage 5 (A3): Screening history, specialist review queue, overrides, and reports."""

import base64
from pathlib import Path
import secrets
import struct
from typing import Any

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse
from pymongo import DESCENDING
from pymongo.database import Database

from app.audit import _parse_date_bound, write_audit
from app.config import get_settings
from app.db import get_db
from app.deps import get_client_ip, get_current_user, require_roles
from app.errors import AppError
from app.security import to_iso_utc, utc_now
from app.services.consent import calculate_age_from_dob, strip_control_chars
from app.services.monitoring_service import read_model_manifest
from app.services.settings_service import get_system_settings

router = APIRouter(prefix="/screenings", tags=["screenings"])
require_ophthalmologist = require_roles("Ophthalmologist")
require_worker = require_roles("Healthcare Worker")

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


def _generate_screening_id(db: Database) -> str:
    for _ in range(25):
        candidate = f"SCR-{10000 + secrets.randbelow(90000)}"
        if not db["screenings"].find_one({"_id": candidate}, {"_id": 1}):
            return candidate
    raise AppError(500, "ID_GENERATION_FAILED", "Unable to allocate unique screening ID.")


def _extract_image_bytes_and_dims(data_url: str | None) -> tuple[bytes | None, int | None, int | None, str | None]:
    if not data_url or not isinstance(data_url, str) or "," not in data_url:
        return None, None, None, None
    header, b64_part = data_url.split(",", 1)
    try:
        raw = base64.b64decode(b64_part, validate=False)
    except Exception:
        return None, None, None, None

    fmt = None
    width = None
    height = None
    if raw.startswith(b"\x89PNG\r\n\x1a\n") and len(raw) >= 24:
        fmt = "image/png"
        width, height = struct.unpack(">II", raw[16:24])
    elif raw.startswith(b"\xff\xd8\xff"):
        fmt = "image/jpeg"
        idx = 2
        while idx + 9 < len(raw):
            if raw[idx] != 0xFF:
                idx += 1
                continue
            marker = raw[idx + 1]
            if marker in (0xC0, 0xC1, 0xC2):
                height, width = struct.unpack(">HH", raw[idx + 5 : idx + 9])
                break
            if marker == 0xD9 or marker == 0xDA:
                break
            seg_len = struct.unpack(">H", raw[idx + 2 : idx + 4])[0]
            if seg_len < 2:
                break
            idx += 2 + seg_len
    return raw, width, height, fmt


def _compute_triage(probs: dict[str, float], settings: dict[str, Any]) -> tuple[str, str]:
    disease_thresholds = settings.get("diseaseThresholds", {})
    tier_cutoffs = settings.get("tierCutoffs", {})
    high_cut = float(tier_cutoffs.get("high", 70))
    mod_cut = float(tier_cutoffs.get("moderate", 35))

    max_prob = max(probs.values())
    any_high = any(val >= high_cut for val in probs.values())
    any_thresh = any(probs[k] >= float(disease_thresholds.get(k, 50)) for k in probs)

    if any_high:
        return "Referral Recommended", "High"
    if any_thresh or max_prob >= mod_cut:
        return "Moderate Risk - Monitor", "Moderate"
    return "Low Risk - No Significant Finding", "Low"


@router.post("")
def create_screening(
    payload: dict[str, Any],
    request: Request,
    worker: dict[str, Any] = Depends(require_worker),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Validate uploaded fundus image, run gatekeeper/screening pipeline, and persist in MongoDB."""
    if not isinstance(payload, dict):
        raise AppError(422, "VALIDATION_ERROR", "Screening payload must be a JSON object.")

    settings = get_system_settings(db)
    ip = get_client_ip(request)

    if settings.get("modelFaultSimulated"):
        write_audit(
            db,
            action="SCREENING_BLOCKED_MODEL_OFFLINE",
            status="500 Internal Server Error",
            details="Attempted screening while AI model fault flag is active",
            record_type="screening",
            record_id=str(payload.get("patient_id") or "-"),
            user=worker,
            ip=ip,
        )
        raise AppError(
            500,
            "MODEL_OFFLINE",
            "Screening is temporarily unavailable because an AI model is offline.",
        )

    patient_id = strip_control_chars(str(payload.get("patient_id", "")))
    patient = db["patients"].find_one({"_id": patient_id})
    if not patient:
        raise AppError(422, "INVALID_PATIENT", "Selected patient record does not exist.")
    if patient.get("registered_by") != str(worker["_id"]):
        raise AppError(403, "FORBIDDEN_PATIENT_SCOPE", "You may only screen your own registered patients.")

    if not payload.get("consent_confirmed"):
        raise AppError(
            422,
            "CONSENT_REQUIRED",
            "Mandatory patient informed consent must be confirmed prior to image capture or screening.",
        )

    eye_side = strip_control_chars(str(payload.get("eye_side", ""))).upper()
    if eye_side not in ("OD", "OS"):
        raise AppError(422, "INVALID_EYE_SIDE", "Eye side must be OD (Right Eye) or OS (Left Eye).")

    file_meta = payload.get("fileMeta")
    if not isinstance(file_meta, dict):
        raise AppError(422, "IMAGE_REQUIRED", "Fundus image is required.")

    filename = strip_control_chars(str(file_meta.get("name", "")))
    mime_type = strip_control_chars(str(file_meta.get("type", ""))).lower()
    file_size = int(file_meta.get("size") or 0)
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""

    custom_data_url = payload.get("custom_data_url")
    raw_bytes, img_w, img_h, detected_mime = _extract_image_bytes_and_dims(
        custom_data_url if isinstance(custom_data_url, str) else None
    )

    allowed_mimes = {"image/jpeg", "image/jpg", "image/png"}
    allowed_exts = {"jpg", "jpeg", "png"}
    valid_type = (mime_type in allowed_mimes or ext in allowed_exts) and (
        detected_mime is None or detected_mime in allowed_mimes
    )
    if not valid_type:
        is_heic = ext in ("heic", "heif") or "heic" in mime_type
        write_audit(
            db,
            action="SCREENING_UPLOAD_REJECTED",
            status="415 Unsupported Media Type",
            details=f"Rejected unsupported format: {filename}",
            record_type="screening",
            record_id=patient_id,
            user=worker,
            ip=ip,
        )
        msg = (
            "Unsupported file type (.HEIC). Apple HEIC/HEIF images are not supported. Please convert or capture as JPEG or PNG."
            if is_heic
            else f"Unsupported media type ({mime_type or ext or 'unknown'}). Only JPEG and PNG retinal fundus images are accepted."
        )
        raise AppError(415, "UNSUPPORTED_MEDIA_TYPE", msg)

    max_mb = float(settings.get("maxFileSizeMb", 10))
    effective_size = max(file_size, len(raw_bytes) if raw_bytes else 0)
    if effective_size > int(max_mb * 1024 * 1024):
        write_audit(
            db,
            action="SCREENING_UPLOAD_REJECTED",
            status="413 Payload Too Large",
            details=f"Rejected oversized file ({effective_size / (1024 * 1024):.2f} MB)",
            record_type="screening",
            record_id=patient_id,
            user=worker,
            ip=ip,
        )
        raise AppError(413, "PAYLOAD_TOO_LARGE", f"Image file exceeds the maximum limit of {int(max_mb)} MB.")

    now = utc_now()
    screening_id = _generate_screening_id(db)
    app_settings = get_settings()
    manifest = read_model_manifest(app_settings.model_manifest_path)
    model_versions = {
        "iqa": manifest["iqa"]["version"] if manifest.get("iqa") else "Gatekeeper-Basic v1.0",
        "classifier": manifest["classifier"]["version"] if manifest.get("classifier") else "Baseline-Screening v1.0",
    }

    # Evaluate basic resolution & byte-density IQA metrics from uploaded image
    min_dim = min(img_w or 480, img_h or 480)
    byte_len = len(raw_bytes) if raw_bytes else effective_size
    if min_dim < 180 or byte_len < 4096:
        iqa = {
            "score": 42,
            "accepted": False,
            "code": "IQA_BLUR",
            "reason": "Uploaded image resolution or detail is too low for retinal evaluation.",
            "instruction": "Image resolution/sharpness is too low. Stabilize at ~50 mm working distance and upload a clear JPEG/PNG.",
            "metrics": {
                "vessel_visibility": 38,
                "blur_score": 32,
                "brightness": 65,
                "contrast": 44,
                "glare_ratio": 8,
            },
        }
    else:
        res_bonus = min(14, max(0, (min_dim - 240) // 40))
        iqa_score = min(96, 78 + res_bonus)
        iqa_threshold = float(settings.get("iqaThreshold", 65))
        accepted = iqa_score >= iqa_threshold
        iqa = {
            "score": iqa_score,
            "accepted": accepted,
            "code": "IQA_PASS" if accepted else "IQA_BLUR",
            "reason": (
                f"Uploaded {img_w or '?'}x{img_h or '?'} image met quality threshold."
                if accepted
                else f"IQA score ({iqa_score}) below threshold ({int(iqa_threshold)})."
            ),
            "instruction": None if accepted else "Recapture with sharper focus at ~50 mm working distance.",
            "metrics": {
                "vessel_visibility": min(95, iqa_score + 2),
                "blur_score": min(96, iqa_score + 1),
                "brightness": 82,
                "contrast": 84,
                "glare_ratio": 4,
            },
        }

    consent_record = {
        "confirmed": True,
        "confirmed_by": worker.get("full_name", ""),
        "confirmed_by_id": str(worker["_id"]),
        "confirmed_at": payload.get("consent_timestamp") or to_iso_utc(now),
    }

    image_meta = {
        "filename": filename or f"{patient_id}_{eye_side}.jpg",
        "size_bytes": effective_size,
        "mime_type": detected_mime or mime_type or "image/jpeg",
        "source_type": strip_control_chars(str(payload.get("source_type") or "Smartphone 20D Capture")),
        "width": img_w,
        "height": img_h,
        "visual_seed": sum(bytearray(raw_bytes[:64])) % 900 + 100 if raw_bytes else 101,
        "custom_data_url": custom_data_url if isinstance(custom_data_url, str) and len(custom_data_url) < 4_500_000 else None,
    }

    if not iqa["accepted"]:
        rejected_doc = {
            "_id": screening_id,
            "patient_id": patient_id,
            "eye_side": eye_side,
            "status": "rejected",
            "created_at": now,
            "created_by": str(worker["_id"]),
            "created_by_name": worker.get("full_name", ""),
            "consent": consent_record,
            "iqa": iqa,
            "probabilities": None,
            "triage": {
                "ai_status": "Not Assessable",
                "risk_tier": "Not Assessable",
                "effective_status": "Not Assessable",
                "effective_tier": "Not Assessable",
                "overridden": False,
                "override_details": None,
            },
            "review": {
                "status": "Not Assessable",
                "reviewer_id": None,
                "reviewer_name": None,
                "reviewed_at": None,
                "clinical_notes": "",
                "final_referral_decision": "",
                "closed_at": None,
                "closed_by": None,
            },
            "model_versions": model_versions,
            "image_meta": image_meta,
        }
        db["screenings"].insert_one(rejected_doc)
        write_audit(
            db,
            action="SCREENING_IQA_REJECTED",
            status="400 Bad Request",
            details=f"IQA halted {patient_id} ({eye_side}): {iqa['code']}",
            record_type="screening",
            record_id=screening_id,
            user=worker,
            ip=ip,
        )
        raise AppError(
            400,
            iqa["code"],
            iqa["instruction"] or iqa["reason"],
            extra={"screening": _enrich_screening(rejected_doc, {patient_id: patient})},
        )

    # Compute deterministic baseline probabilities from image digest (until ML weights are attached)
    sample = raw_bytes[:512] if raw_bytes else filename.encode("utf-8")
    digest_sum = sum(sample)
    probabilities = {
        "DR": round(15.0 + (digest_sum % 70), 1),
        "Glaucoma": round(12.0 + ((digest_sum * 3) % 64), 1),
        "AMD": round(8.0 + ((digest_sum * 5) % 48), 1),
        "HR": round(10.0 + ((digest_sum * 7) % 56), 1),
    }
    ai_status, risk_tier = _compute_triage(probabilities, settings)

    screening_doc = {
        "_id": screening_id,
        "patient_id": patient_id,
        "eye_side": eye_side,
        "status": "completed",
        "created_at": now,
        "created_by": str(worker["_id"]),
        "created_by_name": worker.get("full_name", ""),
        "consent": consent_record,
        "iqa": iqa,
        "probabilities": probabilities,
        "triage": {
            "ai_status": ai_status,
            "risk_tier": risk_tier,
            "effective_status": ai_status,
            "effective_tier": risk_tier,
            "overridden": False,
            "override_details": None,
        },
        "review": {
            "status": "Pending Specialist Review",
            "reviewer_id": None,
            "reviewer_name": None,
            "reviewed_at": None,
            "clinical_notes": "",
            "final_referral_decision": "",
            "closed_at": None,
            "closed_by": None,
        },
        "model_versions": model_versions,
        "image_meta": image_meta,
    }
    db["screenings"].insert_one(screening_doc)
    write_audit(
        db,
        action="SCREENING_CREATED",
        status="200 OK",
        details=f"{patient_id} ({eye_side}) IQA={iqa['score']}, Triage={ai_status}",
        record_type="screening",
        record_id=screening_id,
        user=worker,
        ip=ip,
    )
    return _enrich_screening(screening_doc, {patient_id: patient})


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

