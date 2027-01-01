"""Application configuration powered by Pydantic Settings."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Validated runtime settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "NexOps AI"
    app_version: str = "0.6.0"
    environment: Literal["development", "staging", "production", "test"] = "development"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"

    api_v1_prefix: str = "/api/v1"
    database_url: str
    cors_origins: str = "http://localhost:3000"

    jwt_secret_key: str
    jwt_algorithm: Literal["HS256", "HS384", "HS512"] = "HS256"
    jwt_access_token_expire_minutes: int = 60
    jwt_remember_me_expire_minutes: int = 10080

    argon2_time_cost: int = 3
    argon2_memory_cost: int = 65536
    argon2_parallelism: int = 4

    incident_log_storage_dir: str = "/var/lib/nexops/logs"
    incident_log_max_bytes: int = 5 * 1024 * 1024

    knowledge_storage_dir: str = "/var/lib/nexops/knowledge"
    knowledge_max_file_bytes: int = Field(default=20 * 1024 * 1024, ge=1, le=50 * 1024 * 1024)
    knowledge_max_pdf_pages: int = Field(default=500, ge=1, le=5000)
    knowledge_max_characters: int = Field(default=2_000_000, ge=1000, le=10_000_000)
    knowledge_extraction_timeout_seconds: int = Field(default=120, ge=5, le=300)
    knowledge_chunk_size_tokens: int = Field(default=800, ge=100, le=2000)
    knowledge_chunk_overlap_tokens: int = Field(default=150, ge=0)
    knowledge_worker_enabled: bool = True

    gemini_api_key: SecretStr | None = None
    gemini_embedding_model: str = "gemini-embedding-2"
    gemini_embedding_batch_size: int = Field(default=32, ge=1, le=100)
    gemini_timeout_seconds: float = Field(default=30, gt=0, le=60)
    gemini_max_retries: int = Field(default=4, ge=0, le=6)

    gemini_generation_model: str = Field(default="gemini-3.5-flash-lite", min_length=1)
    gemini_fallback_model: str | None = "gemini-helium"
    gemini_thinking_level: Literal["minimal", "low", "medium", "high"] = "low"
    gemini_temperature: float | None = Field(default=None, ge=0, le=2)
    gemini_max_output_tokens: int = Field(default=8192, ge=256, le=65536)
    gemini_generation_timeout_seconds: float = Field(default=25, ge=1, le=120)
    gemini_generation_max_retries: int = Field(default=2, ge=0, le=4)

    rag_result_limit: int = Field(default=8, ge=1, le=20)
    rag_min_similarity: float = Field(default=0.62, ge=0, le=1)
    rag_max_context_characters: int = Field(default=30_000, ge=1000, le=200_000)
    rag_history_messages: int = Field(default=6, ge=0, le=20)

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        """Ensure a PostgreSQL connection URL is configured."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("DATABASE_URL must not be empty.")
        if not cleaned.startswith(("postgresql://", "postgresql+psycopg://")):
            raise ValueError(
                "DATABASE_URL must use a PostgreSQL driver (postgresql:// or postgresql+psycopg://)."
            )
        return cleaned

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_jwt_secret_key(cls, value: str) -> str:
        """Ensure JWT_SECRET_KEY is strong and non-empty."""
        cleaned = value.strip()
        if len(cleaned) < 32:
            raise ValueError("JWT_SECRET_KEY must be at least 32 characters long.")
        return cleaned

    @field_validator("jwt_access_token_expire_minutes", "jwt_remember_me_expire_minutes")
    @classmethod
    def validate_positive_expiry(cls, value: int) -> int:
        """Ensure token expiration minutes are strictly positive."""
        if value < 1:
            raise ValueError("Token expiration minutes must be at least 1.")
        return value

    @field_validator("argon2_time_cost", "argon2_parallelism")
    @classmethod
    def validate_positive_argon2_param(cls, value: int) -> int:
        """Ensure Argon2 time_cost and parallelism are at least 1."""
        if value < 1:
            raise ValueError("Argon2 time_cost and parallelism must be at least 1.")
        return value

    @field_validator("argon2_memory_cost")
    @classmethod
    def validate_argon2_memory_cost(cls, value: int) -> int:
        """Ensure Argon2 memory_cost is at least 8192 KiB."""
        if value < 8192:
            raise ValueError("ARGON2_MEMORY_COST must be at least 8192 KiB.")
        return value

    @field_validator("incident_log_storage_dir")
    @classmethod
    def validate_incident_log_storage_dir(cls, value: str) -> str:
        """Ensure a non-empty log upload storage directory is configured."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("INCIDENT_LOG_STORAGE_DIR must not be empty.")
        return cleaned

    @field_validator("incident_log_max_bytes")
    @classmethod
    def validate_incident_log_max_bytes(cls, value: int) -> int:
        """Ensure max incident log size is positive and capped at 5 MB."""
        if value < 1 or value > 5 * 1024 * 1024:
            raise ValueError("INCIDENT_LOG_MAX_BYTES must be between 1 and 5242880 bytes.")
        return value

    @field_validator("knowledge_storage_dir")
    @classmethod
    def validate_knowledge_storage_dir(cls, value: str) -> str:
        """Ensure a non-empty document storage directory is configured."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("KNOWLEDGE_STORAGE_DIR must not be empty.")
        return cleaned

    @field_validator("gemini_api_key")
    @classmethod
    def normalize_gemini_api_key(cls, value: SecretStr | None) -> SecretStr | None:
        """Treat a blank key as not configured."""
        if value is None or not value.get_secret_value().strip():
            return None
        return SecretStr(value.get_secret_value().strip())

    @field_validator("gemini_fallback_model", "gemini_temperature", mode="before")
    @classmethod
    def blank_means_unset(cls, value: object) -> object:
        """Let optional settings be switched off with an empty value."""
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("gemini_embedding_model")
    @classmethod
    def validate_gemini_embedding_model(cls, value: str) -> str:
        """Accept only the model family whose request format is implemented."""
        cleaned = value.strip()
        if not cleaned.startswith("gemini-embedding-2"):
            raise ValueError("GEMINI_EMBEDDING_MODEL must be a gemini-embedding-2 model.")
        return cleaned

    @model_validator(mode="after")
    def validate_chunk_overlap(self) -> "Settings":
        """Limit how much text consecutive chunks can duplicate."""
        if self.knowledge_chunk_overlap_tokens * 4 > self.knowledge_chunk_size_tokens:
            raise ValueError(
                "KNOWLEDGE_CHUNK_OVERLAP_TOKENS must be at most a quarter of the chunk size."
            )
        return self

    @field_validator("log_level", mode="before")
    @classmethod
    def normalize_log_level(cls, value: str) -> str:
        """Normalize log level strings to uppercase."""
        return value.strip().upper() if isinstance(value, str) else value

    @model_validator(mode="after")
    def validate_production_security(self) -> "Settings":
        """Enforce production security checks on CORS and JWT secrets."""
        origins = self.cors_origin_list
        if self.environment == "production":
            if "*" in origins:
                raise ValueError("Wildcard '*' CORS_ORIGINS is not permitted in production.")
            if self.jwt_secret_key.startswith("replace_with_"):
                raise ValueError("Placeholder JWT_SECRET_KEY is not permitted in production.")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a clean list."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()
