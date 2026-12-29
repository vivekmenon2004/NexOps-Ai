"""Shared helpers for knowledge base tests."""

from app.models.knowledge import EMBEDDING_DIMENSION
from app.services.knowledge.embeddings import EmbeddingError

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
        self.queries += 1
        return self._vector(text)

    def generate_embeddings(self, texts: list[str], *, title: str) -> list[list[float]]:
        return [self._vector(text) for text in texts]
