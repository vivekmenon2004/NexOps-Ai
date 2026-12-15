"""Pytest fixtures and isolated test database configuration."""

from collections.abc import Callable, Generator
import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

# Provide deterministic test configuration before importing application modules.
os.environ.setdefault(
    "DATABASE_URL",
    "postgresql+psycopg://test_db_user:test_db_secret_pw@localhost:5432/nexops_test",
)
os.environ.setdefault("ENVIRONMENT", "test")
os.environ.setdefault("LOG_LEVEL", "WARNING")
os.environ.setdefault("CORS_ORIGINS", "http://localhost:3000")
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "test-only-jwt-secret-key-at-least-32-chars-long-9999",
)

from app.core.config import Settings, get_settings  # noqa: E402
from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import create_app  # noqa: E402
import app.models  # noqa: E402, F401
from app.models.user import User, UserRole  # noqa: E402


@pytest.fixture
def test_settings() -> Settings:
    """Return isolated Settings instance with fast Argon2 test parameters."""
    return Settings(
        environment="test",
        log_level="WARNING",
        database_url="postgresql+psycopg://test_db_user:test_db_secret_pw@localhost:5432/nexops_test",
        cors_origins="http://localhost:3000",
        jwt_secret_key="test-only-jwt-secret-key-at-least-32-chars-long-9999",
        jwt_algorithm="HS256",
        jwt_access_token_expire_minutes=30,
        jwt_remember_me_expire_minutes=1440,
        argon2_time_cost=1,
        argon2_memory_cost=8192,
        argon2_parallelism=1,
    )


@pytest.fixture
def db_engine() -> Generator[Engine, None, None]:
    """Create a fresh isolated in-memory SQLite database per test."""
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture
def db_session(db_engine: Engine) -> Generator[Session, None, None]:
    """Yield an isolated SQLAlchemy Session bound to the test database."""
    testing_session_local = sessionmaker(
        bind=db_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    session = testing_session_local()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client(
    db_session: Session,
    test_settings: Settings,
) -> Generator[TestClient, None, None]:
    """Provide a FastAPI TestClient wired to the isolated test DB and settings."""
    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    def override_get_settings() -> Settings:
        return test_settings

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_settings] = override_get_settings

    with TestClient(app) as test_client:
        yield test_client

    app.dependency_overrides.clear()


@pytest.fixture
def user_factory(db_session: Session, test_settings: Settings) -> Callable[..., User]:
    """Factory fixture to create users with specified roles and status."""
    counter = 0

    def _create_user(
        *,
        full_name: str = "Test User",
        email: str | None = None,
        password: str = "StrongPass!123",
        role: UserRole = UserRole.VIEWER,
        is_active: bool = True,
        is_verified: bool = True,
    ) -> User:
        nonlocal counter
        counter += 1
        user_email = (email or f"user{counter}@example.com").strip().lower()
        user = User(
            full_name=full_name,
            email=user_email,
            hashed_password=hash_password(password, test_settings),
            role=role,
            is_active=is_active,
            is_verified=is_verified,
        )
        db_session.add(user)
        db_session.commit()
        db_session.refresh(user)
        return user

    return _create_user


@pytest.fixture
def auth_headers_for(test_settings: Settings) -> Callable[[User], dict[str, str]]:
    """Create Authorization Bearer headers for a test user."""

    def _make_headers(user: User) -> dict[str, str]:
        issued = create_access_token(
            user_id=user.id,
            role=user.role.value,
            settings=test_settings,
        )
        return {"Authorization": f"Bearer {issued.token}"}

    return _make_headers
