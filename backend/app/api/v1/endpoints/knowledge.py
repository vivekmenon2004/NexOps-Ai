"""Knowledge base document management and semantic search endpoints."""

from typing import Any
import uuid

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import get_current_user
from app.api.v1.serializers import raise_http_from_domain_error
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.knowledge import DocumentFileType, DocumentStatus, KnowledgeDocument
from app.models.user import User
from app.schemas.common import ErrorResponse, MessageResponse
from app.schemas.knowledge import (
    DocumentDetailResponse,
    DocumentListResponse,
    DocumentResponse,
    DocumentUpdateRequest,
    KnowledgeOverviewResponse,
    KnowledgeSearchRequest,
    KnowledgeSearchResponse,
    KnowledgeSearchResult,
)
from app.services.exceptions import ServiceDomainError
from app.services.knowledge import documents as document_service
from app.services.knowledge.access import can_manage_document, get_authorized_document
from app.services.knowledge.embeddings import EmbeddingProvider, create_embedding_provider
from app.services.knowledge.search import search_knowledge
from app.services.knowledge.storage import DocumentStorage, get_document_storage

router = APIRouter(prefix="/knowledge", tags=["Knowledge Base"])

_READ_ERRORS: dict[int | str, dict[str, Any]] = {
    status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
    status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
    status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
}
_CHANGE_ERRORS = {**_READ_ERRORS, status.HTTP_409_CONFLICT: {"model": ErrorResponse}}
_UPLOAD_ERRORS = {
    **_CHANGE_ERRORS,
    status.HTTP_400_BAD_REQUEST: {"model": ErrorResponse},
    status.HTTP_413_REQUEST_ENTITY_TOO_LARGE: {"model": ErrorResponse},
}


def get_storage(settings: Settings = Depends(get_settings)) -> DocumentStorage:
    """Provide the configured document storage."""
    return get_document_storage(settings)


def get_query_embedding_provider(
    settings: Settings = Depends(get_settings),
) -> EmbeddingProvider | None:
    """Provide the embedding provider tuned for interactive requests."""
    return create_embedding_provider(settings, interactive=True)


def _document_fields(
    document: KnowledgeDocument, current_user: User, settings: Settings
) -> dict[str, Any]:
    can_manage = can_manage_document(current_user, document)
    return {
        "id": document.id,
        "title": document.title,
        "original_filename": document.original_filename,
        "file_type": document.file_type,
        "file_size": document.file_size,
        "version": document.version,
        "application_id": document.application_id,
        "application_name": document.application.name if document.application else None,
        "uploaded_by": document.uploaded_by,
        "uploader_name": document.uploader.full_name,
        "status": document.status,
        "processing_error": document.processing_error,
        "extracted_characters": document.extracted_characters,
        "page_count": document.page_count,
        "chunk_count": document.chunk_count,
        "embedding_model": document.embedding_model,
        "embedding_dimension": document.embedding_dimension,
        "created_at": document.created_at,
        "updated_at": document.updated_at,
        "processed_at": document.processed_at,
        "can_manage": can_manage,
        "can_retry": can_manage and document_service.can_retry_document(document, settings),
    }


@router.get(
    "/overview",
    response_model=KnowledgeOverviewResponse,
    summary="Get knowledge base totals",
    responses={status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse}},
)
def get_knowledge_overview_endpoint(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> KnowledgeOverviewResponse:
    """Count the documents the caller may read."""
    counts = document_service.count_documents_by_status(db, current_user=current_user)
    return KnowledgeOverviewResponse(
        total_documents=sum(counts.values()),
        pending_documents=counts[DocumentStatus.PENDING],
        processing_documents=counts[DocumentStatus.PROCESSING],
        completed_documents=counts[DocumentStatus.COMPLETED],
        failed_documents=counts[DocumentStatus.FAILED],
        embedding_configured=settings.gemini_api_key is not None,
        max_file_bytes=settings.knowledge_max_file_bytes,
    )


@router.post(
    "/documents",
    response_model=DocumentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a document",
    description=(
        "Accepts PDF, text, and Markdown files. The document is processed in the background; "
        "poll its status. Omit application_id for an organization-wide document "
        "(Administrators only)."
    ),
    responses=_UPLOAD_ERRORS,
)
def upload_document_endpoint(
    file: UploadFile = File(...),
    title: str | None = Form(default=None, max_length=200),
    application_id: uuid.UUID | None = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: DocumentStorage = Depends(get_storage),
) -> DocumentResponse:
    """Validate, store, and queue a document."""
    try:
        document = document_service.create_document(
            db,
            current_user=current_user,
            storage=storage,
            settings=settings,
            filename=file.filename,
            content_type=file.content_type,
            stream=file.file,
            title=title,
            application_id=application_id,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return DocumentResponse(**_document_fields(document, current_user, settings))


@router.get(
    "/documents",
    response_model=DocumentListResponse,
    summary="List readable documents",
    responses=_READ_ERRORS,
)
def list_documents_endpoint(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: str | None = Query(default=None, max_length=120, description="Title or filename."),
    application_id: uuid.UUID | None = Query(default=None),
    organization_wide: bool = Query(
        default=False, description="Only documents without an application."
    ),
    document_status: DocumentStatus | None = Query(default=None, alias="status"),
    file_type: DocumentFileType | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentListResponse:
    """List documents, newest first."""
    try:
        items, total, total_pages = document_service.list_documents(
            db,
            current_user=current_user,
            page=page,
            page_size=page_size,
            search=search,
            application_id=application_id,
            organization_wide=organization_wide,
            status=document_status,
            file_type=file_type,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return DocumentListResponse(
        items=[
            DocumentResponse(**_document_fields(item, current_user, settings)) for item in items
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/documents/{document_id}",
    response_model=DocumentDetailResponse,
    summary="Get document details",
    responses=_READ_ERRORS,
)
def get_document_endpoint(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentDetailResponse:
    """Return metadata and a text preview."""
    try:
        document = get_authorized_document(
            db, current_user=current_user, document_id=document_id
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return DocumentDetailResponse(
        **_document_fields(document, current_user, settings),
        content_preview=document_service.get_content_preview(db, document),
    )


@router.patch(
    "/documents/{document_id}",
    response_model=DocumentResponse,
    summary="Rename a document or change its application",
    responses=_CHANGE_ERRORS,
)
def update_document_endpoint(
    document_id: uuid.UUID,
    payload: DocumentUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentResponse:
    """Update document metadata."""
    try:
        document = document_service.update_document(
            db,
            current_user=current_user,
            document_id=document_id,
            title=payload.title,
            change_application="application_id" in payload.model_fields_set,
            application_id=payload.application_id,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return DocumentResponse(**_document_fields(document, current_user, settings))


@router.put(
    "/documents/{document_id}/file",
    response_model=DocumentResponse,
    summary="Replace a document's file with a new version",
    responses=_UPLOAD_ERRORS,
)
def replace_document_file_endpoint(
    document_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    storage: DocumentStorage = Depends(get_storage),
) -> DocumentResponse:
    """Store a new version and queue it for processing."""
    try:
        document = document_service.replace_document_file(
            db,
            current_user=current_user,
            storage=storage,
            settings=settings,
            document_id=document_id,
            filename=file.filename,
            content_type=file.content_type,
            stream=file.file,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return DocumentResponse(**_document_fields(document, current_user, settings))


@router.post(
    "/documents/{document_id}/retry",
    response_model=DocumentResponse,
    summary="Process a failed or outdated document again",
    responses=_CHANGE_ERRORS,
)
def retry_document_endpoint(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DocumentResponse:
    """Queue the document again."""
    try:
        document = document_service.retry_document(
            db, current_user=current_user, document_id=document_id, settings=settings
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return DocumentResponse(**_document_fields(document, current_user, settings))


@router.delete(
    "/documents/{document_id}",
    response_model=MessageResponse,
    summary="Delete a document permanently",
    responses=_READ_ERRORS,
)
def delete_document_endpoint(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(get_storage),
) -> MessageResponse:
    """Delete the document, its passages, and its file."""
    try:
        document_service.delete_document(
            db, current_user=current_user, storage=storage, document_id=document_id
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return MessageResponse(message="Document deleted.")


@router.get(
    "/documents/{document_id}/download",
    response_class=Response,
    summary="Download the original file",
    responses=_READ_ERRORS,
)
def download_document_endpoint(
    document_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    storage: DocumentStorage = Depends(get_storage),
) -> Response:
    """Return the original file as an attachment."""
    try:
        document, data = document_service.read_document_file(
            db, current_user=current_user, storage=storage, document_id=document_id
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return Response(
        content=data,
        media_type=document_service.DOWNLOAD_CONTENT_TYPES[document.file_type],
        headers={
            # The stored name contains only letters, digits, dots, hyphens, and underscores.
            "Content-Disposition": f'attachment; filename="{document.original_filename}"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )


@router.post(
    "/search",
    response_model=KnowledgeSearchResponse,
    summary="Find relevant passages",
    description="Searches by meaning, only in processed documents the caller may read.",
    responses={**_READ_ERRORS, status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ErrorResponse}},
)
def search_knowledge_endpoint(
    payload: KnowledgeSearchRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    provider: EmbeddingProvider | None = Depends(get_query_embedding_provider),
) -> KnowledgeSearchResponse:
    """Return the most similar authorized passages with their sources."""
    try:
        matches = search_knowledge(
            db,
            current_user=current_user,
            provider=provider,
            query=payload.query,
            limit=payload.limit,
            application_id=payload.application_id,
        )
    except ServiceDomainError as exc:
        raise_http_from_domain_error(exc)
    return KnowledgeSearchResponse(
        results=[
            KnowledgeSearchResult(
                chunk_id=match.chunk.id,
                chunk_index=match.chunk.chunk_index,
                content=match.chunk.content,
                similarity=round(match.similarity, 4),
                page_start=match.chunk.page_start,
                page_end=match.chunk.page_end,
                section=match.chunk.section,
                document_id=match.chunk.document_id,
                document_title=match.chunk.document.title,
                original_filename=match.chunk.document.original_filename,
                file_type=match.chunk.document.file_type,
                application_id=match.chunk.document.application_id,
                application_name=(
                    match.chunk.document.application.name
                    if match.chunk.document.application
                    else None
                ),
            )
            for match in matches
        ]
    )
