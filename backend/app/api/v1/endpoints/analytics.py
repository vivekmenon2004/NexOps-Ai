"""Read-only operational analytics endpoints scoped to the caller's applications."""

from datetime import date
from typing import Any
import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user
from app.api.v1.serializers import raise_http_from_domain_error
from app.db.session import get_db
from app.models.incident import IncidentSeverity, IncidentStatus
from app.models.user import User
from app.schemas.analytics import (
    ActivityListResponse,
    AnalyticsOverviewResponse,
    ApplicationOverviewResponse,
    IncidentTrendResponse,
    TrendGranularity,
)
from app.schemas.common import ErrorResponse
from app.services import analytics as analytics_service
from app.services.analytics import AnalyticsFilters
from app.services.exceptions import ServiceDomainError

router = APIRouter(prefix="/analytics", tags=["Analytics"])

_ERROR_RESPONSES: dict[int | str, dict[str, Any]] = {
    status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
    status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
    status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
    status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
}


def get_analytics_filters(
    date_from: date | None = Query(default=None, description="First UTC day, inclusive."),
    date_to: date | None = Query(default=None, description="Last UTC day, inclusive."),
    application_id: uuid.UUID | None = Query(default=None),
    severity: IncidentSeverity | None = Query(default=None),
    incident_status: IncidentStatus | None = Query(default=None, alias="status"),
    assigned_to_me: bool = Query(
        default=False, description="Only count incidents assigned to the caller."
    ),
) -> AnalyticsFilters:
    """Collect the filters shared by all analytics endpoints."""
    return AnalyticsFilters(
        date_from=date_from,
        date_to=date_to,
        application_id=application_id,
        severity=severity,
        status=incident_status,
        assigned_to_me=assigned_to_me,
    )


@router.get(
    "/overview",
    response_model=AnalyticsOverviewResponse,
    summary="Get headline operational metrics",
    description=(
        "Returns application, service, and incident totals with severity, status, and "
        "resolution breakdowns. Date, severity, and status filters apply to incidents only."
    ),
    responses=_ERROR_RESPONSES,
)
def get_overview_endpoint(
    filters: AnalyticsFilters = Depends(get_analytics_filters),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AnalyticsOverviewResponse:
    """Return aggregated metrics for the authenticated user's scope."""
    try:
        return analytics_service.get_overview(db, current_user=current_user, filters=filters)
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)


@router.get(
    "/incident-trends",
    response_model=IncidentTrendResponse,
    summary="Get incident creation trends",
    description="Counts incidents created per UTC day, week (Monday start), or month.",
    responses=_ERROR_RESPONSES,
)
def get_incident_trends_endpoint(
    granularity: TrendGranularity = Query(default=TrendGranularity.DAY),
    filters: AnalyticsFilters = Depends(get_analytics_filters),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> IncidentTrendResponse:
    """Return a zero-filled incident creation series."""
    try:
        return analytics_service.get_incident_trends(
            db, current_user=current_user, filters=filters, granularity=granularity
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)


@router.get(
    "/application-overview",
    response_model=ApplicationOverviewResponse,
    summary="Get per-application service and incident rollups",
    description="Lists active applications, or the selected one, with the most urgent first.",
    responses=_ERROR_RESPONSES,
)
def get_application_overview_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    filters: AnalyticsFilters = Depends(get_analytics_filters),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ApplicationOverviewResponse:
    """Return paginated application rollups."""
    try:
        items, total, total_pages = analytics_service.list_application_overview(
            db, current_user=current_user, filters=filters, page=page, page_size=page_size
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ApplicationOverviewResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


@router.get(
    "/recent-activity",
    response_model=ActivityListResponse,
    summary="Get recorded operational activity",
    description=(
        "Combines incident history with application and service creation and latest-update "
        "times. Dates filter by event time. Severity, status, and assignment filters limit "
        "the feed to matching incidents."
    ),
    responses=_ERROR_RESPONSES,
)
def get_recent_activity_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    filters: AnalyticsFilters = Depends(get_analytics_filters),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ActivityListResponse:
    """Return a paginated activity feed, newest first."""
    try:
        items, total, total_pages = analytics_service.list_recent_activity(
            db, current_user=current_user, filters=filters, page=page, page_size=page_size
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ActivityListResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )
