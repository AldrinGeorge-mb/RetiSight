"""API and database health check route."""

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pymongo.database import Database
from pymongo.errors import PyMongoError

from app.db import get_db

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check(db: Database = Depends(get_db)) -> JSONResponse:
    """Verify API readiness and MongoDB connectivity."""
    try:
        db.command("ping")
        return JSONResponse(status_code=200, content={"api": "ok", "database": "ok"})
    except PyMongoError:
        return JSONResponse(status_code=503, content={"api": "ok", "database": "down"})

