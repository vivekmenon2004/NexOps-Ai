"""Incident management, lifecycle, comments, audit history, and log upload endpoints."""

from datetime import datetime
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user, require_admin
from app.api.v1.serializers import (
    raise_http_from_domain_error,
    to_comment_response,
    to_history_response,
    to_incident_response,
    to_log_response,
)
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.incident import IncidentSeverity, IncidentStatus
from app.models.user import User
from app.schemas.common import ErrorResponse
from app.schemas.incident import (
    IncidentAssignRequest,
    IncidentCommentCreateRequest,
    IncidentCommentResponse,
    IncidentCreateRequest,
    IncidentHistoryResponse,
    IncidentListResponse,
    IncidentLogResponse,
    IncidentResolveRequest,
    IncidentResponse,
    IncidentStatusUpdateRequest,
    IncidentUpdateRequest,
)
from app.services import incident as incident_service
from app.services import incident_log as incident_log_service
from app.services.exceptions import ServiceDomainError

router = APIRouter(prefix="/incidents", tags=["Incidents"])


@router.post(
    "",
    response_model=IncidentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new incident",
    description="Creates an Open incident under an accessible active application with a unique NEX-INC number.",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def create_incident_endpoint(
    payload: IncidentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Create a new Open incident."""
    try:
        incident = incident_service.create_incident(
            db,
            payload=payload,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.get(
    "",
    response_model=IncidentListResponse,
    status_code=status.HTTP_200_OK,
    summary="List authorized incidents with filtering, sorting, and pagination",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
    },
)
def list_incidents_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=120, description="Search by incident number or title."),
    application_id: uuid.UUID | None = Query(default=None),
    service_id: uuid.UUID | None = Query(default=None),
    incident_status: IncidentStatus | None = Query(default=None, alias="status"),
    severity: IncidentSeverity | None = Query(default=None),
    category: str | None = Query(default=None, max_length=80),
    assigned_to: uuid.UUID | None = Query(default=None),
    created_from: datetime | None = Query(default=None),
    created_to: datetime | None = Query(default=None),
    sort_by: Literal[
        "created_at",
        "updated_at",
        "severity",
        "status",
        "incident_number",
    ] = Query(default="created_at"),
    sort_order: Literal["asc", "desc"] = Query(default="desc"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentListResponse:
    """List incidents visible to the authenticated user."""
    items, total, total_pages = incident_service.list_incidents(
        db,
        current_user=current_user,
        page=page,
        page_size=page_size,
        search=search,
        application_id=application_id,
        service_id=service_id,
        status=incident_status,
        severity=severity,
        category=category,
        assigned_to=assigned_to,
        created_from=created_from,
        created_to=created_to,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return IncidentListResponse(
        items=[to_incident_response(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/{incident_id}",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Get incident details",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def get_incident_endpoint(
    incident_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Get incident details after checking application-level authorization."""
    try:
        incident = incident_service.get_incident_details(
            db,
            incident_id=incident_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.patch(
    "/{incident_id}",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Update permitted incident fields",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def update_incident_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Update editable fields on a non-closed incident."""
    try:
        incident = incident_service.update_incident(
            db,
            incident_id=incident_id,
            payload=payload,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.patch(
    "/{incident_id}/assign",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Assign an incident to an active Developer (Administrator only)",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def assign_incident_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentAssignRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Assign an incident to an active Developer assigned to the same application."""
    try:
        incident = incident_service.assign_incident(
            db,
            incident_id=incident_id,
            assigned_to=payload.assigned_to,
            current_user=admin_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.patch(
    "/{incident_id}/status",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Change incident status along the strict lifecycle",
    description="Enforces Open -> Investigating -> Resolved -> Closed transitions.",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def change_incident_status_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Advance an incident's lifecycle status."""
    try:
        incident = incident_service.transition_incident_status(
            db,
            incident_id=incident_id,
            target_status=payload.status,
            current_user=current_user,
            root_cause=payload.root_cause,
            resolution_description=payload.resolution_description,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.post(
    "/{incident_id}/resolve",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Resolve an investigating incident with root cause and resolution description",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def resolve_incident_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentResolveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Resolve an Investigating incident with required root cause and resolution summary."""
    try:
        incident = incident_service.transition_incident_status(
            db,
            incident_id=incident_id,
            target_status=IncidentStatus.RESOLVED,
            current_user=current_user,
            root_cause=payload.root_cause,
            resolution_description=payload.resolution_description,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.post(
    "/{incident_id}/close",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Close a resolved incident",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def close_incident_endpoint(
    incident_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    """Close a Resolved incident."""
    try:
        incident = incident_service.transition_incident_status(
            db,
            incident_id=incident_id,
            target_status=IncidentStatus.CLOSED,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_incident_response(incident)


@router.post(
    "/{incident_id}/comments",
    response_model=IncidentCommentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a comment to an incident",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
    },
)
def add_comment_endpoint(
    incident_id: uuid.UUID,
    payload: IncidentCommentCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentCommentResponse:
    """Add a comment to a non-closed incident (Administrator and Developer only)."""
    try:
        comment = incident_service.add_incident_comment(
            db,
            incident_id=incident_id,
            comment_text=payload.comment,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_comment_response(comment)


@router.get(
    "/{incident_id}/comments",
    response_model=list[IncidentCommentResponse],
    status_code=status.HTTP_200_OK,
    summary="List incident comments",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def list_comments_endpoint(
    incident_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[IncidentCommentResponse]:
    """List comments for an authorized incident."""
    try:
        comments = incident_service.list_incident_comments(
            db,
            incident_id=incident_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return [to_comment_response(item) for item in comments]


@router.get(
    "/{incident_id}/history",
    response_model=list[IncidentHistoryResponse],
    status_code=status.HTTP_200_OK,
    summary="List immutable incident audit history",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def list_history_endpoint(
    incident_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[IncidentHistoryResponse]:
    """Retrieve immutable audit history entries for an authorized incident."""
    try:
        history = incident_service.list_incident_history(
            db,
            incident_id=incident_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return [to_history_response(item) for item in history]


@router.post(
    "/{incident_id}/logs",
    response_model=IncidentLogResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a .log or .txt log file to an incident (max 5 MB)",
    responses={
        status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
        status.HTTP_413_REQUEST_ENTITY_TOO_LARGE: {"model": ErrorResponse},
    },
)
async def upload_incident_log_endpoint(
    incident_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> IncidentLogResponse:
    """Validate and securely store an incident log attachment (.log or .txt, max 5 MB)."""
    try:
        log_record = await incident_log_service.upload_incident_log(
            db,
            incident_id=incident_id,
            upload_file=file,
            current_user=current_user,
            settings=settings,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return to_log_response(log_record)


@router.get(
    "/{incident_id}/logs",
    response_model=list[IncidentLogResponse],
    status_code=status.HTTP_200_OK,
    summary="List uploaded log attachments for an incident",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def list_incident_logs_endpoint(
    incident_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[IncidentLogResponse]:
    """List uploaded log metadata for an authorized incident."""
    try:
        logs = incident_log_service.list_incident_logs(
            db,
            incident_id=incident_id,
            current_user=current_user,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return [to_log_response(item) for item in logs]
