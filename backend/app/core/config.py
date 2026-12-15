"""Application configuration powered by Pydantic Settings."""

from functools import lru_cache
from typing import Literal

from pydantic import field_validator, model_validator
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
    app_version: str = "0.3.0"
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
