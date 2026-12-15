"""Shared API schemas."""

from pydantic import BaseModel, Field


class ErrorResponse(BaseModel):
    """Standard error payload returned for 4xx/5xx responses."""

    detail: str = Field(..., description="Human-readable error summary.")


class MessageResponse(BaseModel):
    """Standard informational response payload."""

    message: str = Field(..., description="Operation confirmation message.")
