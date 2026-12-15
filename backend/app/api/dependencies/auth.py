"""Reusable FastAPI authentication and RBAC authorization dependencies."""

from collections.abc import Callable
from dataclasses import dataclass

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.security import AccessTokenPayload, TokenValidationError, decode_access_token
from app.db.session import get_db
from app.models.user import User, UserRole
from app.services.auth import is_token_revoked

bearer_scheme = HTTPBearer(
    scheme_name="BearerAuth",
    description="JWT access token issued by POST /api/v1/auth/login.",
    auto_error=False,
)


@dataclass(frozen=True)
class AuthContext:
    """Authenticated user paired with the validated access token payload."""

    user: User
    token: AccessTokenPayload


def get_auth_context(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AuthContext:
    """Validate Bearer JWT signature, expiry, revocation status, and active user account."""
    unauthorized_headers = {"WWW-Authenticate": "Bearer"}

    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers=unauthorized_headers,
        )

    try:
        token_payload = decode_access_token(credentials.credentials, settings)
    except TokenValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers=unauthorized_headers,
        ) from exc

    if is_token_revoked(db, token_payload.jti):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has been revoked.",
            headers=unauthorized_headers,
        )

    user = db.get(User, token_payload.subject)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
            headers=unauthorized_headers,
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    return AuthContext(user=user, token=token_payload)


def get_current_user(auth: AuthContext = Depends(get_auth_context)) -> User:
    """Return the currently authenticated, active user."""
    return auth.user


def require_roles(*allowed_roles: UserRole) -> Callable[[User], User]:
    """Dependency factory enforcing that the authenticated user holds an allowed role."""

    allowed_set = frozenset(allowed_roles)

    def _role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_set:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions to access this resource.",
            )
        return current_user

    return _role_guard


require_admin = require_roles(UserRole.ADMINISTRATOR)
