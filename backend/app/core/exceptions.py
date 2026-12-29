"""Centralised exception handlers ensuring safe, consistent error responses."""

import logging
from typing import Any

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.config import get_settings

logger = logging.getLogger("nexops.exceptions")

SENSITIVE_INPUT_FIELDS = frozenset({"password", "confirm_password", "current_password", "token"})


def _sanitize_validation_errors(errors: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Strip sensitive input values and serialize exception context safely."""
    sanitized: list[dict[str, Any]] = []
    for err in errors:
        entry: dict[str, Any] = {
            "type": err.get("type"),
            "loc": err.get("loc"),
            "msg": err.get("msg"),
        }
        loc = err.get("loc") or ()
        is_sensitive = any(
            isinstance(part, str) and part.lower() in SENSITIVE_INPUT_FIELDS for part in loc
        )
        if "input" in err and not is_sensitive:
            entry["input"] = err["input"]
        sanitized.append(entry)
    return sanitized


def _cors_headers(request: Request) -> dict[str, str]:
    """Build CORS headers for responses produced outside CORSMiddleware."""
    origin = request.headers.get("origin")
    if origin is None or origin not in get_settings().cors_origin_list:
        return {}
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Credentials": "true",
        "Vary": "Origin",
    }


def register_exception_handlers(app: FastAPI) -> None:
    """Register global exception handlers on the FastAPI application."""

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        logger.warning(
            "HTTP exception on %s %s: status=%s detail=%s",
            request.method,
            request.url.path,
            exc.status_code,
            exc.detail,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        logger.warning(
            "Validation error on %s %s: %d error(s)",
            request.method,
            request.url.path,
            len(exc.errors()),
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={
                "detail": "Request validation failed.",
                "errors": _sanitize_validation_errors(list(exc.errors())),
            },
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(
            "Unhandled exception on %s %s",
            request.method,
            request.url.path,
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal server error occurred."},
            # This handler runs outside CORSMiddleware; without these headers browsers
            # report the failure as an unreachable server.
            headers=_cors_headers(request),
        )
