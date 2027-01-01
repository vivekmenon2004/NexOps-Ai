"""Embedding provider interface and its Google Gemini implementation."""

from collections.abc import Callable
import logging
import math
import random
import time
from typing import Any, Protocol

import httpx

from app.core.config import Settings
from app.models.knowledge import EMBEDDING_DIMENSION
from app.services.knowledge.errors import DocumentProcessingError

logger = logging.getLogger("nexops.knowledge")

GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
_RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})


class EmbeddingError(DocumentProcessingError):
    """Raised when embeddings cannot be generated; the message is safe to show."""


class EmbeddingProvider(Protocol):
    """Generates comparable query and document vectors with one model."""

    @property
    def model(self) -> str:
        """Identifier stored with every vector."""

    @property
    def dimension(self) -> int:
        """Length of every vector."""

    def generate_embedding(self, text: str) -> list[float]:
        """Embed a search query."""

    def generate_query_embeddings(self, texts: list[str]) -> list[list[float]]:
        """Embed several search queries, in order."""

    def generate_embeddings(self, texts: list[str], *, title: str) -> list[list[float]]:
        """Embed passages of the document called `title`, in order."""


class GeminiEmbeddingProvider:
    """Calls the Gemini API's batchEmbedContents method."""

    def __init__(
        self,
        *,
        api_key: str,
        model: str,
        timeout_seconds: float,
        max_retries: int,
        max_retry_delay_seconds: float = 60,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], object] = time.sleep,
    ) -> None:
        self._model = model
        self._max_retries = max_retries
        self._max_retry_delay = max_retry_delay_seconds
        self._sleep = sleep
        self._transport = transport
        self._timeout = timeout_seconds
        self._headers = {"x-goog-api-key": api_key}

    @property
    def model(self) -> str:
        return self._model

    @property
    def dimension(self) -> int:
        return EMBEDDING_DIMENSION

    # gemini-embedding-2 takes the retrieval task as part of the text, not as a parameter:
    # https://ai.google.dev/gemini-api/docs/embeddings#task-types-embeddings-2
    def generate_embedding(self, text: str) -> list[float]:
        return self.generate_query_embeddings([text])[0]

    def generate_query_embeddings(self, texts: list[str]) -> list[list[float]]:
        return self._embed([f"task: search result | query: {text}" for text in texts])

    def generate_embeddings(self, texts: list[str], *, title: str) -> list[list[float]]:
        if not texts:
            return []
        return self._embed([f"title: {title} | text: {text}" for text in texts])

    def _embed(self, inputs: list[str]) -> list[list[float]]:
        name = f"models/{self._model}"
        response = self._post(
            f"{GEMINI_BASE_URL}/{name}:batchEmbedContents",
            {
                "requests": [
                    {
                        "model": name,
                        "content": {"parts": [{"text": text}]},
                        "embedContentConfig": {"outputDimensionality": EMBEDDING_DIMENSION},
                    }
                    for text in inputs
                ]
            },
        )
        return _parse_embeddings(response, expected=len(inputs))

    def _post(self, url: str, payload: dict[str, Any]) -> httpx.Response:
        attempt = 0
        while True:
            response: httpx.Response | None = None
            try:
                with httpx.Client(transport=self._transport, timeout=self._timeout) as client:
                    response = client.post(url, json=payload, headers=self._headers)
                if response.is_success:
                    return response
                reason = f"status {response.status_code}"
            except httpx.TransportError as exc:
                reason = type(exc).__name__

            retryable = response is None or response.status_code in _RETRYABLE_STATUS_CODES
            logger.warning(
                "Gemini embedding request failed (%s, attempt %d of %d)",
                reason,
                attempt + 1,
                self._max_retries + 1 if retryable else attempt + 1,
            )
            if not retryable or attempt >= self._max_retries:
                raise EmbeddingError(_describe_failure(response))
            self._sleep(min(_retry_delay(response, attempt), self._max_retry_delay))
            attempt += 1


def _retry_delay(response: httpx.Response | None, attempt: int) -> float:
    """Follow the server's requested delay, or back off exponentially with jitter."""
    delay = float(2 ** (attempt + 1))
    if response is not None:
        try:
            details = response.json()["error"].get("details", [])
            requested = [item["retryDelay"] for item in details if "retryDelay" in item]
            delay = max(delay, float(requested[0].removesuffix("s")))
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            pass
    return delay + random.uniform(0, 1)


def _describe_failure(response: httpx.Response | None) -> str:
    if response is None:
        return "The embedding service could not be reached. Try again later."
    if response.status_code == 429:
        return "The embedding service's rate limit or quota was reached. Try again later."
    if response.status_code in (401, 403) or "API_KEY_INVALID" in response.text:
        return "The embedding service rejected the configured API key."
    if response.status_code == 404:
        return "The configured embedding model is not available."
    if response.status_code >= 500:
        return "The embedding service is temporarily unavailable. Try again later."
    return "The embedding service rejected the request."


def _parse_embeddings(response: httpx.Response, *, expected: int) -> list[list[float]]:
    """Validate count, length, and values so that no unusable vector is stored."""
    try:
        vectors = [
            [float(value) for value in item["values"]] for item in response.json()["embeddings"]
        ]
    except (ValueError, KeyError, TypeError) as exc:
        raise EmbeddingError("The embedding service returned an invalid response.") from exc
    if len(vectors) != expected or any(
        len(vector) != EMBEDDING_DIMENSION
        or not all(math.isfinite(value) for value in vector)
        or not any(vector)
        for vector in vectors
    ):
        raise EmbeddingError("The embedding service returned an invalid response.")
    return vectors


def create_embedding_provider(
    settings: Settings,
    *,
    interactive: bool = False,
    sleep: Callable[[float], object] = time.sleep,
) -> EmbeddingProvider | None:
    """Return the configured provider, or None without an API key.

    Interactive callers wait for the result, so they get a short timeout and one retry.
    """
    if settings.gemini_api_key is None:
        return None
    api_key = settings.gemini_api_key.get_secret_value()
    if interactive:
        return GeminiEmbeddingProvider(
            api_key=api_key,
            model=settings.gemini_embedding_model,
            timeout_seconds=min(settings.gemini_timeout_seconds, 10),
            max_retries=min(settings.gemini_max_retries, 1),
            max_retry_delay_seconds=2,
            sleep=sleep,
        )
    return GeminiEmbeddingProvider(
        api_key=api_key,
        model=settings.gemini_embedding_model,
        timeout_seconds=settings.gemini_timeout_seconds,
        max_retries=settings.gemini_max_retries,
        sleep=sleep,
    )
