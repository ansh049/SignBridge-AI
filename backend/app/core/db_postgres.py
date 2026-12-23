"""Async SQLAlchemy engine lifecycle helper for Neon PostgreSQL."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import get_settings

_engine: AsyncEngine | None = None
_session_factory: async_sessionmaker[AsyncSession] | None = None


def is_postgres_configured() -> bool:
    """Return True if a real non-placeholder PostgreSQL DATABASE_URL is configured."""
    url = get_settings().database_url
    return bool(url and "user:password@host" not in url and url.startswith("postgresql"))


def get_async_engine() -> AsyncEngine | None:
    """Return lazily created SQLAlchemy async engine when configured."""
    global _engine
    if not is_postgres_configured():
        return None
    if _engine is None:
        _engine = create_async_engine(
            get_settings().database_url or "",
            pool_pre_ping=True,
            future=True,
        )
    return _engine


def get_session_factory() -> async_sessionmaker[AsyncSession] | None:
    """Return lazily created async session factory when configured."""
    global _session_factory
    engine = get_async_engine()
    if engine is None:
        return None
    if _session_factory is None:
        _session_factory = async_sessionmaker(engine, expire_on_commit=False)
    return _session_factory
