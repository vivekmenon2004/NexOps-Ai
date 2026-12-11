"""Tests for liveness and readiness health endpoints."""

from collections.abc import Generator
from unittest.mock import MagicMock

from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.db.session import get_db


def test_liveness_returns_ok(client: TestClient) -> None:
    """GET /api/v1/health/live should confirm the API process is running."""
    response = client.get("/api/v1/health/live")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "nexops-backend"
    assert "version" in payload


def test_readiness_returns_ready_when_database_is_reachable(client: TestClient) -> None:
    """GET /api/v1/health/ready should return 200 when SELECT 1 succeeds."""
    mock_session = MagicMock()
    mock_session.execute.return_value = 1

    def override_get_db() -> Generator[MagicMock, None, None]:
        yield mock_session

    client.app.dependency_overrides[get_db] = override_get_db

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "service": "nexops-backend",
        "database": "connected",
    }
    mock_session.execute.assert_called_once()


def test_readiness_returns_503_and_hides_credentials_when_database_fails(
    client: TestClient,
) -> None:
    """GET /api/v1/health/ready should return 503 without leaking DB credentials."""
    mock_session = MagicMock()
    mock_session.execute.side_effect = OperationalError(
        "SELECT 1",
        {},
        Exception("connection failed for test_db_user:test_db_secret_pw@db:5432"),
    )

    def override_get_db() -> Generator[MagicMock, None, None]:
        yield mock_session

    client.app.dependency_overrides[get_db] = override_get_db

    response = client.get("/api/v1/health/ready")

    assert response.status_code == 503
    assert response.json() == {
        "status": "not_ready",
        "service": "nexops-backend",
        "database": "unavailable",
    }
    raw_body = response.text
    assert "test_db_secret_pw" not in raw_body
    assert "test_db_user" not in raw_body
    assert "OperationalError" not in raw_body
