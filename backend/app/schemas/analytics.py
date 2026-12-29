"""Response schemas for read-only operational analytics."""

from datetime import date, datetime
from enum import Enum
import uuid

from pydantic import BaseModel, Field

from app.models.application import ApplicationEnvironment, HealthStatus
from app.models.incident import IncidentSeverity, IncidentStatus


class TrendGranularity(str, Enum):
    """Supported incident trend bucket sizes."""

    DAY = "day"
    WEEK = "week"
    MONTH = "month"


class HealthCount(BaseModel):
    """Number of active applications with a manually maintained health status."""

    health_status: HealthStatus
    count: int = Field(..., ge=0)


class SeverityCount(BaseModel):
    """Number of incidents with a given severity."""

    severity: IncidentSeverity
    count: int = Field(..., ge=0)


class StatusCount(BaseModel):
    """Number of incidents in a given lifecycle status."""

    status: IncidentStatus
    count: int = Field(..., ge=0)


class ResolutionMetrics(BaseModel):
    """Resolution performance for the filtered incidents."""

    resolved_count: int = Field(..., ge=0, description="Incidents in Resolved or Closed status.")
    unresolved_count: int = Field(..., ge=0, description="Incidents in Open or Investigating status.")
    average_resolution_seconds: float | None = Field(
        ...,
        description="Mean of resolved_at - created_at, or null when no incident has valid timestamps.",
    )
    sample_size: int = Field(..., ge=0, description="Incidents contributing to the average.")


class WorkloadMetrics(BaseModel):
    """Unresolved incidents assigned to the requesting Developer."""

    open: int = Field(..., ge=0)
    investigating: int = Field(..., ge=0)
    critical: int = Field(..., ge=0, description="Unresolved Critical incidents.")


class UserMetrics(BaseModel):
    """Account totals, returned to Administrators only."""

    total: int = Field(..., ge=0)
    active: int = Field(..., ge=0)
    administrators: int = Field(..., ge=0)
    developers: int = Field(..., ge=0)
    viewers: int = Field(..., ge=0)


class AnalyticsOverviewResponse(BaseModel):
    """Consistent snapshot of the caller's authorized operational metrics."""

    total_applications: int = Field(..., ge=0, description="Active applications.")
    inactive_applications: int = Field(..., ge=0)
    total_services: int = Field(..., ge=0, description="Active services of active applications.")
    total_incidents: int = Field(..., ge=0)
    critical_unresolved_incidents: int = Field(..., ge=0)
    application_health: list[HealthCount]
    incidents_by_severity: list[SeverityCount]
    incidents_by_status: list[StatusCount]
    resolution: ResolutionMetrics
    my_workload: WorkloadMetrics | None = Field(..., description="Developers only.")
    users: UserMetrics | None = Field(..., description="Administrators only.")


class TrendBucket(BaseModel):
    """Incidents created during one calendar period (UTC)."""

    period_start: date
    period_end: date = Field(..., description="Last day of the period, inclusive.")
    count: int = Field(..., ge=0)
    is_partial: bool = Field(..., description="True when the range covers only part of the period.")


class IncidentTrendResponse(BaseModel):
    """Zero-filled incident creation series."""

    granularity: TrendGranularity
    timezone: str = "UTC"
    total: int = Field(..., ge=0)
    buckets: list[TrendBucket]


class ApplicationOverviewItem(BaseModel):
    """Per-application operational rollup."""

    id: uuid.UUID
    name: str
    environment: ApplicationEnvironment
    health_status: HealthStatus = Field(..., description="Manually maintained, not live monitoring.")
    is_active: bool
    total_services: int = Field(..., ge=0)
    total_incidents: int = Field(..., ge=0)
    open_incidents: int = Field(..., ge=0)
    investigating_incidents: int = Field(..., ge=0)
    critical_incidents: int = Field(..., ge=0, description="Unresolved Critical incidents.")
    updated_at: datetime


class ApplicationOverviewResponse(BaseModel):
    """Paginated application rollups."""

    items: list[ApplicationOverviewItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class ActivityEntity(str, Enum):
    """Kind of record an activity entry refers to."""

    INCIDENT = "incident"
    APPLICATION = "application"
    SERVICE = "service"


class ActivityItem(BaseModel):
    """One recorded operational event."""

    id: str
    entity: ActivityEntity
    action: str
    timestamp: datetime
    actor_name: str | None = Field(
        ..., description="Null when the source record does not store who made the change."
    )
    application_id: uuid.UUID
    application_name: str
    incident_id: uuid.UUID | None
    incident_number: str | None
    subject: str = Field(..., description="Incident title, application name, or service name.")
    detail: str | None


class ActivityListResponse(BaseModel):
    """Paginated activity feed, newest first."""

    items: list[ActivityItem]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)
