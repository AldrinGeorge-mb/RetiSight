"""Application error type and global FastAPI exception handlers (SRS 3.4 format)."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppError(Exception):
    """Structured API error carrying HTTP status, SRS error_code, and message."""

    def __init__(
        self,
        status_code: int,
        error_code: str,
        message: str,
        field_errors: dict[str, str] | None = None,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        self.field_errors = field_errors
        self.extra = extra


def _build_error_body(
    error_code: str,
    message: str,
    field_errors: dict[str, str] | None = None,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    body: dict[str, Any] = {
        "error_code": error_code,
        "message": message,
    }
    if field_errors:
        body["field_errors"] = field_errors
    if extra:
        body.update(extra)
    return body


def register_exception_handlers(app: FastAPI) -> None:
    """Register global handlers ensuring every error uses {error_code, message}."""

    @app.exception_handler(AppError)
    async def handle_app_error(_request: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content=_build_error_body(exc.error_code, exc.message, exc.field_errors, exc.extra),
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        field_errors: dict[str, str] = {}
        messages: list[str] = []
        for err in exc.errors():
            loc = [str(part) for part in err.get("loc", ()) if part not in ("body", "query", "path")]
            field_name = ".".join(loc) if loc else "request"
            msg = str(err.get("msg", "Invalid value.")).removeprefix("Value error, ").strip()
            field_errors[field_name] = msg
            messages.append(f"{field_name}: {msg}" if loc else msg)
        summary = "; ".join(messages) if messages else "Request failed validation."
        return JSONResponse(
            status_code=422,
            content=_build_error_body("VALIDATION_ERROR", summary, field_errors),
        )

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code_map = {
            401: "AUTH_TOKEN_INVALID",
            403: "AUTH_FORBIDDEN",
            409: "EMAIL_EXISTS",
            422: "VALIDATION_ERROR",
        }
        error_code = code_map.get(exc.status_code, f"HTTP_{exc.status_code}")
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        return JSONResponse(
            status_code=exc.status_code,
            content=_build_error_body(error_code, message),
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(_request: Request, _exc: Exception) -> JSONResponse:
        return JSONResponse(
            status_code=500,
            content=_build_error_body("INTERNAL_ERROR", "An unexpected internal server error occurred."),
        )

