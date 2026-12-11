"""Health check endpoints for liveness and readiness probes."""

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.schemas.health import LivenessResponse, ReadinessResponse
from app.services.health import check_database_connectivity

router = APIRouter(prefix="/health", tags=["Health"])


@router.get(
    "/live",
    response_model=LivenessResponse,
    status_code=status.HTTP_200_OK,
    summary="Liveness probe",
)
def liveness_probe(
    settings: Settings = Depends(get_settings),
) -> LivenessResponse:
    """Confirm the API process is running."""
    return LivenessResponse(
        status="ok",
        service="nexops-backend",
        version=settings.app_version,
    )


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    status_code=status.HTTP_200_OK,
    responses={
        status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ReadinessResponse},
    },
    summary="Readiness probe",
)
def readiness_probe(
    response: Response,
    db: Session = Depends(get_db),
) -> ReadinessResponse:
    """Verify the API and its PostgreSQL dependency are ready to serve traffic."""
    is_connected = check_database_connectivity(db)
    if not is_connected:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
        return ReadinessResponse(
            status="not_ready",
            service="nexops-backend",
            database="unavailable",
        )

    return ReadinessResponse(
        status="ready",
        service="nexops-backend",
        database="connected",
    )
