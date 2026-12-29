"""Text extraction for each supported document format."""

from collections.abc import Callable
from dataclasses import dataclass
import json
import logging
import os
import re
import subprocess
import sys

from app.core.config import Settings
from app.models.knowledge import DocumentFileType
from app.services.knowledge.errors import DocumentProcessingError

logger = logging.getLogger("nexops.knowledge")

_ATX_HEADING_RE = re.compile(r" {0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*")
_FENCE_RE = re.compile(r" {0,3}(`{3,}|~{3,})")
_CHILD_ENVIRONMENT = ("PATH", "PYTHONPATH", "SYSTEMROOT")
_INLINE_IMAGE_DATA_RE = re.compile(r"\(data:image/[^)\s]+\)|<data:image/[^>\s]+>")


@dataclass(frozen=True)
class TextSection:
    """Extracted text that shares one page number and heading."""

    text: str
    page: int | None = None
    heading: str | None = None


@dataclass(frozen=True)
class ExtractedDocument:
    """Text of a document in reading order."""

    sections: list[TextSection]
    page_count: int | None = None


def decode_text(data: bytes) -> str:
    """Decode UTF-8, UTF-16 with a byte order mark, or Windows-1252 text."""
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        encodings = ("utf-16",)
    else:
        encodings = ("utf-8-sig", "cp1252")
    for encoding in encodings:
        try:
            text = data.decode(encoding)
        except UnicodeDecodeError:
            continue
        # Bytes that are not text can decode "successfully" into control characters.
        if any(ord(char) < 32 and char not in "\t\n\r\f\v" for char in text):
            break
        return text
    raise DocumentProcessingError(
        "The file is not readable text. Save it with UTF-8 encoding and upload it again."
    )


def _extract_txt(data: bytes, _: Settings) -> ExtractedDocument:
    return ExtractedDocument([TextSection(decode_text(data))])


def _extract_markdown(data: bytes, _: Settings) -> ExtractedDocument:
    """Split Markdown at headings, leaving its source, including code blocks, unchanged."""
    text = _INLINE_IMAGE_DATA_RE.sub("(embedded image)", decode_text(data))
    sections: list[TextSection] = []
    lines: list[str] = []
    heading: str | None = None
    fence: str | None = None

    for line in text.splitlines():
        fence_match = _FENCE_RE.match(line)
        if fence is None:
            if fence_match:
                fence = fence_match.group(1)
            elif heading_match := _ATX_HEADING_RE.fullmatch(line):
                sections.append(TextSection("\n".join(lines), heading=heading))
                lines = []
                heading = heading_match.group(1)[:300]
        elif line.strip().startswith(fence) and not line.strip().strip(fence[0]):
            fence = None
        lines.append(line)
    sections.append(TextSection("\n".join(lines), heading=heading))
    return ExtractedDocument([section for section in sections if section.text.strip()])


def _extract_pdf(data: bytes, settings: Settings) -> ExtractedDocument:
    """Parse the PDF in a separate process so a malicious file cannot stall the backend."""
    try:
        result = subprocess.run(
            [
                sys.executable,
                "-m",
                "app.services.knowledge.pdf_extractor",
                str(settings.knowledge_max_pdf_pages),
                str(settings.knowledge_max_characters),
                str(settings.knowledge_extraction_timeout_seconds),
            ],
            input=data,
            capture_output=True,
            timeout=settings.knowledge_extraction_timeout_seconds,
            check=False,
            # Keep database credentials and API keys out of the parser process.
            env={name: os.environ[name] for name in _CHILD_ENVIRONMENT if name in os.environ},
        )
    except subprocess.TimeoutExpired as exc:
        raise DocumentProcessingError("Reading this PDF took too long.") from exc

    try:
        output = json.loads(result.stdout)
    except ValueError as exc:
        logger.warning(
            "PDF extractor exited with code %s: %s",
            result.returncode,
            result.stderr.decode("utf-8", "replace")[-500:],
        )
        raise DocumentProcessingError("This PDF is damaged or too complex to read.") from exc

    if "error" in output:
        raise DocumentProcessingError(output["error"])
    return ExtractedDocument(
        [TextSection(text, page=number) for number, text in enumerate(output["pages"], start=1)],
        page_count=len(output["pages"]),
    )


# Register new formats here.
_EXTRACTORS: dict[DocumentFileType, Callable[[bytes, Settings], ExtractedDocument]] = {
    DocumentFileType.PDF: _extract_pdf,
    DocumentFileType.TXT: _extract_txt,
    DocumentFileType.MARKDOWN: _extract_markdown,
}


def extract_document(
    data: bytes, file_type: DocumentFileType, settings: Settings
) -> ExtractedDocument:
    """Extract text or raise DocumentProcessingError with a user-safe message."""
    return _EXTRACTORS[file_type](data, settings)
