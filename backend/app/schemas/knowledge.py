"""Pydantic schemas for the knowledge base."""

from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.models.knowledge import DocumentFileType, DocumentStatus


class KnowledgeOverviewResponse(BaseModel):
    """Readable document totals and the limits an upload form needs."""

    total_documents: int = Field(..., ge=0)
    pending_documents: int = Field(..., ge=0)
    processing_documents: int = Field(..., ge=0)
    completed_documents: int = Field(..., ge=0)
    failed_documents: int = Field(..., ge=0)
    embedding_configured: bool
    max_file_bytes: int


class DocumentResponse(BaseModel):
    """Document metadata; storage locations are never exposed."""

    id: uuid.UUID
    title: str
    original_filename: str
    file_type: DocumentFileType
    file_size: int
    version: int
    application_id: uuid.UUID | None = Field(..., description="Null when organization-wide.")
    application_name: str | None
    uploaded_by: uuid.UUID
    uploader_name: str
    status: DocumentStatus
    processing_error: str | None
    extracted_characters: int | None
    page_count: int | None
    chunk_count: int
    embedding_model: str | None
    embedding_dimension: int | None
    created_at: datetime
    updated_at: datetime
    processed_at: datetime | None
    can_manage: bool = Field(..., description="Whether the caller may edit, replace, or delete.")
    can_retry: bool = Field(..., description="Whether the caller may process it again now.")


class DocumentDetailResponse(DocumentResponse):
    """Document metadata with the beginning of its processed text."""

    content_preview: str | None


class DocumentListResponse(BaseModel):
    """Paginated documents."""

    items: list[DocumentResponse]
    total: int = Field(..., ge=0)
    page: int = Field(..., ge=1)
    page_size: int = Field(..., ge=1)
    total_pages: int = Field(..., ge=0)


class DocumentUpdateRequest(BaseModel):
    """Changes to a document. Only Administrators may change the application."""

    model_config = ConfigDict(extra="forbid")

    title: str | None = Field(default=None, max_length=200)
    application_id: uuid.UUID | None = Field(
        default=None, description="Set to null explicitly to make the document organization-wide."
    )

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = " ".join("".join(c if c.isprintable() else " " for c in value).split())
        if len(cleaned) < 2:
            raise ValueError("Title must contain at least 2 characters.")
        return cleaned


class KnowledgeSearchRequest(BaseModel):
    """Semantic search over documents the caller may read."""

    model_config = ConfigDict(extra="forbid")

    query: str = Field(..., max_length=1000)
    application_id: uuid.UUID | None = None
    limit: int = Field(default=8, ge=1, le=20)

    @field_validator("query")
    @classmethod
    def validate_query(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Enter at least 2 characters to search.")
        return cleaned


class KnowledgeSearchResult(BaseModel):
    """Matching passage with its source."""

    model_config = ConfigDict(from_attributes=True)

    chunk_id: uuid.UUID
    chunk_index: int
    content: str
    similarity: float = Field(..., description="Cosine similarity; higher is closer.")
    page_start: int | None
    page_end: int | None
    section: str | None
    document_id: uuid.UUID
    document_title: str
    original_filename: str
    file_type: DocumentFileType
    application_id: uuid.UUID | None
    application_name: str | None


class KnowledgeSearchResponse(BaseModel):
    """Matching passages, best first."""

    results: list[KnowledgeSearchResult]
