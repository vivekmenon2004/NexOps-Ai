"""Secure incident log file upload, validation, storage, and retrieval services."""

import logging
from pathlib import Path, PurePosixPath, PureWindowsPath
import re
import uuid

from fastapi import UploadFile
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.core.config import Settings
from app.models.incident import IncidentLog
from app.models.user import User
from app.services.authorization import get_authorized_incident
from app.services.exceptions import (
    BadRequestError,
    PayloadTooLargeError,
    ResourceNotFoundError,
)
from app.services.incident import record_incident_history

logger = logging.getLogger("nexops.incident_logs")

ALLOWED_LOG_EXTENSIONS = frozenset({".log", ".txt"})
ALLOWED_CONTENT_TYPES = frozenset(
    {
        "text/plain",
        "text/x-log",
        "application/octet-stream",
        "",
    }
)
_DISALLOWED_BINARY_PREFIXES = (
    b"\x7fELF",      # ELF executable
    b"MZ",           # PE/DOS executable
    b"%PDF-",        # PDF document
    b"PK\x03\x04",   # ZIP / JAR / DOCX archive
    b"\x1f\x8b\x08", # GZIP
    b"\x89PNG\r\n",  # PNG
    b"\xff\xd8\xff", # JPEG
)
_SAFE_FILENAME_CHARS_RE = re.compile(r"[^A-Za-z0-9._-]")
_READ_CHUNK_SIZE = 64 * 1024


def sanitize_original_filename(
    raw_filename: str | None,
    *,
    allowed_extensions: frozenset[str] = ALLOWED_LOG_EXTENSIONS,
    extension_error: str = "Only .log and .txt log files are accepted.",
) -> tuple[str, str]:
    """Validate and sanitize an uploaded filename, returning (display_name, extension)."""
    if not raw_filename or "\x00" in raw_filename:
        raise BadRequestError("A valid filename is required.")

    # Reject explicit path traversal or directory components.
    if ".." in raw_filename or "/" in raw_filename or "\\" in raw_filename:
        raise BadRequestError("Invalid filename: path traversal characters are not allowed.")

    posix_name = PurePosixPath(raw_filename).name
    windows_name = PureWindowsPath(posix_name).name
    cleaned_name = _SAFE_FILENAME_CHARS_RE.sub("_", windows_name).strip(".")
    if not cleaned_name:
        raise BadRequestError("A valid filename is required.")

    extension = Path(cleaned_name).suffix.lower()
    if extension not in allowed_extensions:
        raise BadRequestError(extension_error)

    return cleaned_name[:255], extension


def validate_log_content(raw_bytes: bytes) -> None:
    """Verify uploaded content is non-empty plain-text log data without binary payloads."""
    if len(raw_bytes) == 0:
        raise BadRequestError("Uploaded log file must not be empty.")

    if b"\x00" in raw_bytes:
        raise BadRequestError("Binary or null-byte payloads are not permitted in log uploads.")

    for prefix in _DISALLOWED_BINARY_PREFIXES:
        if raw_bytes.startswith(prefix):
            raise BadRequestError("Executable or binary file signatures are not permitted.")

    try:
        decoded = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise BadRequestError("Log file content must be valid UTF-8 plain text.") from exc

    # Ensure the majority of characters are printable text or standard log whitespace.
    control_chars = sum(
        1 for ch in decoded if ord(ch) < 32 and ch not in ("\n", "\r", "\t")
    )
    if control_chars > 0:
        raise BadRequestError("Log file contains disallowed control characters.")


def _resolve_safe_storage_path(storage_root: Path, relative_path: str) -> Path:
    """Resolve a relative storage path and verify it stays strictly within storage_root."""
    resolved_root = storage_root.resolve()
    candidate = (resolved_root / relative_path).resolve()
    if not candidate.is_relative_to(resolved_root):
        raise BadRequestError("Resolved storage path escaped the configured directory.")
    return candidate


async def upload_incident_log(
    db: Session,
    *,
    incident_id: uuid.UUID,
    upload_file: UploadFile,
    current_user: User,
    settings: Settings,
) -> IncidentLog:
    """Validate, safely store, and record an uploaded .log/.txt file for an incident."""
    incident = get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=True,
    )

    safe_original_name, extension = sanitize_original_filename(upload_file.filename)
    normalized_content_type = (upload_file.content_type or "text/plain").split(";")[0].strip().lower()
    if normalized_content_type not in ALLOWED_CONTENT_TYPES:
        raise BadRequestError(
            "Unsupported Content-Type. Only plain-text .log and .txt uploads are accepted."
        )

    max_bytes = settings.incident_log_max_bytes
    chunks: list[bytes] = []
    total_bytes = 0
    while True:
        chunk = await upload_file.read(_READ_CHUNK_SIZE)
        if not chunk:
            break
        total_bytes += len(chunk)
        if total_bytes > max_bytes:
            raise PayloadTooLargeError(
                f"Log file exceeds the maximum allowed size of {max_bytes // (1024 * 1024)} MB."
            )
        chunks.append(chunk)

    raw_bytes = b"".join(chunks)
    validate_log_content(raw_bytes)

    stored_filename = f"{uuid.uuid4().hex}{extension}"
    relative_storage_path = f"{incident.id}/{stored_filename}"
    storage_root = Path(settings.incident_log_storage_dir)
    storage_root.mkdir(parents=True, exist_ok=True)
    target_path = _resolve_safe_storage_path(storage_root, relative_storage_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)

    target_path.write_bytes(raw_bytes)

    log_record = IncidentLog(
        incident_id=incident.id,
        original_filename=safe_original_name,
        stored_filename=stored_filename,
        file_size=total_bytes,
        content_type="text/plain" if normalized_content_type in ("", "application/octet-stream") else normalized_content_type,
        uploaded_by=current_user.id,
        storage_path=relative_storage_path,
    )
    db.add(log_record)
    record_incident_history(
        db,
        incident_id=incident.id,
        user_id=current_user.id,
        action="log_uploaded",
        previous_value=None,
        new_value=f"{safe_original_name} ({total_bytes} bytes)",
    )

    try:
        db.commit()
    except Exception:
        db.rollback()
        if target_path.exists():
            target_path.unlink(missing_ok=True)
        raise

    loaded = db.scalar(
        select(IncidentLog)
        .options(joinedload(IncidentLog.uploader))
        .where(IncidentLog.id == log_record.id)
    )
    assert loaded is not None
    logger.info(
        "Uploaded log id=%s incident_id=%s size=%d by user_id=%s",
        loaded.id,
        incident.id,
        total_bytes,
        current_user.id,
    )
    return loaded


def list_incident_logs(
    db: Session,
    *,
    incident_id: uuid.UUID,
    current_user: User,
) -> list[IncidentLog]:
    """List log attachments for an authorized incident."""
    get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=incident_id,
        require_write=False,
    )
    return list(
        db.scalars(
            select(IncidentLog)
            .options(joinedload(IncidentLog.uploader))
            .where(IncidentLog.incident_id == incident_id)
            .order_by(IncidentLog.uploaded_at.desc(), IncidentLog.id.asc())
        ).all()
    )


def get_incident_log_for_download(
    db: Session,
    *,
    log_id: uuid.UUID,
    current_user: User,
    settings: Settings,
) -> tuple[IncidentLog, Path]:
    """Verify incident access and return the log metadata and safe filesystem path."""
    log_record = db.scalar(
        select(IncidentLog)
        .options(joinedload(IncidentLog.uploader))
        .where(IncidentLog.id == log_id)
    )
    if log_record is None:
        raise ResourceNotFoundError("Incident log file not found.")

    get_authorized_incident(
        db,
        current_user=current_user,
        incident_id=log_record.incident_id,
        require_write=False,
    )

    storage_root = Path(settings.incident_log_storage_dir)
    file_path = _resolve_safe_storage_path(storage_root, log_record.storage_path)
    if not file_path.is_file():
        raise ResourceNotFoundError("Stored log file is unavailable.")

    return log_record, file_path
