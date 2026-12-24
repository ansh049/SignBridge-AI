"""Langfuse Cloud observability helper with real singleton client and PII-safe tracing."""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("signbridge.observability")

_langfuse_lock = threading.Lock()
_langfuse_client: Any = None
_langfuse_init_failed: bool = False


def _langfuse_configured() -> bool:
    settings = get_settings()
    return bool(
        settings.langfuse_public_key
        and settings.langfuse_secret_key
        and "change-me" not in settings.langfuse_public_key
        and "change-me" not in settings.langfuse_secret_key
    )


def get_langfuse_client() -> Any:
    """Return a lazily initialized singleton Langfuse client (or None when unavailable)."""
    global _langfuse_client, _langfuse_init_failed
    if not _langfuse_configured() or _langfuse_init_failed:
        return None
    with _langfuse_lock:
        if _langfuse_client is not None:
            return _langfuse_client
        try:
            from langfuse import Langfuse

            settings = get_settings()
            _langfuse_client = Langfuse(
                public_key=settings.langfuse_public_key,
                secret_key=settings.langfuse_secret_key,
                host=settings.langfuse_host,
            )
            return _langfuse_client
        except Exception as exc:  # noqa: BLE001 - observability must not crash serving
            _langfuse_init_failed = True
            logger.warning("Langfuse initialization skipped: %s", exc)
            return None


def flush_langfuse() -> None:
    """Flush buffered Langfuse events during graceful shutdown."""
    client = _langfuse_client
    if client is None:
        return
    try:
        client.flush()
    except Exception as exc:  # noqa: BLE001
        logger.warning("Langfuse flush failed: %s", exc)


@contextmanager
def trace_workflow_span(
    name: str,
    session_id: str | None = None,
    workflow_id: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> Iterator[dict[str, Any]]:
    """Record execution timing and safe metadata without leaking personal data."""
    start = time.perf_counter()
    safe_meta = {
        k: v
        for k, v in (metadata or {}).items()
        if k not in {"password", "token", "secret", "email", "phone", "text", "query"}
    }
    client = get_langfuse_client()
    lf_trace: Any = None
    if client is not None:
        try:
            lf_trace = client.trace(
                name=name,
                session_id=session_id,
                metadata={"workflow_id": workflow_id, **safe_meta},
            )
        except Exception as exc:  # noqa: BLE001
            logger.warning("Langfuse trace start failed: %s", exc)

    span_info: dict[str, Any] = {
        "name": name,
        "session_id": session_id,
        "workflow_id": workflow_id,
        "langfuse_enabled": _langfuse_configured(),
        "langfuse_active": lf_trace is not None,
        "duration_ms": 0.0,
        "status": "ok",
    }
    try:
        yield span_info
    except Exception as exc:
        span_info["status"] = "error"
        if lf_trace is not None:
            try:
                lf_trace.update(metadata={"status": "error", "error_type": type(exc).__name__})
            except Exception:  # noqa: BLE001
                pass
        raise
    finally:
        span_info["duration_ms"] = round((time.perf_counter() - start) * 1000.0, 2)
        if lf_trace is not None:
            try:
                lf_trace.update(
                    metadata={
                        "workflow_id": workflow_id,
                        "status": span_info["status"],
                        "duration_ms": span_info["duration_ms"],
                        **safe_meta,
                    }
                )
            except Exception:  # noqa: BLE001
                pass
        logger.info(
            "trace=%s session=%s workflow=%s status=%s duration_ms=%.2f langfuse_active=%s meta_keys=%s",
            name,
            session_id,
            workflow_id,
            span_info["status"],
            span_info["duration_ms"],
            span_info["langfuse_active"],
            sorted(safe_meta.keys()),
        )
