"""Permission-aware semantic search over processed documents."""

from dataclasses import dataclass
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, contains_eager

from app.models.knowledge import (
    DocumentChunk,
    DocumentFileType,
    DocumentStatus,
    KnowledgeDocument,
)
from app.models.user import User
from app.services.authorization import get_authorized_application
from app.services.exceptions import ServiceUnavailableError
from app.services.knowledge.access import readable_documents
from app.services.knowledge.embeddings import EmbeddingError, EmbeddingProvider

logger = logging.getLogger("nexops.knowledge")


@dataclass(frozen=True)
class SearchMatch:
    """Snapshot of a retrieved chunk and its cosine similarity to the query."""

    chunk_id: uuid.UUID
    chunk_index: int
    content: str
    page_start: int | None
    page_end: int | None
    section: str | None
    document_id: uuid.UUID
    document_title: str
    document_version: int
    original_filename: str
    file_type: DocumentFileType
    application_id: uuid.UUID | None
    application_name: str | None
    similarity: float


def _to_match(chunk: DocumentChunk, similarity: float) -> SearchMatch:
    document = chunk.document
    return SearchMatch(
        chunk_id=chunk.id,
        chunk_index=chunk.chunk_index,
        content=chunk.content,
        page_start=chunk.page_start,
        page_end=chunk.page_end,
        section=chunk.section,
        document_id=document.id,
        document_title=document.title,
        document_version=document.version,
        original_filename=document.original_filename,
        file_type=document.file_type,
        application_id=document.application_id,
        application_name=document.application.name if document.application else None,
        similarity=similarity,
    )


def search_knowledge(
    db: Session,
    *,
    current_user: User,
    provider: EmbeddingProvider | None,
    queries: list[str],
    limit: int,
    application_id: uuid.UUID | None = None,
    min_similarity: float = -1.0,
) -> list[SearchMatch]:
    """Return the chunks the user may read that are most similar to any query, best first.

    Permissions are part of the similarity query, so unauthorized chunks are never loaded.
    """
    if application_id is not None:
        get_authorized_application(db, current_user=current_user, application_id=application_id)
    if provider is None:
        raise ServiceUnavailableError(
            "Knowledge search is not configured. Ask an Administrator to set GEMINI_API_KEY."
        )

    conditions = [
        readable_documents(current_user),
        KnowledgeDocument.status == DocumentStatus.COMPLETED,
        # Vectors of different models are not comparable.
        DocumentChunk.embedding_model == provider.model,
    ]
    if application_id is not None:
        conditions.append(KnowledgeDocument.application_id == application_id)

    has_candidates = db.scalar(
        select(DocumentChunk.id)
        .join(DocumentChunk.document)
        .where(*conditions)
        .limit(1)
    )
    # Return the connection to the pool while waiting for the embedding service.
    db.commit()
    if has_candidates is None:
        return []

    try:
        vectors = provider.generate_query_embeddings(queries)
    except EmbeddingError as exc:
        raise ServiceUnavailableError(str(exc)) from exc

    best: dict[uuid.UUID, SearchMatch] = {}
    for vector in vectors:
        distance = DocumentChunk.embedding.cosine_distance(vector)
        rows = db.execute(
            select(DocumentChunk, distance)
            .join(DocumentChunk.document)
            .options(
                contains_eager(DocumentChunk.document).joinedload(KnowledgeDocument.application)
            )
            .where(*conditions, distance <= 1.0 - min_similarity)
            .order_by(distance.asc(), DocumentChunk.id.asc())
            .limit(limit)
        )
        for chunk, value in rows:
            match = _to_match(chunk, 1.0 - float(value))
            if chunk.id not in best or match.similarity > best[chunk.id].similarity:
                best[chunk.id] = match
    matches = sorted(best.values(), key=lambda match: (-match.similarity, str(match.chunk_id)))
    logger.info(
        "Knowledge search finished",
        extra={
            "fields": {
                "user_id": current_user.id,
                "retrieved_chunks": len(matches[:limit]),
                "best_similarity": round(matches[0].similarity, 3) if matches else None,
            }
        },
    )
    return matches[:limit]
