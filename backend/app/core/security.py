"""Authentication and webhook verification helpers for HITL endpoints."""

from __future__ import annotations

import hmac

from fastapi import Header, HTTPException, status

from app.core.config import get_settings


def verify_staff_auth(
    x_staff_role: str | None = Header(default=None),
    x_staff_id: str | None = Header(default=None),
) -> str:
    """Require an authorized staff identity header for HITL approval actions.

    NOTE: Replace header-based role assertion with verified JWT/SSO claims
    before exposing this endpoint on the public internet.
    """
    if not x_staff_id or (x_staff_role or "").lower() not in {"staff", "admin", "officer"}:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Authorized staff credentials required for approval actions.",
        )
    return x_staff_id


def verify_webhook_secret(x_hitl_secret: str | None = Header(default=None)) -> None:
    """Verify shared webhook secret on n8n callback requests using constant-time compare."""
    expected = get_settings().hitl_webhook_secret
    if not x_hitl_secret or not hmac.compare_digest(x_hitl_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing HITL webhook secret.",
        )
