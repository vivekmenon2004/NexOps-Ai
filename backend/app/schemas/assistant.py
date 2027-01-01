"""Pydantic schemas for the AI knowledge assistant."""

from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.conversation import AnswerOutcome, MessageRole


class AssistantStatusResponse(BaseModel):
    """Whether the assistant can answer questions."""

    is_configured: bool


class ConversationCreateRequest(BaseModel):
    """Payload to start a conversation."""

    model_config = ConfigDict(extra="forbid")

    application_id: uuid.UUID | None = Field(
        default=None, description="Limits answers to documents of this application."
    )


class ConversationResponse(BaseModel):
    """Conversation metadata."""

    id: uuid.UUID
    title: str | None
    application_id: uuid.UUID | None
    application_name: str | None
    created_at: datetime
    updated_at: datetime


class ConversationListResponse(BaseModel):
    """Paginated conversations."""

    items: list[ConversationResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class QuestionRequest(BaseModel):
    """Question for the assistant."""

    model_config = ConfigDict(extra="forbid")

    question: str = Field(..., max_length=2000)

    @field_validator("question")
    @classmethod
    def validate_question(cls, value: str) -> str:
        cleaned = value.replace("\x00", "").strip()
        if len(cleaned) < 2:
            raise ValueError("Enter a question.")
        return cleaned


class SourceResponse(BaseModel):
    """Cited chunk. `number` matches the [S1] markers in the answer."""

    number: int
    document_id: uuid.UUID
    document_title: str
    chunk_id: uuid.UUID
    application_id: uuid.UUID | None
    application_name: str | None
    page_start: int | None
    page_end: int | None
    section: str | None
    excerpt: str
    similarity: float
    is_outdated: bool = Field(
        ..., description="Whether the document's file was replaced after this answer."
    )


class MessageResponse(BaseModel):
    """Question or answer."""

    id: uuid.UUID
    role: MessageRole
    content: str
    created_at: datetime
    outcome: AnswerOutcome | None = Field(..., description="Set only for answers.")
    general_guidance: str | None = Field(
        ..., description="Advice that does not come from the knowledge base."
    )
    is_withheld: bool = Field(
        ..., description="True when the user can no longer read the answer's sources."
    )
    sources: list[SourceResponse]


class ConversationDetailResponse(ConversationResponse):
    """Conversation with its messages in chronological order."""

    messages: list[MessageResponse]


class AnswerResponse(BaseModel):
    """Saved question and its answer."""

    conversation: ConversationResponse
    question: MessageResponse
    answer: MessageResponse
