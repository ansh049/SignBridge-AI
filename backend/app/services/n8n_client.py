"""HTTP client for triggering n8n HITL approval workflow webhooks."""

from __future__ import annotations

import logging
from typing import Any

import httpx

from app.core.config import get_settings

logger = logging.getLogger("signbridge.n8n_client")


async def trigger_hitl_webhook(payload: dict[str, Any]) -> dict[str, Any]:
    """Notify the n8n workflow webhook when a draft enters `pending_review`.

    Never treats a successful webhook response as staff approval.
    """
    settings = get_settings()
    url = settings.n8n_webhook_url
    if not url:
        return {"triggered": False, "reason": "n8n_webhook_url_not_configured"}

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.post(
                url,
                json=payload,
                headers={"X-HITL-Secret": settings.hitl_webhook_secret},
            )
        return {
            "triggered": resp.is_success,
            "status_code": resp.status_code,
            "note": "Webhook delivery only — draft remains pending_review until human staff decide.",
        }
    except httpx.HTTPError as exc:
        logger.warning("n8n webhook unreachable: %s", exc)
        return {"triggered": False, "reason": f"n8n_unreachable: {exc}"}
