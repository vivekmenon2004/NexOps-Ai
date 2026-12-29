"""Text cleaning and splitting into overlapping, ordered chunks."""

from bisect import bisect_right
from dataclasses import dataclass
import re
import unicodedata

from app.models.knowledge import DocumentFileType
from app.services.knowledge.extraction import ExtractedDocument, TextSection

# Gemini has no offline tokenizer. Google documents a token as about four characters.
CHARACTERS_PER_TOKEN = 4

_INVISIBLE_RE = re.compile("[\u00ad\u200b\u200c\u200d\u2060\ufeff]")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0e-\x1f\x7f]")
_LIGATURE_RE = re.compile("[\ufb00-\ufb06]")
_TRAILING_SPACE_RE = re.compile(r"[ \t]+$", re.MULTILINE)
_BLANK_LINES_RE = re.compile(r"\n{3,}")
_INNER_SPACES_RE = re.compile(r"(?<=\S)[ \t]{2,}(?=\S)")
_PAGE_NUMBER_RE = re.compile(r"\s*(?:page\s+)?\d{1,4}(?:\s*(?:/|of)\s*\d{1,4})?\s*", re.IGNORECASE)


@dataclass(frozen=True)
class Chunk:
    """Passage of a document with its position and source location."""

    index: int
    content: str
    page_start: int | None
    page_end: int | None
    section: str | None


def clean_text(text: str, file_type: DocumentFileType) -> str:
    """Normalize text while keeping indentation, code, paths, and configuration intact."""
    text = text.replace("\r\n", "\n").replace("\r", "\n").replace("\f", "\n").replace("\v", "\n")
    text = _CONTROL_RE.sub("", _INVISIBLE_RE.sub("", text)).replace("\u00a0", " ")
    text = unicodedata.normalize("NFC", text)
    if file_type == DocumentFileType.PDF:
        text = _LIGATURE_RE.sub(lambda match: unicodedata.normalize("NFKC", match[0]), text)
        text = _INNER_SPACES_RE.sub(" ", text)
        lines = text.strip("\n").split("\n")
        if len(lines) > 1 and _PAGE_NUMBER_RE.fullmatch(lines[-1]):
            lines.pop()
        if len(lines) > 1 and _PAGE_NUMBER_RE.fullmatch(lines[0]):
            lines.pop(0)
        text = "\n".join(lines)
    text = _BLANK_LINES_RE.sub("\n\n", _TRAILING_SPACE_RE.sub("", text))
    return text.strip("\n") if text.strip() else ""


def clean_document(
    document: ExtractedDocument, file_type: DocumentFileType
) -> list[TextSection]:
    """Clean every section and drop the ones without text."""
    sections = [
        TextSection(clean_text(section.text, file_type), section.page, section.heading)
        for section in document.sections
    ]
    return [section for section in sections if section.text]


def _find_break(text: str, start: int, limit: int, section_starts: list[int]) -> int:
    """Choose the best split point in the second half of the window."""
    earliest = start + (limit - start) // 2
    position = bisect_right(section_starts, limit) - 1
    if position >= 0 and section_starts[position] > earliest:
        return section_starts[position]
    for separator in ("\n\n", "\n", ". ", " "):
        found = text.rfind(separator, earliest, limit)
        if found != -1:
            return found + len(separator)
    return limit


def _overlap_start(text: str, end: int, overlap: int) -> int:
    """Start the overlap at a line or word boundary, never more than `overlap` back."""
    start = end - overlap
    for separator in ("\n", " "):
        found = text.find(separator, start, end - overlap // 2)
        if found != -1:
            return found + 1
    return start


def chunk_sections(
    sections: list[TextSection], *, chunk_size: int, overlap: int
) -> list[Chunk]:
    """Split sections into chunks of at most `chunk_size` characters.

    Consecutive chunks share up to `overlap` characters, except where a chunk ends at a
    heading. Short sections are combined, and a chunk is labelled with its first heading.
    """
    if chunk_size < 1 or not 0 <= overlap <= chunk_size // 4:
        raise ValueError("overlap must be between 0 and a quarter of chunk_size.")

    parts: list[str] = []
    starts: list[int] = []
    length = 0
    for section in sections:
        starts.append(length)
        parts.append(section.text + "\n\n")
        length += len(parts[-1])
    text = "".join(parts).rstrip()
    heading_starts = [
        offset for offset, section in zip(starts, sections, strict=True) if section.heading
    ]

    chunks: list[Chunk] = []
    start = 0
    while start < len(text):
        limit = start + chunk_size
        end = len(text) if limit >= len(text) else _find_break(text, start, limit, heading_starts)
        content = text[start:end].strip("\n").rstrip()
        if content.strip():
            first = sections[bisect_right(starts, start) - 1]
            last = sections[bisect_right(starts, start + len(text[start:end].rstrip()) - 1) - 1]
            chunks.append(Chunk(len(chunks), content, first.page, last.page, first.heading))
        if end == len(text):
            break
        start = end if end in heading_starts or not overlap else _overlap_start(text, end, overlap)
    return chunks
