"""Unit tests for extraction, cleaning, chunking, storage, and the Gemini client."""

from collections.abc import Callable
import json
import logging
import subprocess
from typing import Any

import httpx
import pytest

from app.core.config import Settings
from app.models.knowledge import EMBEDDING_DIMENSION, DocumentFileType
from app.services.knowledge.chunking import chunk_sections, clean_document, clean_text
from app.services.knowledge.embeddings import (
    EmbeddingError,
    GeminiEmbeddingProvider,
    create_embedding_provider,
)
from app.services.knowledge.errors import DocumentProcessingError
from app.services.knowledge.extraction import TextSection, extract_document
from app.services.knowledge.storage import LocalDocumentStorage, StorageError, new_storage_key
from tests.knowledge_helpers import make_pdf

PDF, TXT, MD = DocumentFileType.PDF, DocumentFileType.TXT, DocumentFileType.MARKDOWN


# --- Extraction ---------------------------------------------------------------------------


def test_pdf_extraction_keeps_page_numbers(test_settings: Settings) -> None:
    document = extract_document(make_pdf(["First page", "", "Third page"]), PDF, test_settings)
    assert document.page_count == 3
    assert [(s.page, s.text.strip()) for s in document.sections] == [
        (1, "First page"), (2, ""), (3, "Third page"),
    ]


@pytest.mark.parametrize(
    ("data", "message"),
    [
        (make_pdf([""]), "Scanned documents are not supported"),
        (b"%PDF-1.4\nnot really a pdf", "damaged"),
        (make_pdf(["Text"])[:200], "damaged"),
    ],
)
def test_unreadable_pdfs_fail_with_clear_messages(
    test_settings: Settings, data: bytes, message: str
) -> None:
    with pytest.raises(DocumentProcessingError, match=message):
        extract_document(data, PDF, test_settings)


def test_pdf_limits_and_timeout(
    test_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    small = test_settings.model_copy(update={"knowledge_max_pdf_pages": 1})
    with pytest.raises(DocumentProcessingError, match="more than 1 pages"):
        extract_document(make_pdf(["a", "b"]), PDF, small)

    environment: dict[str, str] = {}

    def time_out(*args: Any, **kwargs: Any) -> None:
        environment.update(kwargs["env"])
        raise subprocess.TimeoutExpired("python", 1)

    monkeypatch.setenv("GEMINI_API_KEY", "secret")
    monkeypatch.setattr(subprocess, "run", time_out)
    with pytest.raises(DocumentProcessingError, match="too long"):
        extract_document(make_pdf(["a"]), PDF, test_settings)
    assert "GEMINI_API_KEY" not in environment and "DATABASE_URL" not in environment


@pytest.mark.parametrize(
    "data",
    ["Größe 5 µs".encode(), b"\xef\xbb\xbf" + "Größe 5 µs".encode(),
     "Größe 5 µs".encode("utf-16"), "Größe 5 µs".encode("cp1252")],
)
def test_text_encodings(test_settings: Settings, data: bytes) -> None:
    assert extract_document(data, TXT, test_settings).sections[0].text == "Größe 5 µs"


def test_binary_data_is_not_text(test_settings: Settings) -> None:
    with pytest.raises(DocumentProcessingError, match="not readable text"):
        extract_document(b"abc\x00\x01\x02", TXT, test_settings)


def test_markdown_sections_ignore_headings_inside_code(test_settings: Settings) -> None:
    source = (
        "Intro\n\n# Deploy ##\n\n```bash\n# not a heading\nkubectl apply -f app.yaml\n```\n\n"
        "## Roll back\nRun `undo`.\n![x](data:image/png;base64,AAAA)"
    )
    sections = extract_document(source.encode(), MD, test_settings).sections
    assert [section.heading for section in sections] == [None, "Deploy", "Roll back"]
    assert "# not a heading\nkubectl apply -f app.yaml" in sections[1].text
    assert "base64" not in sections[2].text


# --- Cleaning -----------------------------------------------------------------------------


def test_cleaning_preserves_technical_content() -> None:
    raw = "server:\r\n    port: 8080   \r\n\r\n\r\n\r\nGET /api/v1/users?id=1\x07\u200b"
    assert clean_text(raw, TXT) == "server:\n    port: 8080\n\nGET /api/v1/users?id=1"


def test_pdf_cleaning_removes_artefacts() -> None:
    assert clean_text("Con\ufb01gure   the  server\nPage 3 of 10", PDF) == "Configure the server"
    assert clean_text("8080", PDF) == "8080"
    assert clean_text(" \n\t\n", PDF) == ""


# --- Chunking -----------------------------------------------------------------------------


def test_chunks_are_ordered_bounded_and_overlap() -> None:
    words = [f"word{number:04d}" for number in range(600)]
    chunks = chunk_sections([TextSection(" ".join(words))], chunk_size=500, overlap=100)
    assert [chunk.index for chunk in chunks] == list(range(len(chunks)))
    assert all(0 < len(chunk.content) <= 500 for chunk in chunks)

    seen: list[str] = []
    for previous, current in zip(chunks, chunks[1:], strict=False):
        shared = set(previous.content.split()) & set(current.content.split())
        assert 0 < sum(len(word) + 1 for word in shared) <= 101
    for chunk in chunks:
        seen += [word for word in chunk.content.split() if word not in seen]
    assert seen == words  # Nothing lost, split, or reordered.


def test_chunks_keep_page_and_section_metadata() -> None:
    pages = [TextSection("alpha " * 50, page=1), TextSection("beta " * 50, page=2)]
    chunks = chunk_sections(pages, chunk_size=400, overlap=0)
    assert (chunks[0].page_start, chunks[0].page_end) == (1, 2) or chunks[0].page_end == 1
    assert chunks[-1].page_end == 2

    sections = [
        TextSection("# Install\n" + "x " * 150, heading="Install"),
        TextSection("# Remove\n" + "y " * 150, heading="Remove"),
    ]
    chunks = chunk_sections(sections, chunk_size=400, overlap=100)
    assert [chunk.section for chunk in chunks] == ["Install", "Remove"]
    assert chunks[1].content.startswith("# Remove")


def test_chunking_edge_cases() -> None:
    assert chunk_sections([], chunk_size=100, overlap=10) == []
    assert len(chunk_sections([TextSection("short")], chunk_size=100, overlap=10)) == 1
    unbroken = chunk_sections([TextSection("x" * 1000)], chunk_size=100, overlap=25)
    assert len(unbroken) <= 14 and all(len(chunk.content) <= 100 for chunk in unbroken)
    with pytest.raises(ValueError):
        chunk_sections([TextSection("text")], chunk_size=100, overlap=50)


def test_empty_sections_are_dropped(test_settings: Settings) -> None:
    document = extract_document(make_pdf(["Only page", ""]), PDF, test_settings)
    assert [section.page for section in clean_document(document, PDF)] == [1]


def test_excessive_overlap_is_rejected(test_settings: Settings) -> None:
    values = test_settings.model_dump() | {"knowledge_chunk_overlap_tokens": 400}
    with pytest.raises(ValueError, match="quarter"):
        Settings(**values)


# --- Storage ------------------------------------------------------------------------------


def test_storage_round_trip_and_key_validation(tmp_path: Any) -> None:
    storage = LocalDocumentStorage(str(tmp_path / "docs"))
    key = new_storage_key(PDF)
    storage.save(key, b"data")
    assert storage.read(key) == b"data"
    storage.delete(key)
    storage.delete(key)
    with pytest.raises(StorageError):
        storage.read(key)
    for unsafe in ("../secret.txt", "/etc/passwd", "ab/../../x.txt", key + "/x"):
        with pytest.raises(StorageError):
            storage.read(unsafe)


# --- Gemini client ------------------------------------------------------------------------


def _vectors(count: int) -> dict[str, Any]:
    return {"embeddings": [{"values": [0.5] * EMBEDDING_DIMENSION} for _ in range(count)]}


def _provider(
    handler: Callable[[httpx.Request], httpx.Response], delays: list[float] | None = None
) -> GeminiEmbeddingProvider:
    return GeminiEmbeddingProvider(
        api_key="test-key",
        model="gemini-embedding-2",
        timeout_seconds=5,
        max_retries=2,
        transport=httpx.MockTransport(handler),
        sleep=(delays if delays is not None else []).append,
    )


def test_gemini_request_format() -> None:
    requests: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, json=_vectors(len(json.loads(request.content)["requests"])))

    provider = _provider(handler)
    assert len(provider.generate_embeddings(["one", "two"], title="Guide")) == 2
    assert len(provider.generate_embedding("how?")) == EMBEDDING_DIMENSION
    assert provider.generate_embeddings([], title="Guide") == []

    assert requests[0].url.path.endswith("/models/gemini-embedding-2:batchEmbedContents")
    assert requests[0].headers["x-goog-api-key"] == "test-key"
    assert "test-key" not in str(requests[0].url)
    first = json.loads(requests[0].content)["requests"][0]
    assert first["content"]["parts"] == [{"text": "title: Guide | text: one"}]
    assert first["embedContentConfig"] == {"outputDimensionality": EMBEDDING_DIMENSION}
    query = json.loads(requests[1].content)["requests"][0]
    assert query["content"]["parts"] == [{"text": "task: search result | query: how?"}]


def test_gemini_retries_follow_server_delay() -> None:
    quota = {"error": {"details": [{"retryDelay": "17s"}]}}
    responses = iter([httpx.Response(429, json=quota), httpx.Response(503), None])
    delays: list[float] = []

    def handler(_: httpx.Request) -> httpx.Response:
        return next(responses) or httpx.Response(200, json=_vectors(1))

    _provider(handler, delays).generate_embedding("query")
    assert 17 <= delays[0] <= 18 and 4 <= delays[1] <= 5


@pytest.mark.parametrize(
    ("status", "body", "message", "calls"),
    [
        (429, {}, "rate limit", 3),
        (500, {}, "temporarily unavailable", 3),
        (400, {"error": {"details": [{"reason": "API_KEY_INVALID"}]}}, "API key", 1),
        (403, {}, "API key", 1),
        (404, {}, "not available", 1),
        (400, {}, "rejected the request", 1),
    ],
)
def test_gemini_failures(
    status: int, body: dict[str, Any], message: str, calls: int, caplog: pytest.LogCaptureFixture
) -> None:
    count = 0

    def handler(_: httpx.Request) -> httpx.Response:
        nonlocal count
        count += 1
        return httpx.Response(status, json=body)

    with caplog.at_level(logging.DEBUG), pytest.raises(EmbeddingError, match=message):
        _provider(handler).generate_embeddings(["confidential text"], title="Guide")
    assert count == calls
    assert "confidential" not in caplog.text and "test-key" not in caplog.text


def test_gemini_connection_errors_are_retried() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("no route", request=request)

    delays: list[float] = []
    with pytest.raises(EmbeddingError, match="could not be reached"):
        _provider(handler, delays).generate_embedding("query")
    assert len(delays) == 2


@pytest.mark.parametrize(
    "content",
    [
        b"not json",
        b"{}",
        json.dumps(_vectors(2)).encode(),
        json.dumps({"embeddings": [{"values": [0.5] * 3072}]}).encode(),
        json.dumps({"embeddings": [{"values": [0.0] * EMBEDDING_DIMENSION}]}).encode(),
        json.dumps({"embeddings": [{"values": [float("nan")] * EMBEDDING_DIMENSION}]}).encode(),
    ],
)
def test_invalid_embeddings_are_rejected(content: bytes) -> None:
    with pytest.raises(EmbeddingError, match="invalid response"):
        _provider(lambda _: httpx.Response(200, content=content)).generate_embedding("query")


def test_provider_requires_api_key(test_settings: Settings) -> None:
    assert create_embedding_provider(test_settings) is None
    blank = Settings(**(test_settings.model_dump() | {"gemini_api_key": "  "}))
    assert create_embedding_provider(blank) is None
    configured = Settings(**(test_settings.model_dump() | {"gemini_api_key": "key"}))
    assert create_embedding_provider(configured) is not None
    assert "key" not in repr(configured.gemini_api_key)
