"""Coordinates retrieval, generation, and citation checks for one question."""

from dataclasses import dataclass
import json
import logging
import uuid

from sqlalchemy.orm import Session

from app.core.config import Settings
from app.models.conversation import AnswerOutcome
from app.models.user import User
from app.services.assistant.citations import Citation, remove_citations, resolve_citations
from app.services.assistant.context import (
    ANSWER_SCHEMA,
    SYSTEM_INSTRUCTION,
    HistoryEntry,
    build_context,
)
from app.services.assistant.generation import GenerationError, TextGenerator
from app.services.exceptions import ServiceUnavailableError
from app.services.knowledge.embeddings import EmbeddingProvider
from app.services.knowledge.search import SearchMatch, search_knowledge

logger = logging.getLogger("nexops.assistant")

NO_ANSWER_TEXT = (
    "I couldn't find enough information in the documents you can access to answer this. "
    "Try rephrasing the question, choosing a different scope, or adding documentation."
)


@dataclass(frozen=True)
class Answer:
    """Validated answer; `matches` holds every chunk the model received."""

    outcome: AnswerOutcome
    text: str
    general_guidance: str | None
    model: str | None
    citations: list[Citation]
    matches: list[SearchMatch]


def _parse_answer(raw: str) -> tuple[bool, str, str | None]:
    """Read the generated JSON strictly."""
    try:
        data = json.loads(raw)
        sufficient, text = data["sources_sufficient"], data["answer"]
        guidance = data.get("general_guidance")
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        raise GenerationError(
            "The AI service returned an unexpected response. Try again.", category="malformed"
        ) from exc
    if (
        not isinstance(sufficient, bool)
        or not isinstance(text, str)
        or not (guidance is None or isinstance(guidance, str))
    ):
        raise GenerationError(
            "The AI service returned an unexpected response. Try again.", category="malformed"
        )
    return sufficient, text, guidance


def answer_question(
    db: Session,
    *,
    current_user: User,
    question: str,
    application_id: uuid.UUID | None,
    history: list[HistoryEntry],
    embedding_provider: EmbeddingProvider | None,
    generator: TextGenerator | None,
    settings: Settings,
) -> Answer:
    """Answer from documents the user may read right now, or say that it is not possible."""
    if embedding_provider is None or generator is None:
        raise ServiceUnavailableError(
            "The AI assistant is not configured. Ask an Administrator to set GEMINI_API_KEY."
        )

    # A follow-up such as "how do I fix it?" only makes sense with the previous question.
    queries = [question]
    previous = [entry.text for entry in history if entry.role == "user"]
    if previous:
        queries.append(f"{previous[-1]}\n{question}")
    matches = search_knowledge(
        db,
        current_user=current_user,
        provider=embedding_provider,
        queries=queries,
        limit=settings.rag_result_limit,
        application_id=application_id,
        min_similarity=settings.rag_min_similarity,
    )
    if not matches:
        return Answer(AnswerOutcome.NO_ANSWER, NO_ANSWER_TEXT, None, None, [], [])

    context = build_context(
        question=question,
        matches=matches,
        history=history,
        max_characters=settings.rag_max_context_characters,
    )
    # Return the connection to the pool while waiting for the model.
    db.commit()
    try:
        generated = generator.generate_json(
            system_instruction=SYSTEM_INSTRUCTION, prompt=context.prompt, schema=ANSWER_SCHEMA
        )
        sufficient, text, guidance = _parse_answer(generated.text)
    except GenerationError as exc:
        logger.warning(
            "Answer generation failed", extra={"fields": {"error_category": exc.category}}
        )
        raise ServiceUnavailableError(str(exc)) from exc

    cited = resolve_citations(text, context.matches)
    if cited.invalid_ids:
        logger.warning(
            "Removed citations to unknown sources",
            extra={"fields": {"error_category": "invalid_citation", "count": cited.invalid_ids}},
        )
    guidance = remove_citations(guidance or "").strip() or None
    if not cited.citations:
        # Without a single valid citation the text cannot be presented as documented fact.
        return Answer(
            AnswerOutcome.NO_ANSWER,
            NO_ANSWER_TEXT,
            guidance,
            generated.model,
            [],
            context.matches,
        )
    return Answer(
        AnswerOutcome.ANSWERED if sufficient else AnswerOutcome.PARTIAL,
        cited.text,
        None if sufficient else guidance,
        generated.model,
        cited.citations,
        context.matches,
    )
