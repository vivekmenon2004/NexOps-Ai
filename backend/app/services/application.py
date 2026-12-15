"""Application and ApplicationUser assignment service functions."""

import logging
import math
import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.application import (
    Application,
    ApplicationEnvironment,
    ApplicationUser,
    HealthStatus,
)
from app.models.user import User, UserRole
from app.schemas.application import ApplicationCreateRequest, ApplicationUpdateRequest
from app.services.authorization import get_authorized_application
from app.services.exceptions import (
    AccessDeniedError,
    BadRequestError,
    ConflictStateError,
    ResourceNotFoundError,
)

logger = logging.getLogger("nexops.applications")


def _find_duplicate_application(
    db: Session,
    *,
    name: str,
    environment: ApplicationEnvironment,
    exclude_id: uuid.UUID | None = None,
) -> Application | None:
    """Find an existing application with matching name (case-insensitive) and environment."""
    stmt = select(Application).where(
        func.lower(Application.name) == name.lower(),
        Application.environment == environment,
    )
    if exclude_id is not None:
        stmt = stmt.where(Application.id != exclude_id)
    return db.scalar(stmt.limit(1))


def create_application(
    db: Session,
    *,
    payload: ApplicationCreateRequest,
    current_user: User,
) -> Application:
    """Create a new Application (Administrator only)."""
    if current_user.role != UserRole.ADMINISTRATOR:
        raise AccessDeniedError("Only Administrators can create applications.")

    if _find_duplicate_application(
        db,
        name=payload.name,
        environment=payload.environment,
    ):
        raise ConflictStateError(
            f"An application named '{payload.name}' already exists in {payload.environment.value}."
        )

    application = Application(
        name=payload.name,
        description=payload.description,
        owner=payload.owner,
        environment=payload.environment,
        repository_url=payload.repository_url,
        health_status=payload.health_status,
        is_active=True,
        created_by=current_user.id,
    )
    db.add(application)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError(
            f"An application named '{payload.name}' already exists in {payload.environment.value}."
        ) from exc

    db.refresh(application)
    logger.info("Created application id=%s name=%r by user_id=%s", application.id, application.name, current_user.id)
    return application


def list_applications(
    db: Session,
    *,
    current_user: User,
    page: int = 1,
    page_size: int = 20,
    search: str | None = None,
    environment: ApplicationEnvironment | None = None,
    health_status: HealthStatus | None = None,
    is_active: bool | None = None,
) -> tuple[list[Application], int, int]:
    """List applications visible to the authenticated user with filters and pagination."""
    filters = []
    if current_user.role != UserRole.ADMINISTRATOR:
        assigned_app_ids = select(ApplicationUser.application_id).where(
            ApplicationUser.user_id == current_user.id
        )
        filters.append(Application.id.in_(assigned_app_ids))

    if search:
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Application.name.ilike(pattern),
                Application.owner.ilike(pattern),
                Application.description.ilike(pattern),
            )
        )
    if environment is not None:
        filters.append(Application.environment == environment)
    if health_status is not None:
        filters.append(Application.health_status == health_status)
    if is_active is not None:
        filters.append(Application.is_active.is_(is_active))

    count_stmt = select(func.count(Application.id))
    query_stmt = select(Application)
    if filters:
        count_stmt = count_stmt.where(*filters)
        query_stmt = query_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    items = list(
        db.scalars(
            query_stmt.order_by(Application.created_at.desc(), Application.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return items, total, total_pages


def update_application(
    db: Session,
    *,
    application_id: uuid.UUID,
    payload: ApplicationUpdateRequest,
    current_user: User,
) -> Application:
    """Update permitted application metadata."""
    application = get_authorized_application(
        db,
        current_user=current_user,
        application_id=application_id,
        require_write=True,
        require_active=True,
    )

    if current_user.role == UserRole.DEVELOPER:
        restricted_changes = (
            (payload.name is not None and payload.name != application.name)
            or (payload.owner is not None and payload.owner != application.owner)
            or (
                payload.environment is not None
                and payload.environment != application.environment
            )
        )
        if restricted_changes:
            raise AccessDeniedError(
                "Only Administrators can modify application name, owner, or environment."
            )

    next_name = payload.name if payload.name is not None else application.name
    next_env = (
        payload.environment
        if payload.environment is not None
        else application.environment
    )
    if next_name != application.name or next_env != application.environment:
        if _find_duplicate_application(
            db,
            name=next_name,
            environment=next_env,
            exclude_id=application.id,
        ):
            raise ConflictStateError(
                f"An application named '{next_name}' already exists in {next_env.value}."
            )

    if payload.name is not None:
        application.name = payload.name
    if payload.description is not None:
        application.description = payload.description
    if payload.owner is not None:
        application.owner = payload.owner
    if payload.environment is not None:
        application.environment = payload.environment
    if "repository_url" in payload.model_fields_set:
        application.repository_url = payload.repository_url
    if payload.health_status is not None:
        application.health_status = payload.health_status

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError(
            f"An application named '{next_name}' already exists in {next_env.value}."
        ) from exc

    db.refresh(application)
    logger.info("Updated application id=%s by user_id=%s", application.id, current_user.id)
    return application


def update_application_health_status(
    db: Session,
    *,
    application_id: uuid.UUID,
    health_status: HealthStatus,
    current_user: User,
) -> Application:
    """Update an application's manual health status."""
    application = get_authorized_application(
        db,
        current_user=current_user,
        application_id=application_id,
        require_write=True,
        require_active=True,
    )
    application.health_status = health_status
    db.commit()
    db.refresh(application)
    logger.info(
        "Updated application health id=%s status=%s by user_id=%s",
        application.id,
        health_status.value,
        current_user.id,
    )
    return application


def deactivate_application(
    db: Session,
    *,
    application_id: uuid.UUID,
    current_user: User,
) -> Application:
    """Soft-deactivate an application (Administrator only)."""
    if current_user.role != UserRole.ADMINISTRATOR:
        raise AccessDeniedError("Only Administrators can deactivate applications.")

    application = db.get(Application, application_id)
    if application is None:
        raise ResourceNotFoundError("Application not found.")

    if application.is_active:
        application.is_active = False
        db.commit()
        db.refresh(application)
        logger.info("Deactivated application id=%s by user_id=%s", application.id, current_user.id)
    return application


def assign_user_to_application(
    db: Session,
    *,
    application_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User,
) -> ApplicationUser:
    """Assign an active Developer or Viewer to an application (Administrator only)."""
    if current_user.role != UserRole.ADMINISTRATOR:
        raise AccessDeniedError("Only Administrators can manage application assignments.")

    application = db.get(Application, application_id)
    if application is None:
        raise ResourceNotFoundError("Application not found.")
    if not application.is_active:
        raise ConflictStateError("Cannot assign users to an inactive application.")

    target_user = db.get(User, user_id)
    if target_user is None:
        raise ResourceNotFoundError("User not found.")
    if not target_user.is_active:
        raise BadRequestError("Inactive users cannot be assigned to applications.")
    if target_user.role not in (UserRole.DEVELOPER, UserRole.VIEWER):
        raise BadRequestError(
            "Only Developers and Viewers can be assigned to applications; Administrators have global access."
        )

    existing = db.scalar(
        select(ApplicationUser.id)
        .where(
            ApplicationUser.application_id == application_id,
            ApplicationUser.user_id == user_id,
        )
        .limit(1)
    )
    if existing is not None:
        raise ConflictStateError("User is already assigned to this application.")

    assignment = ApplicationUser(
        application_id=application_id,
        user_id=user_id,
        assigned_by=current_user.id,
    )
    db.add(assignment)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError("User is already assigned to this application.") from exc

    loaded = db.scalar(
        select(ApplicationUser)
        .options(
            joinedload(ApplicationUser.user),
            joinedload(ApplicationUser.assigner),
        )
        .where(ApplicationUser.id == assignment.id)
    )
    assert loaded is not None
    logger.info(
        "Assigned user_id=%s to application_id=%s by actor_id=%s",
        user_id,
        application_id,
        current_user.id,
    )
    return loaded


def remove_user_from_application(
    db: Session,
    *,
    application_id: uuid.UUID,
    user_id: uuid.UUID,
    current_user: User,
) -> None:
    """Remove a user's assignment from an application (Administrator only)."""
    if current_user.role != UserRole.ADMINISTRATOR:
        raise AccessDeniedError("Only Administrators can manage application assignments.")

    application = db.get(Application, application_id)
    if application is None:
        raise ResourceNotFoundError("Application not found.")

    assignment = db.scalar(
        select(ApplicationUser).where(
            ApplicationUser.application_id == application_id,
            ApplicationUser.user_id == user_id,
        )
    )
    if assignment is None:
        raise ResourceNotFoundError("User assignment not found for this application.")

    db.delete(assignment)
    db.commit()
    logger.info(
        "Removed user_id=%s from application_id=%s by actor_id=%s",
        user_id,
        application_id,
        current_user.id,
    )


def list_application_assignments(
    db: Session,
    *,
    application_id: uuid.UUID,
    current_user: User,
) -> list[ApplicationUser]:
    """List users assigned to an application after checking access permissions."""
    get_authorized_application(
        db,
        current_user=current_user,
        application_id=application_id,
        require_write=False,
    )
    return list(
        db.scalars(
            select(ApplicationUser)
            .options(
                joinedload(ApplicationUser.user),
                joinedload(ApplicationUser.assigner),
            )
            .where(ApplicationUser.application_id == application_id)
            .order_by(ApplicationUser.assigned_at.desc())
        ).all()
    )
