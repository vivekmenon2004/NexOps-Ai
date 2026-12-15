"""Pydantic schemas for application management and user assignments."""

from datetime import datetime
import uuid

from pydantic import AnyHttpUrl, BaseModel, ConfigDict, Field, TypeAdapter, field_validator

from app.models.application import ApplicationEnvironment, HealthStatus
from app.models.user import UserRole

_HTTP_URL_ADAPTER = TypeAdapter(AnyHttpUrl)


def validate_optional_http_url(value: str | None) -> str | None:
    """Validate and normalize an optional HTTP/HTTPS URL."""
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    validated = _HTTP_URL_ADAPTER.validate_python(cleaned)
    return str(validated)


def clean_required_text(value: str, *, min_len: int, field_label: str) -> str:
    """Trim whitespace and enforce minimum length on required text fields."""
    cleaned = " ".join(value.strip().split())
    if len(cleaned) < min_len:
        raise ValueError(f"{field_label} must contain at least {min_len} non-whitespace characters.")
    return cleaned


class ApplicationCreateRequest(BaseModel):
    """Payload to register a new application."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=120, description="Application display name.")
    description: str = Field(..., min_length=5, max_length=4000, description="Operational description.")
    owner: str = Field(..., min_length=2, max_length=120, description="Primary team or owner name.")
    environment: ApplicationEnvironment = Field(..., description="Deployment environment.")
    repository_url: str | None = Field(
        default=None,
        max_length=500,
        description="Optional HTTP/HTTPS source repository URL.",
    )
    health_status: HealthStatus = Field(
        default=HealthStatus.HEALTHY,
        description="Initial manual health status.",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return clean_required_text(value, min_len=2, field_label="Application name")

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("owner")
    @classmethod
    def validate_owner(cls, value: str) -> str:
        return clean_required_text(value, min_len=2, field_label="Owner")

    @field_validator("repository_url")
    @classmethod
    def validate_repository_url(cls, value: str | None) -> str | None:
        return validate_optional_http_url(value)


class ApplicationUpdateRequest(BaseModel):
    """Payload to update application fields."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, min_length=5, max_length=4000)
    owner: str | None = Field(default=None, min_length=2, max_length=120)
    environment: ApplicationEnvironment | None = Field(default=None)
    repository_url: str | None = Field(default=None, max_length=500)
    health_status: HealthStatus | None = Field(default=None)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return clean_required_text(value, min_len=2, field_label="Application name") if value is not None else None

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("owner")
    @classmethod
    def validate_owner(cls, value: str | None) -> str | None:
        return clean_required_text(value, min_len=2, field_label="Owner") if value is not None else None

    @field_validator("repository_url")
    @classmethod
    def validate_repository_url(cls, value: str | None) -> str | None:
        return validate_optional_http_url(value)


class ApplicationHealthUpdateRequest(BaseModel):
    """Payload to update an application's manual health status."""

    model_config = ConfigDict(extra="forbid")

    health_status: HealthStatus = Field(..., description="New manual health status.")


class ApplicationResponse(BaseModel):
    """Public representation of an Application."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str
    owner: str
    environment: ApplicationEnvironment
    repository_url: str | None
    health_status: HealthStatus
    is_active: bool
    created_by: uuid.UUID
    created_at: datetime
    updated_at: datetime


class ApplicationListResponse(BaseModel):
    """Paginated list of Applications."""

    items: list[ApplicationResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class ApplicationAssignmentRequest(BaseModel):
    """Payload for assigning a Developer or Viewer to an application."""

    model_config = ConfigDict(extra="forbid")

    user_id: uuid.UUID = Field(..., description="UUID of the active Developer or Viewer.")


class ApplicationAssignmentResponse(BaseModel):
    """Application-user assignment details."""

    id: uuid.UUID
    application_id: uuid.UUID
    user_id: uuid.UUID
    user_full_name: str
    user_email: str
    user_role: UserRole
    user_is_active: bool
    assigned_at: datetime
    assigned_by: uuid.UUID
    assigned_by_name: str
