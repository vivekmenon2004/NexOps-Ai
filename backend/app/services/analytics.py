"""Read-only operational analytics, always restricted to the caller's authorized applications.

Business rules:
- Calendar days, weeks (Monday start), and months are evaluated in UTC.
- Date filters select incidents by ``created_at``; for the activity feed, by event time.
- "Unresolved" means Open or Investigating; "resolved" means Resolved or Closed.
- Application and service totals count active records only.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
import math
import re
from typing import Any
import uuid

from sqlalchemy import (
    ColumnElement,
    Select,
    String,
    Uuid,
    case,
    cast,
    func,
    literal,
    null,
    select,
    union_all,
)
from sqlalchemy.orm import Session

from app.models.application import (
    Application,
    ApplicationService,
    ApplicationUser,
    HealthStatus,
)
from app.models.incident import (
    Incident,
    IncidentHistory,
    IncidentSeverity,
    IncidentStatus,
)
from app.models.user import User, UserRole
from app.schemas.analytics import (
    ActivityEntity,
    ActivityItem,
    AnalyticsOverviewResponse,
    ApplicationOverviewItem,
    HealthCount,
    IncidentTrendResponse,
    ResolutionMetrics,
    SeverityCount,
    StatusCount,
    TrendBucket,
    TrendGranularity,
    UserMetrics,
    WorkloadMetrics,
)
from app.services.authorization import get_authorized_application
from app.services.exceptions import BadRequestError

UNRESOLVED_STATUSES = (IncidentStatus.OPEN, IncidentStatus.INVESTIGATING)
MAX_TREND_BUCKETS = 366
_MIN_FILTER_DATE = date(2000, 1, 1)
_MAX_FILTER_DATE = date(2100, 12, 31)

# Only these actions expose their recorded values. Comment text, root causes, and similar
# free-form content stay on the incident page.
_ACTIONS_WITH_DETAIL = frozenset(
    {"assigned", "unassigned", "status_changed", "severity_changed", "closed"}
)
_EMAIL_SUFFIX_RE = re.compile(r"\s*\([^()\s]+@[^()\s]+\)$")


@dataclass(frozen=True)
class AnalyticsFilters:
    """Filters shared by every analytics query; all conditions are combined with AND."""

    date_from: date | None = None
    date_to: date | None = None
    application_id: uuid.UUID | None = None
    severity: IncidentSeverity | None = None
    status: IncidentStatus | None = None
    assigned_to_me: bool = False

    @property
    def is_incident_specific(self) -> bool:
        """Whether a filter is set that only incidents can satisfy."""
        return self.severity is not None or self.status is not None or self.assigned_to_me


def _validate_filters(db: Session, *, current_user: User, filters: AnalyticsFilters) -> None:
    """Reject invalid ranges and applications the caller may not view."""
    for value in (filters.date_from, filters.date_to):
        if value is not None and not _MIN_FILTER_DATE <= value <= _MAX_FILTER_DATE:
            raise BadRequestError(
                f"Dates must be between {_MIN_FILTER_DATE} and {_MAX_FILTER_DATE}."
            )
    if filters.date_from and filters.date_to and filters.date_from > filters.date_to:
        raise BadRequestError("date_from must not be later than date_to.")
    if filters.application_id is not None:
        get_authorized_application(
            db,
            current_user=current_user,
            application_id=filters.application_id,
        )


def _application_scope(
    current_user: User,
    filters: AnalyticsFilters,
    column: Any,
) -> list[ColumnElement[bool]]:
    """Restrict an application ID column to authorized (and optionally selected) applications."""
    conditions: list[ColumnElement[bool]] = []
    if current_user.role != UserRole.ADMINISTRATOR:
        conditions.append(
            column.in_(
                select(ApplicationUser.application_id).where(
                    ApplicationUser.user_id == current_user.id
                )
            )
        )
    if filters.application_id is not None:
        conditions.append(column == filters.application_id)
    return conditions


def _date_conditions(filters: AnalyticsFilters, column: Any) -> list[ColumnElement[bool]]:
    """Convert inclusive UTC calendar dates to a half-open timestamp range."""
    conditions: list[ColumnElement[bool]] = []
    if filters.date_from is not None:
        conditions.append(
            column >= datetime.combine(filters.date_from, time.min, tzinfo=timezone.utc)
        )
    if filters.date_to is not None:
        conditions.append(
            column
            < datetime.combine(
                filters.date_to + timedelta(days=1), time.min, tzinfo=timezone.utc
            )
        )
    return conditions


def _incident_attribute_conditions(
    current_user: User, filters: AnalyticsFilters
) -> list[ColumnElement[bool]]:
    conditions: list[ColumnElement[bool]] = []
    if filters.severity is not None:
        conditions.append(Incident.severity == filters.severity)
    if filters.status is not None:
        conditions.append(Incident.status == filters.status)
    if filters.assigned_to_me:
        conditions.append(Incident.assigned_to == current_user.id)
    return conditions


def _incident_conditions(
    current_user: User, filters: AnalyticsFilters
) -> list[ColumnElement[bool]]:
    """Every condition an incident must meet to be counted for this caller."""
    return [
        *_application_scope(current_user, filters, Incident.application_id),
        *_date_conditions(filters, Incident.created_at),
        *_incident_attribute_conditions(current_user, filters),
    ]


def _count_where(condition: ColumnElement[bool]) -> ColumnElement[int]:
    return func.coalesce(func.sum(case((condition, 1), else_=0)), 0)


def _is_postgresql(db: Session) -> bool:
    return db.get_bind().dialect.name == "postgresql"


def _resolution_metrics(
    db: Session,
    *,
    conditions: list[ColumnElement[bool]],
    status_counts: dict[IncidentStatus, int],
) -> ResolutionMetrics:
    if _is_postgresql(db):
        elapsed = func.extract("epoch", Incident.resolved_at - Incident.created_at)
    else:  # SQLite, used by the isolated test suite.
        elapsed = (
            func.julianday(Incident.resolved_at) - func.julianday(Incident.created_at)
        ) * 86400.0

    sample_size, average = db.execute(
        select(func.count(Incident.id), func.avg(elapsed)).where(
            *conditions,
            Incident.status.not_in(UNRESOLVED_STATUSES),
            Incident.resolved_at.is_not(None),
            Incident.resolved_at >= Incident.created_at,
        )
    ).one()
    unresolved = sum(status_counts.get(item, 0) for item in UNRESOLVED_STATUSES)
    return ResolutionMetrics(
        resolved_count=sum(status_counts.values()) - unresolved,
        unresolved_count=unresolved,
        average_resolution_seconds=float(average) if average is not None else None,
        sample_size=sample_size,
    )


def _workload_metrics(
    db: Session, *, current_user: User, conditions: list[ColumnElement[bool]]
) -> WorkloadMetrics:
    row = db.execute(
        select(
            _count_where(Incident.status == IncidentStatus.OPEN),
            _count_where(Incident.status == IncidentStatus.INVESTIGATING),
            _count_where(Incident.severity == IncidentSeverity.CRITICAL),
        ).where(
            *conditions,
            Incident.assigned_to == current_user.id,
            Incident.status.in_(UNRESOLVED_STATUSES),
        )
    ).one()
    return WorkloadMetrics(open=row[0], investigating=row[1], critical=row[2])


def _user_metrics(db: Session) -> UserMetrics:
    row = db.execute(
        select(
            func.count(User.id),
            _count_where(User.is_active.is_(True)),
            _count_where(User.role == UserRole.ADMINISTRATOR),
            _count_where(User.role == UserRole.DEVELOPER),
            _count_where(User.role == UserRole.VIEWER),
        )
    ).one()
    return UserMetrics(
        total=row[0], active=row[1], administrators=row[2], developers=row[3], viewers=row[4]
    )


def get_overview(
    db: Session, *, current_user: User, filters: AnalyticsFilters
) -> AnalyticsOverviewResponse:
    """Aggregate headline metrics for the caller's authorized scope."""
    _validate_filters(db, current_user=current_user, filters=filters)
    app_scope = _application_scope(current_user, filters, Application.id)

    health_counts = dict.fromkeys(HealthStatus, 0)
    inactive_applications = 0
    for health, is_active, count in db.execute(
        select(Application.health_status, Application.is_active, func.count(Application.id))
        .where(*app_scope)
        .group_by(Application.health_status, Application.is_active)
    ):
        if is_active:
            health_counts[health] += count
        else:
            inactive_applications += count

    total_services = db.scalar(
        select(func.count(ApplicationService.id))
        .join(Application, Application.id == ApplicationService.application_id)
        .where(
            *app_scope,
            Application.is_active.is_(True),
            ApplicationService.is_active.is_(True),
        )
    )

    conditions = _incident_conditions(current_user, filters)
    severity_counts = dict.fromkeys(IncidentSeverity, 0)
    status_counts = dict.fromkeys(IncidentStatus, 0)
    critical_unresolved = 0
    for severity, status, count in db.execute(
        select(Incident.severity, Incident.status, func.count(Incident.id))
        .where(*conditions)
        .group_by(Incident.severity, Incident.status)
    ):
        severity_counts[severity] += count
        status_counts[status] += count
        if severity == IncidentSeverity.CRITICAL and status in UNRESOLVED_STATUSES:
            critical_unresolved += count

    return AnalyticsOverviewResponse(
        total_applications=sum(health_counts.values()),
        inactive_applications=inactive_applications,
        total_services=total_services or 0,
        total_incidents=sum(status_counts.values()),
        critical_unresolved_incidents=critical_unresolved,
        application_health=[
            HealthCount(health_status=key, count=value) for key, value in health_counts.items()
        ],
        incidents_by_severity=[
            SeverityCount(severity=key, count=value) for key, value in severity_counts.items()
        ],
        incidents_by_status=[
            StatusCount(status=key, count=value) for key, value in status_counts.items()
        ],
        resolution=_resolution_metrics(db, conditions=conditions, status_counts=status_counts),
        my_workload=(
            _workload_metrics(db, current_user=current_user, conditions=conditions)
            if current_user.role == UserRole.DEVELOPER
            else None
        ),
        users=_user_metrics(db) if current_user.role == UserRole.ADMINISTRATOR else None,
    )


def _period_start(day: date, granularity: TrendGranularity) -> date:
    if granularity == TrendGranularity.WEEK:
        return day - timedelta(days=day.weekday())
    if granularity == TrendGranularity.MONTH:
        return day.replace(day=1)
    return day


def _next_period(start: date, granularity: TrendGranularity) -> date:
    if granularity == TrendGranularity.WEEK:
        return start + timedelta(days=7)
    if granularity == TrendGranularity.MONTH:
        return (start + timedelta(days=32)).replace(day=1)
    return start + timedelta(days=1)


def get_incident_trends(
    db: Session,
    *,
    current_user: User,
    filters: AnalyticsFilters,
    granularity: TrendGranularity,
) -> IncidentTrendResponse:
    """Count created incidents per UTC day, week, or month, including empty periods."""
    _validate_filters(db, current_user=current_user, filters=filters)

    # Both dialects render the UTC day as ISO text.
    if _is_postgresql(db):
        day = func.to_char(func.timezone("UTC", Incident.created_at), "YYYY-MM-DD")
    else:  # SQLite, used by the isolated test suite.
        day = func.date(Incident.created_at)
    daily_counts = {
        date.fromisoformat(value): count
        for value, count in db.execute(
            select(day, func.count(Incident.id))
            .where(*_incident_conditions(current_user, filters))
            .group_by(day)
        )
    }

    start = filters.date_from or min(daily_counts, default=None)
    if start is None:
        return IncidentTrendResponse(granularity=granularity, total=0, buckets=[])
    today = datetime.now(timezone.utc).date()
    end = filters.date_to or max(today, start, *daily_counts)

    totals: dict[date, int] = {}
    cursor = _period_start(start, granularity)
    while cursor <= end:
        if len(totals) >= MAX_TREND_BUCKETS:
            raise BadRequestError(
                "This date range is too long for the selected interval. "
                "Choose a shorter range or a larger interval."
            )
        totals[cursor] = 0
        cursor = _next_period(cursor, granularity)
    for created_day, count in daily_counts.items():
        totals[_period_start(created_day, granularity)] += count

    buckets = []
    for period_start, count in totals.items():
        period_end = _next_period(period_start, granularity) - timedelta(days=1)
        buckets.append(
            TrendBucket(
                period_start=period_start,
                period_end=period_end,
                count=count,
                is_partial=period_start < start or period_end > end,
            )
        )
    return IncidentTrendResponse(
        granularity=granularity, total=sum(totals.values()), buckets=buckets
    )


def _page_count(total: int, page_size: int) -> int:
    return math.ceil(total / page_size)


def list_application_overview(
    db: Session,
    *,
    current_user: User,
    filters: AnalyticsFilters,
    page: int,
    page_size: int,
) -> tuple[list[ApplicationOverviewItem], int, int]:
    """Roll up services and incidents per application, most urgent first."""
    _validate_filters(db, current_user=current_user, filters=filters)
    app_conditions = _application_scope(current_user, filters, Application.id)
    if filters.application_id is None:
        app_conditions.append(Application.is_active.is_(True))

    service_counts = (
        select(
            ApplicationService.application_id,
            func.count(ApplicationService.id).label("services"),
        )
        .where(ApplicationService.is_active.is_(True))
        .group_by(ApplicationService.application_id)
        .subquery()
    )
    incident_counts = (
        select(
            Incident.application_id,
            func.count(Incident.id).label("total"),
            _count_where(Incident.status == IncidentStatus.OPEN).label("open"),
            _count_where(Incident.status == IncidentStatus.INVESTIGATING).label("investigating"),
            _count_where(
                (Incident.severity == IncidentSeverity.CRITICAL)
                & Incident.status.in_(UNRESOLVED_STATUSES)
            ).label("critical"),
        )
        .where(*_incident_conditions(current_user, filters))
        .group_by(Incident.application_id)
        .subquery()
    )
    critical = func.coalesce(incident_counts.c.critical, 0)
    open_count = func.coalesce(incident_counts.c.open, 0)

    total = db.scalar(select(func.count(Application.id)).where(*app_conditions)) or 0
    rows = db.execute(
        select(
            Application.id,
            Application.name,
            Application.environment,
            Application.health_status,
            Application.is_active,
            Application.updated_at,
            func.coalesce(service_counts.c.services, 0).label("total_services"),
            func.coalesce(incident_counts.c.total, 0).label("total_incidents"),
            open_count.label("open_incidents"),
            func.coalesce(incident_counts.c.investigating, 0).label("investigating_incidents"),
            critical.label("critical_incidents"),
        )
        .outerjoin(service_counts, service_counts.c.application_id == Application.id)
        .outerjoin(incident_counts, incident_counts.c.application_id == Application.id)
        .where(*app_conditions)
        .order_by(critical.desc(), open_count.desc(), Application.name.asc(), Application.id.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings()
    items = [ApplicationOverviewItem(**row) for row in rows]
    return items, total, _page_count(total, page_size)


def _incident_activity(current_user: User, filters: AnalyticsFilters) -> Select[Any]:
    return (
        select(
            IncidentHistory.id.label("id"),
            literal(ActivityEntity.INCIDENT.value, String).label("entity"),
            IncidentHistory.action.label("action"),
            IncidentHistory.timestamp.label("timestamp"),
            User.full_name.label("actor_name"),
            Application.id.label("application_id"),
            Application.name.label("application_name"),
            Incident.id.label("incident_id"),
            Incident.incident_number.label("incident_number"),
            Incident.title.label("subject"),
            IncidentHistory.previous_value.label("previous_value"),
            IncidentHistory.new_value.label("new_value"),
        )
        .join(Incident, Incident.id == IncidentHistory.incident_id)
        .join(Application, Application.id == Incident.application_id)
        .join(User, User.id == IncidentHistory.user_id)
        .where(
            *_application_scope(current_user, filters, Incident.application_id),
            *_incident_attribute_conditions(current_user, filters),
            *_date_conditions(filters, IncidentHistory.timestamp),
        )
    )


def _catalog_activity(
    current_user: User,
    filters: AnalyticsFilters,
    *,
    entity: ActivityEntity,
    updated: bool,
) -> Select[Any]:
    """Derive creation or latest-update events from application and service timestamps.

    These tables keep only the latest update time and not who made it, so update events
    have no actor.
    """
    model: Any = Application if entity == ActivityEntity.APPLICATION else ApplicationService
    timestamp = model.updated_at if updated else model.created_at
    stmt = select(
        model.id.label("id"),
        literal(entity.value, String).label("entity"),
        literal("updated" if updated else "created", String).label("action"),
        timestamp.label("timestamp"),
        (cast(null(), String) if updated else User.full_name).label("actor_name"),
        Application.id.label("application_id"),
        Application.name.label("application_name"),
        cast(null(), Uuid()).label("incident_id"),
        cast(null(), String).label("incident_number"),
        model.name.label("subject"),
        cast(null(), String).label("previous_value"),
        cast(null(), String).label("new_value"),
    ).select_from(model)
    if entity == ActivityEntity.SERVICE:
        stmt = stmt.join(Application, Application.id == ApplicationService.application_id)
    if updated:
        stmt = stmt.where(model.updated_at > model.created_at)
    else:
        stmt = stmt.join(User, User.id == model.created_by)
    return stmt.where(
        *_application_scope(current_user, filters, Application.id),
        *_date_conditions(filters, timestamp),
    )


def _activity_detail(action: str, previous: str | None, new: str | None) -> str | None:
    """Describe a change without exposing email addresses or free-form text."""
    if action not in _ACTIONS_WITH_DETAIL:
        return None
    values = [_EMAIL_SUFFIX_RE.sub("", value) for value in (previous, new) if value]
    return " → ".join(values) or None


def list_recent_activity(
    db: Session,
    *,
    current_user: User,
    filters: AnalyticsFilters,
    page: int,
    page_size: int,
) -> tuple[list[ActivityItem], int, int]:
    """List recorded events for authorized applications, newest first."""
    _validate_filters(db, current_user=current_user, filters=filters)
    sources = [_incident_activity(current_user, filters)]
    if not filters.is_incident_specific:
        sources += [
            _catalog_activity(current_user, filters, entity=entity, updated=updated)
            for entity in (ActivityEntity.APPLICATION, ActivityEntity.SERVICE)
            for updated in (False, True)
        ]
    events = union_all(*sources).subquery()

    total = db.scalar(select(func.count()).select_from(events)) or 0
    rows = db.execute(
        select(events)
        .order_by(events.c.timestamp.desc(), events.c.id.asc(), events.c.action.asc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).mappings()
    items = [
        ActivityItem(
            id=f"{row['entity']}-{row['id']}-{row['action']}",
            entity=row["entity"],
            action=row["action"],
            timestamp=row["timestamp"],
            actor_name=row["actor_name"],
            application_id=row["application_id"],
            application_name=row["application_name"],
            incident_id=row["incident_id"],
            incident_number=row["incident_number"],
            subject=row["subject"],
            detail=_activity_detail(row["action"], row["previous_value"], row["new_value"]),
        )
        for row in rows
    ]
    return items, total, _page_count(total, page_size)
