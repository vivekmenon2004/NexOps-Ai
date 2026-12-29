"""Document upload, listing, and lifecycle operations."""

from dataclasses import dataclass
import hashlib
import logging
import math
from pathlib import PurePath
import re
from typing import BinaryIO
import uuid

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings
from app.models.knowledge import (
    DocumentChunk,
    DocumentFileType,
    DocumentStatus,
    KnowledgeDocument,
)
from app.models.user import User, UserRole
from app.services.authorization import get_authorized_application
from app.services.exceptions import (
    AccessDeniedError,
    BadRequestError,
    ConflictStateError,
    PayloadTooLargeError,
    ResourceNotFoundError,
)
from app.services.incident_log import sanitize_original_filename
from app.services.knowledge.access import get_authorized_document, readable_documents
from app.services.knowledge.errors import DocumentProcessingError
from app.services.knowledge.extraction import decode_text
from app.services.knowledge.storage import DocumentStorage, StorageError, new_storage_key

logger = logging.getLogger("nexops.knowledge")

_GENERIC_CONTENT_TYPES = frozenset({"", "application/octet-stream"})
_CONTENT_TYPES: dict[DocumentFileType, frozenset[str]] = {
    DocumentFileType.PDF: _GENERIC_CONTENT_TYPES | {"application/pdf", "application/x-pdf"},
    DocumentFileType.TXT: _GENERIC_CONTENT_TYPES | {"text/plain"},
    DocumentFileType.MARKDOWN: _GENERIC_CONTENT_TYPES
    | {"text/markdown", "text/x-markdown", "text/plain"},
}
DOWNLOAD_CONTENT_TYPES: dict[DocumentFileType, str] = {
    DocumentFileType.PDF: "application/pdf",
    DocumentFileType.TXT: "text/plain",
    DocumentFileType.MARKDOWN: "text/markdown",
}
_ALLOWED_EXTENSIONS = frozenset(f".{file_type.value}" for file_type in DocumentFileType)
_PDF_HEADER_WINDOW = 1024
_CONTROL_RE = re.compile(r"[\x00-\x1f\x7f]+")
_DUPLICATE_MESSAGE = "This file has already been uploaded for the same application."


@dataclass(frozen=True)
class ValidatedFile:
    """Upload whose name, declared type, size, and content have been checked."""

    data: bytes
    filename: str
    file_type: DocumentFileType
    sha256: str


def clean_title(value: str) -> str:
    """Collapse whitespace and control characters in a title."""
    return " ".join(_CONTROL_RE.sub(" ", value).split())[:200].strip()


def validate_upload(
    *, filename: str | None, content_type: str | None, stream: BinaryIO, settings: Settings
) -> ValidatedFile:
    """Check an upload without trusting the client's file name or content type."""
    safe_name, extension = sanitize_original_filename(
        filename,
        allowed_extensions=_ALLOWED_EXTENSIONS,
        extension_error="Only PDF (.pdf), text (.txt), and Markdown (.md) files are accepted.",
    )
    file_type = DocumentFileType(extension.removeprefix("."))
    declared_type = (content_type or "").split(";")[0].strip().lower()
    if declared_type not in _CONTENT_TYPES[file_type]:
        raise BadRequestError("The file's content type does not match its extension.")

    max_bytes = settings.knowledge_max_file_bytes
    data = stream.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise PayloadTooLargeError(
            f"The file exceeds the maximum size of {max_bytes / (1024 * 1024):g} MB."
        )
    if not data.strip():
        raise BadRequestError("The file is empty.")
    if file_type == DocumentFileType.PDF:
        if b"%PDF-" not in data[:_PDF_HEADER_WINDOW]:
            raise BadRequestError("The file is not a valid PDF.")
    else:
        try:
            decode_text(data)
        except DocumentProcessingError as exc:
            raise BadRequestError(str(exc)) from exc
    return ValidatedFile(data, safe_name, file_type, hashlib.sha256(data).hexdigest())


def _authorize_target(
    db: Session, *, current_user: User, application_id: uuid.UUID | None
) -> None:
    """Verify that a user may add documents to an application, or organization-wide."""
    if application_id is not None:
        get_authorized_application(
            db,
            current_user=current_user,
            application_id=application_id,
            require_write=True,
            require_active=True,
        )
    elif current_user.role != UserRole.ADMINISTRATOR:
        raise AccessDeniedError("Only Administrators can manage organization-wide documents.")


def _ensure_not_duplicate(
    db: Session,
    *,
    application_id: uuid.UUID | None,
    sha256: str,
    exclude_id: uuid.UUID | None = None,
) -> None:
    stmt = select(KnowledgeDocument.id).where(
        KnowledgeDocument.content_sha256 == sha256,
        KnowledgeDocument.application_id == application_id
        if application_id is not None
        else KnowledgeDocument.application_id.is_(None),
    )
    if exclude_id is not None:
        stmt = stmt.where(KnowledgeDocument.id != exclude_id)
    if db.scalar(stmt.limit(1)) is not None:
        raise ConflictStateError(_DUPLICATE_MESSAGE)


def _delete_stored_file(storage: DocumentStorage, key: str) -> None:
    """Remove a file no document refers to; a failure only leaves an unreachable file."""
    try:
        storage.delete(key)
    except StorageError:
        logger.exception("Could not delete stored document file key=%s", key)


def _queue(document: KnowledgeDocument) -> None:
    """Hand a document to the worker and invalidate any run still in progress."""
    document.status = DocumentStatus.PENDING
    document.processing_error = None
    document.processing_attempts = 0
    document.processing_token = None
    document.lease_expires_at = None


def _commit_with_file(db: Session, storage: DocumentStorage, new_key: str) -> None:
    """Commit a change that refers to a newly stored file, or remove that file."""
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        _delete_stored_file(storage, new_key)
        raise ConflictStateError(_DUPLICATE_MESSAGE) from exc
    except Exception:
        db.rollback()
        _delete_stored_file(storage, new_key)
        raise


def create_document(
    db: Session,
    *,
    current_user: User,
    storage: DocumentStorage,
    settings: Settings,
    filename: str | None,
    content_type: str | None,
    stream: BinaryIO,
    title: str | None,
    application_id: uuid.UUID | None,
) -> KnowledgeDocument:
    """Validate, store, and queue a new document."""
    _authorize_target(db, current_user=current_user, application_id=application_id)
    upload = validate_upload(
        filename=filename, content_type=content_type, stream=stream, settings=settings
    )
    _ensure_not_duplicate(db, application_id=application_id, sha256=upload.sha256)

    key = new_storage_key(upload.file_type)
    storage.save(key, upload.data)
    document = KnowledgeDocument(
        title=clean_title(title or "") or clean_title(PurePath(filename or "").stem) or "Untitled",
        original_filename=upload.filename,
        file_type=upload.file_type,
        file_size=len(upload.data),
        content_sha256=upload.sha256,
        storage_key=key,
        application_id=application_id,
        uploaded_by=current_user.id,
        status=DocumentStatus.PENDING,
    )
    db.add(document)
    _commit_with_file(db, storage, key)
    logger.info(
        "Uploaded document id=%s application_id=%s size=%d by user_id=%s",
        document.id,
        application_id,
        document.file_size,
        current_user.id,
    )
    return get_authorized_document(db, current_user=current_user, document_id=document.id)


def replace_document_file(
    db: Session,
    *,
    current_user: User,
    storage: DocumentStorage,
    settings: Settings,
    document_id: uuid.UUID,
    filename: str | None,
    content_type: str | None,
    stream: BinaryIO,
) -> KnowledgeDocument:
    """Upload a new version; the old passages stop being searchable immediately."""
    document = get_authorized_document(
        db, current_user=current_user, document_id=document_id, require_manage=True
    )
    _authorize_target(db, current_user=current_user, application_id=document.application_id)
    upload = validate_upload(
        filename=filename, content_type=content_type, stream=stream, settings=settings
    )
    _ensure_not_duplicate(db, application_id=document.application_id, sha256=upload.sha256)

    db.refresh(document, with_for_update={"of": KnowledgeDocument})
    key = new_storage_key(upload.file_type)
    storage.save(key, upload.data)
    old_key = document.storage_key
    db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document.id))
    document.original_filename = upload.filename
    document.file_type = upload.file_type
    document.file_size = len(upload.data)
    document.content_sha256 = upload.sha256
    document.storage_key = key
    document.version += 1
    document.extracted_characters = None
    document.page_count = None
    document.chunk_count = 0
    document.embedding_model = None
    document.embedding_dimension = None
    document.processed_at = None
    _queue(document)
    _commit_with_file(db, storage, key)
    _delete_stored_file(storage, old_key)
    logger.info(
        "Replaced document id=%s version=%d by user_id=%s",
        document.id,
        document.version,
        current_user.id,
    )
    return get_authorized_document(db, current_user=current_user, document_id=document.id)


def update_document(
    db: Session,
    *,
    current_user: User,
    document_id: uuid.UUID,
    title: str | None,
    change_application: bool,
    application_id: uuid.UUID | None,
) -> KnowledgeDocument:
    """Rename a document or, as an Administrator, move it to another application."""
    document = get_authorized_document(
        db, current_user=current_user, document_id=document_id, require_manage=True
    )
    if change_application and application_id != document.application_id:
        if current_user.role != UserRole.ADMINISTRATOR:
            raise AccessDeniedError(
                "Only Administrators can change a document's application."
            )
        _authorize_target(db, current_user=current_user, application_id=application_id)
        _ensure_not_duplicate(
            db,
            application_id=application_id,
            sha256=document.content_sha256,
            exclude_id=document.id,
        )
        document.application_id = application_id
    if title is not None:
        document.title = title
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictStateError(_DUPLICATE_MESSAGE) from exc
    logger.info(
        "Updated document id=%s application_id=%s by user_id=%s",
        document.id,
        document.application_id,
        current_user.id,
    )
    db.expire(document)
    return get_authorized_document(db, current_user=current_user, document_id=document_id)


def can_retry_document(document: KnowledgeDocument, settings: Settings) -> bool:
    """Failed documents, and those embedded with another model, can be processed again."""
    return document.status == DocumentStatus.FAILED or (
        document.status == DocumentStatus.COMPLETED
        and document.embedding_model != settings.gemini_embedding_model
    )


def retry_document(
    db: Session, *, current_user: User, document_id: uuid.UUID, settings: Settings
) -> KnowledgeDocument:
    """Queue a failed or outdated document for processing."""
    document = get_authorized_document(
        db, current_user=current_user, document_id=document_id, require_manage=True
    )
    if not can_retry_document(document, settings):
        raise ConflictStateError("Only failed or outdated documents can be processed again.")
    _queue(document)
    db.commit()
    logger.info("Queued document id=%s for retry by user_id=%s", document.id, current_user.id)
    return get_authorized_document(db, current_user=current_user, document_id=document.id)


def delete_document(
    db: Session, *, current_user: User, storage: DocumentStorage, document_id: uuid.UUID
) -> None:
    """Delete a document with its passages and its stored file."""
    document = get_authorized_document(
        db, current_user=current_user, document_id=document_id, require_manage=True
    )
    key = document.storage_key
    db.delete(document)
    db.commit()
    _delete_stored_file(storage, key)
    logger.info("Deleted document id=%s by user_id=%s", document_id, current_user.id)


def read_document_file(
    db: Session, *, current_user: User, storage: DocumentStorage, document_id: uuid.UUID
) -> tuple[KnowledgeDocument, bytes]:
    """Return the original file after verifying read access."""
    document = get_authorized_document(db, current_user=current_user, document_id=document_id)
    try:
        return document, storage.read(document.storage_key)
    except StorageError as exc:
        logger.exception("Stored file of document id=%s is unavailable", document.id)
        raise ResourceNotFoundError("The stored file is unavailable.") from exc


def get_content_preview(db: Session, document: KnowledgeDocument) -> str | None:
    """Return the first processed passage of an authorized document."""
    return db.scalar(
        select(DocumentChunk.content).where(
            DocumentChunk.document_id == document.id, DocumentChunk.chunk_index == 0
        )
    )


def list_documents(
    db: Session,
    *,
    current_user: User,
    page: int,
    page_size: int,
    search: str | None = None,
    application_id: uuid.UUID | None = None,
    organization_wide: bool = False,
    status: DocumentStatus | None = None,
    file_type: DocumentFileType | None = None,
) -> tuple[list[KnowledgeDocument], int, int]:
    """List readable documents, newest first."""
    conditions = [readable_documents(current_user)]
    if application_id is not None:
        get_authorized_application(db, current_user=current_user, application_id=application_id)
        conditions.append(KnowledgeDocument.application_id == application_id)
    if organization_wide:
        conditions.append(KnowledgeDocument.application_id.is_(None))
    if search and (term := clean_title(search)):
        conditions.append(
            or_(
                KnowledgeDocument.title.icontains(term, autoescape=True),
                KnowledgeDocument.original_filename.icontains(term, autoescape=True),
            )
        )
    if status is not None:
        conditions.append(KnowledgeDocument.status == status)
    if file_type is not None:
        conditions.append(KnowledgeDocument.file_type == file_type)

    total = db.scalar(select(func.count(KnowledgeDocument.id)).where(*conditions)) or 0
    items = list(
        db.scalars(
            select(KnowledgeDocument)
            .options(
                joinedload(KnowledgeDocument.application),
                joinedload(KnowledgeDocument.uploader),
            )
            .where(*conditions)
            .order_by(KnowledgeDocument.created_at.desc(), KnowledgeDocument.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    )
    return items, total, math.ceil(total / page_size)


def count_documents_by_status(db: Session, *, current_user: User) -> dict[DocumentStatus, int]:
    """Count readable documents per processing status."""
    counts = dict.fromkeys(DocumentStatus, 0)
    for status, count in db.execute(
        select(KnowledgeDocument.status, func.count(KnowledgeDocument.id))
        .where(readable_documents(current_user))
        .group_by(KnowledgeDocument.status)
    ):
        counts[status] = count
    return counts
