"""Pytest fixtures and test configuration."""

import os
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient

# Provide deterministic test configuration before importing application modules.
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test_db_user:test_db_secret_pw@localhost:5432/nexops_test",
)
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("LOG_LEVEL", "WARNING")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")

from app.main import create_app  # noqa: E402


@pytest.fixture
def client() -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient with clean dependency overrides."""
    app = create_app()
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
