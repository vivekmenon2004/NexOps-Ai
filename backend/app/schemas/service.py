"""Pydantic schemas for service management under applications."""

from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.application import HealthStatus, ServiceType
from app.schemas.application import clean_required_text, validate_optional_http_url


class ServiceCreateRequest(BaseModel):
    """Payload to register a new service under an application."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(..., min_length=2, max_length=120, description="Service name.")
    description: str = Field(..., min_length=5, max_length=4000, description="Service description.")
    service_type: ServiceType = Field(..., description="Service classification.")
    endpoint_url: str | None = Field(
        default=None,
        max_length=500,
        description="Optional HTTP/HTTPS service endpoint URL.",
    )
    health_status: HealthStatus = Field(
        default=HealthStatus.HEALTHY,
        description="Initial manual health status.",
    )

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        return clean_required_text(value, min_len=2, field_label="Service name")

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("endpoint_url")
    @classmethod
    def validate_endpoint_url(cls, value: str | None) -> str | None:
        return validate_optional_http_url(value)


class ServiceUpdateRequest(BaseModel):
    """Payload to update service metadata or manual health status."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, min_length=5, max_length=4000)
    service_type: ServiceType | None = Field(default=None)
    endpoint_url: str | None = Field(default=None, max_length=500)
    health_status: HealthStatus | None = Field(default=None)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        return clean_required_text(value, min_len=2, field_label="Service name") if value is not None else None

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise ValueError("Description must contain at least 5 non-whitespace characters.")
        return cleaned

    @field_validator("endpoint_url")
    @classmethod
    def validate_endpoint_url(cls, value: str | None) -> str | None:
        return validate_optional_http_url(value)


class ServiceResponse(BaseModel):
    """Public representation of an ApplicationService."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    application_id: uuid.UUID
    name: str
    description: str
    service_type: ServiceType
    endpoint_url: str | None
    health_status: HealthStatus
    is_active: bool
    created_by: uuid.UUID
    created_at: datetime
    updated_at: datetime
