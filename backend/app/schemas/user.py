"""Pydantic schemas for user management endpoints."""

from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.models.user import UserRole


class UserResponse(BaseModel):
    """Public user representation (never exposes password hashes)."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID = Field(..., description="Unique user identifier (UUID).")
    full_name: str = Field(..., description="User's display name.")
    email: str = Field(..., description="Normalized user email address.")
    role: UserRole = Field(..., description="Assigned RBAC role.")
    is_active: bool = Field(..., description="Whether the account is active and permitted to sign in.")
    is_verified: bool = Field(..., description="Whether the user's email has been verified.")
    created_at: datetime = Field(..., description="Account creation timestamp (UTC).")
    updated_at: datetime = Field(..., description="Last update timestamp (UTC).")


class UserListResponse(BaseModel):
    """Paginated list of registered users."""

    items: list[UserResponse] = Field(..., description="Users on the current page.")
    total: int = Field(..., ge=0, description="Total number of matching users.")
    page: int = Field(..., ge=1, description="Current 1-based page number.")
    page_size: int = Field(..., ge=1, description="Maximum items returned per page.")
    total_pages: int = Field(..., ge=0, description="Total number of available pages.")


class UserRoleUpdateRequest(BaseModel):
    """Request payload for updating a user's RBAC role."""

    model_config = ConfigDict(extra="forbid")

    role: UserRole = Field(..., description="Target role to assign to the user.")


class UserStatusUpdateRequest(BaseModel):
    """Request payload for activating or deactivating a user account."""

    model_config = ConfigDict(extra="forbid")

    is_active: bool = Field(..., description="Set to true to activate or false to deactivate.")
