"""Incident lifecycle, assignment, comment, filtering, and audit history services."""

from datetime import datetime, timezone
import logging
import math
from typing import Literal
import uuid

from sqlalchemy import case, func, or_, select, text
from sqlalchemy.orm import Session, joinedload

from app.models.application import ApplicationService, ApplicationUser
from app.models.incident import (
    Incident,
    IncidentComment,
    IncidentHistory,
    IncidentSeverity,
    IncidentStatus,
)
from app.models.user import User, UserRole
from app.schemas.incident import IncidentCreateRequest, IncidentUpdateRequest
from app.services.authorization import (
    get_authorized_application,
    get_authorized_incident,
    is_user_assigned_to_application,
)
from app.services.exceptions import (
    AccessDeniedError,
    BadRequestError,
    ConflictStateError,
    ResourceNotFoundError,
)

logger = logging.getLogger("nexops.incidents")

ALLOWED_STATUS_TRANSITIONS: dict[IncidentStatus, frozenset[IncidentStatus]] = {
    IncidentStatus.OPEN: frozenset({IncidentStatus.INVESTIGATING}),
    IncidentStatus.INVESTIGATING: frozenset({IncidentStatus.RESOLVED}),
    IncidentStatus.RESOLVED: frozenset({IncidentStatus.CLOSED}),
    IncidentStatus.CLOSED: frozenset(),
}


def generate_incident_number(db: Session) -> str:
    """Generate a unique human-readable incident number (e.g., NEX-INC-000001)."""
    bind = db.get_bind()
    if bind is not None and bind.dialect.name == "postgresql":
        seq_val = int(db.execute(text("SELECT nextval('incident_number_seq')")).scalar_one())
        return f"NEX-INC-{seq_val:06d}"

    # Fallback for isolated SQLite test runs where PostgreSQL sequences are unavailable.
    latest = db.scalar(
        select(Incident.incident_number)
        .order_by(Incident.incident_number.desc())
        .limit(1)
    )
    next_seq = 1
    if latest and latest.startswith("NEX-INC-"):
        suffix = latest.removeprefix("NEX-INC-")
        if suffix.isdigit():
            next_seq = int(suffix) + 1
    return f"NEX-INC-{next_seq:06d}"


def record_incident_history(
    db: Session,
    *,
    incident_id: uuid.UUID,
    user_id: uuid.UUID,
    action: str,
    previous_value: str | None = None,
    new_value: str | None = None,
) -> IncidentHistory:
    """Append an immutable IncidentHistory record within the active transaction."""
    entry = IncidentHistory(
        incident_id=incident_id,
        user_id=user_id,
        action=action,
        previous_value=previous_value,
        new_value=new_value,
    )
    db.add(entry)
    return entry


def _validate_incident_service(
    db: Session,
    *,
    service_id: uuid.UUID,
    application_id: uuid.UUID,
) -> ApplicationService:
    """Verify the referenced service exists, is active, and belongs to the application."""
    service = db.get(ApplicationService, service_id)
    if service is None:
        raise BadRequestError("Referenced service does not exist.")
    if service.application_id != application_id:
        raise BadRequestError("Selected service does not belong to the specified application.")
    if not service.is_active:
        raise ConflictStateError("Cannot associate an incident with an inactive service.")
    return service


def _load_incident_with_relations(db: Session, incident_id: uuid.UUID) -> Incident:
    """Reload an Incident with eager-loaded relationships for API serialization."""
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
    assert incident is not None
    return incident


def create_incident(
    db: Session,
    *,
    payload: IncidentCreateRequest,
    current_user: User,
) -> Incident:
    """Create a new Open incident and record its creation in IncidentHistory."""
    application = get_authorized_application(
        db,
        current_user=current_user,
        application_id=payload.application_id,
        require_write=True,
        require_active=True,
    )

    if payload.service_id is not None:
        _validate_incident_service(
            db,
            service_id=payload.service_id,
            application_id=application.id,
        )

    incident_number = generate_incident_number(db)
    incident = Incident(
        incident_number=incident_number,
        title=payload.title,
        description=payload.description,
        application_id=application.id,
        service_id=payload.service_id,
        category=payload.category,
        severity=payload.severity,
        status=IncidentStatus.OPEN,
        created_by=current_user.id,
    )
    db.add(incident)
    db.flush()

    record_incident_history(
        db,
        incident_id=incident.id,
        user_id=current_user.id,
        action="created",
        previous_value=None,
        new_value=(
            f"status={IncidentStatus.OPEN.value}, "
            f"severity={payload.severity.value}, "
            f"category={payload.category}"
        ),
    )
    db.commit()
    logger.info(
        "Created incident id=%s number=%s application_id=%s by user_id=%s",
        incident.id,
        incident.incident_number,
        application.id,
        current_user.id,
    )
    return _load_incident_with_relations(db, incident.id)


def list_incidents(
    db: Session,
    *,
    current_user: User,
    page: int = 1,
    page_size: int = 20,
    search: str | None = None,
    application_id: uuid.UUID | None = None,
    service_id: uuid.UUID | None = None,
    status: IncidentStatus | None = None,
    severity: IncidentSeverity | None = None,
    category: str | None = None,
    assigned_to: uuid.UUID | None = None,
    created_from: datetime | None = None,
    created_to: datetime | None = None,
    sort_by: Literal[
        "created_at",
        "updated_at",
        "severity",
        "status",
        "incident_number",
    ] = "created_at",
    sort_order: Literal["asc", "desc"] = "desc",
) -> tuple[list[Incident], int, int]:
    """List authorized incidents with backend filtering, sorting, and pagination."""
    filters = []
    if current_user.role != UserRole.ADMINISTRATOR:
        assigned_app_ids = select(ApplicationUser.application_id).where(
            ApplicationUser.user_id == current_user.id
        )
        filters.append(Incident.application_id.in_(assigned_app_ids))

    if search:
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Incident.incident_number.ilike(pattern),
                Incident.title.ilike(pattern),
            )
        )
    if application_id is not None:
        filters.append(Incident.application_id == application_id)
    if service_id is not None:
        filters.append(Incident.service_id == service_id)
    if status is not None:
        filters.append(Incident.status == status)
    if severity is not None:
        filters.append(Incident.severity == severity)
    if category:
        filters.append(Incident.category.ilike(f"%{category.strip()}%"))
    if assigned_to is not None:
        filters.append(Incident.assigned_to == assigned_to)
    if created_from is not None:
        filters.append(Incident.created_at >= created_from)
    if created_to is not None:
        filters.append(Incident.created_at <= created_to)

    count_stmt = select(func.count(Incident.id))
    query_stmt = select(Incident).options(
        joinedload(Incident.application),
        joinedload(Incident.service),
        joinedload(Incident.assignee),
        joinedload(Incident.creator),
        joinedload(Incident.resolver),
    )
    if filters:
        count_stmt = count_stmt.where(*filters)
        query_stmt = query_stmt.where(*filters)

    total = int(db.scalar(count_stmt) or 0)
    total_pages = math.ceil(total / page_size) if total > 0 else 0

    severity_rank = case(
        (Incident.severity == IncidentSeverity.CRITICAL, 4),
        (Incident.severity == IncidentSeverity.HIGH, 3),
        (Incident.severity == IncidentSeverity.MEDIUM, 2),
        else_=1,
    )
    sort_columns = {
        "created_at": Incident.created_at,
        "updated_at": Incident.updated_at,
        "severity": severity_rank,
        "status": Incident.status,
        "incident_number": Incident.incident_number,
    }
    sort_expr = sort_columns[sort_by]
    order_clause = sort_expr.asc() if sort_order == "asc" else sort_expr.desc()

    items = list(
        db.scalars(
            query_stmt.order_by(order_clause, Incident.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return items, total, total_pages


def get_incident_details(
    db: Session,
    *,
    incident_id: uuid.UUID,
    current_user: User,
) -> Incident:
    """Retrieve a single incident after enforcing object-level access."""
    return get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=False,
    )


def update_incident(
    db: Session,
    *,
    incident_id: uuid.UUID,
    payload: IncidentUpdateRequest,
    current_user: User,
) -> Incident:
    """Update permitted fields of a non-closed incident and audit changes."""
    incident = get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=True,
    )

    if payload.title is not None and payload.title != incident.title:
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="title_updated",
            previous_value=incident.title,
            new_value=payload.title,
        )
        incident.title = payload.title

    if payload.description is not None and payload.description != incident.description:
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="description_updated",
            previous_value=None,
            new_value="Incident description updated.",
        )
        incident.description = payload.description

    if payload.category is not None and payload.category != incident.category:
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="category_updated",
            previous_value=incident.category,
            new_value=payload.category,
        )
        incident.category = payload.category

    if payload.severity is not None and payload.severity != incident.severity:
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="severity_changed",
            previous_value=incident.severity.value,
            new_value=payload.severity.value,
        )
        incident.severity = payload.severity

    if "service_id" in payload.model_fields_set and payload.service_id != incident.service_id:
        prev_service = incident.service.name if incident.service else "None"
        if payload.service_id is not None:
            new_svc = _validate_incident_service(
                db,
                service_id=payload.service_id,
                application_id=incident.application_id,
            )
            next_service_name = new_svc.name
        else:
            next_service_name = "None"
        incident.service_id = payload.service_id
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="service_updated",
            previous_value=prev_service,
            new_value=next_service_name,
        )

    db.commit()
    logger.info("Updated incident id=%s by user_id=%s", incident.id, current_user.id)
    return _load_incident_with_relations(db, incident.id)


def assign_incident(
    db: Session,
    *,
    incident_id: uuid.UUID,
    assigned_to: uuid.UUID | None,
    current_user: User,
) -> Incident:
    """Assign an incident to an active Developer assigned to the same application."""
    if current_user.role != UserRole.ADMINISTRATOR:
        raise AccessDeniedError("Only Administrators can assign incidents.")

    incident = get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=True,
    )

    previous_assignee = (
        f"{incident.assignee.full_name} ({incident.assignee.email})"
        if incident.assignee
        else "Unassigned"
    )

    if assigned_to is None:
        if incident.assigned_to is not None:
            incident.assigned_to = None
            record_incident_history(
                db,
                incident_id=incident.id,
                user_id=current_user.id,
                action="unassigned",
                previous_value=previous_assignee,
                new_value="Unassigned",
            )
            db.commit()
        return _load_incident_with_relations(db, incident.id)

    target_developer = db.get(User, assigned_to)
    if target_developer is None:
        raise ResourceNotFoundError("Target developer account not found.")
    if not target_developer.is_active:
        raise BadRequestError("Cannot assign an incident to an inactive user.")
    if target_developer.role != UserRole.DEVELOPER:
        raise BadRequestError("Incidents can only be assigned to active Developers.")

    if not is_user_assigned_to_application(
        db,
        user_id=target_developer.id,
        application_id=incident.application_id,
    ):
        raise BadRequestError(
            "Target developer is not assigned to this incident's application."
        )

    if incident.assigned_to == target_developer.id:
        return incident

    incident.assigned_to = target_developer.id
    new_assignee = f"{target_developer.full_name} ({target_developer.email})"
    record_incident_history(
        db,
        incident_id=incident.id,
        user_id=current_user.id,
        action="assigned",
        previous_value=previous_assignee,
        new_value=new_assignee,
    )
    db.commit()
    logger.info(
        "Assigned incident id=%s to developer_id=%s by admin_id=%s",
        incident.id,
        target_developer.id,
        current_user.id,
    )
    return _load_incident_with_relations(db, incident.id)


def transition_incident_status(
    db: Session,
    *,
    incident_id: uuid.UUID,
    target_status: IncidentStatus,
    current_user: User,
    root_cause: str | None = None,
    resolution_description: str | None = None,
) -> Incident:
    """Enforce the strict Open -> Investigating -> Resolved -> Closed lifecycle."""
    incident = get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=True,
    )

    current_status = incident.status
    allowed_next = ALLOWED_STATUS_TRANSITIONS.get(current_status, frozenset())
    if target_status not in allowed_next:
        raise ConflictStateError(
            f"Invalid incident status transition from {current_status.value} to {target_status.value}."
        )

    now = datetime.now(timezone.utc)

    if target_status == IncidentStatus.RESOLVED:
        cleaned_root_cause = (root_cause or "").strip()
        cleaned_resolution = (resolution_description or "").strip()
        if not cleaned_root_cause or not cleaned_resolution:
            raise BadRequestError(
                "Resolving an incident requires both root_cause and resolution_description."
            )
        incident.root_cause = cleaned_root_cause
        incident.resolution_description = cleaned_resolution
        incident.resolved_by = current_user.id
        incident.resolved_at = now
        incident.status = IncidentStatus.RESOLVED
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="resolved",
            previous_value=current_status.value,
            new_value=f"Resolved (root cause: {cleaned_root_cause[:160]})",
        )
    elif target_status == IncidentStatus.CLOSED:
        incident.status = IncidentStatus.CLOSED
        incident.closed_at = now
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="closed",
            previous_value=current_status.value,
            new_value=IncidentStatus.CLOSED.value,
        )
    else:
        incident.status = target_status
        record_incident_history(
            db,
            incident_id=incident.id,
            user_id=current_user.id,
            action="status_changed",
            previous_value=current_status.value,
            new_value=target_status.value,
        )

    db.commit()
    logger.info(
        "Transitioned incident id=%s from=%s to=%s by user_id=%s",
        incident.id,
        current_status.value,
        target_status.value,
        current_user.id,
    )
    return _load_incident_with_relations(db, incident.id)


def add_incident_comment(
    db: Session,
    *,
    incident_id: uuid.UUID,
    comment_text: str,
    current_user: User,
) -> IncidentComment:
    """Add a comment to a non-closed accessible incident (Admin or Developer only)."""
    incident = get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=True,
    )

    comment = IncidentComment(
        incident_id=incident.id,
        user_id=current_user.id,
        comment=comment_text,
    )
    db.add(comment)
    record_incident_history(
        db,
        incident_id=incident.id,
        user_id=current_user.id,
        action="comment_added",
        previous_value=None,
        new_value=comment_text[:160],
    )
    db.commit()

    loaded = db.scalar(
        select(IncidentComment)
        .options(joinedload(IncidentComment.author))
        .where(IncidentComment.id == comment.id)
    )
    assert loaded is not None
    return loaded


def list_incident_comments(
    db: Session,
    *,
    incident_id: uuid.UUID,
    current_user: User,
) -> list[IncidentComment]:
    """List comments on an accessible incident chronologically."""
    get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=False,
    )
    return list(
        db.scalars(
            select(IncidentComment)
            .options(joinedload(IncidentComment.author))
            .where(IncidentComment.incident_id == incident_id)
            .order_by(IncidentComment.created_at.asc(), IncidentComment.id.asc())
        ).all()
    )


def list_incident_history(
    db: Session,
    *,
    incident_id: uuid.UUID,
    current_user: User,
) -> list[IncidentHistory]:
    """List immutable audit history entries for an accessible incident."""
    get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=False,
    )
    return list(
        db.scalars(
            select(IncidentHistory)
            .options(joinedload(IncidentHistory.actor))
            .where(IncidentHistory.incident_id == incident_id)
            .order_by(IncidentHistory.timestamp.asc(), IncidentHistory.id.asc())
        ).all()
    )
