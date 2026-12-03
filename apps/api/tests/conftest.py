"""Pytest Fixtures for FastAPI Backend Tests.

Provides async database session fixtures with automatic rollback isolation
for fast, non-polluting persistence tests.
"""

import os

os.environ["APP_ENV"] = "test"
os.environ["AI_GATEWAY_PROVIDER"] = "mock"

from collections.abc import AsyncGenerator

import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import get_settings
from app.db.base import Base

settings = get_settings()

test_engine = create_async_engine(
    settings.database_url,
    echo=False,
    poolclass=NullPool,
)

test_session_factory = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


@pytest_asyncio.fixture(scope="session", autouse=True)
async def setup_test_database():
    """Ensure all declarative models exist and reset stale Redis rate-limit keys for clean runs."""
    import redis.asyncio as aioredis

    try:
        r = aioredis.from_url(settings.redis_url, decode_responses=True)
        for pattern in ("rl:*", "revoked_jti:*"):
            keys = await r.keys(pattern)
            if keys:
                await r.delete(*keys)
        await r.aclose()
    except OSError:
        pass

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield
    await test_engine.dispose()


@pytest_asyncio.fixture
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Provide an isolated database session that automatically rolls back after each test."""
    async with test_session_factory() as session, session.begin():
        yield session
        await session.rollback()
