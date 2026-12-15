"""create phase 3 application, service, and incident management tables

Revision ID: 20261215_0002
Revises: 20261215_0001
Create Date: 2026-12-15 07:45:00+00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "20261215_0002"
down_revision: Union[str, Sequence[str], None] = "20261215_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema with Phase 3 tables and incident sequence."""
    op.execute("CREATE SEQUENCE IF NOT EXISTS incident_number_seq START WITH 1 INCREMENT BY 1;")

    op.create_table(
        "applications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("owner", sa.String(length=120), nullable=False),
        sa.Column(
            "environment",
            sa.Enum(
                "Development",
                "Testing",
                "Staging",
                "Production",
                name="application_environment",
                native_enum=False,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("repository_url", sa.String(length=500), nullable=True),
        sa.Column(
            "health_status",
            sa.Enum(
                "Healthy",
                "Degraded",
                "Down",
                name="application_health_status",
                native_enum=False,
                length=32,
            ),
            server_default="Healthy",
            nullable=False,
        ),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_applications_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_applications")),
        sa.UniqueConstraint("name", "environment", name="uq_applications_name_environment"),
    )
    op.create_index(op.f("ix_applications_created_by"), "applications", ["created_by"], unique=False)
    op.create_index(op.f("ix_applications_environment"), "applications", ["environment"], unique=False)
    op.create_index(op.f("ix_applications_health_status"), "applications", ["health_status"], unique=False)
    op.create_index(op.f("ix_applications_is_active"), "applications", ["is_active"], unique=False)
    op.create_index(op.f("ix_applications_name"), "applications", ["name"], unique=False)

    op.create_table(
        "application_users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("application_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "assigned_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("assigned_by", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["application_id"],
            ["applications.id"],
            name=op.f("fk_application_users_application_id_applications"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_by"],
            ["users.id"],
            name=op.f("fk_application_users_assigned_by_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_application_users_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_application_users")),
        sa.UniqueConstraint(
            "application_id",
            "user_id",
            name="uq_application_users_application_id_user_id",
        ),
    )
    op.create_index(op.f("ix_application_users_application_id"), "application_users", ["application_id"], unique=False)
    op.create_index(op.f("ix_application_users_assigned_by"), "application_users", ["assigned_by"], unique=False)
    op.create_index(op.f("ix_application_users_user_id"), "application_users", ["user_id"], unique=False)

    op.create_table(
        "application_services",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("application_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "service_type",
            sa.Enum(
                "API",
                "Backend",
                "Frontend",
                "Database",
                "Worker",
                "Other",
                name="service_type",
                native_enum=False,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column("endpoint_url", sa.String(length=500), nullable=True),
        sa.Column(
            "health_status",
            sa.Enum(
                "Healthy",
                "Degraded",
                "Down",
                name="service_health_status",
                native_enum=False,
                length=32,
            ),
            server_default="Healthy",
            nullable=False,
        ),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["application_id"],
            ["applications.id"],
            name=op.f("fk_application_services_application_id_applications"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_application_services_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_application_services")),
        sa.UniqueConstraint(
            "application_id",
            "name",
            name="uq_application_services_application_id_name",
        ),
    )
    op.create_index(op.f("ix_application_services_application_id"), "application_services", ["application_id"], unique=False)
    op.create_index(op.f("ix_application_services_created_by"), "application_services", ["created_by"], unique=False)
    op.create_index(op.f("ix_application_services_health_status"), "application_services", ["health_status"], unique=False)
    op.create_index(op.f("ix_application_services_is_active"), "application_services", ["is_active"], unique=False)
    op.create_index(op.f("ix_application_services_name"), "application_services", ["name"], unique=False)
    op.create_index(op.f("ix_application_services_service_type"), "application_services", ["service_type"], unique=False)

    op.create_table(
        "incidents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("incident_number", sa.String(length=32), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("application_id", sa.Uuid(), nullable=False),
        sa.Column("service_id", sa.Uuid(), nullable=True),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column(
            "severity",
            sa.Enum(
                "Low",
                "Medium",
                "High",
                "Critical",
                name="incident_severity",
                native_enum=False,
                length=32,
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "Open",
                "Investigating",
                "Resolved",
                "Closed",
                name="incident_status",
                native_enum=False,
                length=32,
            ),
            server_default="Open",
            nullable=False,
        ),
        sa.Column("assigned_to", sa.Uuid(), nullable=True),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column("root_cause", sa.Text(), nullable=True),
        sa.Column("resolution_description", sa.Text(), nullable=True),
        sa.Column("resolved_by", sa.Uuid(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["application_id"],
            ["applications.id"],
            name=op.f("fk_incidents_application_id_applications"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["assigned_to"],
            ["users.id"],
            name=op.f("fk_incidents_assigned_to_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["created_by"],
            ["users.id"],
            name=op.f("fk_incidents_created_by_users"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["resolved_by"],
            ["users.id"],
            name=op.f("fk_incidents_resolved_by_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["service_id"],
            ["application_services.id"],
            name=op.f("fk_incidents_service_id_application_services"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_incidents")),
    )
    op.create_index(op.f("ix_incidents_application_id"), "incidents", ["application_id"], unique=False)
    op.create_index(op.f("ix_incidents_assigned_to"), "incidents", ["assigned_to"], unique=False)
    op.create_index(op.f("ix_incidents_category"), "incidents", ["category"], unique=False)
    op.create_index(op.f("ix_incidents_created_at"), "incidents", ["created_at"], unique=False)
    op.create_index(op.f("ix_incidents_created_by"), "incidents", ["created_by"], unique=False)
    op.create_index(op.f("ix_incidents_incident_number"), "incidents", ["incident_number"], unique=True)
    op.create_index(op.f("ix_incidents_resolved_by"), "incidents", ["resolved_by"], unique=False)
    op.create_index(op.f("ix_incidents_service_id"), "incidents", ["service_id"], unique=False)
    op.create_index(op.f("ix_incidents_severity"), "incidents", ["severity"], unique=False)
    op.create_index(op.f("ix_incidents_status"), "incidents", ["status"], unique=False)
    op.create_index(op.f("ix_incidents_title"), "incidents", ["title"], unique=False)

    op.create_table(
        "incident_comments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("incident_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("comment", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["incident_id"],
            ["incidents.id"],
            name=op.f("fk_incident_comments_incident_id_incidents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_incident_comments_user_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_incident_comments")),
    )
    op.create_index(op.f("ix_incident_comments_created_at"), "incident_comments", ["created_at"], unique=False)
    op.create_index(op.f("ix_incident_comments_incident_id"), "incident_comments", ["incident_id"], unique=False)
    op.create_index(op.f("ix_incident_comments_user_id"), "incident_comments", ["user_id"], unique=False)

    op.create_table(
        "incident_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("incident_id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("previous_value", sa.Text(), nullable=True),
        sa.Column("new_value", sa.Text(), nullable=True),
        sa.Column(
            "timestamp",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["incident_id"],
            ["incidents.id"],
            name=op.f("fk_incident_history_incident_id_incidents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_incident_history_user_id_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_incident_history")),
    )
    op.create_index(op.f("ix_incident_history_action"), "incident_history", ["action"], unique=False)
    op.create_index(op.f("ix_incident_history_incident_id"), "incident_history", ["incident_id"], unique=False)
    op.create_index(op.f("ix_incident_history_timestamp"), "incident_history", ["timestamp"], unique=False)
    op.create_index(op.f("ix_incident_history_user_id"), "incident_history", ["user_id"], unique=False)

    op.create_table(
        "incident_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("incident_id", sa.Uuid(), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("stored_filename", sa.String(length=255), nullable=False),
        sa.Column("file_size", sa.Integer(), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("uploaded_by", sa.Uuid(), nullable=False),
        sa.Column(
            "uploaded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("storage_path", sa.String(length=500), nullable=False),
        sa.ForeignKeyConstraint(
            ["incident_id"],
            ["incidents.id"],
            name=op.f("fk_incident_logs_incident_id_incidents"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["uploaded_by"],
            ["users.id"],
            name=op.f("fk_incident_logs_uploaded_by_users"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_incident_logs")),
        sa.UniqueConstraint("stored_filename", name=op.f("uq_incident_logs_stored_filename")),
    )
    op.create_index(op.f("ix_incident_logs_incident_id"), "incident_logs", ["incident_id"], unique=False)
    op.create_index(op.f("ix_incident_logs_uploaded_at"), "incident_logs", ["uploaded_at"], unique=False)
    op.create_index(op.f("ix_incident_logs_uploaded_by"), "incident_logs", ["uploaded_by"], unique=False)


def downgrade() -> None:
    """Downgrade Phase 3 tables and sequence."""
    op.drop_index(op.f("ix_incident_logs_uploaded_by"), table_name="incident_logs")
    op.drop_index(op.f("ix_incident_logs_uploaded_at"), table_name="incident_logs")
    op.drop_index(op.f("ix_incident_logs_incident_id"), table_name="incident_logs")
    op.drop_table("incident_logs")

    op.drop_index(op.f("ix_incident_history_user_id"), table_name="incident_history")
    op.drop_index(op.f("ix_incident_history_timestamp"), table_name="incident_history")
    op.drop_index(op.f("ix_incident_history_incident_id"), table_name="incident_history")
    op.drop_index(op.f("ix_incident_history_action"), table_name="incident_history")
    op.drop_table("incident_history")

    op.drop_index(op.f("ix_incident_comments_user_id"), table_name="incident_comments")
    op.drop_index(op.f("ix_incident_comments_incident_id"), table_name="incident_comments")
    op.drop_index(op.f("ix_incident_comments_created_at"), table_name="incident_comments")
    op.drop_table("incident_comments")

    op.drop_index(op.f("ix_incidents_title"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_status"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_severity"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_service_id"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_resolved_by"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_incident_number"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_created_by"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_created_at"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_category"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_assigned_to"), table_name="incidents")
    op.drop_index(op.f("ix_incidents_application_id"), table_name="incidents")
    op.drop_table("incidents")

    op.drop_index(op.f("ix_application_services_service_type"), table_name="application_services")
    op.drop_index(op.f("ix_application_services_name"), table_name="application_services")
    op.drop_index(op.f("ix_application_services_is_active"), table_name="application_services")
    op.drop_index(op.f("ix_application_services_health_status"), table_name="application_services")
    op.drop_index(op.f("ix_application_services_created_by"), table_name="application_services")
    op.drop_index(op.f("ix_application_services_application_id"), table_name="application_services")
    op.drop_table("application_services")

    op.drop_index(op.f("ix_application_users_user_id"), table_name="application_users")
    op.drop_index(op.f("ix_application_users_assigned_by"), table_name="application_users")
    op.drop_index(op.f("ix_application_users_application_id"), table_name="application_users")
    op.drop_table("application_users")

    op.drop_index(op.f("ix_applications_name"), table_name="applications")
    op.drop_index(op.f("ix_applications_is_active"), table_name="applications")
    op.drop_index(op.f("ix_applications_health_status"), table_name="applications")
    op.drop_index(op.f("ix_applications_environment"), table_name="applications")
    op.drop_index(op.f("ix_applications_created_by"), table_name="applications")
    op.drop_table("applications")

    op.execute("DROP SEQUENCE IF EXISTS incident_number_seq;")
