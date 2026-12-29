"""Storage for original document files, addressed by opaque server-generated keys."""

import os
from pathlib import Path
import re
from typing import Protocol
import uuid

from app.core.config import Settings
from app.models.knowledge import DocumentFileType

_KEY_RE = re.compile(r"[0-9a-f]{2}/[0-9a-f]{32}\.(pdf|txt|md)")


class StorageError(Exception):
    """Raised when a stored file cannot be read, written, or deleted."""


class DocumentStorage(Protocol):
    """Interface to implement for other backends such as object storage."""

    def save(self, key: str, data: bytes) -> None:
        """Store a file completely or raise StorageError."""

    def read(self, key: str) -> bytes:
        """Return a file's content or raise StorageError."""

    def delete(self, key: str) -> None:
        """Delete a file; a missing file is not an error."""


def new_storage_key(file_type: DocumentFileType) -> str:
    """Create an unguessable key that contains nothing supplied by the client."""
    name = uuid.uuid4().hex
    return f"{name[:2]}/{name}.{file_type.value}"


class LocalDocumentStorage:
    """Stores files below a private directory, backed by a Docker volume."""

    def __init__(self, root: str) -> None:
        self._root = Path(root)

    def _path(self, key: str) -> Path:
        if not _KEY_RE.fullmatch(key):
            raise StorageError("Invalid storage key.")
        return self._root / key

    def save(self, key: str, data: bytes) -> None:
        path = self._path(key)
        temporary = path.with_suffix(".tmp")
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with temporary.open("wb") as handle:
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
            temporary.replace(path)
        except OSError as exc:
            temporary.unlink(missing_ok=True)
            raise StorageError("Could not store the file.") from exc

    def read(self, key: str) -> bytes:
        try:
            return self._path(key).read_bytes()
        except OSError as exc:
            raise StorageError("Could not read the file.") from exc

    def delete(self, key: str) -> None:
        try:
            self._path(key).unlink(missing_ok=True)
        except OSError as exc:
            raise StorageError("Could not delete the file.") from exc


def get_document_storage(settings: Settings) -> DocumentStorage:
    """Return the configured storage backend."""
    return LocalDocumentStorage(settings.knowledge_storage_dir)
