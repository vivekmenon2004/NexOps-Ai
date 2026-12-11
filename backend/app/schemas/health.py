"""Health check response schemas."""

from typing import Literal

from pydantic import BaseModel


class LivenessResponse(BaseModel):
    """Response model for the liveness probe endpoint."""

    status: Literal["ok"]
    service: str
    version: str


class ReadinessResponse(BaseModel):
    """Response model for the readiness probe endpoint."""

    status: Literal["ready", "not_ready"]
    service: str
    database: Literal["connected", "unavailable"]
