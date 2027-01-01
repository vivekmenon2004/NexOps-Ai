"""Pytest fixtures and isolated test database configuration."""

from collections.abc import Callable, Generator
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, event, make_url, text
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

# Never process documents of a real database from the test suite.
os.environ["KNOWLEDGE_WORKER_ENABLED"] = "false"

from app.core.config import Settings, get_settings  # noqa: E402
from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import create_app  # noqa: E402
import app.models  # noqa: E402, F401
from app.models.application import (  # noqa: E402
    Application,
    ApplicationEnvironment,
    ApplicationService,
    ApplicationUser,
    HealthStatus,
    ServiceType,
)
from app.models.user import User, UserRole  # noqa: E402
from app.api.v1.endpoints.knowledge import get_query_embedding_provider  # noqa: E402
from tests.knowledge_helpers import World  # noqa: E402


@pytest.fixture
def test_settings(tmp_path: Path) -> Settings:
    """Return isolated Settings instance with fast Argon2 test parameters and temp log dir."""
    log_dir = tmp_path / "incident_logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    knowledge_dir = tmp_path / "knowledge"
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
        incident_log_storage_dir=str(log_dir),
        incident_log_max_bytes=5 * 1024 * 1024,
        knowledge_storage_dir=str(knowledge_dir),
        gemini_api_key=None,
    )


def _postgres_test_url() -> str | None:
    """Return TEST_DATABASE_URL after checking that it names a disposable database."""
    url = os.environ.get("TEST_DATABASE_URL")
    if url and not (make_url(url).database or "").endswith("_test"):
        pytest.exit("TEST_DATABASE_URL must name a database ending in '_test'.", returncode=2)
    return url or None


@pytest.fixture
def postgres_url() -> str:
    """Skip tests that need real PostgreSQL features, such as pgvector, on SQLite."""
    url = _postgres_test_url()
    if url is None:
        pytest.skip("Requires PostgreSQL; set TEST_DATABASE_URL.")
    return url


@pytest.fixture
def db_engine() -> Generator[Engine, None, None]:
    """Create a fresh isolated database per test.

    Uses in-memory SQLite by default. Set TEST_DATABASE_URL to run against a disposable
    PostgreSQL database instead; every table in it is dropped after each test, so its name
    must end in "_test".
    """
    test_database_url = _postgres_test_url()
    if test_database_url:
        engine = create_engine(test_database_url)
        with engine.begin() as connection:
            connection.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
            connection.execute(text("DROP SEQUENCE IF EXISTS incident_number_seq"))
            connection.execute(text("CREATE SEQUENCE incident_number_seq"))
        Base.metadata.create_all(bind=engine)
        try:
            yield engine
        finally:
            Base.metadata.drop_all(bind=engine)
            engine.dispose()
        return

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


@pytest.fixture
def application_factory(db_session: Session) -> Callable[..., Application]:
    """Factory fixture to create applications directly in the test DB."""
    counter = 0

    def _create_application(
        *,
        created_by: User,
        name: str | None = None,
        description: str = "Core enterprise operations application.",
        owner: str = "Platform Engineering",
        environment: ApplicationEnvironment = ApplicationEnvironment.PRODUCTION,
        repository_url: str | None = "https://github.com/example/nexops-service",
        health_status: HealthStatus = HealthStatus.HEALTHY,
        is_active: bool = True,
        assigned_users: list[User] | None = None,
    ) -> Application:
        nonlocal counter
        counter += 1
        application = Application(
            name=name or f"Core App {counter}",
            description=description,
            owner=owner,
            environment=environment,
            repository_url=repository_url,
            health_status=health_status,
            is_active=is_active,
            created_by=created_by.id,
        )
        db_session.add(application)
        db_session.flush()

        for member in assigned_users or []:
            db_session.add(
                ApplicationUser(
                    application_id=application.id,
                    user_id=member.id,
                    assigned_by=created_by.id,
                )
            )

        db_session.commit()
        db_session.refresh(application)
        return application

    return _create_application


@pytest.fixture
def service_factory(db_session: Session) -> Callable[..., ApplicationService]:
    """Factory fixture to create services under an application."""
    counter = 0

    def _create_service(
        *,
        application: Application,
        created_by: User,
        name: str | None = None,
        description: str = "Backend microservice component.",
        service_type: ServiceType = ServiceType.API,
        endpoint_url: str | None = "https://api.example.com/v1",
        health_status: HealthStatus = HealthStatus.HEALTHY,
        is_active: bool = True,
    ) -> ApplicationService:
        nonlocal counter
        counter += 1
        service = ApplicationService(
            application_id=application.id,
            name=name or f"Service {counter}",
            description=description,
            service_type=service_type,
            endpoint_url=endpoint_url,
            health_status=health_status,
            is_active=is_active,
            created_by=created_by.id,
        )
        db_session.add(service)
        db_session.commit()
        db_session.refresh(service)
        return service

    return _create_service


@pytest.fixture
def world(
    client: TestClient,
    db_engine: Engine,
    db_session: Session,
    test_settings: Settings,
    user_factory: Callable[..., User],
    application_factory: Callable[..., Application],
    auth_headers_for: Callable[[User], dict[str, str]],
) -> World:
    admin = user_factory(full_name="Ada Admin", role=UserRole.ADMINISTRATOR)
    dev = user_factory(full_name="Dev One", role=UserRole.DEVELOPER)
    dev_two = user_factory(full_name="Dev Two", role=UserRole.DEVELOPER)
    viewer = user_factory(full_name="View One", role=UserRole.VIEWER)
    newcomer = user_factory(full_name="New Comer", role=UserRole.VIEWER)
    payments = application_factory(
        created_by=admin, name="Payments", assigned_users=[dev, dev_two, viewer]
    )
    reporting = application_factory(created_by=admin, name="Reporting")
    world = World(
        client, db_session, sessionmaker(bind=db_engine), test_settings, auth_headers_for,
        admin, dev, dev_two, viewer, newcomer, payments, reporting,
    )
    client.app.dependency_overrides[get_query_embedding_provider] = lambda: world.provider
    return world
