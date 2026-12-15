"""Service management business logic under parent applications."""

import logging
import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.application import ApplicationService
from app.models.user import User
from app.schemas.service import ServiceCreateRequest, ServiceUpdateRequest
from app.services.authorization import get_authorized_application, get_authorized_service
from app.services.exceptions import ConflictStateError

logger = logging.getLogger("nexops.services")


def _find_duplicate_service(
    db: Session,
    *,
    application_id: uuid.UUID,
    name: str,
    exclude_id: uuid.UUID | None = None,
) -> ApplicationService | None:
    """Check case-insensitive service name uniqueness within an application."""
    stmt = select(ApplicationService).where(
        ApplicationService.application_id == application_id,
        func.lower(ApplicationService.name) == name.lower(),
    )
    if exclude_id is not None:
        stmt = stmt.where(ApplicationService.id != exclude_id)
    return db.scalar(stmt.limit(1))


def create_service(
    db: Session,
    *,
    application_id: uuid.UUID,
    payload: ServiceCreateRequest,
    current_user: User,
) -> ApplicationService:
    """Create a service under an authorized active application."""
    application = get_authorized_application(
        db,
        current_user=current_user,
        application_id=application_id,
        require_write=True,
        require_active=True,
    )

    if _find_duplicate_service(db, application_id=application.id, name=payload.name):
        raise ConflictStateError(
            f"A service named '{payload.name}' already exists for this application."
        )

    service = ApplicationService(
        application_id=application.id,
        name=payload.name,
        description=payload.description,
        service_type=payload.service_type,
        endpoint_url=payload.endpoint_url,
        health_status=payload.health_status,
        is_active=True,
        created_by=current_user.id,
    )
    db.add(service)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError(
            f"A service named '{payload.name}' already exists for this application."
        ) from exc

    db.refresh(service)
    logger.info(
        "Created service id=%s application_id=%s by user_id=%s",
        service.id,
        application.id,
        current_user.id,
    )
    return service


def list_application_services(
    db: Session,
    *,
    application_id: uuid.UUID,
    current_user: User,
    include_inactive: bool = False,
) -> list[ApplicationService]:
    """List services registered under an application after enforcing parent access."""
    get_authorized_application(
        db,
        current_user=current_user,
        application_id=application_id,
        require_write=False,
    )
    stmt = select(ApplicationService).where(
        ApplicationService.application_id == application_id
    )
    if not include_inactive:
        stmt = stmt.where(ApplicationService.is_active.is_(True))

    return list(
        db.scalars(
            stmt.order_by(ApplicationService.created_at.desc(), ApplicationService.id.asc())
        ).all()
    )


def get_service(
    db: Session,
    *,
    service_id: uuid.UUID,
    current_user: User,
) -> ApplicationService:
    """Retrieve a single service after verifying parent application access."""
    return get_authorized_service(
        db,
        current_user=current_user,
        service_id=service_id,
        require_write=False,
    )


def update_service(
    db: Session,
    *,
    service_id: uuid.UUID,
    payload: ServiceUpdateRequest,
    current_user: User,
) -> ApplicationService:
    """Update a service after verifying parent application write access."""
    service = get_authorized_service(
        db,
        current_user=current_user,
        service_id=service_id,
        require_write=True,
        require_active_parent=True,
    )
    if not service.is_active:
        raise ConflictStateError("Inactive services cannot be updated.")

    if payload.name is not None and payload.name != service.name:
        if _find_duplicate_service(
            db,
            application_id=service.application_id,
            name=payload.name,
            exclude_id=service.id,
        ):
            raise ConflictStateError(
                f"A service named '{payload.name}' already exists for this application."
            )
        service.name = payload.name

    if payload.description is not None:
        service.description = payload.description
    if payload.service_type is not None:
        service.service_type = payload.service_type
    if "endpoint_url" in payload.model_fields_set:
        service.endpoint_url = payload.endpoint_url
    if payload.health_status is not None:
        service.health_status = payload.health_status

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError(
            "A service with this name already exists for this application."
        ) from exc

    db.refresh(service)
    logger.info("Updated service id=%s by user_id=%s", service.id, current_user.id)
    return service


def deactivate_service(
    db: Session,
    *,
    service_id: uuid.UUID,
    current_user: User,
) -> ApplicationService:
    """Soft-deactivate a service under an authorized application."""
    service = get_authorized_service(
        db,
        current_user=current_user,
        service_id=service_id,
        require_write=True,
        require_active_parent=False,
    )
    if service.is_active:
        service.is_active = False
        db.commit()
        db.refresh(service)
        logger.info("Deactivated service id=%s by user_id=%s", service.id, current_user.id)
    return service
