"""Stage 6 (A4): Administrator statistics, settings, and system monitoring routes."""

from typing import Any

from fastapi import APIRouter, Depends, Request
from pymongo.database import Database

from app.db import get_db
from app.deps import get_client_ip, require_roles
from app.services.monitoring_service import get_system_health_status
from app.services.settings_service import get_system_settings, update_system_settings

router = APIRouter(prefix="/admin", tags=["admin-system"])
require_admin = require_roles("Administrator")


@router.get("/stats")
def get_admin_stats(
    _admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Compute real-time screening, IQA, referral, and account statistics from MongoDB."""
    all_screenings = list(
        db["screenings"].find(
            {},
            {"status": 1, "iqa": 1, "triage": 1, "review": 1},
        )
    )
    total_screenings = len(all_screenings)
    accepted = [
        s
        for s in all_screenings
        if s.get("status") not in ("rejected", "failed") and (s.get("iqa") or {}).get("accepted")
    ]
    rejected = [s for s in all_screenings if s not in accepted]

    rejection_breakdown: dict[str, int] = {}
    for item in rejected:
        code = str((item.get("iqa") or {}).get("code") or "IQA_OTHER")
        rejection_breakdown[code] = rejection_breakdown.get(code, 0) + 1

    referrals_count = sum(
        1 for s in accepted if (s.get("triage") or {}).get("effective_tier") == "High"
    )
    pending_reviews_count = sum(
        1 for s in accepted if (s.get("review") or {}).get("status") == "Pending Specialist Review"
    )

    return {
        "totalScreenings": total_screenings,
        "acceptedCount": len(accepted),
        "rejectedCount": len(rejected),
        "rejectionBreakdown": rejection_breakdown,
        "referralsCount": referrals_count,
        "pendingReviewsCount": pending_reviews_count,
        "totalPatients": db["patients"].count_documents({}),
        "activeUsers": db["users"].count_documents({"is_active": True}),
    }


@router.get("/settings")
def read_settings(
    _admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return current clinical threshold and security configuration."""
    return get_system_settings(db)


@router.put("/settings")
def write_settings(
    payload: dict[str, Any],
    request: Request,
    admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Validate and persist updated clinical thresholds/settings (audit logged)."""
    return update_system_settings(
        db,
        payload,
        admin=admin,
        ip=get_client_ip(request),
    )


@router.get("/health")
def get_admin_health(
    _admin: dict[str, Any] = Depends(require_admin),
    db: Database = Depends(get_db),
) -> dict[str, Any]:
    """Return API, MongoDB ping, model manifest status, and stdlib memory telemetry."""
    return get_system_health_status(db)

