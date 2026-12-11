"""Application configuration loaded strictly from environment variables."""

from dataclasses import dataclass
import os
from pathlib import Path


def load_dotenv_into_environ(env_path: Path | None = None) -> None:
    """Populate os.environ from a local .env file without overriding existing vars."""
    target = env_path or Path(__file__).resolve().parent.parent / ".env"
    if not target.is_file():
        return
    for raw_line in target.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key:
            os.environ.setdefault(key, value)


def _require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Required environment variable '{name}' is not set.")
    return value


def _parse_bool(raw: str | None, default: bool = False) -> bool:
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _parse_origins(raw: str | None) -> list[str]:
    if not raw or not raw.strip():
        return ["http://localhost:5173"]
    return [origin.strip().rstrip("/") for origin in raw.split(",") if origin.strip()]


@dataclass(frozen=True)
class Settings:
    mongo_uri: str
    db_name: str
    session_idle_minutes: int
    demo_mode: bool
    cors_origins: list[str]
    model_manifest_path: str | None = None


def get_settings() -> Settings:
    """Load and validate runtime settings from os.environ."""
    load_dotenv_into_environ()
    mongo_uri = _require_env("MONGO_URI")
    db_name = _require_env("DB_NAME")

    idle_raw = os.environ.get("SESSION_IDLE_MINUTES", "15").strip()
    try:
        session_idle_minutes = int(idle_raw)
    except ValueError as exc:
        raise RuntimeError("SESSION_IDLE_MINUTES must be an integer.") from exc
    if session_idle_minutes < 1:
        raise RuntimeError("SESSION_IDLE_MINUTES must be at least 1.")

    demo_mode = _parse_bool(os.environ.get("DEMO_MODE"), default=False)
    cors_origins = _parse_origins(os.environ.get("CORS_ORIGINS"))
    manifest_raw = os.environ.get("MODEL_MANIFEST_PATH", "").strip()
    model_manifest_path = manifest_raw or None

    return Settings(
        mongo_uri=mongo_uri,
        db_name=db_name,
        session_idle_minutes=session_idle_minutes,
        demo_mode=demo_mode,
        cors_origins=cors_origins,
        model_manifest_path=model_manifest_path,
    )

