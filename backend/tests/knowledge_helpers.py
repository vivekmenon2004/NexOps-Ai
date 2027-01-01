"""Shared helpers for knowledge base tests."""

from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.models.application import Application
from app.models.knowledge import EMBEDDING_DIMENSION, DocumentChunk
from app.models.user import User
from app.services.knowledge.embeddings import EmbeddingError
from app.services.knowledge.processing import claim_next_document, process_document
from app.services.knowledge.storage import get_document_storage

_TOPICS = ("database", "network", "payment")


def make_pdf(pages: list[str]) -> bytes:
    """Build a minimal valid PDF with one line of text per entry."""
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [%s] /Count %d >>"
        % (b" ".join(b"%d 0 R" % (4 + 2 * i) for i in range(len(pages))), len(pages)),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    for index, text in enumerate(pages):
        lines = b" T* ".join(b"(%s) Tj" % line.encode("ascii") for line in text.split("\n"))
        stream = b"BT /F1 12 Tf 14 TL 72 700 Td %s ET" % lines if text else b""
        objects.append(
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents %d 0 R "
            b"/Resources << /Font << /F1 3 0 R >> >> >>" % (5 + 2 * index)
        )
        objects.append(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream))
    output = b"%PDF-1.4\n"
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(output))
        output += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    xref = len(output)
    output += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    output += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    output += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF" % (
        len(objects) + 1,
        xref,
    )
    return output


class FakeEmbeddingProvider:
    """Deterministic test double whose vectors count topic words."""

    dimension = EMBEDDING_DIMENSION

    def __init__(self, *, model: str = "gemini-embedding-2", error: str | None = None) -> None:
        self.model = model
        self.error = error
        self.queries = 0

    def _vector(self, text: str) -> list[float]:
        if self.error:
            raise EmbeddingError(self.error)
        counts = [float(text.lower().count(topic)) for topic in _TOPICS]
        return counts + [0.1] + [0.0] * (EMBEDDING_DIMENSION - len(_TOPICS) - 1)

    def generate_embedding(self, text: str) -> list[float]:
        return self.generate_query_embeddings([text])[0]

    def generate_query_embeddings(self, texts: list[str]) -> list[list[float]]:
        self.queries += 1
        return [self._vector(text) for text in texts]

    def generate_embeddings(self, texts: list[str], *, title: str) -> list[list[float]]:
        return [self._vector(text) for text in texts]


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
