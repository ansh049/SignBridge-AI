"""Langfuse Cloud observability helper (safe no-op when credentials are unset)."""

from __future__ import annotations

import logging
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("signbridge.observability")


def _langfuse_configured() -> bool:
    settings = get_settings()
    return bool(
        settings.langfuse_public_key
        and settings.langfuse_secret_key
        and "change-me" not in settings.langfuse_public_key
        and "change-me" not in settings.langfuse_secret_key
    )


@contextmanager
def trace_workflow_span(
    name: str,
    session_id: str | None = None,
    workflow_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> Iterator[dict[str, Any]]:
    """Record execution timing and safe metadata without leaking personal data."""
    start = time.perf_counter()
    span_info: dict[str, Any] = {
        "name": name,
        "session_id": session_id,
        "workflow_id": workflow_id,
        "langfuse_enabled": _langfuse_configured(),
        "duration_ms": 0.0,
        "status": "ok",
    }
    try:
        yield span_info
    except Exception:
        span_info["status"] = "error"
        raise
    finally:
        span_info["duration_ms"] = round((time.perf_counter() - start) * 1000.0, 2)
        logger.info(
            "trace=%s session=%s workflow=%s status=%s duration_ms=%.2f langfuse=%s meta_keys=%s",
            name,
            session_id,
            workflow_id,
            span_info["status"],
            span_info["duration_ms"],
            span_info["langfuse_enabled"],
            sorted((metadata or {}).keys()),
        )
