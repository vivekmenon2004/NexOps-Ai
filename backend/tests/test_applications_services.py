"""Tests for Application Management, Application User Assignments, and Services."""

from collections.abc import Callable
import uuid

from fastapi.testclient import TestClient

from app.models.application import Application, ApplicationEnvironment
from app.models.user import User, UserRole


def test_administrator_creates_application_and_rejects_duplicates_or_invalid_data(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Administrators can create applications; duplicates, invalid URLs, and non-admins are rejected."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev = user_factory(email="dev@example.com", role=UserRole.DEVELOPER)
    admin_headers = auth_headers_for(admin)
    dev_headers = auth_headers_for(dev)

    create_resp = client.post(
        "/api/v1/applications",
        headers=admin_headers,
        json={
            "name": "Billing Gateway",
            "description": "Handles subscription billing and invoicing.",
            "owner": "Payments Team",
            "environment": "Production",
            "repository_url": "https://github.com/nexops/billing",
            "health_status": "Healthy",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["name"] == "Billing Gateway"
    assert created["environment"] == "Production"
    assert created["health_status"] == "Healthy"
    assert created["is_active"] is True

    # Case-insensitive duplicate (name, environment) rejected with 409
    dup_resp = client.post(
        "/api/v1/applications",
        headers=admin_headers,
        json={
            "name": "billing gateway",
            "description": "Duplicate billing gateway attempt.",
            "owner": "Payments Team",
            "environment": "Production",
        },
    )
    assert dup_resp.status_code == 409

    # Invalid repository URL rejected with 422
    bad_url_resp = client.post(
        "/api/v1/applications",
        headers=admin_headers,
        json={
            "name": "Bad URL App",
            "description": "Tests invalid repo URL validation.",
            "owner": "Core Team",
            "environment": "Staging",
            "repository_url": "javascript:alert(1)",
        },
    )
    assert bad_url_resp.status_code == 422

    # Developer cannot create applications (restricted to Administrator)
    dev_create_resp = client.post(
        "/api/v1/applications",
        headers=dev_headers,
        json={
            "name": "Unauthorized Dev App",
            "description": "Developers should not create apps.",
            "owner": "Dev Team",
            "environment": "Development",
        },
    )
    assert dev_create_resp.status_code == 403


def test_application_access_control_and_assignments(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Admins see all apps; Developers and Viewers see only assigned apps and follow RBAC rules."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev_assigned = user_factory(email="dev1@example.com", role=UserRole.DEVELOPER)
    dev_unassigned = user_factory(email="dev2@example.com", role=UserRole.DEVELOPER)
    viewer_assigned = user_factory(email="viewer1@example.com", role=UserRole.VIEWER)
    viewer_unassigned = user_factory(email="viewer2@example.com", role=UserRole.VIEWER)
    inactive_dev = user_factory(
        email="inactive-dev@example.com",
        role=UserRole.DEVELOPER,
        is_active=False,
    )

    app_one = application_factory(
        created_by=admin,
        name="Orders Platform",
        environment=ApplicationEnvironment.PRODUCTION,
        assigned_users=[dev_assigned, viewer_assigned],
    )
    app_two = application_factory(
        created_by=admin,
        name="Internal Analytics",
        environment=ApplicationEnvironment.STAGING,
    )

    admin_headers = auth_headers_for(admin)
    assert client.get("/api/v1/applications", headers=admin_headers).json()["total"] == 2

    # Assigned developer sees only app_one
    dev1_list = client.get("/api/v1/applications", headers=auth_headers_for(dev_assigned)).json()
    assert dev1_list["total"] == 1
    assert dev1_list["items"][0]["id"] == str(app_one.id)

    # Unassigned developer and unassigned viewer cannot view app_one
    assert (
        client.get(f"/api/v1/applications/{app_one.id}", headers=auth_headers_for(dev_unassigned)).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/applications/{app_one.id}", headers=auth_headers_for(viewer_unassigned)).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/applications/{app_two.id}", headers=auth_headers_for(viewer_assigned)).status_code
        == 403
    )

    # Viewer cannot modify assigned application
    assert (
        client.patch(
            f"/api/v1/applications/{app_one.id}/status",
            headers=auth_headers_for(viewer_assigned),
            json={"health_status": "Down"},
        ).status_code
        == 403
    )

    # Assigned developer can update operational fields/status, but not name/owner/environment
    assert (
        client.patch(
            f"/api/v1/applications/{app_one.id}",
            headers=auth_headers_for(dev_assigned),
            json={"description": "Updated operational summary by developer."},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/v1/applications/{app_one.id}",
            headers=auth_headers_for(dev_assigned),
            json={"name": "Hijacked Name"},
        ).status_code
        == 403
    )

    # Inactive user cannot be assigned
    inactive_assign_resp = client.post(
        f"/api/v1/applications/{app_two.id}/assignments",
        headers=admin_headers,
        json={"user_id": str(inactive_dev.id)},
    )
    assert inactive_assign_resp.status_code == 400

    # Administrator assigns dev_unassigned to app_two; duplicate is rejected with 409
    assign_ok = client.post(
        f"/api/v1/applications/{app_two.id}/assignments",
        headers=admin_headers,
        json={"user_id": str(dev_unassigned.id)},
    )
    assert assign_ok.status_code == 201
    dup_assign = client.post(
        f"/api/v1/applications/{app_two.id}/assignments",
        headers=admin_headers,
        json={"user_id": str(dev_unassigned.id)},
    )
    assert dup_assign.status_code == 409

    # Now dev_unassigned can view app_two
    assert (
        client.get(f"/api/v1/applications/{app_two.id}", headers=auth_headers_for(dev_unassigned)).status_code
        == 200
    )

    # Removing assignment revokes access; soft deactivation preserves app record
    assert (
        client.delete(
            f"/api/v1/applications/{app_two.id}/assignments/{dev_unassigned.id}",
            headers=admin_headers,
        ).status_code
        == 200
    )
    assert (
        client.get(f"/api/v1/applications/{app_two.id}", headers=auth_headers_for(dev_unassigned)).status_code
        == 403
    )

    deactivate_resp = client.delete(
        f"/api/v1/applications/{app_two.id}",
        headers=admin_headers,
    )
    assert deactivate_resp.status_code == 200
    assert deactivate_resp.json()["is_active"] is False


def test_service_creation_listing_update_and_access_control(
    client: TestClient,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Services inherit parent application permissions and validate application references."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev_assigned = user_factory(email="dev1@example.com", role=UserRole.DEVELOPER)
    dev_unassigned = user_factory(email="dev2@example.com", role=UserRole.DEVELOPER)
    viewer_assigned = user_factory(email="viewer1@example.com", role=UserRole.VIEWER)

    app_active = application_factory(
        created_by=admin,
        name="Checkout Platform",
        assigned_users=[dev_assigned, viewer_assigned],
    )
    app_inactive = application_factory(
        created_by=admin,
        name="Legacy Archive",
        is_active=False,
    )

    # Invalid application reference rejected
    missing_app_resp = client.post(
        f"/api/v1/applications/{uuid.uuid4()}/services",
        headers=auth_headers_for(admin),
        json={
            "name": "Auth API",
            "description": "Token validation microservice.",
            "service_type": "API",
        },
    )
    assert missing_app_resp.status_code == 404

    inactive_app_resp = client.post(
        f"/api/v1/applications/{app_inactive.id}/services",
        headers=auth_headers_for(admin),
        json={
            "name": "Legacy Worker",
            "description": "Background worker.",
            "service_type": "Worker",
        },
    )
    assert inactive_app_resp.status_code == 409

    # Assigned developer creates service
    create_svc_resp = client.post(
        f"/api/v1/applications/{app_active.id}/services",
        headers=auth_headers_for(dev_assigned),
        json={
            "name": "Checkout API",
            "description": "Handles checkout orchestration.",
            "service_type": "API",
            "endpoint_url": "https://checkout.example.com/api",
            "health_status": "Healthy",
        },
    )
    assert create_svc_resp.status_code == 201
    svc_id = create_svc_resp.json()["id"]

    # Assigned viewer can list & read, but cannot create/update/deactivate
    list_resp = client.get(
        f"/api/v1/applications/{app_active.id}/services",
        headers=auth_headers_for(viewer_assigned),
    )
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 1

    assert (
        client.post(
            f"/api/v1/applications/{app_active.id}/services",
            headers=auth_headers_for(viewer_assigned),
            json={
                "name": "Viewer Service",
                "description": "Should be rejected.",
                "service_type": "Backend",
            },
        ).status_code
        == 403
    )

    # Unassigned developer rejected on list and direct service lookup
    assert (
        client.get(
            f"/api/v1/applications/{app_active.id}/services",
            headers=auth_headers_for(dev_unassigned),
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/services/{svc_id}",
            headers=auth_headers_for(dev_unassigned),
        ).status_code
        == 403
    )

    # Assigned developer can update manual health status and deactivate service
    patch_svc = client.patch(
        f"/api/v1/services/{svc_id}",
        headers=auth_headers_for(dev_assigned),
        json={"health_status": "Degraded"},
    )
    assert patch_svc.status_code == 200
    assert patch_svc.json()["health_status"] == "Degraded"

    deactivate_svc = client.delete(
        f"/api/v1/services/{svc_id}",
        headers=auth_headers_for(dev_assigned),
    )
    assert deactivate_svc.status_code == 200
    assert deactivate_svc.json()["is_active"] is False
