"""Redis-backed Rate Limiting and JWT Revocation Store.

Uses Redis when reachable (multi-instance safe across workers/containers) and
falls back to an in-memory TTL store only if Redis is unavailable (e.g., offline
unit tests), logging a warning once.
"""

from __future__ import annotations

import asyncio
import logging
import time

import redis.asyncio as aioredis
from fastapi import HTTPException, Request, status

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_redis_clients: dict[tuple[int, str], aioredis.Redis] = {}

# Fallback in-memory stores used strictly when Redis is unreachable
_mem_counters: dict[str, tuple[int, float]] = {}
_mem_revoked: dict[str, float] = {}
_mem_warned = False


async def _get_redis() -> aioredis.Redis | None:
    global _mem_warned
    url = get_settings().redis_url
    loop_key = (id(asyncio.get_running_loop()), url)
    client = _redis_clients.get(loop_key)
    if client is None:
        client = aioredis.from_url(
            url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=1.0,
            socket_timeout=1.0,
        )
        _redis_clients[loop_key] = client
    try:
        await client.ping()
        return client
    except (aioredis.RedisError, OSError) as exc:
        if not _mem_warned:
            logger.warning(
                "Redis unavailable (%s); falling back to process-local rate limit & token store.",
                exc,
            )
            _mem_warned = True
        return None


def get_client_ip(request: Request) -> str:
    """Extract peer IP cleanly without trusting arbitrary spoofed headers by default."""
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


async def enforce_rate_limit(
    *,
    bucket: str,
    max_requests: int,
    window_seconds: int,
) -> None:
    """Increment rate-limit counter for `bucket` and raise 429 if exceeded."""
    key = f"rl:{bucket}"
    r = await _get_redis()
    if r is not None:
        try:
            count = await r.incr(key)
            if count == 1:
                await r.expire(key, window_seconds)
            if count > max_requests:
                ttl = await r.ttl(key)
                retry_after = max(1, int(ttl) if ttl and ttl > 0 else window_seconds)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait before trying again.",
                    headers={"Retry-After": str(retry_after)},
                )
            return
        except HTTPException:
            raise
        except (aioredis.RedisError, OSError) as exc:
            logger.warning("Redis rate-limit fallback triggered: %s", exc)

    now = time.monotonic()
    cur_count, expires_at = _mem_counters.get(key, (0, now + window_seconds))
    if now >= expires_at:
        cur_count = 0
        expires_at = now + window_seconds
    cur_count += 1
    _mem_counters[key] = (cur_count, expires_at)
    if cur_count > max_requests:
        retry_after = max(1, int(expires_at - now))
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait before trying again.",
            headers={"Retry-After": str(retry_after)},
        )


async def revoke_token_jti(jti: str, ttl_seconds: int) -> None:
    """Record a revoked/rotated JWT ID until its natural expiration."""
    if not jti or ttl_seconds <= 0:
        return
    key = f"revoked_jti:{jti}"
    r = await _get_redis()
    if r is not None:
        try:
            await r.set(key, "1", ex=ttl_seconds)
            return
        except (aioredis.RedisError, OSError) as exc:
            logger.warning("Redis token revocation fallback triggered: %s", exc)
    _mem_revoked[key] = time.monotonic() + ttl_seconds


async def is_token_revoked(jti: str | None) -> bool:
    """Return True if the JWT ID has been logged out, rotated, or revoked."""
    if not jti:
        return False
    key = f"revoked_jti:{jti}"
    r = await _get_redis()
    if r is not None:
        try:
            return bool(await r.exists(key))
        except (aioredis.RedisError, OSError) as exc:
            logger.warning("Redis revocation check fallback triggered: %s", exc)

    exp = _mem_revoked.get(key)
    if exp is None:
        return False
    if time.monotonic() >= exp:
        _mem_revoked.pop(key, None)
        return False
    return True


def _clear_local_state_for_tests() -> None:
    """Clear in-memory fallback counters (test helper)."""
    _mem_counters.clear()
    _mem_revoked.clear()
