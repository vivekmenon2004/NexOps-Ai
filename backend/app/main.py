"""FastAPI application entry point for NexOps AI."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import configure_logging
from app.core.request_context import REQUEST_ID_HEADER, RequestIdMiddleware
from app.db.session import get_engine, get_session_factory
from app.services.knowledge.processing import KnowledgeWorker

logger = logging.getLogger("nexops.main")


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Validate configuration on startup and clean up resources on shutdown."""
    settings = get_settings()
    logger.info(
        "Starting %s backend (version=%s, environment=%s)",
        settings.app_name,
        settings.app_version,
        settings.environment,
    )
    worker: KnowledgeWorker | None = None
    if settings.knowledge_worker_enabled:
        worker = KnowledgeWorker(get_session_factory(), settings)
        worker.start()
    yield
    if worker is not None:
        worker.stop()
    get_engine().dispose()
    logger.info("Shut down %s backend cleanly.", settings.app_name)


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application."""
    settings = get_settings()
    configure_logging(settings.log_level)

    application = FastAPI(
        title=f"{settings.app_name} API",
        version=settings.app_version,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=[REQUEST_ID_HEADER],
    )
    application.add_middleware(RequestIdMiddleware)

    register_exception_handlers(application)
    application.include_router(api_router, prefix=settings.api_v1_prefix)

    return application


app = create_app()
