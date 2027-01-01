"""AI knowledge assistant endpoints."""

from typing import Any
import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user
from app.api.v1.endpoints.knowledge import get_query_embedding_provider
from app.api.v1.serializers import raise_http_from_domain_error
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.conversation import Conversation
from app.models.user import User
from app.schemas.assistant import (
    AnswerResponse,
    AssistantStatusResponse,
    ConversationCreateRequest,
    ConversationDetailResponse,
    ConversationListResponse,
    ConversationResponse,
    MessageResponse,
    QuestionRequest,
    SourceResponse,
)
from app.schemas.common import ErrorResponse
from app.schemas.common import MessageResponse as ConfirmationResponse
from app.services.assistant import conversations as conversation_service
from app.services.assistant.conversations import MessageView
from app.services.assistant.generation import TextGenerator, create_text_generator
from app.services.exceptions import ServiceDomainError
from app.services.knowledge.embeddings import EmbeddingProvider

router = APIRouter(prefix="/ai", tags=["AI Assistant"])

WITHHELD_TEXT = (
    "This answer is hidden because you can no longer read the documents it was based on."
)
_ERRORS: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
    status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
}
_SCOPE_ERRORS = {**_ERRORS, status.HTTP_403_FORBIDDEN: {"model": ErrorResponse}}


def get_text_generator(settings: Settings = Depends(get_settings)) -> TextGenerator | None:
    """Provide the configured text generator."""
    return create_text_generator(settings)


def _conversation_fields(conversation: Conversation) -> dict[str, Any]:
    application = conversation.application
    return {
        "id": conversation.id,
        "title": conversation.title,
        "application_id": conversation.application_id,
        "application_name": application.name if application else None,
        "created_at": conversation.created_at,
        "updated_at": conversation.updated_at,
    }


def _serialize_message(view: MessageView) -> MessageResponse:
    message = view.message
    sources = []
    for source in view.cited_sources:
        document = view.documents[source.document_id]
        sources.append(
            SourceResponse(
                number=source.number,
                document_id=document.id,
                document_title=document.title,
                chunk_id=source.chunk_id,
                application_id=document.application_id,
                application_name=document.application.name if document.application else None,
                page_start=source.page_start,
                page_end=source.page_end,
                section=source.section,
                excerpt=source.excerpt or "",
                similarity=round(source.similarity, 4),
                is_outdated=document.version != source.document_version,
            )
        )
    return MessageResponse(
        id=message.id,
        role=message.role,
        content=WITHHELD_TEXT if view.is_withheld else message.content,
        created_at=message.created_at,
        outcome=message.outcome,
        general_guidance=None if view.is_withheld else message.general_guidance,
        is_withheld=view.is_withheld,
        sources=sources,
    )


@router.get(
    "/status",
    response_model=AssistantStatusResponse,
    summary="Check whether the assistant is configured",
    responses={status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse}},
)
def get_assistant_status_endpoint(
    _: User = Depends(get_current_user),
    settings: Settings = Depends(get_settings),
) -> AssistantStatusResponse:
    """Report the configuration without contacting the AI service."""
    return AssistantStatusResponse(is_configured=settings.gemini_api_key is not None)


@router.post(
    "/conversations",
    response_model=ConversationResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Start a conversation",
    responses=_SCOPE_ERRORS,
)
def create_conversation_endpoint(
    payload: ConversationCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationResponse:
    """Create an empty conversation. It is listed once it contains a question."""
    try:
        conversation = conversation_service.create_conversation(
            db, current_user=current_user, application_id=payload.application_id
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ConversationResponse(**_conversation_fields(conversation))


@router.get(
    "/conversations",
    response_model=ConversationListResponse,
    summary="List your conversations",
    responses={status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse}},
)
def list_conversations_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationListResponse:
    """List the caller's conversations, most recent first."""
    items, total, total_pages = conversation_service.list_conversations(
        db, current_user=current_user, page=page, page_size=page_size
    )
    return ConversationListResponse(
        items=[ConversationResponse(**_conversation_fields(item)) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/conversations/{conversation_id}",
    response_model=ConversationDetailResponse,
    summary="Get a conversation with its messages",
    responses=_ERRORS,
)
def get_conversation_endpoint(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConversationDetailResponse:
    """Return one of the caller's conversations."""
    try:
        conversation = conversation_service.get_own_conversation(
            db, current_user=current_user, conversation_id=conversation_id
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    views = conversation_service.list_messages(
        db, current_user=current_user, conversation=conversation
    )
    return ConversationDetailResponse(
        **_conversation_fields(conversation),
        messages=[_serialize_message(view) for view in views],
    )


@router.delete(
    "/conversations/{conversation_id}",
    response_model=ConfirmationResponse,
    summary="Delete a conversation",
    responses=_ERRORS,
)
def delete_conversation_endpoint(
    conversation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ConfirmationResponse:
    """Delete one of the caller's conversations permanently."""
    try:
        conversation_service.delete_conversation(
            db, current_user=current_user, conversation_id=conversation_id
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return ConfirmationResponse(message="Conversation deleted.")


@router.post(
    "/conversations/{conversation_id}/messages",
    response_model=AnswerResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ask a question",
    description=(
        "Answers only from documents the caller can read at this moment. "
        "If the request fails, neither the question nor an answer is saved."
    ),
    responses={
        **_SCOPE_ERRORS,
        status.HTTP_409_CONFLICT: {"model": ErrorResponse},
        status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ErrorResponse},
    },
)
def ask_question_endpoint(
    conversation_id: uuid.UUID,
    payload: QuestionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    embedding_provider: EmbeddingProvider | None = Depends(get_query_embedding_provider),
    generator: TextGenerator | None = Depends(get_text_generator),
) -> AnswerResponse:
    """Answer a question and save it in the conversation."""
    try:
        conversation, (question, answer) = conversation_service.ask(
            db,
            current_user=current_user,
            conversation_id=conversation_id,
            question=payload.question,
            embedding_provider=embedding_provider,
            generator=generator,
            settings=settings,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return AnswerResponse(
        conversation=ConversationResponse(**_conversation_fields(conversation)),
        question=_serialize_message(question),
        answer=_serialize_message(answer),
    )
