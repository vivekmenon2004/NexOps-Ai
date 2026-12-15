"""Authenticated incident log download endpoint."""

import uuid

from fastapi import APIRouter, Depends, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user
from app.api.v1.serializers import raise_http_from_domain_error
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.common import ErrorResponse
from app.services import incident_log as incident_log_service
from app.services.exceptions import ServiceDomainError

router = APIRouter(prefix="/logs", tags=["Incident Logs"])


@router.get(
    "/{log_id}/download",
    status_code=status.HTTP_200_OK,
    summary="Download an incident log file",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def download_incident_log_endpoint(
    log_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    """Stream an authorized incident log attachment safely as plain text."""
    try:
        log_record, file_path = incident_log_service.get_incident_log_for_download(
            db,
            log_id=log_id,
            current_user=current_user,
            settings=settings,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)

    return FileResponse(
        path=file_path,
        media_type="text/plain; charset=utf-8",
        filename=log_record.original_filename,
        headers={
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )
