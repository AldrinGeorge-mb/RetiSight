"""RetiSight Authentication Backend FastAPI application."""

from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pymongo.errors import PyMongoError

from app.config import get_settings
from app.db import close_client, ensure_indexes, get_db
from app.errors import register_exception_handlers
from app.routers import admin_system, admin_users, auth, health, patients, screenings

logger = logging.getLogger("retisight.auth")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize required MongoDB indexes on startup and close client on shutdown."""
    settings = get_settings()
    _app.state.settings = settings
    db = get_db()
    try:
        ensure_indexes(db)
    except PyMongoError as exc:
        logger.warning("MongoDB unreachable during startup index initialization: %s", exc)
    try:
        yield
    finally:
        close_client()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="RetiSight Authentication Service",
        version="1.0.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    register_exception_handlers(app)

    app.include_router(health.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(patients.router, prefix="/api")
    app.include_router(screenings.router, prefix="/api")
    app.include_router(admin_users.router, prefix="/api")
    app.include_router(admin_system.router, prefix="/api")

    return app


app = create_app()

