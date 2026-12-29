"""Permission-aware semantic search over processed documents."""

from dataclasses import dataclass
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, contains_eager

from app.models.knowledge import DocumentChunk, DocumentStatus, KnowledgeDocument
from app.models.user import User
from app.services.authorization import get_authorized_application
from app.services.exceptions import ServiceUnavailableError
from app.services.knowledge.access import readable_documents
from app.services.knowledge.embeddings import EmbeddingError, EmbeddingProvider

logger = logging.getLogger("nexops.knowledge")


@dataclass(frozen=True)
class SearchMatch:
    """Retrieved chunk, with its document loaded, and its cosine similarity to the query."""

    chunk: DocumentChunk
    similarity: float


def search_knowledge(
    db: Session,
    *,
    current_user: User,
    provider: EmbeddingProvider | None,
    query: str,
    limit: int,
    application_id: uuid.UUID | None = None,
) -> list[SearchMatch]:
    """Return the most similar chunks the user may read, best match first.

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
        query_vector = provider.generate_embedding(query)
    except EmbeddingError as exc:
        raise ServiceUnavailableError(str(exc)) from exc

    distance = DocumentChunk.embedding.cosine_distance(query_vector)
    rows = db.execute(
        select(DocumentChunk, distance)
        .join(DocumentChunk.document)
        .options(
            contains_eager(DocumentChunk.document).joinedload(KnowledgeDocument.application)
        )
        .where(*conditions)
        .order_by(distance.asc(), DocumentChunk.id.asc())
        .limit(limit)
    ).all()
    logger.info("Knowledge search by user_id=%s returned %d chunks", current_user.id, len(rows))
    return [SearchMatch(chunk, 1.0 - float(value)) for chunk, value in rows]
