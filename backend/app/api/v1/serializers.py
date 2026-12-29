"""Shared domain-to-HTTP error translation and ORM-to-schema serializers for API v1."""

from typing import NoReturn

from fastapi import HTTPException, status

from app.models.application import ApplicationUser
from app.models.incident import (
    Incident,
    IncidentComment,
    IncidentHistory,
    IncidentLog,
)
from app.models.user import User
from app.schemas.application import ApplicationAssignmentResponse
from app.schemas.incident import (
    IncidentCommentResponse,
    IncidentHistoryResponse,
    IncidentLogResponse,
    IncidentResponse,
    IncidentUserSummary,
)
from app.services.exceptions import (
    AccessDeniedError,
    BadRequestError,
    ConflictStateError,
    PayloadTooLargeError,
    ResourceNotFoundError,
    ServiceDomainError,
    ServiceUnavailableError,
)


def raise_http_from_domain_error(exc: ServiceDomainError) -> NoReturn:
    """Translate service-layer domain exceptions to safe HTTP status codes."""
    if isinstance(exc, ResourceNotFoundError):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    if isinstance(exc, AccessDeniedError):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    if isinstance(exc, ConflictStateError):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    if isinstance(exc, PayloadTooLargeError):
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=str(exc),
        ) from exc
    if isinstance(exc, ServiceUnavailableError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    if isinstance(exc, BadRequestError):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="An unexpected operation error occurred.",
    ) from exc


def to_assignment_response(assignment: ApplicationUser) -> ApplicationAssignmentResponse:
    """Serialize an ApplicationUser ORM instance with user and assigner details."""
    return ApplicationAssignmentResponse(
        id=assignment.id,
        application_id=assignment.application_id,
        user_id=assignment.user_id,
        user_full_name=assignment.user.full_name,
        user_email=assignment.user.email,
        user_role=assignment.user.role,
        user_is_active=assignment.user.is_active,
        assigned_at=assignment.assigned_at,
        assigned_by=assignment.assigned_by,
        assigned_by_name=assignment.assigner.full_name,
    )


def _to_user_summary(user: User) -> IncidentUserSummary:
    return IncidentUserSummary(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
    )


def to_incident_response(incident: Incident) -> IncidentResponse:
    """Serialize an Incident ORM instance with related names and user summaries."""
    return IncidentResponse(
        id=incident.id,
        incident_number=incident.incident_number,
        title=incident.title,
        description=incident.description,
        application_id=incident.application_id,
        application_name=incident.application.name,
        service_id=incident.service_id,
        service_name=incident.service.name if incident.service else None,
        category=incident.category,
        severity=incident.severity,
        status=incident.status,
        assigned_to=incident.assigned_to,
        assignee=_to_user_summary(incident.assignee) if incident.assignee else None,
        created_by=incident.created_by,
        creator=_to_user_summary(incident.creator),
        root_cause=incident.root_cause,
        resolution_description=incident.resolution_description,
        resolved_by=incident.resolved_by,
        resolver=_to_user_summary(incident.resolver) if incident.resolver else None,
        created_at=incident.created_at,
        updated_at=incident.updated_at,
        resolved_at=incident.resolved_at,
        closed_at=incident.closed_at,
    )


def to_comment_response(comment: IncidentComment) -> IncidentCommentResponse:
    """Serialize an IncidentComment ORM instance."""
    return IncidentCommentResponse(
        id=comment.id,
        incident_id=comment.incident_id,
        user_id=comment.user_id,
        author_name=comment.author.full_name,
        author_email=comment.author.email,
        author_role=comment.author.role,
        comment=comment.comment,
        created_at=comment.created_at,
        updated_at=comment.updated_at,
    )


def to_history_response(entry: IncidentHistory) -> IncidentHistoryResponse:
    """Serialize an IncidentHistory ORM instance."""
    return IncidentHistoryResponse(
        id=entry.id,
        incident_id=entry.incident_id,
        user_id=entry.user_id,
        actor_name=entry.actor.full_name,
        actor_email=entry.actor.email,
        actor_role=entry.actor.role,
        action=entry.action,
        previous_value=entry.previous_value,
        new_value=entry.new_value,
        timestamp=entry.timestamp,
    )


def to_log_response(log_record: IncidentLog) -> IncidentLogResponse:
    """Serialize an IncidentLog ORM instance without exposing storage paths."""
    return IncidentLogResponse(
        id=log_record.id,
        incident_id=log_record.incident_id,
        original_filename=log_record.original_filename,
        file_size=log_record.file_size,
        content_type=log_record.content_type,
        uploaded_by=log_record.uploaded_by,
        uploader_name=log_record.uploader.full_name,
        uploader_email=log_record.uploader.email,
        uploaded_at=log_record.uploaded_at,
    )
