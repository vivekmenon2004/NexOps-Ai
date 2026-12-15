"""Reusable object-level authorization checks for applications, services, and incidents."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models.application import Application, ApplicationService, ApplicationUser
from app.models.incident import Incident, IncidentStatus
from app.models.user import User, UserRole
from app.services.exceptions import (
    AccessDeniedError,
    ConflictStateError,
    ResourceNotFoundError,
)


def is_user_assigned_to_application(
    db: Session,
    *,
    user_id: uuid.UUID,
    application_id: uuid.UUID,
) -> bool:
    """Return True if a user is explicitly assigned to the given application."""
    assignment_id = db.scalar(
        select(ApplicationUser.id)
        .where(
            ApplicationUser.application_id == application_id,
            ApplicationUser.user_id == user_id,
        )
        .limit(1)
    )
    return assignment_id is not None


def ensure_application_access(
    db: Session,
    *,
    current_user: User,
    application: Application,
    require_write: bool = False,
    require_active: bool = False,
) -> None:
    """Verify the authenticated user may view or mutate an application."""
    if current_user.role != UserRole.ADMINISTRATOR:
        if not is_user_assigned_to_application(
            db,
            user_id=current_user.id,
            application_id=application.id,
        ):
            raise AccessDeniedError("You do not have access to this application.")

    if require_write and current_user.role == UserRole.VIEWER:
        raise AccessDeniedError(
            "Viewers have read-only access and cannot modify applications or resources."
        )

    if require_active and not application.is_active:
        raise ConflictStateError(
            "This application is inactive and cannot be modified."
        )


def get_authorized_application(
    db: Session,
    *,
    current_user: User,
    application_id: uuid.UUID,
    require_write: bool = False,
    require_active: bool = False,
) -> Application:
    """Load an Application and enforce object-level access permissions."""
    application = db.get(Application, application_id)
    if application is None:
        raise ResourceNotFoundError("Application not found.")

    ensure_application_access(
        db,
        current_user=current_user,
        application=application,
        require_write=require_write,
        require_active=require_active,
    )
    return application


def get_authorized_service(
    db: Session,
    *,
    current_user: User,
    service_id: uuid.UUID,
    require_write: bool = False,
    require_active_parent: bool = False,
) -> ApplicationService:
    """Load an ApplicationService and enforce parent application permissions."""
    service = db.scalar(
        select(ApplicationService)
        .options(joinedload(ApplicationService.application))
        .where(ApplicationService.id == service_id)
    )
    if service is None:
        raise ResourceNotFoundError("Service not found.")

    ensure_application_access(
        db,
        current_user=current_user,
        application=service.application,
        require_write=require_write,
        require_active=require_active_parent,
    )
    return service


def get_authorized_incident(
    db: Session,
    *,
    current_user: User,
    incident_id: uuid.UUID,
    require_write: bool = False,
    allow_closed_write: bool = False,
) -> Incident:
    """Load an Incident and enforce application-level access and workflow mutability."""
    incident = db.scalar(
        select(Incident)
        .options(
            joinedload(Incident.application),
            joinedload(Incident.service),
            joinedload(Incident.assignee),
            joinedload(Incident.creator),
            joinedload(Incident.resolver),
        )
        .where(Incident.id == incident_id)
    )
    if incident is None:
        raise ResourceNotFoundError("Incident not found.")

    ensure_application_access(
        db,
        current_user=current_user,
        application=incident.application,
        require_write=require_write,
        require_active=False,
    )

    if require_write and not allow_closed_write and incident.status == IncidentStatus.CLOSED:
        raise ConflictStateError(
            "Closed incidents cannot be modified through normal workflow operations."
        )

    return incident
