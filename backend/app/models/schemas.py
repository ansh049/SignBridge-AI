"""Shared Pydantic v2 API schemas."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Health check response payload."""

    status: str = Field(default="ok")
    service: str
    version: str
    environment: str
    stage: str = Field(default="stage-1-scaffold")
    timestamp: datetime


class ErrorResponse(BaseModel):
    """Standardized API error response payload."""

    error: str
    detail: Any | None = None
    request_id: str | None = None
