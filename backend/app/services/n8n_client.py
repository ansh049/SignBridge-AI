"""HTTP client for triggering n8n HITL approval workflow webhooks with retries and URL safety."""

from __future__ import annotations

import asyncio
import logging
from typing import Any
from urllib.parse import urlparse

import httpx

from app.core.config import get_settings

logger = logging.getLogger("signbridge.n8n_client")

_BLOCKED_METADATA_HOSTS = frozenset({"169.254.169.254", "metadata.google.internal"})


def _validate_webhook_url(url: str) -> str | None:
    """Validate configured n8n webhook URL scheme and block cloud metadata targets."""
    parsed = urlparse(url.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return "invalid_webhook_url"
    host = parsed.hostname.lower()
    if host in _BLOCKED_METADATA_HOSTS:
        return "blocked_webhook_host"
    if get_settings().is_production and parsed.scheme != "https" and host not in {"n8n"}:
        return "https_required_in_production"
    return None


async def trigger_hitl_webhook(
    payload: dict[str, Any],
    max_attempts: int = 3,
) -> dict[str, Any]:
    """Notify the n8n workflow webhook with bounded exponential backoff retries.

    Never treats a successful webhook response as staff approval.
    """
    settings = get_settings()
    url = settings.n8n_webhook_url
    if not url:
        return {
            "triggered": False,
            "attempts": 0,
            "reason": "n8n_webhook_url_not_configured",
        }

    url_error = _validate_webhook_url(url)
    if url_error:
        logger.warning("Rejected configured n8n webhook URL: %s", url_error)
        return {
            "triggered": False,
            "attempts": 0,
            "reason": url_error,
        }

    last_error: str | None = None
    last_status: int | None = None
    headers = {"X-HITL-Secret": settings.hitl_webhook_secret} if settings.hitl_webhook_secret else {}

    async with httpx.AsyncClient(timeout=5.0) as client:
        for attempt in range(1, max_attempts + 1):
            try:
                resp = await client.post(url, json=payload, headers=headers)
                last_status = resp.status_code
                if resp.is_success:
                    return {
                        "triggered": True,
                        "attempts": attempt,
                        "status_code": resp.status_code,
                        "note": "Webhook delivery only — draft remains pending_review until human staff decide.",
                    }
                last_error = f"http_{resp.status_code}"
                # Do not retry client configuration errors (4xx except 429).
                if 400 <= resp.status_code < 500 and resp.status_code != 429:
                    break
            except httpx.HTTPError as exc:
                last_error = f"network_error: {exc.__class__.__name__}"
                logger.warning("n8n webhook attempt %s/%s failed: %s", attempt, max_attempts, last_error)

            if attempt < max_attempts:
                await asyncio.sleep(0.25 * (2 ** (attempt - 1)))

    return {
        "triggered": False,
        "attempts": max_attempts if last_status is None or last_status >= 500 or last_status == 429 else 1,
        "status_code": last_status,
        "reason": last_error or "webhook_delivery_failed",
    }
