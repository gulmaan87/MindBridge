"""Redis-backed Rate Limiting and JWT Revocation Store.

Uses Redis when reachable (multi-instance safe across workers/containers) and
falls back to an in-memory TTL store only if Redis is unavailable (e.g., offline
unit tests), logging a warning once.
"""

from __future__ import annotations

import asyncio
import json
import logging
import secrets
import time

import redis.asyncio as aioredis
from fastapi import HTTPException, Request, status

from app.core.config import get_settings

logger = logging.getLogger(__name__)

_redis_clients: dict[tuple[int, str], aioredis.Redis] = {}

# Fallback in-memory stores used strictly when Redis is unreachable
_mem_counters: dict[str, tuple[int, float]] = {}
_mem_revoked: dict[str, float] = {}
_mem_pairing_codes: dict[str, tuple[str, float]] = {}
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


async def create_pairing_code(
    *,
    patient_user_id: str,
    caregiver_user_id: str,
    ttl_seconds: int = 900,
) -> str:
    """Create a short-lived single-use 6-digit device pairing code."""
    payload = json.dumps(
        {
            "patient_user_id": patient_user_id,
            "caregiver_user_id": caregiver_user_id,
        }
    )
    r = await _get_redis()
    for _ in range(8):
        code = f"{secrets.randbelow(900000) + 100000}"
        key = f"pair_code:{code}"
        if r is not None:
            try:
                created = await r.set(key, payload, ex=ttl_seconds, nx=True)
                if created:
                    return code
                continue
            except (aioredis.RedisError, OSError) as exc:
                logger.warning("Redis pairing store fallback triggered: %s", exc)
        now = time.monotonic()
        existing = _mem_pairing_codes.get(key)
        if existing is None or now >= existing[1]:
            _mem_pairing_codes[key] = (payload, now + ttl_seconds)
            return code
    raise RuntimeError("Could not allocate unique pairing code.")


async def consume_pairing_code(code: str) -> dict[str, str] | None:
    """Consume a 6-digit pairing code once, returning its bound IDs or None."""
    normalized = "".join(ch for ch in code if ch.isdigit())
    if len(normalized) != 6:
        return None
    key = f"pair_code:{normalized}"
    r = await _get_redis()
    if r is not None:
        try:
            raw = await r.getdel(key)
            if raw:
                return json.loads(raw)
            return None
        except (aioredis.RedisError, OSError) as exc:
            logger.warning("Redis pairing consume fallback triggered: %s", exc)

    entry = _mem_pairing_codes.pop(key, None)
    if entry is None:
        return None
    raw_payload, expires_at = entry
    if time.monotonic() >= expires_at:
        return None
    return json.loads(raw_payload)


def _clear_local_state_for_tests() -> None:
    """Clear in-memory fallback counters (test helper)."""
    _mem_counters.clear()
    _mem_revoked.clear()
    _mem_pairing_codes.clear()
