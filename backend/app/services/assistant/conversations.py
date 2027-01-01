"""Private conversations with the knowledge assistant."""

from dataclasses import dataclass
from datetime import datetime, timezone
import logging
import math
import time
import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.config import Settings
from app.models.conversation import (
    ChatMessage,
    ChatMessageSource,
    Conversation,
    MessageRole,
)
from app.models.knowledge import KnowledgeDocument
from app.models.user import User
from app.services.assistant.answering import Answer, answer_question
from app.services.assistant.citations import remove_citations
from app.services.assistant.context import HistoryEntry
from app.services.assistant.generation import TextGenerator
from app.services.authorization import get_authorized_application
from app.services.exceptions import ConflictStateError, ResourceNotFoundError
from app.services.knowledge.access import readable_documents
from app.services.knowledge.embeddings import EmbeddingProvider

logger = logging.getLogger("nexops.assistant")

MAX_MESSAGES = 200
_TITLE_CHARACTERS = 80
_HISTORY_ENTRY_CHARACTERS = 1500
_SOURCES_CHANGED = "The documents changed while the answer was prepared. Ask again."


@dataclass(frozen=True)
class MessageView:
    """Message as its owner may see it now.

    An answer is withheld when a document it was based on is no longer readable, or when a
    document it cites was deleted.
    """

    message: ChatMessage
    is_withheld: bool
    documents: dict[uuid.UUID, KnowledgeDocument]

    @property
    def cited_sources(self) -> list[ChatMessageSource]:
        """Sources to show with the answer, in citation order."""
        if self.is_withheld:
            return []
        return [source for source in self.message.sources if source.number is not None]


def create_conversation(
    db: Session, *, current_user: User, application_id: uuid.UUID | None
) -> Conversation:
    """Start a conversation, optionally limited to an application the user can read."""
    if application_id is not None:
        get_authorized_application(db, current_user=current_user, application_id=application_id)
    conversation = Conversation(user_id=current_user.id, application_id=application_id)
    db.add(conversation)
    db.commit()
    return get_own_conversation(
        db, current_user=current_user, conversation_id=conversation.id
    )


def get_own_conversation(
    db: Session, *, current_user: User, conversation_id: uuid.UUID
) -> Conversation:
    """Load a conversation of the user. Others, even for Administrators, are "not found"."""
    conversation = db.scalar(
        select(Conversation)
        .options(joinedload(Conversation.application))
        .where(Conversation.id == conversation_id, Conversation.user_id == current_user.id)
    )
    if conversation is None:
        raise ResourceNotFoundError("Conversation not found.")
    return conversation


def list_conversations(
    db: Session, *, current_user: User, page: int, page_size: int
) -> tuple[list[Conversation], int, int]:
    """List the user's conversations that contain messages, most recent first."""
    conditions = [Conversation.user_id == current_user.id, Conversation.title.is_not(None)]
    total = db.scalar(select(func.count(Conversation.id)).where(*conditions)) or 0
    items = list(
        db.scalars(
            select(Conversation)
            .options(joinedload(Conversation.application))
            .where(*conditions)
            .order_by(Conversation.updated_at.desc(), Conversation.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total, math.ceil(total / page_size)


def delete_conversation(
    db: Session, *, current_user: User, conversation_id: uuid.UUID
) -> None:
    """Delete a conversation with all its messages."""
    conversation = get_own_conversation(
        db, current_user=current_user, conversation_id=conversation_id
    )
    db.delete(conversation)
    db.commit()
    logger.info(
        "Deleted conversation",
        extra={
            "fields": {"conversation_id": conversation_id, "user_id": current_user.id},
        },
    )


def _view_messages(
    db: Session, *, current_user: User, messages: list[ChatMessage]
) -> list[MessageView]:
    """Check every answer against the user's current document permissions."""
    document_ids = {
        source.document_id
        for message in messages
        for source in message.sources
        if source.document_id is not None
    }
    readable: dict[uuid.UUID, KnowledgeDocument] = {}
    if document_ids:
        readable = {
            document.id: document
            for document in db.scalars(
                select(KnowledgeDocument)
                .options(joinedload(KnowledgeDocument.application))
                .where(KnowledgeDocument.id.in_(document_ids), readable_documents(current_user))
            )
        }
    return [
        MessageView(
            message,
            any(
                source.number is not None
                if source.document_id is None
                else source.document_id not in readable
                for source in message.sources
            ),
            readable,
        )
        for message in messages
    ]


def list_messages(
    db: Session, *, current_user: User, conversation: Conversation, limit: int = MAX_MESSAGES
) -> list[MessageView]:
    """Return the latest messages in chronological order."""
    messages = list(
        db.scalars(
            select(ChatMessage)
            .options(selectinload(ChatMessage.sources))
            .where(ChatMessage.conversation_id == conversation.id)
            .order_by(ChatMessage.created_at.desc())
            .limit(limit)
        )
    )
    return _view_messages(db, current_user=current_user, messages=messages[::-1])


def _history(views: list[MessageView]) -> list[HistoryEntry]:
    """Prepare readable messages as conversation context, never as evidence."""
    return [
        HistoryEntry(
            "user" if view.message.role == MessageRole.USER else "assistant",
            remove_citations(view.message.content)[:_HISTORY_ENTRY_CHARACTERS],
        )
        for view in views
        if not view.is_withheld
    ]


def _title_from(question: str) -> str:
    title = " ".join(question.split())
    if len(title) <= _TITLE_CHARACTERS:
        return title
    return title[:_TITLE_CHARACTERS].rsplit(maxsplit=1)[0] + "…"


def _answer_message(conversation_id: uuid.UUID, answer: Answer) -> ChatMessage:
    citations = {citation.match.chunk_id: citation for citation in answer.citations}
    message = ChatMessage(
        conversation_id=conversation_id,
        role=MessageRole.ASSISTANT,
        content=answer.text,
        outcome=answer.outcome,
        general_guidance=answer.general_guidance,
        model=answer.model,
        created_at=datetime.now(timezone.utc),
    )
    for match in answer.matches:
        citation = citations.get(match.chunk_id)
        message.sources.append(
            ChatMessageSource(
                document_id=match.document_id,
                chunk_id=match.chunk_id,
                document_version=match.document_version,
                similarity=match.similarity,
                number=citation.number if citation else None,
                page_start=match.page_start,
                page_end=match.page_end,
                section=match.section,
                excerpt=citation.excerpt if citation else None,
            )
        )
    return message


def ask(
    db: Session,
    *,
    current_user: User,
    conversation_id: uuid.UUID,
    question: str,
    embedding_provider: EmbeddingProvider | None,
    generator: TextGenerator | None,
    settings: Settings,
) -> tuple[Conversation, list[MessageView]]:
    """Answer a question and save both messages. A failed attempt saves nothing."""
    started = time.monotonic()
    asked_at = datetime.now(timezone.utc)
    user_id = current_user.id
    conversation = get_own_conversation(
        db, current_user=current_user, conversation_id=conversation_id
    )
    count = db.scalar(
        select(func.count(ChatMessage.id)).where(ChatMessage.conversation_id == conversation_id)
    )
    if (count or 0) >= MAX_MESSAGES:
        raise ConflictStateError("This conversation is full. Start a new conversation.")
    recent = (
        list_messages(
            db,
            current_user=current_user,
            conversation=conversation,
            limit=settings.rag_history_messages,
        )
        if settings.rag_history_messages
        else []
    )
    answer = answer_question(
        db,
        current_user=current_user,
        question=question,
        application_id=conversation.application_id,
        history=_history(recent),
        embedding_provider=embedding_provider,
        generator=generator,
        settings=settings,
    )

    # The conversation, documents, or permissions may have changed while the model was working.
    db.expire_all()
    conversation = get_own_conversation(
        db, current_user=current_user, conversation_id=conversation_id
    )
    if conversation.application_id is not None:
        get_authorized_application(
            db, current_user=current_user, application_id=conversation.application_id
        )
    document_ids = {match.document_id for match in answer.matches}
    readable_count = db.scalar(
        select(func.count(KnowledgeDocument.id)).where(
            KnowledgeDocument.id.in_(document_ids), readable_documents(current_user)
        )
    )
    if readable_count != len(document_ids):
        raise ConflictStateError(_SOURCES_CHANGED)
    question_message = ChatMessage(
        conversation_id=conversation_id,
        role=MessageRole.USER,
        content=question,
        created_at=asked_at,
    )
    messages = [question_message, _answer_message(conversation_id, answer)]
    db.add_all(messages)
    if conversation.title is None:
        conversation.title = _title_from(question)
    conversation.updated_at = datetime.now(timezone.utc)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError(_SOURCES_CHANGED) from exc
    logger.info(
        "Answered question",
        extra={
            "fields": {
                "user_id": user_id,
                "conversation_id": conversation_id,
                "outcome": answer.outcome.value,
                "retrieved_chunks": len(answer.matches),
                "citations": len(answer.citations),
                "duration_ms": round((time.monotonic() - started) * 1000),
            }
        },
    )
    return conversation, _view_messages(db, current_user=current_user, messages=messages)
