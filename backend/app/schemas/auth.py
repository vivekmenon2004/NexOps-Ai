"""Pydantic schemas for authentication endpoints."""

from datetime import datetime
import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.user import UserResponse

PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128
_UPPERCASE_RE = re.compile(r"[A-Z]")
_LOWERCASE_RE = re.compile(r"[a-z]")
_DIGIT_RE = re.compile(r"\d")
_SPECIAL_RE = re.compile(r"[^A-Za-z0-9\s]")


def validate_password_complexity(password: str) -> str:
    """Validate password length and character diversity requirements."""
    if len(password) < PASSWORD_MIN_LENGTH:
        raise ValueError(f"Password must be at least {PASSWORD_MIN_LENGTH} characters long.")
    if len(password) > PASSWORD_MAX_LENGTH:
        raise ValueError(f"Password must not exceed {PASSWORD_MAX_LENGTH} characters.")
    if any(ch.isspace() for ch in password):
        raise ValueError("Password must not contain whitespace characters.")
    if not _UPPERCASE_RE.search(password):
        raise ValueError("Password must include at least one uppercase letter.")
    if not _LOWERCASE_RE.search(password):
        raise ValueError("Password must include at least one lowercase letter.")
    if not _DIGIT_RE.search(password):
        raise ValueError("Password must include at least one numeric digit.")
    if not _SPECIAL_RE.search(password):
        raise ValueError("Password must include at least one special character.")
    return password


class RegisterRequest(BaseModel):
    """Request payload for public self-registration (always assigns Viewer role)."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Full name of the user.",
    )
    email: EmailStr = Field(
        ...,
        max_length=255,
        description="Unique email address for authentication.",
    )
    password: str = Field(
        ...,
        min_length=PASSWORD_MIN_LENGTH,
        max_length=PASSWORD_MAX_LENGTH,
        description=(
            "Strong password (8-128 chars, uppercase, lowercase, digit, special char, no spaces)."
        ),
    )

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        """Trim whitespace and reject blank names."""
        cleaned = " ".join(value.strip().split())
        if len(cleaned) < 2:
            raise ValueError("Full name must contain at least 2 non-whitespace characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address to lowercase."""
        return str(value).strip().lower()

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        """Enforce strong password rules."""
        return validate_password_complexity(value)


class LoginRequest(BaseModel):
    """Request payload for email/password authentication."""

    model_config = ConfigDict(extra="forbid")

    email: EmailStr = Field(..., description="Registered email address.")
    password: str = Field(..., min_length=1, max_length=PASSWORD_MAX_LENGTH, description="Account password.")
    remember_me: bool = Field(
        default=False,
        description="When true, issues a longer-lived access token using JWT_REMEMBER_ME_EXPIRE_MINUTES.",
    )

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address to lowercase."""
        return str(value).strip().lower()


class TokenResponse(BaseModel):
    """Authentication response containing a signed JWT access token and user profile."""

    access_token: str = Field(..., description="Signed JWT access token.")
    token_type: Literal["bearer"] = Field(
        default="bearer",
        description="Token authentication scheme (Bearer).",
    )
    expires_in: int = Field(..., gt=0, description="Token lifetime in seconds.")
    expires_at: datetime = Field(..., description="Token expiration timestamp (UTC).")
    user: UserResponse = Field(..., description="Authenticated user profile.")
