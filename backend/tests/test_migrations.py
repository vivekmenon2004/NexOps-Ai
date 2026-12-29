"""Migration tests against a disposable PostgreSQL database."""

from collections.abc import Generator

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import Engine, create_engine, inspect, text

from app.core.config import get_settings


@pytest.fixture
def empty_database(
    postgres_url: str, monkeypatch: pytest.MonkeyPatch
) -> Generator[Engine, None, None]:
    """Provide an empty schema and point Alembic at it."""
    engine = create_engine(postgres_url)

    def reset() -> None:
        with engine.begin() as connection:
            connection.execute(text("DROP SCHEMA public CASCADE"))
            connection.execute(text("CREATE SCHEMA public"))

    reset()
    monkeypatch.setenv("DATABASE_URL", postgres_url)
    get_settings.cache_clear()
    try:
        yield engine
    finally:
        get_settings.cache_clear()
        reset()
        engine.dispose()


def test_knowledge_migration_preserves_data_and_is_reversible(empty_database: Engine) -> None:
    config = Config("alembic.ini")
    command.upgrade(config, "20261215_0002")
    with empty_database.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, full_name, email, hashed_password) "
                "VALUES (gen_random_uuid(), 'Existing', 'existing@example.com', 'x')"
            )
        )

    for _ in range(2):
        command.upgrade(config, "head")
        command.check(config)  # Fails if the models and migrations differ.
        with empty_database.connect() as connection:
            assert connection.scalar(text("SELECT '[1,0]'::vector <=> '[0,1]'::vector")) == 1
        command.downgrade(config, "20261215_0002")
        tables = inspect(empty_database).get_table_names()
        assert "knowledge_documents" not in tables and "document_chunks" not in tables

    with empty_database.connect() as connection:
        assert connection.scalar(text("SELECT count(*) FROM users")) == 1
