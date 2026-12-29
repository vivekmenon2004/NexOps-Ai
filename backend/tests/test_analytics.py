"""Tests for operational analytics: aggregation, filters, trends, and RBAC scoping."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.orm import Session

from app.main import create_app
from app.models.application import Application, ApplicationService
from app.models.incident import Incident, IncidentHistory, IncidentSeverity, IncidentStatus
from app.models.user import User, UserRole

BASE = "/api/v1/analytics"
ENDPOINTS = ["overview", "incident-trends", "application-overview", "recent-activity"]


def _utc(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=timezone.utc)


@dataclass
class World:
    """Seeded users and applications with a request helper."""

    client: TestClient
    headers: Callable[[User], dict[str, str]]
    admin: User
    developer: User
    viewer: User
    outsider: User
    payments: Application
    reporting: Application

    def get(self, user: User, path: str, expected: int = 200, **params: Any) -> Any:
        response = self.client.get(f"{BASE}/{path}", headers=self.headers(user), params=params)
        assert response.status_code == expected, response.text
        return response.json()


@pytest.fixture
def world(
    client: TestClient,
    db_session: Session,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    service_factory: Callable[..., ApplicationService],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> World:
    """Two applications; developer and viewer can only access Payments.

    Payments: 5 incidents. Reporting: 2 incidents.
    """
    admin = user_factory(full_name="Ada Admin", role=UserRole.ADMINISTRATOR)
    developer = user_factory(full_name="Dev One", role=UserRole.DEVELOPER)
    viewer = user_factory(full_name="View One", role=UserRole.VIEWER)
    outsider = user_factory(full_name="Dev Out", role=UserRole.DEVELOPER)
    payments = application_factory(
        created_by=admin, name="Payments", assigned_users=[developer, viewer]
    )
    reporting = application_factory(created_by=admin, name="Reporting")
    application_factory(created_by=admin, name="Retired", is_active=False)
    service_factory(application=payments, created_by=admin, name="API")
    service_factory(application=payments, created_by=admin, name="Worker")
    service_factory(application=payments, created_by=admin, name="Old", is_active=False)
    service_factory(application=reporting, created_by=admin, name="Exporter")

    low, medium = IncidentSeverity.LOW, IncidentSeverity.MEDIUM
    high, critical = IncidentSeverity.HIGH, IncidentSeverity.CRITICAL
    opened, investigating = IncidentStatus.OPEN, IncidentStatus.INVESTIGATING
    resolved, closed = IncidentStatus.RESOLVED, IncidentStatus.CLOSED
    rows = [
        # application, severity, status, created, hours to resolve, assignee
        (payments, critical, opened, _utc(2026, 1, 31, 23, 59), None, developer),
        (payments, high, investigating, _utc(2026, 2, 1, 0, 0), None, developer),
        (payments, critical, resolved, _utc(2026, 2, 2), 2, developer),
        (payments, low, closed, _utc(2026, 2, 2), 4, None),
        (payments, medium, opened, _utc(2026, 3, 10), None, None),
        (reporting, critical, opened, _utc(2026, 2, 2), None, None),
        (reporting, high, closed, _utc(2026, 2, 3), 12, None),
    ]
    for number, (app, severity, status, created, hours, assignee) in enumerate(rows, start=1):
        incident = Incident(
            incident_number=f"NEX-INC-9{number:05d}",
            title=f"Incident {number}",
            description="Seeded incident.",
            application_id=app.id,
            category="Availability",
            severity=severity,
            status=status,
            created_by=admin.id,
            assigned_to=assignee.id if assignee else None,
            created_at=created,
            resolved_at=created + timedelta(hours=hours) if hours else None,
        )
        db_session.add(incident)
        db_session.flush()
        db_session.add(
            IncidentHistory(
                incident_id=incident.id, user_id=admin.id, action="created", timestamp=created
            )
        )
    db_session.commit()
    return World(
        client, auth_headers_for, admin, developer, viewer, outsider, payments, reporting
    )


def _by(rows: list[dict[str, Any]], key: str) -> dict[str, int]:
    return {row[key]: row["count"] for row in rows}


def test_overview_metrics_for_administrator(world: World) -> None:
    """Administrators get totals over every application, counting active records only."""
    data = world.get(world.admin, "overview")

    assert (data["total_applications"], data["inactive_applications"]) == (2, 1)
    assert data["total_services"] == 3
    assert data["total_incidents"] == 7
    assert data["critical_unresolved_incidents"] == 2
    assert _by(data["incidents_by_severity"], "severity") == {
        "Low": 1, "Medium": 1, "High": 2, "Critical": 3,
    }
    assert _by(data["incidents_by_status"], "status") == {
        "Open": 3, "Investigating": 1, "Resolved": 1, "Closed": 2,
    }
    assert _by(data["application_health"], "health_status") == {
        "Healthy": 2, "Degraded": 0, "Down": 0,
    }
    assert data["users"] == {
        "total": 4, "active": 4, "administrators": 1, "developers": 2, "viewers": 1,
    }
    assert data["my_workload"] is None


def test_resolution_metrics(world: World, db_session: Session) -> None:
    """The average uses only resolved incidents whose timestamps are valid."""
    resolution = world.get(world.admin, "overview")["resolution"]
    assert (resolution["resolved_count"], resolution["unresolved_count"]) == (3, 4)
    assert resolution["sample_size"] == 3
    assert resolution["average_resolution_seconds"] == pytest.approx(6 * 3600, abs=1)

    # A resolution time earlier than creation is counted as resolved but not averaged.
    bad = db_session.query(Incident).filter_by(title="Incident 7").one()
    bad.resolved_at = _utc(2026, 1, 1)
    db_session.commit()
    resolution = world.get(world.admin, "overview")["resolution"]
    assert (resolution["resolved_count"], resolution["sample_size"]) == (3, 2)
    assert resolution["average_resolution_seconds"] == pytest.approx(3 * 3600, abs=1)

    # No resolved incident means no average, not zero.
    resolution = world.get(world.admin, "overview", status="Open")["resolution"]
    assert resolution["average_resolution_seconds"] is None
    assert resolution["sample_size"] == 0


def test_developer_and_viewer_see_only_assigned_applications(world: World) -> None:
    """Non-administrators never receive counts, names, or events from other applications."""
    for user in (world.developer, world.viewer):
        data = world.get(user, "overview")
        assert (data["total_applications"], data["inactive_applications"]) == (1, 0)
        assert data["total_services"] == 2
        assert data["total_incidents"] == 5
        assert data["resolution"]["average_resolution_seconds"] == pytest.approx(3 * 3600, abs=1)
        assert data["users"] is None
        assert world.get(user, "incident-trends", granularity="month")["total"] == 5
        apps = world.get(user, "application-overview")
        assert [item["name"] for item in apps["items"]] == ["Payments"]
        activity = world.get(user, "recent-activity", page_size=100)
        assert {item["application_name"] for item in activity["items"]} == {"Payments"}

    assert world.get(world.developer, "overview")["my_workload"] == {
        "open": 1, "investigating": 1, "critical": 1,
    }
    assert world.get(world.viewer, "overview")["my_workload"] is None


def test_unassigned_user_gets_empty_results(world: World) -> None:
    """A user without applications gets zeros and empty lists, not other users' data."""
    data = world.get(world.outsider, "overview")
    assert data["total_applications"] == data["total_services"] == data["total_incidents"] == 0
    assert data["resolution"]["average_resolution_seconds"] is None
    assert world.get(world.outsider, "incident-trends")["buckets"] == []
    assert world.get(world.outsider, "application-overview")["total"] == 0
    assert world.get(world.outsider, "recent-activity")["total"] == 0


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_unauthorized_access_is_rejected(world: World, endpoint: str) -> None:
    """Anonymous callers and foreign or unknown application filters are refused."""
    assert world.client.get(f"{BASE}/{endpoint}").status_code == 401
    for user in (world.developer, world.viewer):
        world.get(user, endpoint, expected=403, application_id=str(world.reporting.id))
    world.get(
        world.admin, endpoint, expected=404,
        application_id="00000000-0000-0000-0000-000000000000",
    )


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_invalid_parameters_are_rejected(world: World, endpoint: str) -> None:
    """Malformed values fail validation and impossible ranges return a clear error."""
    world.get(world.admin, endpoint, expected=422, severity="Severe")
    world.get(world.admin, endpoint, expected=422, date_from="yesterday")
    world.get(world.admin, endpoint, expected=400, date_from="2026-02-02", date_to="2026-02-01")
    world.get(world.admin, endpoint, expected=400, date_to="9999-12-31")


def test_date_filter_uses_inclusive_utc_days(world: World) -> None:
    """23:59 on 31 January and 00:00 on 1 February UTC fall on different days."""
    january = world.get(world.admin, "overview", date_to="2026-01-31")
    assert january["total_incidents"] == 1
    first_feb = world.get(world.admin, "overview", date_from="2026-02-01", date_to="2026-02-01")
    assert first_feb["total_incidents"] == 1
    assert _by(first_feb["incidents_by_severity"], "severity")["High"] == 1
    assert first_feb["total_applications"] == 2


def test_filters_combine(world: World) -> None:
    """Application, severity, status, date, and assignment filters are ANDed together."""
    payments = str(world.payments.id)
    data = world.get(world.admin, "overview", application_id=payments)
    assert (data["total_applications"], data["total_services"]) == (1, 2)
    assert data["total_incidents"] == 5

    params = {"application_id": payments, "severity": "Critical"}
    assert world.get(world.admin, "overview", **params)["total_incidents"] == 2
    params["status"] = "Resolved"
    data = world.get(world.admin, "overview", **params)
    assert (data["total_incidents"], data["critical_unresolved_incidents"]) == (1, 0)
    params["date_from"] = "2026-02-03"
    assert world.get(world.admin, "overview", **params)["total_incidents"] == 0

    assert (
        world.get(world.developer, "overview", assigned_to_me=True)["total_incidents"] == 3
    )


def test_incident_trends(world: World) -> None:
    """Daily, weekly, and monthly buckets are zero-filled and flag partial periods."""
    span = {"date_from": "2026-01-31", "date_to": "2026-02-03"}
    daily = world.get(world.admin, "incident-trends", granularity="day", **span)
    assert [(b["period_start"], b["count"]) for b in daily["buckets"]] == [
        ("2026-01-31", 1), ("2026-02-01", 1), ("2026-02-02", 3), ("2026-02-03", 1),
    ]
    assert daily["timezone"] == "UTC"
    assert not any(b["is_partial"] for b in daily["buckets"])

    weekly = world.get(world.admin, "incident-trends", granularity="week", **span)
    assert [(b["period_start"], b["period_end"], b["count"]) for b in weekly["buckets"]] == [
        ("2026-01-26", "2026-02-01", 2), ("2026-02-02", "2026-02-08", 4),
    ]
    assert all(b["is_partial"] for b in weekly["buckets"])

    monthly = world.get(
        world.admin, "incident-trends", granularity="month",
        date_from="2025-12-01", date_to="2026-03-31",
    )
    assert [(b["period_start"], b["count"]) for b in monthly["buckets"]] == [
        ("2025-12-01", 0), ("2026-01-01", 1), ("2026-02-01", 5), ("2026-03-01", 1),
    ]
    assert monthly["total"] == 7


def test_trend_range_is_limited(world: World) -> None:
    """Ranges that would produce too many buckets are refused."""
    error = world.get(
        world.admin, "incident-trends", expected=400, granularity="day",
        date_from="2020-01-01", date_to="2026-01-01",
    )
    assert "too long" in error["detail"]
    world.get(world.admin, "incident-trends", expected=422, granularity="hour")


def test_application_overview_rollup_order_and_pagination(world: World) -> None:
    """Service and incident joins do not multiply counts, and pages do not overlap."""
    data = world.get(world.admin, "application-overview")
    assert data["total"] == 2
    items = {item["name"]: item for item in data["items"]}
    counts = ("total_services", "total_incidents", "open_incidents",
              "investigating_incidents", "critical_incidents")
    assert [items["Payments"][key] for key in counts] == [2, 5, 2, 1, 1]
    assert [items["Reporting"][key] for key in counts] == [1, 2, 1, 0, 1]
    assert [item["name"] for item in data["items"]] == ["Payments", "Reporting"]

    second = world.get(world.admin, "application-overview", page=2, page_size=1)
    assert second["total_pages"] == 2
    assert [item["name"] for item in second["items"]] == ["Reporting"]


def test_application_overview_query_count_is_constant(world: World, db_session: Session) -> None:
    """Listing more applications does not issue more queries."""
    engine = db_session.get_bind()
    statements: list[str] = []

    def record(_conn: Any, _cursor: Any, statement: str, *_args: Any) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        world.get(world.admin, "application-overview", page_size=1)
        one = len(statements)
        statements.clear()
        world.get(world.admin, "application-overview", page_size=100)
        assert len(statements) == one
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_recent_activity_uses_real_records(world: World) -> None:
    """Workflow events appear newest first without emails or free-form text."""
    headers = world.headers(world.admin)
    created = world.client.post(
        "/api/v1/incidents",
        headers=headers,
        json={
            "title": "Checkout down",
            "description": "Checkout returns errors.",
            "application_id": str(world.payments.id),
            "category": "Availability",
            "severity": "High",
        },
    ).json()
    url = f"/api/v1/incidents/{created['id']}"
    for method, path, body in (
        ("PATCH", "/assign", {"assigned_to": str(world.developer.id)}),
        ("PATCH", "/status", {"status": "Investigating"}),
        ("POST", "/comments", {"comment": "secret-token-in-comment"}),
        ("POST", "/resolve", {"root_cause": "private cause", "resolution_description": "fixed"}),
    ):
        response = world.client.request(method, url + path, headers=headers, json=body)
        assert response.status_code in (200, 201), response.text

    response = world.client.get(
        f"{BASE}/recent-activity",
        headers=headers,
        params={"severity": "High", "page_size": 5},
    )
    items = response.json()["items"]
    assert [item["action"] for item in items] == [
        "resolved", "comment_added", "status_changed", "assigned", "created",
    ]
    details = {item["action"]: item["detail"] for item in items}
    assert details["assigned"] == "Unassigned → Dev One"
    assert details["status_changed"] == "Open → Investigating"
    assert details["comment_added"] is None and details["resolved"] is None
    assert "@example.com" not in response.text
    assert "secret-token" not in response.text and "private cause" not in response.text


def test_activity_includes_catalog_events_and_pagination(
    world: World, db_session: Session
) -> None:
    """Application and service timestamps yield events; incident filters exclude them."""
    service = db_session.query(ApplicationService).filter_by(name="API").one()
    service.updated_at = service.created_at + timedelta(hours=1)
    db_session.commit()

    params = {"application_id": str(world.payments.id)}
    data = world.get(world.admin, "recent-activity", page_size=100, **params)
    events = {(i["entity"], i["action"], i["subject"]): i for i in data["items"]}
    assert events[("application", "created", "Payments")]["actor_name"] == "Ada Admin"
    assert events[("service", "updated", "API")]["actor_name"] is None
    assert ("service", "updated", "Worker") not in events
    # 5 incident creations, 1 application, 3 services, 1 service update
    assert data["total"] == 10
    stamps = [item["timestamp"] for item in data["items"]]
    assert stamps == sorted(stamps, reverse=True)

    first = world.get(world.admin, "recent-activity", page_size=4, **params)["items"]
    second = world.get(world.admin, "recent-activity", page_size=4, page=2, **params)["items"]
    assert not {i["id"] for i in first} & {i["id"] for i in second}

    data = world.get(world.admin, "recent-activity", status="Closed")
    assert data["total"] == 2
    assert {item["entity"] for item in data["items"]} == {"incident"}


def test_server_errors_include_cors_headers_for_allowed_origins_only() -> None:
    """Browsers can read the generic 500 response instead of reporting a network failure."""
    app = create_app()

    @app.get("/failure")
    def _fail() -> None:
        raise RuntimeError("internal database detail")

    client = TestClient(app, raise_server_exceptions=False)
    allowed = client.get("/failure", headers={"Origin": "http://localhost:3000"})
    assert allowed.status_code == 500
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert "internal database detail" not in allowed.text
    denied = client.get("/failure", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in denied.headers
