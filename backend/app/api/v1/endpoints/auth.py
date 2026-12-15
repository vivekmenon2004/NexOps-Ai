"""Authentication API endpoints (registration, login, profile, logout)."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import AuthContext, get_auth_context, get_current_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse
from app.schemas.common import ErrorResponse, MessageResponse
from app.schemas.user import UserResponse
from app.services.auth import (
    EmailAlreadyRegisteredError,
    InactiveAccountError,
    InvalidCredentialsError,
    authenticate_user,
    register_user,
    revoke_token,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account",
    description=(
        "Creates a new NexOps AI account. Public registration always assigns the "
        "`Viewer` role by default and never accepts elevated role assignments."
    ),
    responses={
        status.HTTP_409_CONFLICT: {
            "model": ErrorResponse,
            "description": "Email address is already registered.",
        },
        status.HTTP_422_UNPROCESSABLE_ENTITY: {
            "description": "Validation error (weak password, invalid email, or unexpected fields).",
        },
    },
)
def register(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> UserResponse:
    """Register a new user with default Viewer role."""
    try:
        user = register_user(db, payload, settings)
    except EmailAlreadyRegisteredError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return UserResponse.model_validate(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    summary="Authenticate and issue a JWT access token",
    description=(
        "Verifies email and password credentials and returns a signed Bearer JWT access token. "
        "Supports optional `remember_me` for extended token lifetime."
    ),
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Invalid email or password.",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "Account is deactivated.",
        },
    },
)
def login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> TokenResponse:
    """Authenticate with email and password and issue a signed JWT."""
    try:
        user, issued_token = authenticate_user(db, payload, settings)
    except InvalidCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except InactiveAccountError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        ) from exc

    return TokenResponse(
        access_token=issued_token.token,
        token_type="bearer",
        expires_in=issued_token.expires_in_seconds,
        expires_at=issued_token.expires_at,
        user=UserResponse.model_validate(user),
    )


@router.get(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Get authenticated user profile",
    description="Returns the profile and assigned RBAC role of the authenticated user.",
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Missing, invalid, expired, or revoked Bearer token.",
        },
        status.HTTP_403_FORBIDDEN: {
            "model": ErrorResponse,
            "description": "Authenticated user account is inactive.",
        },
    },
)
def read_current_user_profile(
    current_user: User = Depends(get_current_user),
) -> UserResponse:
    """Return the authenticated user's profile and role."""
    return UserResponse.model_validate(current_user)


@router.post(
    "/logout",
    response_model=MessageResponse,
    status_code=status.HTTP_200_OK,
    summary="Revoke current JWT access token",
    description=(
        "Ends the current session by recording the Bearer token's unique `jti` claim "
        "in the server-side `revoked_tokens` table until its expiration timestamp. "
        "Clients should also discard the stored token locally."
    ),
    responses={
        status.HTTP_401_UNAUTHORIZED: {
            "model": ErrorResponse,
            "description": "Missing, invalid, expired, or already-revoked Bearer token.",
        },
    },
)
def logout(
    auth: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> MessageResponse:
    """Revoke the caller's current JWT access token server-side."""
    revoke_token(
        db,
        jti=auth.token.jti,
        user_id=auth.user.id,
        expires_at=auth.token.expires_at,
    )
    return MessageResponse(message="Successfully logged out. Token has been revoked.")
