"""MongoDB Atlas / local MongoDB connection & TTL-log helper for SignBridge AI.

Supports:
  - Session metadata & landmark-session audit logs (TTL-based retention, NO raw video).
  - Optional document storage for HITL drafts and audit events when `MONGODB_URI` is set.
  - Safe no-op fallback when `MONGODB_URI` is unconfigured or still has the placeholder value.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from typing import Any

from app.core.config import get_settings

logger = logging.getLogger("signbridge.db_mongo")

_client: Any | None = None
_DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60  # 30 days


def is_mongo_configured() -> bool:
    """Return True when a real non-placeholder MONGODB_URI is configured."""
    uri = get_settings().mongodb_uri
    return bool(
        uri
        and "user:password@cluster" not in uri
        and uri.startswith(("mongodb://", "mongodb+srv://"))
    )


def get_mongo_client() -> Any | None:
    """Return lazily initialized PyMongo client when MONGODB_URI is configured."""
    global _client
    if not is_mongo_configured():
        return None
    if _client is None:
        from pymongo import MongoClient

        settings = get_settings()
        _client = MongoClient(settings.mongodb_uri, serverSelectionTimeoutMS=5000)
    return _client


def get_mongo_db() -> Any | None:
    """Return the configured MongoDB database handle, or None if not configured."""
    client = get_mongo_client()
    if client is None:
        return None
    return client[get_settings().mongodb_db_name]


def ensure_ttl_indexes(ttl_seconds: int = _DEFAULT_TTL_SECONDS) -> bool:
    """Create TTL indexes on session/landmark audit collections."""
    db = get_mongo_db()
    if db is None:
        return False
    db["session_logs"].create_index("created_at", expireAfterSeconds=ttl_seconds)
    db["landmark_audit_logs"].create_index("created_at", expireAfterSeconds=ttl_seconds)
    db["agent_drafts"].create_index("id", unique=True)
    db["audit_events"].create_index("resource_id")
    return True


def check_mongo_health() -> dict[str, Any]:
    """Ping MongoDB safely without crashing the app if unreachable."""
    if not is_mongo_configured():
        return {"configured": False, "connected": False, "reason": "MONGODB_URI not set"}
    client = get_mongo_client()
    try:
        client.admin.command("ping")
        return {
            "configured": True,
            "connected": True,
            "database": get_settings().mongodb_db_name,
        }
    except Exception as exc:  # noqa: BLE001 - report health safely
        logger.warning("MongoDB ping failed: %s", exc)
        return {"configured": True, "connected": False, "error": str(exc)}


def log_session_event(event_type: str, session_id: str, metadata: dict[str, Any] | None = None) -> bool:
    """Write a privacy-safe metadata log event (never raw video) to MongoDB."""
    db = get_mongo_db()
    if db is None:
        return False
    try:
        db["session_logs"].insert_one(
            {
                "event_type": event_type,
                "session_id": session_id,
                "metadata": metadata or {},
                "created_at": datetime.now(UTC),
            }
        )
        return True
    except Exception as exc:  # noqa: BLE001 - logging must never break main flow
        logger.warning("MongoDB session log write failed: %s", exc)
        return False
