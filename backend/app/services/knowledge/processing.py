"""Background processing of uploaded documents.

The ``knowledge_documents`` table is the queue, so queued work survives restarts. A worker
claims a document with a lease and a random token. If the backend stops mid-run, the lease
expires and the document is claimed again. Results are saved only while the token matches,
which discards runs whose document was replaced, deleted, or taken over in the meantime.
"""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
import threading
import uuid

from sqlalchemy import and_, delete, or_, select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings
from app.models.knowledge import (
    DocumentChunk,
    DocumentFileType,
    DocumentStatus,
    KnowledgeDocument,
)
from app.services.knowledge.chunking import (
    CHARACTERS_PER_TOKEN,
    Chunk,
    chunk_sections,
    clean_document,
)
from app.services.knowledge.embeddings import (
    EmbeddingError,
    EmbeddingProvider,
    create_embedding_provider,
)
from app.services.knowledge.errors import DocumentProcessingError
from app.services.knowledge.extraction import extract_document
from app.services.knowledge.storage import (
    DocumentStorage,
    StorageError,
    get_document_storage,
)

logger = logging.getLogger("nexops.knowledge")

# Longer than extraction, or one embedding batch with all its retries, can take.
LEASE_DURATION = timedelta(minutes=15)
MAX_ATTEMPTS = 3
POLL_INTERVAL_SECONDS = 2.0
ERROR_BACKOFF_SECONDS = 30.0


class _RunCancelled(Exception):
    """The worker is stopping or no longer owns the document."""


@dataclass(frozen=True)
class DocumentJob:
    """Snapshot of a claimed document."""

    document_id: uuid.UUID
    token: uuid.UUID
    title: str
    file_type: DocumentFileType
    storage_key: str


def claim_next_document(db: Session) -> DocumentJob | None:
    """Claim the oldest queued document, or one whose previous run was interrupted."""
    while True:
        now = datetime.now(timezone.utc)
        document = db.scalar(
            select(KnowledgeDocument)
            .where(
                or_(
                    KnowledgeDocument.status == DocumentStatus.PENDING,
                    and_(
                        KnowledgeDocument.status == DocumentStatus.PROCESSING,
                        KnowledgeDocument.lease_expires_at < now,
                    ),
                )
            )
            .order_by(KnowledgeDocument.created_at.asc())
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if document is None:
            db.rollback()
            return None
        if document.processing_attempts >= MAX_ATTEMPTS:
            logger.error("Document id=%s was interrupted too many times", document.id)
            document.status = DocumentStatus.FAILED
            document.processing_error = "Processing was interrupted repeatedly. Try again."
            document.processing_token = None
            document.lease_expires_at = None
            db.commit()
            continue
        token = uuid.uuid4()
        document.status = DocumentStatus.PROCESSING
        document.processing_attempts += 1
        document.processing_token = token
        document.lease_expires_at = now + LEASE_DURATION
        job = DocumentJob(
            document.id, token, document.title, document.file_type, document.storage_key
        )
        db.commit()
        return job


def _update_owned(
    session_factory: sessionmaker[Session], job: DocumentJob, **values: object
) -> None:
    """Update the document if this run still owns it, or cancel the run."""
    with session_factory() as db:
        result = db.execute(
            update(KnowledgeDocument)
            .where(
                KnowledgeDocument.id == job.document_id,
                KnowledgeDocument.processing_token == job.token,
            )
            .values(**values)
        )
        db.commit()
    if result.rowcount != 1:
        raise _RunCancelled


def _save_chunks(
    session_factory: sessionmaker[Session],
    job: DocumentJob,
    chunks: list[Chunk],
    vectors: list[list[float]],
    provider: EmbeddingProvider,
) -> None:
    """Replace the document's chunks and mark it completed in one transaction."""
    with session_factory() as db:
        document = db.scalar(
            select(KnowledgeDocument)
            .where(
                KnowledgeDocument.id == job.document_id,
                KnowledgeDocument.processing_token == job.token,
            )
            .with_for_update()
        )
        if document is None:
            raise _RunCancelled
        db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document.id))
        db.add_all(
            DocumentChunk(
                document_id=document.id,
                chunk_index=chunk.index,
                content=chunk.content,
                character_count=len(chunk.content),
                page_start=chunk.page_start,
                page_end=chunk.page_end,
                section=chunk.section,
                embedding=vector,
                embedding_model=provider.model,
            )
            for chunk, vector in zip(chunks, vectors, strict=True)
        )
        document.status = DocumentStatus.COMPLETED
        document.processing_error = None
        document.processing_token = None
        document.lease_expires_at = None
        document.chunk_count = len(chunks)
        document.embedding_model = provider.model
        document.embedding_dimension = provider.dimension
        document.processed_at = datetime.now(timezone.utc)
        db.commit()


def _run(
    session_factory: sessionmaker[Session],
    job: DocumentJob,
    *,
    storage: DocumentStorage,
    provider: EmbeddingProvider | None,
    settings: Settings,
    should_stop: Callable[[], bool],
) -> int:
    extracted = extract_document(storage.read(job.storage_key), job.file_type, settings)
    sections = clean_document(extracted, job.file_type)
    characters = sum(len(section.text) for section in sections)
    if characters == 0:
        raise DocumentProcessingError("The document contains no readable text.")
    if characters > settings.knowledge_max_characters:
        raise DocumentProcessingError(
            "The document contains too much text. Split it into smaller files."
        )
    chunks = chunk_sections(
        sections,
        chunk_size=settings.knowledge_chunk_size_tokens * CHARACTERS_PER_TOKEN,
        overlap=settings.knowledge_chunk_overlap_tokens * CHARACTERS_PER_TOKEN,
    )
    _update_owned(
        session_factory,
        job,
        extracted_characters=characters,
        page_count=extracted.page_count,
        lease_expires_at=datetime.now(timezone.utc) + LEASE_DURATION,
    )
    if provider is None:
        raise EmbeddingError(
            "The embedding service is not configured. Ask an Administrator to set "
            "GEMINI_API_KEY, then try again."
        )

    vectors: list[list[float]] = []
    batch_size = settings.gemini_embedding_batch_size
    for offset in range(0, len(chunks), batch_size):
        if should_stop():
            raise _RunCancelled
        _update_owned(
            session_factory, job, lease_expires_at=datetime.now(timezone.utc) + LEASE_DURATION
        )
        batch = [chunk.content for chunk in chunks[offset : offset + batch_size]]
        vectors += provider.generate_embeddings(batch, title=job.title)
    _save_chunks(session_factory, job, chunks, vectors, provider)
    return len(chunks)


def process_document(
    session_factory: sessionmaker[Session],
    job: DocumentJob,
    *,
    storage: DocumentStorage,
    provider: EmbeddingProvider | None,
    settings: Settings,
    should_stop: Callable[[], bool] = lambda: False,
) -> None:
    """Process a claimed document and always leave it in a recoverable state."""
    message: str
    try:
        chunk_count = _run(
            session_factory,
            job,
            storage=storage,
            provider=provider,
            settings=settings,
            should_stop=should_stop,
        )
        logger.info("Processed document id=%s chunks=%d", job.document_id, chunk_count)
        return
    except _RunCancelled:
        message = ""
    except DocumentProcessingError as exc:
        logger.warning("Processing document id=%s failed: %s", job.document_id, exc)
        message = str(exc)
    except StorageError:
        logger.exception("Stored file of document id=%s is unavailable", job.document_id)
        message = "The stored file is unavailable. Upload it again."
    except Exception:
        logger.exception("Unexpected error while processing document id=%s", job.document_id)
        message = "An unexpected error occurred during processing. Try again."

    released = {"processing_token": None, "lease_expires_at": None}
    try:
        if should_stop() or not message:
            # Back to the queue without counting the attempt. No effect if ownership was lost.
            _update_owned(
                session_factory,
                job,
                status=DocumentStatus.PENDING,
                processing_attempts=KnowledgeDocument.processing_attempts - 1,
                **released,
            )
        else:
            _update_owned(
                session_factory,
                job,
                status=DocumentStatus.FAILED,
                processing_error=message[:500],
                **released,
            )
    except _RunCancelled:
        logger.info("Discarded an outdated run for document id=%s", job.document_id)


class KnowledgeWorker:
    """Daemon thread that processes queued documents one at a time."""

    def __init__(self, session_factory: sessionmaker[Session], settings: Settings) -> None:
        self._session_factory = session_factory
        self._settings = settings
        self._stopping = threading.Event()
        self._thread = threading.Thread(
            target=self._loop, name="knowledge-worker", daemon=True
        )

    def start(self) -> None:
        """Start processing."""
        self._thread.start()

    def stop(self, timeout: float = 8.0) -> None:
        """Ask the worker to finish and wait briefly for it."""
        self._stopping.set()
        self._thread.join(timeout)

    def _loop(self) -> None:
        storage = get_document_storage(self._settings)
        provider = create_embedding_provider(self._settings, sleep=self._stopping.wait)
        while not self._stopping.is_set():
            try:
                with self._session_factory() as db:
                    job = claim_next_document(db)
                if job is None:
                    self._stopping.wait(POLL_INTERVAL_SECONDS)
                    continue
                process_document(
                    self._session_factory,
                    job,
                    storage=storage,
                    provider=provider,
                    settings=self._settings,
                    should_stop=self._stopping.is_set,
                )
            except SQLAlchemyError as exc:
                logger.error("Knowledge worker cannot use the database: %s", type(exc).__name__)
                self._stopping.wait(ERROR_BACKOFF_SECONDS)
            except Exception:
                logger.exception("Knowledge worker error")
                self._stopping.wait(ERROR_BACKOFF_SECONDS)
