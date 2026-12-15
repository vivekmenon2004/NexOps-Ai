"""Tests for authentication endpoints, JWT security, and token revocation."""

from collections.abc import Callable
from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import jwt
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.user import User, UserRole


def test_successful_registration_assigns_viewer_role_and_hides_password(
    client: TestClient,
    db_session: Session,
) -> None:
    """POST /api/v1/auth/register creates a Viewer user and never returns password hashes."""
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Alice Ops",
            "email": "Alice.Ops@Example.COM",
            "password": "ValidPassword!99",
        },
    )

    assert response.status_code == 201
    payload = response.json()
    assert payload["full_name"] == "Alice Ops"
    assert payload["email"] == "alice.ops@example.com"
    assert payload["role"] == "Viewer"
    assert payload["is_active"] is True
    assert "hashed_password" not in payload
    assert "password" not in payload

    db_user = db_session.scalar(select(User).where(User.email == "alice.ops@example.com"))
    assert db_user is not None
    assert db_user.role == UserRole.VIEWER
    assert db_user.hashed_password.startswith("$argon2")
    assert db_user.hashed_password != "ValidPassword!99"


def test_registration_rejects_role_assignment_attempt(client: TestClient) -> None:
    """Public registration must reject attempts to supply an elevated role."""
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Privilege Escalator",
            "email": "escalator@example.com",
            "password": "ValidPassword!99",
            "role": "Administrator",
        },
    )

    assert response.status_code == 422


def test_duplicate_email_registration_is_rejected(
    client: TestClient,
    user_factory: Callable[..., User],
) -> None:
    """Duplicate email registration (case-insensitive) must return 409 Conflict."""
    user_factory(email="duplicate@example.com")

    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Duplicate User",
            "email": "DUPLICATE@example.com",
            "password": "ValidPassword!99",
        },
    )

    assert response.status_code == 409
    assert "already exists" in response.json()["detail"].lower()


def test_weak_password_is_rejected_without_leaking_plaintext(client: TestClient) -> None:
    """Registration rejects weak passwords and redacts password input from validation errors."""
    weak_secret = "weak123"
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Weak Pass User",
            "email": "weakpass@example.com",
            "password": weak_secret,
        },
    )

    assert response.status_code == 422
    assert weak_secret not in response.text


def test_successful_login_issues_jwt_and_supports_remember_me(
    client: TestClient,
    user_factory: Callable[..., User],
    test_settings: Settings,
) -> None:
    """POST /api/v1/auth/login authenticates valid credentials and respects remember_me."""
    user = user_factory(
        full_name="Dev Engineer",
        email="dev@example.com",
        password="StrongPassword!1",
        role=UserRole.DEVELOPER,
    )

    standard_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "DEV@example.com", "password": "StrongPassword!1"},
    )
    assert standard_resp.status_code == 200
    standard_data = standard_resp.json()
    assert standard_data["token_type"] == "bearer"
    assert standard_data["expires_in"] == test_settings.jwt_access_token_expire_minutes * 60
    assert standard_data["user"]["id"] == str(user.id)
    assert standard_data["user"]["role"] == "Developer"
    assert "hashed_password" not in standard_data["user"]

    remember_resp = client.post(
        "/api/v1/auth/login",
        json={
            "email": "dev@example.com",
            "password": "StrongPassword!1",
            "remember_me": True,
        },
    )
    assert remember_resp.status_code == 200
    assert remember_resp.json()["expires_in"] == test_settings.jwt_remember_me_expire_minutes * 60


def test_invalid_password_and_unknown_email_return_generic_error(
    client: TestClient,
    user_factory: Callable[..., User],
) -> None:
    """Invalid password and unknown email must both return generic 401 error."""
    user_factory(email="known@example.com", password="CorrectPassword!1")

    wrong_pw_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "known@example.com", "password": "WrongPassword!1"},
    )
    unknown_email_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "unknown@example.com", "password": "WrongPassword!1"},
    )

    assert wrong_pw_resp.status_code == 401
    assert unknown_email_resp.status_code == 401
    assert wrong_pw_resp.json() == unknown_email_resp.json()
    assert wrong_pw_resp.json()["detail"] == "Invalid email or password."


def test_authenticated_profile_retrieval_and_logout_revocation(
    client: TestClient,
    user_factory: Callable[..., User],
) -> None:
    """GET /auth/me returns profile, and POST /auth/logout revokes the token server-side."""
    user_factory(
        full_name="Viewer User",
        email="viewer@example.com",
        password="ViewerPassword!1",
        role=UserRole.VIEWER,
    )

    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "viewer@example.com", "password": "ViewerPassword!1"},
    )
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    me_resp = client.get("/api/v1/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "viewer@example.com"
    assert me_resp.json()["role"] == "Viewer"

    logout_resp = client.post("/api/v1/auth/logout", headers=headers)
    assert logout_resp.status_code == 200
    assert "revoked" in logout_resp.json()["message"].lower()

    after_logout_resp = client.get("/api/v1/auth/me", headers=headers)
    assert after_logout_resp.status_code == 401


def test_unauthorized_requests_rejected(client: TestClient) -> None:
    """Protected endpoints must reject requests lacking Bearer credentials with 401."""
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.post("/api/v1/auth/logout").status_code == 401
    assert client.get("/api/v1/users").status_code == 401


def test_invalid_jwt_rejected(client: TestClient, test_settings: Settings) -> None:
    """Malformed tokens and tokens signed with the wrong key must be rejected."""
    malformed_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert malformed_resp.status_code == 401

    now = datetime.now(timezone.utc)
    wrong_key_token = jwt.encode(
        {
            "sub": str(uuid.uuid4()),
            "jti": str(uuid.uuid4()),
            "role": "Viewer",
            "type": "access",
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(minutes=15)).timestamp()),
        },
        "completely-different-signing-secret-key-123456",
        algorithm=test_settings.jwt_algorithm,
    )
    wrong_sig_resp = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {wrong_key_token}"},
    )
    assert wrong_sig_resp.status_code == 401


def test_expired_jwt_rejected(
    client: TestClient,
    user_factory: Callable[..., User],
    test_settings: Settings,
) -> None:
    """Expired JWT tokens must be rejected with 401 Unauthorized."""
    user = user_factory(email="expired@example.com", role=UserRole.VIEWER)
    past = datetime.now(timezone.utc) - timedelta(minutes=10)
    expired_token = jwt.encode(
        {
            "sub": str(user.id),
            "jti": str(uuid.uuid4()),
            "role": user.role.value,
            "type": "access",
            "iat": int((past - timedelta(minutes=30)).timestamp()),
            "exp": int(past.timestamp()),
        },
        test_settings.jwt_secret_key,
        algorithm=test_settings.jwt_algorithm,
    )

    response = client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert response.status_code == 401


def test_inactive_account_rejected_on_login_and_existing_token(
    client: TestClient,
    user_factory: Callable[..., User],
    auth_headers_for: Callable[[User], dict[str, str]],
    db_session: Session,
) -> None:
    """Inactive users cannot log in, and previously issued tokens fail after deactivation."""
    inactive_user = user_factory(
        email="inactive@example.com",
        password="StrongPassword!1",
        is_active=False,
    )
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "inactive@example.com", "password": "StrongPassword!1"},
    )
    assert login_resp.status_code == 403

    active_user = user_factory(
        email="deactivated-later@example.com",
        password="StrongPassword!1",
        role=UserRole.DEVELOPER,
        is_active=True,
    )
    headers = auth_headers_for(active_user)
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

    active_user.is_active = False
    db_session.commit()

    deactivated_resp = client.get("/api/v1/auth/me", headers=headers)
    assert deactivated_resp.status_code == 403
