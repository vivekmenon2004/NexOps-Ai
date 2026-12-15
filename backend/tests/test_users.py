"""Tests for Administrator user management APIs and RBAC enforcement."""

from collections.abc import Callable
import uuid

from fastapi.testclient import TestClient

from app.models.user import User, UserRole


def test_administrator_can_list_and_get_users(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Administrators can list users with pagination and retrieve individual profiles."""
    admin = user_factory(full_name="Admin User", email="admin@example.com", role=UserRole.ADMINISTRATOR)
    dev = user_factory(full_name="Dev User", email="dev@example.com", role=UserRole.DEVELOPER)
    viewer = user_factory(full_name="Viewer User", email="viewer@example.com", role=UserRole.VIEWER)

    headers = auth_headers_for(admin)
    list_resp = client.get("/api/v1/users?page=1&page_size=2", headers=headers)
    assert list_resp.status_code == 200
    data = list_resp.json()
    assert data["total"] == 3
    assert data["page"] == 1
    assert data["page_size"] == 2
    assert data["total_pages"] == 2
    assert len(data["items"]) == 2
    for item in data["items"]:
        assert "hashed_password" not in item

    detail_resp = client.get(f"/api/v1/users/{dev.id}", headers=headers)
    assert detail_resp.status_code == 200
    assert detail_resp.json()["email"] == "dev@example.com"
    assert detail_resp.json()["role"] == "Developer"

    missing_resp = client.get(f"/api/v1/users/{uuid.uuid4()}", headers=headers)
    assert missing_resp.status_code == 404
    assert viewer.id != admin.id


def test_developer_cannot_access_user_management(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Developers must receive 403 Forbidden on all user management endpoints."""
    dev = user_factory(email="dev@example.com", role=UserRole.DEVELOPER)
    target = user_factory(email="target@example.com", role=UserRole.VIEWER)
    headers = auth_headers_for(dev)

    assert client.get("/api/v1/users", headers=headers).status_code == 403
    assert client.get(f"/api/v1/users/{target.id}", headers=headers).status_code == 403
    assert (
        client.patch(
            f"/api/v1/users/{target.id}/role",
            headers=headers,
            json={"role": "Administrator"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/users/{target.id}/status",
            headers=headers,
            json={"is_active": False},
        ).status_code
        == 403
    )


def test_viewer_cannot_access_user_management(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Viewers must receive 403 Forbidden on all user management endpoints."""
    viewer = user_factory(email="viewer@example.com", role=UserRole.VIEWER)
    target = user_factory(email="target@example.com", role=UserRole.VIEWER)
    headers = auth_headers_for(viewer)

    assert client.get("/api/v1/users", headers=headers).status_code == 403
    assert client.get(f"/api/v1/users/{target.id}", headers=headers).status_code == 403
    assert (
        client.patch(
            f"/api/v1/users/{target.id}/role",
            headers=headers,
            json={"role": "Developer"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/users/{target.id}/status",
            headers=headers,
            json={"is_active": False},
        ).status_code
        == 403
    )


def test_administrator_can_change_user_role_and_status(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Administrators can promote/demote roles and deactivate/reactivate non-last-admin users."""
    admin = user_factory(email="admin@example.com", role=UserRole.ADMINISTRATOR)
    target = user_factory(email="member@example.com", role=UserRole.VIEWER)
    admin_headers = auth_headers_for(admin)

    promote_resp = client.patch(
        f"/api/v1/users/{target.id}/role",
        headers=admin_headers,
        json={"role": "Developer"},
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["role"] == "Developer"

    deactivate_resp = client.patch(
        f"/api/v1/users/{target.id}/status",
        headers=admin_headers,
        json={"is_active": False},
    )
    assert deactivate_resp.status_code == 200
    assert deactivate_resp.json()["is_active"] is False

    # Deactivated user's token must now be rejected.
    target_headers = auth_headers_for(target)
    assert client.get("/api/v1/auth/me", headers=target_headers).status_code == 403

    reactivate_resp = client.patch(
        f"/api/v1/users/{target.id}/status",
        headers=admin_headers,
        json={"is_active": True},
    )
    assert reactivate_resp.status_code == 200
    assert reactivate_resp.json()["is_active"] is True


def test_cannot_remove_or_deactivate_last_active_administrator(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> None:
    """Last active Administrator cannot be demoted or deactivated, unless another active admin exists."""
    only_admin = user_factory(email="only-admin@example.com", role=UserRole.ADMINISTRATOR)
    inactive_admin = user_factory(
        email="inactive-admin@example.com",
        role=UserRole.ADMINISTRATOR,
        is_active=False,
    )
    assert inactive_admin.is_active is False

    headers = auth_headers_for(only_admin)

    # Attempt to demote the sole active admin -> 409 Conflict
    demote_resp = client.patch(
        f"/api/v1/users/{only_admin.id}/role",
        headers=headers,
        json={"role": "Developer"},
    )
    assert demote_resp.status_code == 409

    # Attempt to deactivate the sole active admin -> 409 Conflict
    deactivate_resp = client.patch(
        f"/api/v1/users/{only_admin.id}/status",
        headers=headers,
        json={"is_active": False},
    )
    assert deactivate_resp.status_code == 409

    # Create a second active admin; now demoting the first admin succeeds.
    second_admin = user_factory(email="second-admin@example.com", role=UserRole.ADMINISTRATOR)
    demote_ok = client.patch(
        f"/api/v1/users/{only_admin.id}/role",
        headers=auth_headers_for(second_admin),
        json={"role": "Developer"},
    )
    assert demote_ok.status_code == 200
    assert demote_ok.json()["role"] == "Developer"
