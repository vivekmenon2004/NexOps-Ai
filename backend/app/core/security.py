"""Password hashing (Argon2id) and JWT token utilities."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import uuid

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
import jwt
from jwt import InvalidTokenError

from app.core.config import Settings, get_settings


class TokenValidationError(Exception):
    """Raised when a JWT fails signature, expiry, or structural validation."""


@dataclass(frozen=True)
class AccessTokenPayload:
    """Validated claims extracted from a NexOps AI JWT access token."""

    subject: uuid.UUID
    jti: str
    role: str
    issued_at: datetime
    expires_at: datetime


@dataclass(frozen=True)
class IssuedToken:
    """Result of issuing a signed JWT access token."""

    token: str
    jti: str
    expires_at: datetime
    expires_in_seconds: int


@lru_cache(maxsize=1)
def _build_password_hasher(
    time_cost: int,
    memory_cost: int,
    parallelism: int,
) -> PasswordHasher:
    """Create a cached Argon2id PasswordHasher configured from settings."""
    return PasswordHasher(
        time_cost=time_cost,
        memory_cost=memory_cost,
        parallelism=parallelism,
    )


def get_password_hasher(settings: Settings | None = None) -> PasswordHasher:
    """Return the configured Argon2id PasswordHasher."""
    cfg = settings or get_settings()
    return _build_password_hasher(
        cfg.argon2_time_cost,
        cfg.argon2_memory_cost,
        cfg.argon2_parallelism,
    )


def hash_password(plain_password: str, settings: Settings | None = None) -> str:
    """Hash a plaintext password using Argon2id."""
    hasher = get_password_hasher(settings)
    return hasher.hash(plain_password)


def verify_password(
    plain_password: str,
    hashed_password: str,
    settings: Settings | None = None,
) -> bool:
    """Verify a plaintext password against a stored Argon2id hash."""
    hasher = get_password_hasher(settings)
    try:
        return hasher.verify(hashed_password, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_password_rehash(hashed_password: str, settings: Settings | None = None) -> bool:
    """Check whether a stored Argon2id hash should be upgraded to current parameters."""
    hasher = get_password_hasher(settings)
    try:
        return hasher.check_needs_rehash(hashed_password)
    except InvalidHashError:
        return False


@lru_cache(maxsize=1)
def get_dummy_password_hash() -> str:
    """Generate a per-process dummy Argon2id hash for constant-time login mitigation."""
    return hash_password("NexOps!DummyPassword#2026")


def create_access_token(
    *,
    user_id: uuid.UUID,
    role: str,
    remember_me: bool = False,
    settings: Settings | None = None,
) -> IssuedToken:
    """Create a signed JWT access token with unique jti and configurable expiry."""
    cfg = settings or get_settings()
    now = datetime.now(timezone.utc)
    expire_minutes = (
        cfg.jwt_remember_me_expire_minutes
        if remember_me
        else cfg.jwt_access_token_expire_minutes
    )
    expires_at = now + timedelta(minutes=expire_minutes)
    jti = str(uuid.uuid4())

    claims = {
        "sub": str(user_id),
        "jti": jti,
        "role": role,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    encoded = jwt.encode(
        claims,
        cfg.jwt_secret_key,
        algorithm=cfg.jwt_algorithm,
    )
    return IssuedToken(
        token=encoded,
        jti=jti,
        expires_at=expires_at,
        expires_in_seconds=expire_minutes * 60,
    )


def decode_access_token(
    token: str,
    settings: Settings | None = None,
) -> AccessTokenPayload:
    """Validate signature, expiry, and claims of a JWT access token."""
    cfg = settings or get_settings()
    try:
        payload = jwt.decode(
            token,
            cfg.jwt_secret_key,
            algorithms=[cfg.jwt_algorithm],
            options={"require": ["sub", "jti", "role", "type", "iat", "exp"]},
        )
    except InvalidTokenError as exc:
        raise TokenValidationError("Invalid or expired authentication token.") from exc

    if payload.get("type") != "access":
        raise TokenValidationError("Invalid token type.")

    try:
        subject = uuid.UUID(str(payload["sub"]))
        jti = str(payload["jti"])
        role = str(payload["role"])
        issued_at = datetime.fromtimestamp(int(payload["iat"]), tz=timezone.utc)
        expires_at = datetime.fromtimestamp(int(payload["exp"]), tz=timezone.utc)
    except (ValueError, TypeError, KeyError) as exc:
        raise TokenValidationError("Malformed authentication token claims.") from exc

    if not jti or not role:
        raise TokenValidationError("Malformed authentication token claims.")

    return AccessTokenPayload(
        subject=subject,
        jti=jti,
        role=role,
        issued_at=issued_at,
        expires_at=expires_at,
    )
