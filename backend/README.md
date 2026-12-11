# RetiSight Track A Platform Backend

FastAPI + PyMongo backend for RetiSight Track A (Authentication, Patients & Consent, Screening History, Specialist Review Queue & Triage Overrides, and Admin Governance).

## Tech Stack (SRS 2.4 & 3.3)
- Python 3.10+
- `fastapi`, `uvicorn`, `pymongo` only (all hashing, validation, tokens, and memory checks use Python stdlib or FastAPI bundled Pydantic/Starlette)
- MongoDB (synchronous PyMongo)

## Environment Setup

Copy `.env.example` to `.env` in `backend/`:

```powershell
cd backend
Copy-Item .env.example .env
```

Environment variables:
- `MONGO_URI`: MongoDB connection string (required, no fallback)
- `DB_NAME`: Database name (required, no fallback)
- `SESSION_IDLE_MINUTES`: Sliding session idle timeout in minutes (default `15`)
- `DEMO_MODE`: `true` in local dev to allow demo quick-login and `seed_demo_screenings.py`; `false` in production
- `CORS_ORIGINS`: Comma-separated allowed frontend dev origins
- `MODEL_MANIFEST_PATH`: Optional path to JSON manifest `{"iqa":{"name","version"},"classifier":{"name","version"}}`
- `SEED_DEFAULT_PASSWORD` / `SEED_*_PASSWORD`: Passwords for `scripts/seed_users.py`

## Install, Seed, Run & Test

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 1. Seed users & create indexes (idempotent)
.\.venv\Scripts\python.exe scripts\seed_users.py

# 2. Seed demo patients & screenings (only when DEMO_MODE=true)
.\.venv\Scripts\python.exe scripts\seed_demo_screenings.py

# 3. Start FastAPI server
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 4. Run end-to-end smoke test (in another terminal)
.\.venv\Scripts\python.exe scripts\smoke_test.py --base-url http://127.0.0.1:8000/api
```

To verify real server-side idle session expiry (`SESSION_IDLE_MINUTES=1`), start uvicorn with `$env:SESSION_IDLE_MINUTES = "1"` and run:

```powershell
.\.venv\Scripts\python.exe scripts\smoke_test.py --base-url http://127.0.0.1:8000/api --expiry-wait-seconds 62
```
