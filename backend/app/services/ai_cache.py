import hashlib
import threading
import time
from typing import Any, Dict, Optional, Tuple
from datetime import datetime, timedelta, timezone
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.ai_usage import AIUsageLog
from app.schemas.ai_insights import AIIntelligenceResponse


# Thread-safe in-memory cache for fast repeated views within process
_AI_INTELLIGENCE_CACHE: Dict[str, Dict[str, Any]] = {}
_AI_CACHE_LOCK = threading.RLock()
CACHE_TTL_SECONDS = 3600 * 6  # 6 hours TTL


def generate_dataset_cache_key(
    dataset_id: int,
    row_count: int,
    col_count: int,
    size_bytes: int,
    model: str,
    prompt_version: str = "v1",
    workspace_id: int = 0,
    schema_sig: str = "",
    overrides_sig: str = "",
    content_sig: str = "",
) -> str:
    """
    Computes a deterministic fingerprint for AI insights caching.
    Includes tenant workspace_id, dataset identity, dimensions, size, schema, overrides,
    content signature, model, and prompt version.
    """
    raw_sig = (
        f"ws:{workspace_id}|ds:{dataset_id}|r:{row_count}|c:{col_count}|sz:{size_bytes}|"
        f"sch:{schema_sig}|ovr:{overrides_sig}|cnt:{content_sig}|m:{model}|pv:{prompt_version}"
    )
    return f"ds_{dataset_id}:" + hashlib.sha256(raw_sig.encode("utf-8")).hexdigest()


def get_cached_ai_intelligence(cache_key: str) -> Optional[Dict[str, Any]]:
    """Retrieves cached AI intelligence if valid and not expired."""
    with _AI_CACHE_LOCK:
        entry = _AI_INTELLIGENCE_CACHE.get(cache_key)
        if not entry:
            return None

        if time.time() > entry["expires_at"]:
            _AI_INTELLIGENCE_CACHE.pop(cache_key, None)
            return None

        return entry["data"]


def set_cached_ai_intelligence(cache_key: str, data: Dict[str, Any]) -> None:
    """Stores AI intelligence payload in cache."""
    with _AI_CACHE_LOCK:
        if len(_AI_INTELLIGENCE_CACHE) > 500:
            oldest_key = min(_AI_INTELLIGENCE_CACHE.keys(), key=lambda k: _AI_INTELLIGENCE_CACHE[k]["created_at"])
            _AI_INTELLIGENCE_CACHE.pop(oldest_key, None)

        _AI_INTELLIGENCE_CACHE[cache_key] = {
            "data": data,
            "created_at": time.time(),
            "expires_at": time.time() + CACHE_TTL_SECONDS,
        }


def invalidate_ai_cache_for_dataset(dataset_id: Optional[int] = None) -> None:
    """Evicts legacy AI insights cache entries for a specific dataset or all datasets."""
    with _AI_CACHE_LOCK:
        if dataset_id is None:
            _AI_INTELLIGENCE_CACHE.clear()
            return
        prefix = f"ds_{dataset_id}:"
        keys = [k for k in list(_AI_INTELLIGENCE_CACHE.keys()) if k.startswith(prefix)]
        for k in keys:
            _AI_INTELLIGENCE_CACHE.pop(k, None)


def clear_ai_cache() -> None:
    """Clears the AI in-memory cache (useful for tests and resets)."""
    invalidate_ai_cache_for_dataset(None)


def check_user_ai_rate_limit(user_id: int, db: Session) -> Tuple[bool, int]:
    """
    Checks if a user has exceeded their hourly AI request budget.
    Returns (is_allowed: bool, current_hourly_count: int).
    """
    cutoff = datetime.now(timezone.utc) - timedelta(hours=1)

    count = db.scalar(
        select(func.count(AIUsageLog.id)).where(
            AIUsageLog.user_id == user_id,
            AIUsageLog.status == "success",
            AIUsageLog.created_at >= cutoff
        )
    ) or 0

    max_allowed = settings.AI_REQUESTS_PER_USER_PER_HOUR
    return (count < max_allowed), count
