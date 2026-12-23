"""Unit tests for MongoDB helper configuration and safe fallback."""

from app.core.db_mongo import check_mongo_health, is_mongo_configured


def test_mongo_health_safe_when_unconfigured() -> None:
    health = check_mongo_health()
    assert "configured" in health
    assert "connected" in health
    if not is_mongo_configured():
        assert health["connected"] is False
