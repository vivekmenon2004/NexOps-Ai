"""Top-level router for API v1."""

from fastapi import APIRouter

from app.api.v1.endpoints import (
    analytics,
    applications,
    assistant,
    auth,
    health,
    incidents,
    knowledge,
    logs,
    services,
    users,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(users.router)
api_router.include_router(applications.router)
api_router.include_router(services.router)
api_router.include_router(incidents.router)
api_router.include_router(logs.router)
api_router.include_router(analytics.router)
api_router.include_router(knowledge.router)
api_router.include_router(assistant.router)
