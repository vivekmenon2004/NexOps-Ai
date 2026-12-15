"""Authentication business logic and token revocation services."""

from datetime import datetime, timezone
import logging
import uuid

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import (
    IssuedToken,
    create_access_token,
    get_dummy_password_hash,
    hash_password,
    needs_password_rehash,
    verify_password,
)
from app.models.user import RevokedToken, User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest

logger = logging.getLogger("nexops.auth")


class EmailAlreadyRegisteredError(Exception):
    """Raised when attempting to register with an email that already exists."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials fail verification."""


class InactiveAccountError(Exception):
    """Raised when an inactive user attempts to authenticate."""


def register_user(db: Session, payload: RegisterRequest, settings: Settings) -> User:
    """Register a new user with the default Viewer role."""
    existing_user = db.scalar(select(User.id).where(User.email == payload.email))
    if existing_user is not None:
        raise EmailAlreadyRegisteredError("An account with this email already exists.")

    user = User(
        full_name=payload.full_name,
        email=payload.email,
        hashed_password=hash_password(payload.password, settings),
        role=UserRole.VIEWER,
        is_active=True,
        is_verified=False,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EmailAlreadyRegisteredError("An account with this email already exists.") from exc

    db.refresh(user)
    logger.info("Registered new user id=%s role=%s", user.id, user.role.value)
    return user


def authenticate_user(
    db: Session,
    payload: LoginRequest,
    settings: Settings,
) -> tuple[User, IssuedToken]:
    """Authenticate a user by email and password and issue a signed JWT."""
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None:
        # Perform a dummy Argon2 verification to mitigate email enumeration via timing.
        verify_password(payload.password, get_dummy_password_hash(), settings)
        raise InvalidCredentialsError("Invalid email or password.")

    if not verify_password(payload.password, user.hashed_password, settings):
        raise InvalidCredentialsError("Invalid email or password.")

    if not user.is_active:
        raise InactiveAccountError("User account is inactive.")

    if needs_password_rehash(user.hashed_password, settings):
        user.hashed_password = hash_password(payload.password, settings)
        db.commit()
        db.refresh(user)

    issued_token = create_access_token(
        user_id=user.id,
        role=user.role.value,
        remember_me=payload.remember_me,
        settings=settings,
    )
    logger.info("Authenticated user id=%s role=%s", user.id, user.role.value)
    return user, issued_token


def revoke_token(
    db: Session,
    *,
    jti: str,
    user_id: uuid.UUID,
    expires_at: datetime,
) -> None:
    """Persist a JWT ID (jti) in the server-side revocation table."""
    now = datetime.now(timezone.utc)
    # Opportunistically clean up already-expired revocation rows.
    db.execute(delete(RevokedToken).where(RevokedToken.expires_at < now))

    existing = db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti))
    if existing is None:
        db.add(
            RevokedToken(
                jti=jti,
                user_id=user_id,
                expires_at=expires_at,
            )
        )
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    logger.info("Revoked token jti=%s for user id=%s", jti, user_id)


def is_token_revoked(db: Session, jti: str) -> bool:
    """Return True if the token's jti has been revoked server-side."""
    return db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti).limit(1)) is not None
