"""Pydantic schemas for incidents, lifecycle operations, comments, history, and logs."""

from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.incident import IncidentSeverity, IncidentStatus
from app.models.user import UserRole
from app.schemas.application import clean_required_text


class IncidentCreateRequest(BaseModel):
    """Payload to report a new incident (always initialized in Open status)."""

    model_config = ConfigDict(extra="forbid")

    title: str = Field(..., min_length=3, max_length=200)
    description: str = Field(..., min_length=5, max_length=10000)
    application_id: uuid.UUID
    service_id: uuid.UUID | None = None
    category: str = Field(..., min_length=2, max_length=80)
    severity: IncidentSeverity

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        return clean_required_text(value, min_len=3, field_label="Incident title")

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str) -> str:
        return clean_required_text(value, min_len=2, field_label="Category")


class IncidentUpdateRequest(BaseModel):
    """Payload to update permitted fields on a non-closed incident."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = Field(default=None, min_length=5, max_length=10000)
    service_id: uuid.UUID | None = None
    category: str | None = Field(default=None, min_length=2, max_length=80)
    severity: IncidentSeverity | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        return clean_required_text(value, min_len=3, field_label="Incident title") if value is not None else None

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("category")
    @classmethod
    def validate_category(cls, value: str | None) -> str | None:
        return clean_required_text(value, min_len=2, field_label="Category") if value is not None else None


class IncidentAssignRequest(BaseModel):
    """Payload to assign or unassign an incident to an active Developer."""

    model_config = ConfigDict(extra="forbid")

    assigned_to: uuid.UUID | None = Field(
        ...,
        description="Active Developer UUID assigned to the incident's application, or null to unassign.",
    )


class IncidentStatusUpdateRequest(BaseModel):
    """Payload to advance an incident along the strict status lifecycle."""

    model_config = ConfigDict(extra="forbid")

    status: IncidentStatus
    root_cause: str | None = Field(default=None, max_length=10000)
    resolution_description: str | None = Field(default=None, max_length=10000)


class IncidentResolveRequest(BaseModel):
    """Payload to resolve an investigating incident with required findings."""

    model_config = ConfigDict(extra="forbid")

    root_cause: str = Field(..., min_length=5, max_length=10000)
    resolution_description: str = Field(..., min_length=5, max_length=10000)

    @field_validator("root_cause")
    @classmethod
    def validate_root_cause(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Root cause must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("resolution_description")
    @classmethod
    def validate_resolution_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError(
                "Resolution description must contain at least 5 non-whitespace characters."
            )
        return cleaned


class IncidentUserSummary(BaseModel):
    """Compact user summary embedded in incident records."""

    id: uuid.UUID
    full_name: str
    email: str
    role: UserRole


class IncidentResponse(BaseModel):
    """Detailed representation of an Incident."""

    id: uuid.UUID
    incident_number: str
    title: str
    description: str
    application_id: uuid.UUID
    application_name: str
    service_id: uuid.UUID | None
    service_name: str | None
    category: str
    severity: IncidentSeverity
    status: IncidentStatus
    assigned_to: uuid.UUID | None
    assignee: IncidentUserSummary | None
    created_by: uuid.UUID
    creator: IncidentUserSummary
    root_cause: str | None
    resolution_description: str | None
    resolved_by: uuid.UUID | None
    resolver: IncidentUserSummary | None
    created_at: datetime
    updated_at: datetime
    resolved_at: datetime | None
    closed_at: datetime | None


class IncidentListResponse(BaseModel):
    """Paginated list of Incidents."""

    items: list[IncidentResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class IncidentCommentCreateRequest(BaseModel):
    """Payload to add a comment to an incident."""

    model_config = ConfigDict(extra="forbid")

    comment: str = Field(..., min_length=1, max_length=4000)

    @field_validator("comment")
    @classmethod
    def validate_comment(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Comment must not be empty.")
        return cleaned


class IncidentCommentResponse(BaseModel):
    """Incident comment with author details."""

    id: uuid.UUID
    incident_id: uuid.UUID
    user_id: uuid.UUID
    author_name: str
    author_email: str
    author_role: UserRole
    comment: str
    created_at: datetime
    updated_at: datetime


class IncidentHistoryResponse(BaseModel):
    """Read-only audit history entry for an incident."""

    id: uuid.UUID
    incident_id: uuid.UUID
    user_id: uuid.UUID
    actor_name: str
    actor_email: str
    actor_role: UserRole
    action: str
    previous_value: str | None
    new_value: str | None
    timestamp: datetime


class IncidentLogResponse(BaseModel):
    """Safe metadata for an uploaded incident log (never exposes server paths)."""

    id: uuid.UUID
    incident_id: uuid.UUID
    original_filename: str
    file_size: int
    content_type: str
    uploaded_by: uuid.UUID
    uploader_name: str
    uploader_email: str
    uploaded_at: datetime
