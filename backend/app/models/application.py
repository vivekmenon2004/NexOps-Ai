"""SQLAlchemy ORM models for applications, assignments, and services."""

from datetime import datetime
from enum import Enum
import typing
import uuid

import sqlalchemy as sa
from sqlalchemy import (
    Boolean,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if typing.TYPE_CHECKING:
    from app.models.incident import Incident
    from app.models.user import User


class ApplicationEnvironment(str, Enum):
    """Supported deployment environments for NexOps AI applications."""

    DEVELOPMENT = "Development"
    TESTING = "Testing"
    STAGING = "Staging"
    PRODUCTION = "Production"


class HealthStatus(str, Enum):
    """Manual operational health statuses for applications and services."""

    HEALTHY = "Healthy"
    DEGRADED = "Degraded"
    DOWN = "Down"


class ServiceType(str, Enum):
    """Supported architectural service classifications."""

    API = "API"
    BACKEND = "Backend"
    FRONTEND = "Frontend"
    DATABASE = "Database"
    WORKER = "Worker"
    OTHER = "Other"


class Application(Base):
    """Managed software application tracked in NexOps AI."""

    __tablename__ = "applications"
    __table_args__ = (
        UniqueConstraint("name", "environment", name="uq_applications_name_environment"),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    name: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
        index=True,
    )
    description: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )
    owner: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
    )
    environment: Mapped[ApplicationEnvironment] = mapped_column(
        SAEnum(
            ApplicationEnvironment,
            name="application_environment",
            native_enum=False,
            length=32,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        index=True,
    )
    repository_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )
    health_status: Mapped[HealthStatus] = mapped_column(
        SAEnum(
            HealthStatus,
            name="application_health_status",
            native_enum=False,
            length=32,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=HealthStatus.HEALTHY,
        server_default=HealthStatus.HEALTHY.value,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
        index=True,
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    creator: Mapped["User"] = relationship(foreign_keys=[created_by])
    assignments: Mapped[list["ApplicationUser"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
    )
    services: Mapped[list["ApplicationService"]] = relationship(
        back_populates="application",
        cascade="all, delete-orphan",
    )
    incidents: Mapped[list["Incident"]] = relationship(
        back_populates="application",
    )

    def __repr__(self) -> str:
        return (
            f"<Application id={self.id} name={self.name!r} "
            f"environment={self.environment.value!r}>"
        )


class ApplicationUser(Base):
    """Association granting a Developer or Viewer access to an application."""

    __tablename__ = "application_users"
    __table_args__ = (
        UniqueConstraint(
            "application_id",
            "user_id",
            name="uq_application_users_application_id_user_id",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    application_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    assigned_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    application: Mapped["Application"] = relationship(back_populates="assignments")
    user: Mapped["User"] = relationship(foreign_keys=[user_id])
    assigner: Mapped["User"] = relationship(foreign_keys=[assigned_by])

    def __repr__(self) -> str:
        return (
            f"<ApplicationUser application_id={self.application_id} "
            f"user_id={self.user_id}>"
        )


class ApplicationService(Base):
    """Individual service component registered under an Application."""

    __tablename__ = "application_services"
    __table_args__ = (
        UniqueConstraint(
            "application_id",
            "name",
            name="uq_application_services_application_id_name",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
    )
    application_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("applications.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(
        String(120),
        nullable=False,
        index=True,
    )
    description: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )
    service_type: Mapped[ServiceType] = mapped_column(
        SAEnum(
            ServiceType,
            name="service_type",
            native_enum=False,
            length=32,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        index=True,
    )
    endpoint_url: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )
    health_status: Mapped[HealthStatus] = mapped_column(
        SAEnum(
            HealthStatus,
            name="service_health_status",
            native_enum=False,
            length=32,
            values_callable=lambda enum_cls: [member.value for member in enum_cls],
        ),
        nullable=False,
        default=HealthStatus.HEALTHY,
        server_default=HealthStatus.HEALTHY.value,
        index=True,
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
        index=True,
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    application: Mapped["Application"] = relationship(back_populates="services")
    creator: Mapped["User"] = relationship(foreign_keys=[created_by])

    def __repr__(self) -> str:
        return (
            f"<ApplicationService id={self.id} name={self.name!r} "
            f"application_id={self.application_id}>"
        )
