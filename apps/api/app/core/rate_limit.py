import time

from redis.asyncio import Redis
from redis.exceptions import RedisError


class RateLimitExceeded(Exception):
    def __init__(self, retry_after: int) -> None:
        super().__init__("rate limit exceeded")
        self.retry_after = retry_after


class RateLimiter:
    """Redis-backed counter with an in-process fallback for local dev/tests."""

    def __init__(self, *, limit: int, window_seconds: int, redis_url: str | None = None) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._redis = Redis.from_url(redis_url, decode_responses=True) if redis_url else None
        self._memory: dict[str, tuple[int, float]] = {}

    async def hit(self, key: str) -> None:
        if self._redis is not None:
            try:
                count = await self._redis.incr(key)
                if count == 1:
                    await self._redis.expire(key, self.window_seconds)
                if count > self.limit:
                    ttl = await self._redis.ttl(key)
                    raise RateLimitExceeded(max(int(ttl), 1))
                return
            except RedisError:
                # Production Redis outages must not take authentication down.
                pass

        now = time.monotonic()
        count, reset_at = self._memory.get(key, (0, now + self.window_seconds))
        if now >= reset_at:
            count, reset_at = 0, now + self.window_seconds
        count += 1
        self._memory[key] = (count, reset_at)
        if count > self.limit:
            raise RateLimitExceeded(max(int(reset_at - now), 1))

    async def reset(self) -> None:
        self._memory.clear()
        if self._redis is not None:
            try:
                await self._redis.flushdb()
            except RedisError:
                pass

    async def close(self) -> None:
        if self._redis is not None:
            await self._redis.aclose()
