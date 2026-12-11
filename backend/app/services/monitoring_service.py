"""System monitoring, model manifest inspection, and stdlib-only memory checks."""

import json
from pathlib import Path
import sys
import time
from typing import Any

from pymongo.database import Database
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.security import to_iso_utc, utc_now
from app.services.settings_service import get_system_settings


def read_model_manifest(manifest_path: str | None) -> dict[str, dict[str, str] | None]:
    """Read IQA and classifier model metadata from MODEL_MANIFEST_PATH without inventing values."""
    if not manifest_path:
        return {"iqa": None, "classifier": None}

    path = Path(manifest_path)
    if not path.is_file():
        return {"iqa": None, "classifier": None}

    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {"iqa": None, "classifier": None}

    if not isinstance(raw, dict):
        return {"iqa": None, "classifier": None}

    result: dict[str, dict[str, str] | None] = {}
    for key in ("iqa", "classifier"):
        entry = raw.get(key)
        if (
            isinstance(entry, dict)
            and isinstance(entry.get("name"), str)
            and entry["name"].strip()
            and isinstance(entry.get("version"), str)
            and entry["version"].strip()
        ):
            result[key] = {
                "name": entry["name"].strip(),
                "version": entry["version"].strip(),
            }
        else:
            result[key] = None
    return result


def read_memory_telemetry() -> dict[str, Any]:
    """Read system memory telemetry using only Python stdlib, or 'unavailable' if unsupported."""
    meminfo = Path("/proc/meminfo")
    if meminfo.is_file():
        try:
            values_kb: dict[str, int] = {}
            for line in meminfo.read_text(encoding="utf-8").splitlines():
                parts = line.split(":")
                if len(parts) == 2:
                    num = parts[1].strip().split()[0]
                    if num.isdigit():
                        values_kb[parts[0].strip()] = int(num)
            total_kb = values_kb.get("MemTotal")
            avail_kb = values_kb.get("MemAvailable", values_kb.get("MemFree"))
            if total_kb and avail_kb is not None:
                used_gb = round((total_kb - avail_kb) / (1024 * 1024), 2)
                total_gb = round(total_kb / (1024 * 1024), 2)
                return {
                    "cpuPercent": "unavailable",
                    "ramUsedGb": used_gb,
                    "ramTotalGb": total_gb,
                    "gpuMode": "unavailable",
                }
        except (OSError, ValueError):
            pass

    if sys.platform != "win32":
        try:
            import resource  # stdlib Unix-only

            rss_kb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
            rss_gb = round(rss_kb / (1024 * 1024), 4)
            return {
                "cpuPercent": "unavailable",
                "ramUsedGb": rss_gb,
                "ramTotalGb": "unavailable",
                "gpuMode": "unavailable",
            }
        except (ImportError, AttributeError):
            pass

    return {
        "cpuPercent": "unavailable",
        "ramUsedGb": "unavailable",
        "ramTotalGb": "unavailable",
        "gpuMode": "unavailable",
    }


def is_models_available(db: Database) -> tuple[bool, list[str]]:
    """Health guard callable by screening/upload tracks to block when a model is unavailable."""
    settings = get_system_settings(db)
    if settings.get("modelFaultSimulated"):
        return False, ["Simulated model fault is active."]

    app_settings = get_settings()
    manifest = read_model_manifest(app_settings.model_manifest_path)
    missing: list[str] = []
    if manifest["iqa"] is None:
        missing.append("IQA model unavailable (manifest missing or invalid).")
    if manifest["classifier"] is None:
        missing.append("Classifier model unavailable (manifest missing or invalid).")
    return len(missing) == 0, missing


def get_system_health_status(db: Database) -> dict[str, Any]:
    """Assemble live API, MongoDB, model manifest, and stdlib memory status."""
    settings = get_system_settings(db)
    app_settings = get_settings()
    fault = bool(settings.get("modelFaultSimulated", False))
    manifest = read_model_manifest(app_settings.model_manifest_path)

    db_start = time.perf_counter()
    db_ok = False
    db_latency_ms: int | None = None
    patient_count = 0
    screening_count = 0
    try:
        db.command("ping")
        db_latency_ms = max(1, int(round((time.perf_counter() - db_start) * 1000)))
        db_ok = True
        patient_count = db["patients"].count_documents({})
        screening_count = db["screenings"].count_documents({})
    except PyMongoError:
        db_ok = False

    def _model_service(svc_id: str, label: str, info: dict[str, str] | None) -> dict[str, Any]:
        if fault:
            return {
                "id": svc_id,
                "name": label,
                "status": "Offline",
                "latencyMs": None,
                "version": info["version"] if info else "unavailable",
                "detail": "Simulated model fault is active",
            }
        if info is None:
            return {
                "id": svc_id,
                "name": label,
                "status": "unavailable",
                "latencyMs": None,
                "version": "unavailable",
                "detail": "MODEL_MANIFEST_PATH missing or model entry not configured",
            }
        return {
            "id": svc_id,
            "name": info["name"],
            "status": "Online",
            "latencyMs": 0,
            "version": info["version"],
            "detail": "Model manifest verified",
        }

    services = [
        {
            "id": "fastapi",
            "name": "FastAPI Gateway",
            "status": "Healthy",
            "latencyMs": 1,
            "version": "FastAPI / Uvicorn",
            "detail": "Session token auth & RBAC middleware active",
        },
        {
            "id": "mongodb",
            "name": "MongoDB Clinical Store",
            "status": "Healthy" if db_ok else "unavailable",
            "latencyMs": db_latency_ms,
            "version": "MongoDB (PyMongo)",
            "detail": (
                f"{patient_count} patients, {screening_count} screenings indexed"
                if db_ok
                else "Database ping failed"
            ),
        },
        _model_service("unet_iqa", "U-Net IQA Gatekeeper", manifest["iqa"]),
        _model_service("effnet_cnn", "EfficientNet-B3 Classifier", manifest["classifier"]),
    ]

    return {
        "timestamp": to_iso_utc(utc_now()),
        "faultSimulated": fault,
        "services": services,
        "resources": read_memory_telemetry(),
    }

