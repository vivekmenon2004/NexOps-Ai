"""Text generation interface and its Google Gemini implementation."""

from collections.abc import Callable
from dataclasses import dataclass
import logging
import random
import time
from typing import Any, Protocol

from google import genai
from google.genai import types
import httpx

from app.core.config import Settings

logger = logging.getLogger("nexops.assistant")

_RETRYABLE_STATUS_CODES = frozenset({429, 500, 502, 503, 504})


class GenerationError(Exception):
    """Raised when no usable text was generated; the message is safe to show."""

    def __init__(self, message: str, *, category: str) -> None:
        super().__init__(message)
        self.category = category


@dataclass(frozen=True)
class GeneratedText:
    """Model output and the model that produced it."""

    text: str
    model: str


class TextGenerator(Protocol):
    """Generates JSON text that follows a schema."""

    def generate_json(
        self, *, system_instruction: str, prompt: str, schema: dict[str, Any]
    ) -> GeneratedText:
        """Return the generated JSON or raise GenerationError."""


class GeminiGenerator:
    """Calls the Gemini Interactions API without tools and without stored interactions."""

    def __init__(
        self,
        settings: Settings,
        *,
        api_key: str,
        http_client: httpx.Client | None = None,
        sleep: Callable[[float], object] = time.sleep,
    ) -> None:
        self._sleep = sleep
        # One attempt per entry: the main model with its retries, then the fallback once.
        self._models = [settings.gemini_generation_model] * (
            1 + settings.gemini_generation_max_retries
        )
        self._has_fallback = settings.gemini_fallback_model is not None
        if settings.gemini_fallback_model is not None:
            self._models.append(settings.gemini_fallback_model)
        self._config: dict[str, Any] = {
            "max_output_tokens": settings.gemini_max_output_tokens,
            "thinking_level": settings.gemini_thinking_level,
        }
        if settings.gemini_temperature is not None:
            self._config["temperature"] = settings.gemini_temperature
        self._client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(
                timeout=int(settings.gemini_generation_timeout_seconds * 1000),
                retry_options=types.HttpRetryOptions(attempts=1),  # Retries are handled here.
                httpx_client=http_client,
            ),
        )

    def generate_json(
        self, *, system_instruction: str, prompt: str, schema: dict[str, Any]
    ) -> GeneratedText:
        attempt = 0
        while True:
            model = self._models[attempt]
            started = time.monotonic()
            try:
                interaction = self._client.interactions.create(
                    model=model,
                    store=False,
                    system_instruction=system_instruction,
                    input=prompt,
                    response_format={
                        "type": "text",
                        "mime_type": "application/json",
                        "schema": schema,
                    },
                    generation_config=self._config,
                )
            # The SDK does not export the exception classes of this API.
            except Exception as exc:
                error, retryable = _classify(exc)
                logger.warning(
                    "Gemini generation failed",
                    extra={
                        "fields": {
                            "model": model,
                            "attempt": attempt + 1,
                            "error_category": error.category,
                            "error_type": type(exc).__name__,
                            "gemini_ms": _elapsed_ms(started),
                        }
                    },
                )
                if not retryable or attempt + 1 == len(self._models):
                    raise error from exc
                if error.category == "timeout" and self._has_fallback:
                    # Waiting for the same slow model again would take too long.
                    attempt = len(self._models) - 1
                    continue
                attempt += 1
                if self._models[attempt] == model:
                    self._sleep(2 ** (attempt - 1) + random.uniform(0, 1))
                continue

            text = interaction.output_text
            logger.info(
                "Gemini generation finished",
                extra={
                    "fields": {
                        "model": model,
                        "attempt": attempt + 1,
                        "status": str(interaction.status),
                        "gemini_ms": _elapsed_ms(started),
                    }
                },
            )
            if interaction.status != "completed" or not text:
                raise GenerationError(
                    "The AI service did not finish its answer. Try a more specific question.",
                    category="incomplete",
                )
            return GeneratedText(text, model)


def _elapsed_ms(started: float) -> int:
    return round((time.monotonic() - started) * 1000)


def _classify(exc: Exception) -> tuple[GenerationError, bool]:
    """Translate an SDK error into a safe message and whether a retry may help."""
    status = getattr(exc, "status_code", None)
    if status is None or status < 400:  # No response, or one that could not be parsed.
        names = {cls.__name__ for cls in type(exc).__mro__}
        if "APITimeoutError" in names:
            message = "The AI service took too long to respond. Try again."
            return GenerationError(message, category="timeout"), True
        if "APIConnectionError" in names:
            message = "The AI service could not be reached. Try again later."
            return GenerationError(message, category="connection"), True
        message = "The AI service returned an unexpected response. Try again."
        return GenerationError(message, category="unexpected"), False
    if status == 429:
        message = "The AI service's rate limit or quota was reached. Try again later."
        return GenerationError(message, category="rate_limit"), True
    if status in _RETRYABLE_STATUS_CODES:
        message = "The AI service is temporarily unavailable. Try again later."
        return GenerationError(message, category="unavailable"), True
    if status in (401, 403) or "API_KEY_INVALID" in str(getattr(exc, "body", "")):
        message = "The AI service rejected the configured API key."
        return GenerationError(message, category="credentials"), False
    if status == 402:
        message = "The AI service's credit balance is used up."
        return GenerationError(message, category="billing"), False
    if status == 404:
        message = "The configured AI model is not available."
        return GenerationError(message, category="model"), False
    message = "The AI service could not answer this question."
    return GenerationError(message, category="rejected"), False


def create_text_generator(settings: Settings) -> TextGenerator | None:
    """Return the configured generator, or None without an API key."""
    if settings.gemini_api_key is None:
        return None
    return GeminiGenerator(settings, api_key=settings.gemini_api_key.get_secret_value())
