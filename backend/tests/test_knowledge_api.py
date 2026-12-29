"""API, worker, access-control, and vector search tests for the knowledge base."""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.api.v1.endpoints.knowledge import get_query_embedding_provider
from app.core.config import Settings
from app.models.application import Application, ApplicationUser
from app.models.knowledge import DocumentChunk, DocumentStatus, KnowledgeDocument
from app.models.user import User, UserRole
from app.services.knowledge.processing import claim_next_document, process_document
from app.services.knowledge.storage import get_document_storage
from tests.knowledge_helpers import FakeEmbeddingProvider, make_pdf

BASE = "/api/v1/knowledge"
UNSET: Any = object()


@dataclass
class World:
    """Users, two applications, and helpers. Only Payments is assigned to dev and viewer."""

    client: TestClient
    db: Session
    factory: sessionmaker[Session]
    settings: Settings
    headers: Callable[[User], dict[str, str]]
    admin: User
    dev: User
    dev_two: User
    viewer: User
    newcomer: User
    payments: Application
    reporting: Application
    provider: FakeEmbeddingProvider = field(default_factory=FakeEmbeddingProvider)

    def call(self, user: User, method: str, path: str, expected: int = 200, **kw: Any) -> Any:
        response = self.client.request(
            method, f"{BASE}{path}", headers=self.headers(user), **kw
        )
        assert response.status_code == expected, response.text
        return response.json() if "json" in response.headers["content-type"] else response

    def upload(
        self,
        user: User,
        *,
        name: str = "guide.md",
        data: bytes = b"# Database\nRestart the database.",
        content_type: str = "application/octet-stream",
        app: Application | None = UNSET,
        title: str | None = None,
        expected: int = 201,
    ) -> Any:
        application = self.payments if app is UNSET else app
        form = {"title": title} if title else {}
        if application is not None:
            form["application_id"] = str(application.id)
        return self.call(
            user, "POST", "/documents", expected,
            data=form, files={"file": (name, data, content_type)},
        )

    def work(self, provider: FakeEmbeddingProvider | None = UNSET) -> int:
        """Process everything that is queued, as the background worker would."""
        count = 0
        while True:
            with self.factory() as db:
                job = claim_next_document(db)
            if job is None:
                self.db.expire_all()
                return count
            process_document(
                self.factory, job,
                storage=get_document_storage(self.settings),
                provider=self.provider if provider is UNSET else provider,
                settings=self.settings,
            )
            count += 1

    def files(self) -> list[Path]:
        return [p for p in Path(self.settings.knowledge_storage_dir).rglob("*") if p.is_file()]

    def chunk_count(self) -> int:
        self.db.expire_all()
        return self.db.scalar(select(func.count(DocumentChunk.id))) or 0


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


# --- Upload validation --------------------------------------------------------------------


@pytest.mark.parametrize(
    ("name", "data", "content_type", "file_type"),
    [
        ("Run Book.pdf", make_pdf(["Database restore"]), "application/pdf", "pdf"),
        ("notes.txt", b"Network notes", "text/plain", "txt"),
        ("README.MD", b"# Payment API", "text/markdown", "md"),
    ],
)
def test_supported_formats_are_processed(
    world: World, name: str, data: bytes, content_type: str, file_type: str
) -> None:
    created = world.upload(world.dev, name=name, data=data, content_type=content_type)
    assert created["status"] == "Pending"
    assert created["file_type"] == file_type
    assert created["file_size"] == len(data)
    assert "storage" not in str(created).lower() and "sha" not in str(created).lower()

    assert world.work() == 1
    detail = world.call(world.viewer, "GET", f"/documents/{created['id']}")
    assert detail["status"] == "Completed"
    assert detail["chunk_count"] == 1
    assert detail["extracted_characters"] > 0
    assert (detail["embedding_model"], detail["embedding_dimension"]) == (
        "gemini-embedding-2", 768,
    )
    assert detail["content_preview"]


def test_title_defaults_to_filename(world: World) -> None:
    assert world.upload(world.dev, name="Run Book v2.md")["title"] == "Run Book v2"
    named = world.upload(world.dev, data=b"other", title="  My \x00 title ")
    assert named["title"] == "My title"


@pytest.mark.parametrize(
    ("name", "data", "content_type", "status"),
    [
        ("tool.exe", b"MZ\x90", "application/octet-stream", 400),
        ("page.docx", b"PK\x03\x04", "application/octet-stream", 400),
        ("fake.pdf", b"MZ this is not a pdf", "application/pdf", 400),
        ("fake.txt", b"\x7fELF\x00\x01\x02", "text/plain", 400),
        ("fake.md", b"%PDF-1.4 text", "application/pdf", 400),
        ("empty.txt", b"", "text/plain", 400),
        ("blank.txt", b"  \n\t ", "text/plain", 400),
        ("../../etc/passwd.txt", b"text", "text/plain", 400),
        ("..\\evil.txt", b"text", "text/plain", 400),
    ],
)
def test_invalid_uploads_are_rejected(
    world: World, name: str, data: bytes, content_type: str, status: int
) -> None:
    world.upload(world.dev, name=name, data=data, content_type=content_type, expected=status)
    assert world.files() == []
    assert world.call(world.admin, "GET", "/documents")["total"] == 0


def test_oversized_upload_is_rejected(world: World) -> None:
    world.settings.knowledge_max_file_bytes = 100
    world.upload(world.dev, data=b"x" * 100)
    world.upload(world.dev, data=b"y" * 101, expected=413)


def test_duplicates_are_rejected_per_application(world: World) -> None:
    world.upload(world.dev)
    error = world.upload(world.dev_two, name="copy.md", expected=409)
    assert "already been uploaded" in error["detail"]
    world.upload(world.admin, app=world.reporting)
    world.upload(world.admin, app=None)
    world.upload(world.admin, app=None, expected=409)
    assert len(world.files()) == 3


# --- Processing ---------------------------------------------------------------------------


def test_failed_extraction_is_reported_and_retryable(world: World) -> None:
    document = world.upload(world.dev, name="scan.pdf", data=make_pdf([""]))
    world.work()
    detail = world.call(world.dev, "GET", f"/documents/{document['id']}")
    assert detail["status"] == "Failed"
    assert "Scanned documents" in detail["processing_error"]
    assert detail["can_retry"] is True
    assert world.chunk_count() == 0


def test_embedding_failure_then_successful_retry(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work(None)
    failed = world.call(world.dev, "GET", path)
    assert failed["status"] == "Failed" and "GEMINI_API_KEY" in failed["processing_error"]
    assert failed["extracted_characters"] > 0

    world.call(world.dev, "POST", f"{path}/retry")
    world.work(FakeEmbeddingProvider(error="Quota reached."))
    assert world.call(world.dev, "GET", path)["processing_error"] == "Quota reached."
    assert world.chunk_count() == 0

    assert world.call(world.dev, "POST", f"{path}/retry")["status"] == "Pending"
    world.work()
    done = world.call(world.dev, "GET", path)
    assert (done["status"], done["processing_error"], done["can_retry"]) == (
        "Completed", None, False,
    )
    world.call(world.dev, "POST", f"{path}/retry", 409)


def test_unexpected_errors_do_not_leak_details(world: World) -> None:
    class BrokenProvider(FakeEmbeddingProvider):
        def generate_embeddings(self, texts: list[str], *, title: str) -> list[list[float]]:
            raise RuntimeError("password=hunter2 at /var/lib/nexops")

    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work(BrokenProvider())
    error = world.call(world.dev, "GET", path)["processing_error"]
    assert "unexpected error" in error and "hunter2" not in error


def test_missing_file_fails_safely(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    for file in world.files():
        file.unlink()
    world.work()
    assert "unavailable" in world.call(world.dev, "GET", path)["processing_error"]
    world.call(world.dev, "GET", f"{path}/download", 404)


def test_long_document_is_stored_in_order_across_batches(world: World) -> None:
    world.settings.knowledge_chunk_size_tokens = 100
    world.settings.knowledge_chunk_overlap_tokens = 20
    world.settings.gemini_embedding_batch_size = 2
    text = " ".join(f"word{n:04d}" for n in range(400)).encode()
    document = world.upload(world.dev, name="long.txt", data=text)
    world.work()
    chunks = world.db.scalars(
        select(DocumentChunk).order_by(DocumentChunk.chunk_index)
    ).all()
    assert len(chunks) > 5
    assert [chunk.chunk_index for chunk in chunks] == list(range(len(chunks)))
    assert chunks[0].content.startswith("word0000") and chunks[-1].content.endswith("word0399")
    assert {chunk.document_id for chunk in chunks} == {uuid.UUID(document["id"])}
    assert all(len(chunk.embedding) == 768 for chunk in chunks)


def test_interrupted_processing_is_recovered(world: World) -> None:
    document_id = uuid.UUID(world.upload(world.dev)["id"])
    with world.factory() as db:
        first = claim_next_document(db)
        assert first is not None
        assert claim_next_document(db) is None  # The lease is still valid.

    def expire_lease() -> None:
        with world.factory() as db:
            document = db.get_one(KnowledgeDocument, document_id)
            document.lease_expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
            db.commit()

    expire_lease()
    with world.factory() as db:
        second = claim_next_document(db)
    assert second is not None and second.token != first.token

    # The first run finishes late; its result must be discarded.
    process_document(
        world.factory, first, storage=get_document_storage(world.settings),
        provider=world.provider, settings=world.settings,
    )
    assert world.chunk_count() == 0

    expire_lease()
    with world.factory() as db:
        assert claim_next_document(db) is not None
    expire_lease()
    with world.factory() as db:
        assert claim_next_document(db) is None
    world.db.expire_all()
    detail = world.call(world.dev, "GET", f"/documents/{document_id}")
    assert detail["status"] == "Failed" and "interrupted" in detail["processing_error"]


def test_shutdown_returns_document_to_queue(world: World) -> None:
    world.upload(world.dev)
    with world.factory() as db:
        job = claim_next_document(db)
    assert job is not None
    process_document(
        world.factory, job, storage=get_document_storage(world.settings),
        provider=world.provider, settings=world.settings, should_stop=lambda: True,
    )
    world.db.expire_all()
    document = world.db.scalars(select(KnowledgeDocument)).one()
    assert (document.status, document.processing_attempts) == (DocumentStatus.PENDING, 0)
    assert world.work() == 1


# --- Replacement, update, deletion --------------------------------------------------------


def test_replacing_a_file_creates_a_new_version(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work()
    old_file = world.files()
    replaced = world.call(
        world.dev, "PUT", f"{path}/file",
        files={"file": ("new.txt", b"Network guide", "text/plain")},
    )
    assert (replaced["version"], replaced["status"], replaced["chunk_count"]) == (2, "Pending", 0)
    assert world.chunk_count() == 0
    assert len(world.files()) == 1 and world.files() != old_file
    world.work()
    assert world.call(world.dev, "GET", path)["content_preview"] == "Network guide"
    assert world.call(world.dev, "GET", f"{path}/download").content == b"Network guide"


def test_result_for_replaced_file_is_discarded(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    with world.factory() as db:
        job = claim_next_document(db)
    assert job is not None
    world.db.expire_all()
    world.call(
        world.dev, "PUT", f"{path}/file", files={"file": ("n.txt", b"Newer", "text/plain")}
    )
    process_document(
        world.factory, job, storage=get_document_storage(world.settings),
        provider=world.provider, settings=world.settings,
    )
    world.db.expire_all()
    assert world.call(world.dev, "GET", path)["status"] == "Pending"
    world.work()
    assert world.call(world.dev, "GET", path)["content_preview"] == "Newer"


def test_rename_and_move(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    assert world.call(world.dev, "PATCH", path, json={"title": "Renamed"})["title"] == "Renamed"
    world.call(world.dev, "PATCH", path, 422, json={"title": " "})
    target = {"application_id": str(world.reporting.id)}
    world.call(world.dev, "PATCH", path, 403, json=target)
    world.call(world.dev, "PATCH", path, 403, json={"application_id": None})
    moved = world.call(world.admin, "PATCH", path, json=target)
    assert (moved["application_name"], moved["title"]) == ("Reporting", "Renamed")
    world.call(world.dev, "GET", path, 403)
    world.upload(world.dev)
    world.call(
        world.admin, "PATCH", path, 409, json={"application_id": str(world.payments.id)}
    )


def test_deletion_removes_chunks_and_file(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work()
    assert world.chunk_count() == 1
    world.call(world.dev, "DELETE", path)
    assert world.chunk_count() == 0 and world.files() == []
    world.call(world.dev, "GET", path, 404)


# --- Listing ------------------------------------------------------------------------------


def test_listing_filters_and_overview(world: World) -> None:
    world.upload(world.dev, title="Database guide")
    world.upload(world.dev, name="scan.pdf", data=make_pdf([""]), title="100% scanned")
    world.upload(world.admin, app=None, data=b"Policy", name="policy.txt")
    world.work()
    world.upload(world.admin, app=world.reporting, data=b"Report", name="report.txt")

    def titles(user: User, **params: Any) -> list[str]:
        items = world.call(user, "GET", "/documents", params=params)["items"]
        return sorted(item["title"] for item in items)

    assert titles(world.dev) == ["100% scanned", "Database guide", "policy"]
    assert titles(world.dev, search="GUIDE") == ["Database guide"]
    assert titles(world.dev, search="scan.pdf") == ["100% scanned"]
    assert titles(world.dev, search="%") == ["100% scanned"]
    assert titles(world.dev, status="Failed") == ["100% scanned"]
    assert titles(world.dev, file_type="txt") == ["policy"]
    assert titles(world.dev, organization_wide=True) == ["policy"]
    assert titles(world.dev, application_id=str(world.payments.id)) == [
        "100% scanned", "Database guide",
    ]
    page = world.call(world.admin, "GET", "/documents", params={"page": 2, "page_size": 3})
    assert (page["total"], page["total_pages"], len(page["items"])) == (4, 2, 1)

    overview = world.call(world.dev, "GET", "/overview")
    assert (overview["total_documents"], overview["completed_documents"]) == (3, 2)
    assert (overview["failed_documents"], overview["pending_documents"]) == (1, 0)
    assert overview["embedding_configured"] is False
    assert world.call(world.admin, "GET", "/overview")["pending_documents"] == 1


# --- Access control -----------------------------------------------------------------------


def test_upload_permissions(world: World, db_session: Session) -> None:
    world.upload(world.viewer, expected=403)
    world.upload(world.newcomer, expected=403)
    world.upload(world.dev, app=world.reporting, expected=403)
    world.upload(world.dev, app=None, expected=403)
    world.payments.is_active = False
    db_session.commit()
    world.upload(world.dev, expected=409)
    assert world.files() == []


def test_documents_are_isolated_between_applications(world: World) -> None:
    secret = world.upload(world.admin, app=world.reporting, data=b"Reporting secret")
    world.work()
    path = f"/documents/{secret['id']}"
    for user in (world.dev, world.viewer, world.newcomer):
        for method, suffix in (
            ("GET", ""), ("GET", "/download"), ("DELETE", ""), ("POST", "/retry"),
        ):
            response = world.call(user, method, path + suffix, 403)
            assert "secret" not in str(response)
        world.call(user, "PATCH", path, 403, json={"title": "Taken over"})
        world.call(
            user, "PUT", f"{path}/file", 403, files={"file": ("a.txt", b"x", "text/plain")}
        )
        assert world.call(user, "GET", "/documents")["total"] == 0
        assert world.call(user, "GET", "/overview")["total_documents"] == 0
        world.call(
            user, "GET", "/documents", 403, params={"application_id": str(world.reporting.id)}
        )
    assert world.call(world.admin, "GET", path)["title"] == "guide"


def test_read_only_roles_and_other_developers_cannot_manage(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work()
    for user in (world.viewer, world.dev_two):
        assert world.call(user, "GET", path)["can_manage"] is False
        assert world.call(user, "GET", f"{path}/download").status_code == 200
        world.call(user, "DELETE", path, 403)
        world.call(user, "POST", f"{path}/retry", 403)
        world.call(user, "PATCH", path, 403, json={"title": "Changed"})
    assert world.call(world.dev, "GET", path)["can_manage"] is True


def test_organization_documents_need_an_assignment(world: World) -> None:
    """Open registration must not grant access to organization-wide knowledge."""
    path = f"/documents/{world.upload(world.admin, app=None)['id']}"
    world.call(world.viewer, "GET", path)
    world.call(world.dev, "DELETE", path, 403)
    world.call(world.newcomer, "GET", path, 403)
    world.call(world.newcomer, "GET", f"{path}/download", 403)


def test_losing_assignment_or_role_removes_access(world: World, db_session: Session) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.dev.role = UserRole.VIEWER
    db_session.commit()
    world.call(world.dev, "DELETE", path, 403)
    db_session.query(ApplicationUser).filter_by(user_id=world.dev.id).delete()
    db_session.commit()
    world.call(world.dev, "GET", path, 403)


def test_authentication_is_required(world: World) -> None:
    document_id = world.upload(world.dev)["id"]
    for method, path in (
        ("GET", "/overview"), ("GET", "/documents"), ("POST", "/documents"),
        ("POST", "/search"), ("GET", f"/documents/{document_id}"),
        ("GET", f"/documents/{document_id}/download"), ("DELETE", f"/documents/{document_id}"),
    ):
        assert world.client.request(method, BASE + path).status_code == 401


def test_download_is_an_attachment(world: World) -> None:
    path = f"/documents/{world.upload(world.dev, name='a;b.md')['id']}/download"
    response = world.call(world.viewer, "GET", path)
    assert response.content.startswith(b"# Database")
    assert response.headers["content-disposition"] == 'attachment; filename="a_b.md"'
    assert response.headers["x-content-type-options"] == "nosniff"


# --- Search -------------------------------------------------------------------------------


def _search(world: World, user: User, query: str, expected: int = 200, **body: Any) -> Any:
    return world.call(user, "POST", "/search", expected, json={"query": query, **body})


def test_search_without_provider_or_documents(world: World) -> None:
    _search(world, world.dev, "x", 422)
    _search(world, world.dev, "database", 422, limit=21)
    assert _search(world, world.dev, "database")["results"] == []
    assert world.provider.queries == 0  # Nothing to search, so no paid API call.
    world.provider = None  # type: ignore[assignment]
    assert "not configured" in _search(world, world.dev, "database", 503)["detail"]


@pytest.mark.usefixtures("postgres_url")
def test_vector_search_ranks_and_describes_sources(world: World) -> None:
    world.upload(world.dev, name="db.md", data=b"# Restore\nDatabase backup of the database")
    world.upload(world.dev, name="net.pdf", data=make_pdf(["Intro", "Network latency"]))
    world.work()
    results = _search(world, world.viewer, "database")["results"]
    assert [item["original_filename"] for item in results] == ["db.md", "net.pdf"]
    assert results[0]["similarity"] > 0.9 > results[1]["similarity"]
    assert results[0]["section"] == "Restore" and "Database backup" in results[0]["content"]
    assert (results[1]["page_start"], results[1]["page_end"]) == (1, 2)
    assert results[0]["application_name"] == "Payments"
    assert len(_search(world, world.viewer, "database", limit=1)["results"]) == 1

    world.provider.error = "Quota reached."
    assert _search(world, world.viewer, "database", 503)["detail"] == "Quota reached."


@pytest.mark.usefixtures("postgres_url")
def test_vector_search_never_returns_unauthorized_chunks(
    world: World, db_session: Session
) -> None:
    """Better-matching foreign chunks neither appear nor reduce the authorized results."""
    for number in range(10):
        world.upload(
            world.admin, app=world.reporting, name=f"s{number}.txt",
            data=f"database database database {number}".encode(),
        )
    mine = world.upload(world.dev, data=b"network and one database")
    shared = world.upload(world.admin, app=None, data=b"payment rules")
    world.work()

    for user in (world.dev, world.viewer):
        found = _search(world, user, "database", limit=5)["results"]
        assert {item["document_id"] for item in found} == {mine["id"], shared["id"]}
        _search(world, user, "database", 403, application_id=str(world.reporting.id))
    scoped = _search(world, world.dev, "database", application_id=str(world.payments.id))
    assert [item["document_id"] for item in scoped["results"]] == [mine["id"]]
    assert _search(world, world.newcomer, "database")["results"] == []
    assert len(_search(world, world.admin, "database", limit=20)["results"]) == 12

    db_session.query(ApplicationUser).filter_by(user_id=world.dev.id).delete()
    db_session.commit()
    assert _search(world, world.dev, "database")["results"] == []


@pytest.mark.usefixtures("postgres_url")
def test_search_ignores_unfinished_deleted_and_outdated_documents(world: World) -> None:
    path = f"/documents/{world.upload(world.dev)['id']}"
    world.work()
    assert len(_search(world, world.dev, "database")["results"]) == 1

    world.provider = FakeEmbeddingProvider(model="gemini-embedding-2-next")
    assert _search(world, world.dev, "database")["results"] == []
    world.settings.gemini_embedding_model = "gemini-embedding-2-next"
    assert world.call(world.dev, "GET", path)["can_retry"] is True
    world.call(world.dev, "POST", f"{path}/retry")
    assert _search(world, world.dev, "database")["results"] == []
    world.work()
    assert len(_search(world, world.dev, "database")["results"]) == 1
    world.call(world.dev, "DELETE", path)
    assert _search(world, world.dev, "database")["results"] == []
