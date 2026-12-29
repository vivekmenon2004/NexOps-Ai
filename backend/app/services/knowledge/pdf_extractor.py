"""Child process that reads a PDF from stdin and writes page texts to stdout as JSON.

Usage: python -m app.services.knowledge.pdf_extractor MAX_PAGES MAX_CHARACTERS CPU_SECONDS
"""

import io
import json
import logging
import sys
from typing import Any

MEMORY_LIMIT_BYTES = 1024 * 1024 * 1024


def _limit_resources(cpu_seconds: int) -> None:
    try:
        import resource
    except ImportError:  # Not available on Windows; the parent still enforces the timeout.
        return
    resource.setrlimit(resource.RLIMIT_AS, (MEMORY_LIMIT_BYTES, MEMORY_LIMIT_BYTES))
    resource.setrlimit(resource.RLIMIT_CPU, (cpu_seconds, cpu_seconds))


def _extract(data: bytes, max_pages: int, max_characters: int) -> dict[str, Any]:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    if reader.is_encrypted:
        return {"error": "This PDF is password-protected. Upload an unprotected copy."}
    if len(reader.pages) > max_pages:
        return {"error": f"This PDF has more than {max_pages} pages. Split it into smaller files."}

    pages: list[str] = []
    characters = 0
    for page in reader.pages:
        text = page.extract_text() or ""
        # Lone surrogates from broken fonts cannot be stored as UTF-8.
        pages.append(text.encode("utf-8", "replace").decode("utf-8"))
        characters += len(text)
        if characters > max_characters:
            return {"error": "This PDF contains too much text. Split it into smaller files."}
    if not any(page.strip() for page in pages):
        return {
            "error": "No text was found in this PDF. Scanned documents are not supported; "
            "upload a version with selectable text."
        }
    return {"pages": pages}


def main() -> None:
    """Extract with resource limits, reporting any parser failure as a damaged file."""
    logging.disable(logging.CRITICAL)
    max_pages, max_characters, cpu_seconds = (int(value) for value in sys.argv[1:4])
    _limit_resources(cpu_seconds)
    try:
        output = _extract(sys.stdin.buffer.read(), max_pages, max_characters)
    except Exception as exc:  # pypdf raises many error types for malformed input.
        print(type(exc).__name__, file=sys.stderr)
        output = {"error": "This PDF is damaged or too complex to read."}
    sys.stdout.write(json.dumps(output))


if __name__ == "__main__":
    main()
