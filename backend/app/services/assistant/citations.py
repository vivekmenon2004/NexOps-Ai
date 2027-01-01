"""Maps the source ids in generated text to the chunks that were actually supplied."""

from dataclasses import dataclass
import re

from app.services.knowledge.search import SearchMatch

# Accepts [S1], [S1, S2], and [S1; S2]. Code is matched first so that it stays unchanged.
_CODE_OR_CITATION_RE = re.compile(
    r"(?P<code>```.*?(?:```|\Z)|`[^`\n]*`)"
    r"|[ \t]*\[(?P<ids>S\d+(?:\s*[,;]\s*S\d+)*)\]",
    re.DOTALL,
)
_ANY_CITATION_RE = re.compile(r"[ \t]*\[S\d+(?:\s*[,;]\s*S\d+)*\]")
_WORD_RE = re.compile(r"\w{4,}")
_EXCERPT_CHARACTERS = 400


@dataclass(frozen=True)
class Citation:
    """Numbered reference from an answer to a supplied chunk."""

    number: int
    match: SearchMatch
    excerpt: str


@dataclass(frozen=True)
class CitedText:
    """Text whose remaining markers all refer to an entry of `citations`."""

    text: str
    citations: list[Citation]
    invalid_ids: int


def remove_citations(text: str) -> str:
    """Drop all citation markers."""
    return _ANY_CITATION_RE.sub("", text)


def _best_excerpt(content: str, answer: str) -> str:
    """Return the verbatim part of a chunk that shares the most words with the answer."""
    if len(content) <= _EXCERPT_CHARACTERS:
        return content.strip()
    wanted = set(_WORD_RE.findall(answer.lower()))
    starts = [0] + [match.end() for match in re.finditer(r"\n+|(?<=[.!?])\s+", content)]
    # Skip positions such as a closing code fence or a table border.
    starts = [start for start in starts if re.match(r"[\w#*(-]", content[start:])] or [0]

    def score(start: int) -> int:
        window = content[start : start + _EXCERPT_CHARACTERS].lower()
        return len(wanted.intersection(_WORD_RE.findall(window)))

    start = max(starts, key=score)
    excerpt = content[start : start + _EXCERPT_CHARACTERS]
    if start + _EXCERPT_CHARACTERS < len(content):
        excerpt = excerpt.rsplit(maxsplit=1)[0] + "…"
    return ("…" if start else "") + excerpt.strip()


def resolve_citations(text: str, matches: list[SearchMatch]) -> CitedText:
    """Remove unknown ids and number the valid ones by first appearance."""
    numbers: dict[int, int] = {}
    invalid = 0

    def replace(found: re.Match[str]) -> str:
        nonlocal invalid
        if found["code"] is not None:
            return found["code"]
        markers: list[str] = []
        for raw in re.findall(r"\d+", found["ids"]):
            source = int(raw)
            if not 1 <= source <= len(matches):
                invalid += 1
                continue
            marker = f"[S{numbers.setdefault(source, len(numbers) + 1)}]"
            if marker not in markers:
                markers.append(marker)
        return " " + "".join(markers) if markers else ""

    clean = _CODE_OR_CITATION_RE.sub(replace, text).strip()
    plain = remove_citations(clean)
    citations = [
        Citation(number, matches[source - 1], _best_excerpt(matches[source - 1].content, plain))
        for source, number in numbers.items()
    ]
    return CitedText(clean, citations, invalid)
