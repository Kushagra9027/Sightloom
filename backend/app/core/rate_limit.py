import ipaddress
import time
import threading
from typing import Dict, List, Optional, Tuple
from fastapi import HTTPException, Request, status


class SlidingWindowRateLimiter:
    """
    Thread-safe, sliding-window rate limiter.
    Maintains timestamp logs per client key with automatic eviction of expired entries.
    Designed for single and multi-threaded ASGI workers, with interface ready for Redis.
    """
    def __init__(self):
        self._lock = threading.Lock()
        self._history: Dict[str, List[float]] = {}
        self._last_cleanup = time.time()

    def _cleanup_expired(self, current_time: float, window_seconds: float) -> None:
        """Periodically purge expired keys to prevent memory growth."""
        if current_time - self._last_cleanup < 60:
            return

        cutoff = current_time - window_seconds
        keys_to_delete = []
        for key, timestamps in self._history.items():
            valid = [ts for ts in timestamps if ts > cutoff]
            if not valid:
                keys_to_delete.append(key)
            else:
                self._history[key] = valid

        for key in keys_to_delete:
            del self._history[key]

        self._last_cleanup = current_time

    def is_allowed(self, key: str, max_requests: int, window_seconds: float) -> Tuple[bool, int, float]:
        """
        Evaluates whether an incoming request from 'key' is permitted within the window.
        Returns:
            (allowed: bool, remaining_requests: int, retry_after_seconds: float)
        """
        current_time = time.time()
        window_start = current_time - window_seconds

        with self._lock:
            self._cleanup_expired(current_time, window_seconds)

            timestamps = self._history.get(key, [])
            # Filter timestamps within the current sliding window
            timestamps = [ts for ts in timestamps if ts > window_start]

            if len(timestamps) >= max_requests:
                # Rate limit exceeded
                oldest_in_window = timestamps[0]
                retry_after = max(1.0, oldest_in_window + window_seconds - current_time)
                self._history[key] = timestamps
                return False, 0, retry_after

            # Allow request and record timestamp
            timestamps.append(current_time)
            self._history[key] = timestamps
            remaining = max(0, max_requests - len(timestamps))
            return True, remaining, 0.0

    def reset(self) -> None:
        """Clears all in-memory rate limit records (used in tests)."""
        with self._lock:
            self._history.clear()


# Global in-memory rate limiter instance
limiter = SlidingWindowRateLimiter()


def _is_trusted_proxy(direct_ip: str, trusted_entries: List[str]) -> bool:
    if not direct_ip or not trusted_entries:
        return False
    if direct_ip in trusted_entries:
        return True
    try:
        addr = ipaddress.ip_address(direct_ip)
    except ValueError:
        return False
    for entry in trusted_entries:
        try:
            net = ipaddress.ip_network(entry.strip(), strict=False)
            if addr in net:
                return True
        except ValueError:
            continue
    return False


class RateLimitDependency:
    """
    FastAPI dependency for endpoint-level rate limiting.
    
    Usage:
        @router.post("/login", dependencies=[Depends(RateLimitDependency(max_requests=5, window_seconds=60))])
    """
    def __init__(self, max_requests: int, window_seconds: float, key_prefix: str = ""):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.key_prefix = key_prefix

    async def __call__(self, request: Request):
        from app.core.config import settings

        # Extract client IP; trust X-Forwarded-For / X-Real-IP ONLY from configured proxy IPs/CIDRs
        direct_ip = request.client.host if request.client else "unknown"
        forwarded_for = request.headers.get("X-Forwarded-For")
        real_ip = request.headers.get("X-Real-IP")
        if _is_trusted_proxy(direct_ip, list(settings.TRUSTED_PROXY_IPS or [])) and (forwarded_for or real_ip):
            if forwarded_for:
                client_ip = forwarded_for.split(",")[0].strip()
            else:
                client_ip = str(real_ip).strip()
        else:
            client_ip = direct_ip

        # Unique key combining prefix, endpoint path, and client identifier
        rate_key = f"{self.key_prefix}:{request.url.path}:{client_ip}"

        allowed, remaining, retry_after = limiter.is_allowed(
            key=rate_key,
            max_requests=self.max_requests,
            window_seconds=self.window_seconds
        )

        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Rate limit exceeded. Try again in {int(retry_after)} seconds.",
                headers={"Retry-After": str(int(retry_after))}
            )


def enforce_user_rate_limit(
    action: str,
    max_requests: int,
    window_seconds: float,
    user_id: Optional[int] = None,
    identifier: Optional[str] = None,
) -> None:
    """Enforces a sliding-window rate limit scoped per authenticated user ID or normalized identifier."""
    subject = f"u:{user_id}" if user_id is not None else f"id:{(identifier or 'anon').strip().lower()}"
    key = f"user_limit:{action}:{subject}"
    allowed, _, retry_after = limiter.is_allowed(
        key=key,
        max_requests=max_requests,
        window_seconds=window_seconds,
    )
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"Per-user rate limit exceeded for {action}. Try again in {int(retry_after)} seconds.",
            headers={"Retry-After": str(int(retry_after))},
        )
