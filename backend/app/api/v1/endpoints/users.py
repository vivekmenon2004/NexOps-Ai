"""Administrator-only user management endpoints."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.dependencies.auth import require_admin
from app.db.session import get_db
from app.models.user import User, UserRole
from app.schemas.common import ErrorResponse
from app.schemas.user import (
    UserListResponse,
    UserResponse,
    UserRoleUpdateRequest,
    UserStatusUpdateRequest,
)
from app.services.user import (
    LastAdminProtectionError,
    UserNotFoundError,
    get_user_by_id,
    list_users,
    update_user_role,
    update_user_status,
)

router = APIRouter(
    prefix="/users",
    tags=["User Management"],
    dependencies=[Depends(require_admin)],
)


@router.get(
    "",
    response_model=UserListResponse,
    status_code=status.HTTP_200_OK,
    summary="List registered users (Administrator only)",
    description="Returns a paginated list of registered users with optional search and role filtering.",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
    },
)
def get_users(
    page: int = Query(default=1, ge=1, description="1-based page index."),
    page_size: int = Query(default=20, ge=1, le=100, description="Number of users per page (max 100)."),
    search: str | None = Query(default=None, max_length=120, description="Filter by name or email."),
    role: UserRole | None = Query(default=None, description="Filter by RBAC role."),
    db: Session = Depends(get_db),
) -> UserListResponse:
    """List registered users with pagination (Administrator only)."""
    users, total, total_pages = list_users(
        db,
        page=page,
        page_size=page_size,
        search=search,
        role=role,
    )
    return UserListResponse(
        items=[UserResponse.model_validate(user) for user in users],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@router.get(
    "/{user_id}",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Get user by ID (Administrator only)",
    description="Retrieves a single user account by UUID.",
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
    },
)
def get_user(
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> UserResponse:
    """Retrieve a user by UUID (Administrator only)."""
    try:
        user = get_user_by_id(db, user_id)
    except UserNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return UserResponse.model_validate(user)


@router.patch(
    "/{user_id}/role",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Change a user's RBAC role (Administrator only)",
    description=(
        "Updates a user's role to `Administrator`, `Developer`, or `Viewer`. "
        "Rejects demoting the last remaining active Administrator."
    ),
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {
            "model": ErrorResponse,
            "description": "Cannot remove the last active administrator.",
        },
    },
)
def change_user_role(
    user_id: uuid.UUID,
    payload: UserRoleUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Update a user's role (Administrator only)."""
    try:
        user = update_user_role(
            db,
            user_id=user_id,
            new_role=payload.role,
            actor_id=admin_user.id,
        )
    except UserNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except LastAdminProtectionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return UserResponse.model_validate(user)


@router.patch(
    "/{user_id}/status",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    summary="Activate or deactivate a user account (Administrator only)",
    description=(
        "Toggles a user account's active status. Deactivated users cannot log in or "
        "use existing tokens. Rejects deactivating the last remaining active Administrator."
    ),
    responses={
        status.HTTP_401_UNAUTHORIZED: {"model": ErrorResponse},
        status.HTTP_403_FORBIDDEN: {"model": ErrorResponse},
        status.HTTP_404_NOT_FOUND: {"model": ErrorResponse},
        status.HTTP_409_CONFLICT: {
            "model": ErrorResponse,
            "description": "Cannot deactivate the last active administrator.",
        },
    },
)
def change_user_status(
    user_id: uuid.UUID,
    payload: UserStatusUpdateRequest,
    admin_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> UserResponse:
    """Activate or deactivate a user account (Administrator only)."""
    try:
        user = update_user_status(
            db,
            user_id=user_id,
            is_active=payload.is_active,
            actor_id=admin_user.id,
        )
    except UserNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except LastAdminProtectionError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return UserResponse.model_validate(user)
