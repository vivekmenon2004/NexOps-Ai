"""Tests for Incident Management, Lifecycle, Assignment, Comments, and History."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from app.models.application import Application, ApplicationEnvironment, ApplicationService
from app.models.user import User, UserRole


def test_incident_creation_unique_numbers_and_access_filtering(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    service_factory: Callable[..., ApplicationService],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Incidents get sequential NEX-INC numbers, Open status, and strict app-level filtering."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev_one = user_factory(email="dev1@example.com", role=UserRole.DEVELOPER)
    dev_two = user_factory(email="dev2@example.com", role=UserRole.DEVELOPER)
    viewer_one = user_factory(email="viewer1@example.com", role=UserRole.VIEWER)

    app_one = application_factory(
        created_by=admin,
        name="Payments Core",
        environment=ApplicationEnvironment.PRODUCTION,
        assigned_users=[dev_one, viewer_one],
    )
    app_two = application_factory(
        created_by=admin,
        name="Reporting Suite",
        environment=ApplicationEnvironment.PRODUCTION,
        assigned_users=[dev_two],
    )
    svc_one = service_factory(application=app_one, created_by=admin, name="Payments Worker")
    svc_two = service_factory(application=app_two, created_by=admin, name="Report Exporter")

    # Viewer cannot create incident
    viewer_create = client.post(
        "/api/v1/incidents",
        headers=auth_headers_for(viewer_one),
        json={
            "title": "Viewer attempt",
            "description": "Viewers have read-only access.",
            "application_id": str(app_one.id),
            "category": "Availability",
            "severity": "Low",
        },
    )
    assert viewer_create.status_code == 403

    # Cross-application service reference rejected
    cross_svc = client.post(
        "/api/v1/incidents",
        headers=auth_headers_for(dev_one),
        json={
            "title": "Mismatched service",
            "description": "Service belongs to app_two, not app_one.",
            "application_id": str(app_one.id),
            "service_id": str(svc_two.id),
            "category": "Configuration",
            "severity": "Medium",
        },
    )
    assert cross_svc.status_code == 400

    # Create two incidents across two apps -> unique sequential NEX-INC numbers
    inc1_resp = client.post(
        "/api/v1/incidents",
        headers=auth_headers_for(dev_one),
        json={
            "title": "High latency on checkout queue",
            "description": "Queue depth exceeded threshold on worker nodes.",
            "application_id": str(app_one.id),
            "service_id": str(svc_one.id),
            "category": "Performance",
            "severity": "High",
        },
    )
    assert inc1_resp.status_code == 201
    inc1 = inc1_resp.json()
    assert inc1["incident_number"] == "NEX-INC-000001"
    assert inc1["status"] == "Open"

    inc2_resp = client.post(
        "/api/v1/incidents",
        headers=auth_headers_for(dev_two),
        json={
            "title": "Scheduled export failed",
            "description": "Export cron failed with connection reset.",
            "application_id": str(app_two.id),
            "service_id": str(svc_two.id),
            "category": "Database",
            "severity": "Critical",
        },
    )
    assert inc2_resp.status_code == 201
    inc2 = inc2_resp.json()
    assert inc2["incident_number"] == "NEX-INC-000002"
    assert inc2["incident_number"] != inc1["incident_number"]

    # Admin lists all with pagination & search
    admin_list = client.get(
        "/api/v1/incidents?page=1&page_size=1",
        headers=auth_headers_for(admin),
    ).json()
    assert admin_list["total"] == 2
    assert admin_list["total_pages"] == 2
    assert len(admin_list["items"]) == 1

    search_resp = client.get(
        "/api/v1/incidents?search=NEX-INC-000002",
        headers=auth_headers_for(admin),
    ).json()
    assert search_resp["total"] == 1
    assert search_resp["items"][0]["id"] == inc2["id"]

    # dev_one and viewer_one only see app_one incidents and get 403 on inc2
    v1_list = client.get("/api/v1/incidents", headers=auth_headers_for(viewer_one)).json()
    assert v1_list["total"] == 1
    assert v1_list["items"][0]["id"] == inc1["id"]
    assert (
        client.get(f"/api/v1/incidents/{inc2['id']}", headers=auth_headers_for(dev_one)).status_code
        == 403
    )


def test_incident_assignment_lifecycle_comments_and_history(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Enforces assignment rules, strict Open->Investigating->Resolved->Closed lifecycle, comments, and history."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev_assigned = user_factory(email="dev1@example.com", role=UserRole.DEVELOPER)
    dev_unassigned = user_factory(email="dev2@example.com", role=UserRole.DEVELOPER)
    inactive_dev = user_factory(
        email="inactive-dev@example.com",
        role=UserRole.DEVELOPER,
        is_active=False,
    )
    viewer_assigned = user_factory(email="viewer@example.com", role=UserRole.VIEWER)

    app = application_factory(
        created_by=admin,
        name="Gateway Service",
        assigned_users=[dev_assigned, viewer_assigned],
    )

    admin_headers = auth_headers_for(admin)
    dev_headers = auth_headers_for(dev_assigned)
    viewer_headers = auth_headers_for(viewer_assigned)

    create_resp = client.post(
        "/api/v1/incidents",
        headers=admin_headers,
        json={
            "title": "502 Bad Gateway spikes",
            "description": "Upstream ingress returned intermittent 502 responses.",
            "application_id": str(app.id),
            "category": "Network",
            "severity": "Critical",
        },
    )
    assert create_resp.status_code == 201
    inc_id = create_resp.json()["id"]

    # Reject invalid assignments: unassigned dev, inactive dev, viewer, or non-admin actor
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/assign",
            headers=admin_headers,
            json={"assigned_to": str(dev_unassigned.id)},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/assign",
            headers=admin_headers,
            json={"assigned_to": str(inactive_dev.id)},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/assign",
            headers=admin_headers,
            json={"assigned_to": str(viewer_assigned.id)},
        ).status_code
        == 400
    )
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}/assign",
            headers=dev_headers,
            json={"assigned_to": str(dev_assigned.id)},
        ).status_code
        == 403
    )

    # Valid assignment to assigned active Developer
    assign_ok = client.patch(
        f"/api/v1/incidents/{inc_id}/assign",
        headers=admin_headers,
        json={"assigned_to": str(dev_assigned.id)},
    )
    assert assign_ok.status_code == 200
    assert assign_ok.json()["assigned_to"] == str(dev_assigned.id)

    # Viewer cannot modify incident or add comments
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}",
            headers=viewer_headers,
            json={"severity": "Low"},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/incidents/{inc_id}/comments",
            headers=viewer_headers,
            json={"comment": "Viewer should not comment."},
        ).status_code
        == 403
    )

    # Invalid transitions from Open -> Resolved or Closed must fail with 409
    assert (
        client.post(
            f"/api/v1/incidents/{inc_id}/resolve",
            headers=dev_headers,
            json={
                "root_cause": "Upstream timeout.",
                "resolution_description": "Increased timeout.",
            },
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/incidents/{inc_id}/close",
            headers=admin_headers,
        ).status_code
        == 409
    )

    # Open -> Investigating
    inv_resp = client.patch(
        f"/api/v1/incidents/{inc_id}/status",
        headers=dev_headers,
        json={"status": "Investigating"},
    )
    assert inv_resp.status_code == 200
    assert inv_resp.json()["status"] == "Investigating"

    # Add comment as Developer; Viewer can read comments
    comment_resp = client.post(
        f"/api/v1/incidents/{inc_id}/comments",
        headers=dev_headers,
        json={"comment": "Reproduced upstream connection pool exhaustion."},
    )
    assert comment_resp.status_code == 201
    comments_list = client.get(
        f"/api/v1/incidents/{inc_id}/comments",
        headers=viewer_headers,
    )
    assert comments_list.status_code == 200
    assert len(comments_list.json()) == 1

    # Resolution requires non-empty root cause and resolution description
    bad_resolve = client.post(
        f"/api/v1/incidents/{inc_id}/resolve",
        headers=dev_headers,
        json={"root_cause": "   ", "resolution_description": "   "},
    )
    assert bad_resolve.status_code == 422

    bad_status_resolve = client.patch(
        f"/api/v1/incidents/{inc_id}/status",
        headers=dev_headers,
        json={"status": "Resolved"},
    )
    assert bad_status_resolve.status_code == 400

    # Valid resolution: Investigating -> Resolved
    resolve_resp = client.post(
        f"/api/v1/incidents/{inc_id}/resolve",
        headers=dev_headers,
        json={
            "root_cause": "Upstream keepalive pool exhausted under burst load.",
            "resolution_description": "Scaled ingress pool and tuned keepalive limits.",
        },
    )
    assert resolve_resp.status_code == 200
    resolved_data = resolve_resp.json()
    assert resolved_data["status"] == "Resolved"
    assert resolved_data["resolved_by"] == str(dev_assigned.id)
    assert resolved_data["resolved_at"] is not None

    # Valid closure: Resolved -> Closed
    close_resp = client.post(
        f"/api/v1/incidents/{inc_id}/close",
        headers=admin_headers,
    )
    assert close_resp.status_code == 200
    assert close_resp.json()["status"] == "Closed"
    assert close_resp.json()["closed_at"] is not None

    # Closed incident cannot be modified through normal workflow operations
    assert (
        client.patch(
            f"/api/v1/incidents/{inc_id}",
            headers=admin_headers,
            json={"title": "Cannot edit closed"},
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/api/v1/incidents/{inc_id}/comments",
            headers=admin_headers,
            json={"comment": "Cannot comment after close"},
        ).status_code
        == 409
    )

    # Audit history recorded cleanly; unassigned user rejected with 403
    history_resp = client.get(
        f"/api/v1/incidents/{inc_id}/history",
        headers=viewer_headers,
    )
    assert history_resp.status_code == 200
    actions = [entry["action"] for entry in history_resp.json()]
    assert actions == [
        "created",
        "assigned",
        "status_changed",
        "comment_added",
        "resolved",
        "closed",
    ]
    assert (
        client.get(
            f"/api/v1/incidents/{inc_id}/history",
            headers=auth_headers_for(dev_unassigned),
        ).status_code
        == 403
    )


def test_incident_filtering_sorting_updates_and_unauthenticated_rejection(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Backend filtering, sorting, metadata updates, and 401 checks behave accurately."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev = user_factory(email="dev@example.com", role=UserRole.DEVELOPER)
    app = application_factory(created_by=admin, assigned_users=[dev])
    admin_headers = auth_headers_for(admin)
    dev_headers = auth_headers_for(dev)

    # Unauthenticated access rejected
    assert client.get("/api/v1/applications").status_code == 401
    assert client.get("/api/v1/incidents").status_code == 401

    inc_low = client.post(
        "/api/v1/incidents",
        headers=dev_headers,
        json={
            "title": "Minor UI alignment glitch",
            "description": "Minor visual offset on settings page.",
            "application_id": str(app.id),
            "category": "UI",
            "severity": "Low",
        },
    ).json()
    inc_crit = client.post(
        "/api/v1/incidents",
        headers=dev_headers,
        json={
            "title": "Database connection pool saturation",
            "description": "Primary Postgres connection pool saturated.",
            "application_id": str(app.id),
            "category": "Database",
            "severity": "Critical",
        },
    ).json()

    client.patch(
        f"/api/v1/incidents/{inc_crit['id']}/assign",
        headers=admin_headers,
        json={"assigned_to": str(dev.id)},
    )

    # Filter by severity, category, assigned_to, and sort by severity desc
    filtered = client.get(
        f"/api/v1/incidents?severity=Critical&category=Database&assigned_to={dev.id}",
        headers=dev_headers,
    ).json()
    assert filtered["total"] == 1
    assert filtered["items"][0]["id"] == inc_crit["id"]

    sorted_list = client.get(
        "/api/v1/incidents?sort_by=severity&sort_order=desc",
        headers=dev_headers,
    ).json()
    assert [item["id"] for item in sorted_list["items"]] == [inc_crit["id"], inc_low["id"]]

    # Update incident title and severity and verify audit history
    patch_resp = client.patch(
        f"/api/v1/incidents/{inc_low['id']}",
        headers=dev_headers,
        json={"title": "Updated UI alignment glitch", "severity": "Medium"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["severity"] == "Medium"

    history_actions = [
        h["action"]
        for h in client.get(
            f"/api/v1/incidents/{inc_low['id']}/history",
            headers=dev_headers,
        ).json()
    ]
    assert "title_updated" in history_actions
    assert "severity_changed" in history_actions
