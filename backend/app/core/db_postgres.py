"""Async SQLAlchemy engine lifecycle helper for PostgreSQL HITL persistence."""

from __future__ import annotations

from collections.abc import AsyncGenerator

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
    url = (get_settings().database_url or "").strip()
    if not url or "user:password@host" in url or "change-me" in url:
        return False
    return url.startswith(("postgresql+asyncpg://", "postgresql://", "postgres://"))


def normalize_async_db_url(url: str) -> str:
    """Ensure SQLAlchemy asyncpg dialect prefix for async engine connections."""
    if url.startswith("postgres://"):
        return "postgresql+asyncpg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+asyncpg://" + url[len("postgresql://") :]
    return url


def get_async_engine() -> AsyncEngine | None:
    """Return lazily created SQLAlchemy async engine when configured."""
    global _engine
    if not is_postgres_configured():
        return None
    if _engine is None:
        raw_url = (get_settings().database_url or "").strip()
        _engine = create_async_engine(
            normalize_async_db_url(raw_url),
            pool_pre_ping=True,
            pool_size=5,
            max_overflow=10,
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


async def get_db_session() -> AsyncGenerator[AsyncSession | None, None]:
    """Yield an async DB session when PostgreSQL is configured, else None."""
    factory = get_session_factory()
    if factory is None:
        yield None
        return
    async with factory() as session:
        yield session


async def init_schema() -> None:
    """Create missing tables when DB_AUTO_CREATE_TABLES is explicitly enabled."""
    from app.models.sql_models import Base

    engine = get_async_engine()
    if engine is None:
        return
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def dispose_engine() -> None:
    """Cleanly close engine pool during app shutdown."""
    global _engine, _session_factory
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _session_factory = None
