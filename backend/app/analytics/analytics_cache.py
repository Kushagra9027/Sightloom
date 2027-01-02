"""
Persistent Analytics Caching Engine for Sightloom.

Features:
- Multi-tenant isolated persistent LRU cache for:
  * Advanced EDA profiles (distributions, correlations, outliers)
  * Dataset understanding (domain classification, canonical mappings, recommendations)
  * Dataset profiling summaries
- Fingerprint generation using:
  * Workspace / Tenant ID
  * Dataset ID
  * File path + size + mtime (automatic content change detection)
  * Analysis type
- Accurate execution latency instrumentation (time.perf_counter)
- Explicit cache invalidation upon dataset update or deletion.
"""

from collections import OrderedDict
import hashlib
import json
import os
from pathlib import Path
import threading
import time
from typing import Any, Dict, Optional, Tuple

_CACHE_LOCK = threading.RLock()
_ANALYTICS_CACHE: OrderedDict = OrderedDict()
_CACHE_MAX_ENTRIES = 128
_DISK_CACHE_DIR = Path(__file__).resolve().parents[2] / "storage" / "analytics_cache"


def _disk_path_for_key(key: str) -> Path:
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:24]
    safe_prefix = key.split(":", 2)[0] + "_" + (key.split(":", 2)[1] if ":" in key else "")
    return _DISK_CACHE_DIR / f"{safe_prefix}_{digest}.json"


def _get_file_fingerprint(file_path: str) -> str:
    """Generates file content fingerprint based on size and last modified timestamp."""
    try:
        stat = os.stat(file_path)
        return f"{stat.st_size}_{stat.st_mtime_ns}"
    except Exception:
        return "not_found"


def generate_cache_key(
    workspace_id: int,
    dataset_id: int,
    file_path: str,
    analysis_type: str
) -> str:
    """Generates tenant-isolated, content-aware cache key."""
    fingerprint = _get_file_fingerprint(file_path)
    return f"ws_{workspace_id}:ds_{dataset_id}:{analysis_type}:{fingerprint}"


def get_cached_analytics(
    workspace_id: int,
    dataset_id: int,
    file_path: str,
    analysis_type: str
) -> Tuple[Optional[Any], float]:
    """
    Retrieves cached analytics result if available and valid.
    Returns (cached_data, retrieval_latency_ms).
    """
    start_time = time.perf_counter()
    key = generate_cache_key(workspace_id, dataset_id, file_path, analysis_type)

    with _CACHE_LOCK:
        if key in _ANALYTICS_CACHE:
            val = _ANALYTICS_CACHE[key]
            _ANALYTICS_CACHE.move_to_end(key)
            latency_ms = round((time.perf_counter() - start_time) * 1000, 3)
            return val, latency_ms

        # Fallback to disk-backed multi-tenant cache so heavy profiles survive restarts
        try:
            dp = _disk_path_for_key(key)
            if dp.is_file():
                with open(dp, "r", encoding="utf-8") as f:
                    val = json.load(f)
                if len(_ANALYTICS_CACHE) >= _CACHE_MAX_ENTRIES:
                    _ANALYTICS_CACHE.popitem(last=False)
                _ANALYTICS_CACHE[key] = val
                latency_ms = round((time.perf_counter() - start_time) * 1000, 3)
                return val, latency_ms
        except Exception:
            pass

    return None, 0.0


def set_cached_analytics(
    workspace_id: int,
    dataset_id: int,
    file_path: str,
    analysis_type: str,
    data: Any
) -> None:
    """Stores analytics result in the multi-tenant LRU cache."""
    key = generate_cache_key(workspace_id, dataset_id, file_path, analysis_type)

    with _CACHE_LOCK:
        if len(_ANALYTICS_CACHE) >= _CACHE_MAX_ENTRIES:
            _ANALYTICS_CACHE.popitem(last=False)

        _ANALYTICS_CACHE[key] = data

        # Persist asynchronously-safe atomic JSON write
        try:
            _DISK_CACHE_DIR.mkdir(parents=True, exist_ok=True)
            dp = _disk_path_for_key(key)
            tmp = dp.with_suffix(f".{threading.get_ident()}.tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f, default=str)
            os.replace(tmp, dp)
        except Exception:
            pass


def invalidate_dataset_cache(dataset_id: Optional[int] = None) -> None:
    """
    Evicts all cached analytics (memory + disk) for a specific dataset or all datasets.
    Also calls exploration query cache invalidator.
    """
    with _CACHE_LOCK:
        if dataset_id is None:
            _ANALYTICS_CACHE.clear()
            try:
                if _DISK_CACHE_DIR.is_dir():
                    for fp in _DISK_CACHE_DIR.glob("*.json"):
                        fp.unlink(missing_ok=True)
            except Exception:
                pass
        else:
            prefix = f":ds_{dataset_id}:"
            job_suffix = f":ds_{dataset_id}"
            keys_to_evict = [
                k for k in _ANALYTICS_CACHE
                if prefix in k or k.endswith(job_suffix)
            ]
            for k in keys_to_evict:
                _ANALYTICS_CACHE.pop(k, None)
            try:
                if _DISK_CACHE_DIR.is_dir():
                    for fp in _DISK_CACHE_DIR.glob(f"*_ds_{dataset_id}_*.json"):
                        fp.unlink(missing_ok=True)
            except Exception:
                pass

    try:
        from app.analytics.exploration_engine import invalidate_dataset_exploration_cache
        invalidate_dataset_exploration_cache(dataset_id)
    except Exception:
        pass

    try:
        from app.analytics.profiling import invalidate_loaded_df_cache
        invalidate_loaded_df_cache()
    except Exception:
        pass

    try:
        from app.analytics.intelligence.cache import invalidate_intelligence_cache
        invalidate_intelligence_cache(dataset_id)
    except Exception:
        pass

    try:
        from app.services.ai_cache import invalidate_ai_cache_for_dataset
        invalidate_ai_cache_for_dataset(dataset_id)
    except Exception:
        pass

    try:
        from app.services.chat_service import clear_chat_dataset_cache
        clear_chat_dataset_cache(dataset_id)
    except Exception:
        pass


def _profile_job_path(workspace_id: int, dataset_id: int) -> Path:
    return _DISK_CACHE_DIR / f"ws_{workspace_id}_ds_{dataset_id}_profile_job.json"


def set_profile_job_status(
    workspace_id: int,
    dataset_id: int,
    status: str,
    progress: int,
    stage: str = "",
    error: Optional[str] = None,
) -> Dict[str, Any]:
    """Tracks per-dataset background profiling progress safely on memory + disk."""
    payload: Dict[str, Any] = {
        "dataset_id": int(dataset_id),
        "workspace_id": int(workspace_id),
        "status": status,
        "progress": max(0, min(100, int(progress))),
        "stage": stage,
        "error": error,
        "updated_at": time.time(),
    }
    key = f"profile_job:ws_{workspace_id}:ds_{dataset_id}"
    with _CACHE_LOCK:
        _ANALYTICS_CACHE[key] = payload
        try:
            _DISK_CACHE_DIR.mkdir(parents=True, exist_ok=True)
            dp = _profile_job_path(workspace_id, dataset_id)
            tmp = dp.with_suffix(f".{threading.get_ident()}.tmp")
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(payload, f)
            os.replace(tmp, dp)
        except Exception:
            pass
    return payload


def get_profile_job_status(workspace_id: int, dataset_id: int) -> Optional[Dict[str, Any]]:
    """Reads per-dataset background profiling job status across threads/workers."""
    key = f"profile_job:ws_{workspace_id}:ds_{dataset_id}"
    with _CACHE_LOCK:
        try:
            dp = _profile_job_path(workspace_id, dataset_id)
            if dp.is_file():
                with open(dp, "r", encoding="utf-8") as f:
                    payload = json.load(f)
                _ANALYTICS_CACHE[key] = payload
                return payload
        except Exception:
            pass
        val = _ANALYTICS_CACHE.get(key)
        return dict(val) if isinstance(val, dict) else None


def get_cache_stats() -> Dict[str, Any]:
    """Returns runtime caching operational metrics."""
    return {
        "cached_entries": len(_ANALYTICS_CACHE),
        "max_capacity": _CACHE_MAX_ENTRIES
    }
