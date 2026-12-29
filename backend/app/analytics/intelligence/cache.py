"""
Multi-Layer, Tenant-Isolated, Content-Versioned Intelligence Cache (Phase 10 & Hardening Phase 2).

Layers:
- "evidence"       : keyed by deterministic `data_fingerprint` (workspace, dataset, content, schema, filters, engine)
- "understanding"  : keyed by full `intelligence_fingerprint` (+ use_ai, provider/model, prompt_version)
- "plan"           : keyed by full `intelligence_fingerprint`
- "package"        : keyed by full `intelligence_fingerprint`

Thread-safe via RLock, fail-safe on cache I/O/serialization errors, and instrumented with
lightweight hit/miss/eviction counters.
"""

from collections import OrderedDict
import hashlib
import json
import os
import threading
import time
from typing import Any, Dict, Optional, Sequence


ENGINE_VERSION = "intel_engine_v6"
PROMPT_SCHEMA_VERSION = "u_v6"
_FULL_HASH_LIMIT_BYTES = 4 * 1024 * 1024  # Hash full files <= 4 MB; stratified chunks above 4 MB

_CACHE_LAYERS: Dict[str, OrderedDict] = {
    "understanding": OrderedDict(),
    "plan": OrderedDict(),
    "evidence": OrderedDict(),
    "package": OrderedDict(),
}
_CACHE_LOCK = threading.RLock()
_LAYER_MAX_ENTRIES = 128
_LAYER_TTL_SECONDS = 3600 * 6
_CACHE_STATS: Dict[str, int] = {
    "hits": 0,
    "misses": 0,
    "sets": 0,
    "errors": 0,
    "invalidations": 0,
}


def _canonical_hash(value: Any, length: int = 16) -> str:
    try:
        serialized = json.dumps(value if value is not None else {}, sort_keys=True, default=str)
    except Exception:
        serialized = str(value)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:length]


def _compute_file_signature(file_path: str, size_bytes: int = 0) -> str:
    if not file_path:
        return f"mem_sz:{size_bytes}"
    try:
        st = os.stat(file_path)
        h = hashlib.sha256()
        with open(file_path, "rb") as f:
            if st.st_size <= _FULL_HASH_LIMIT_BYTES:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    h.update(chunk)
            else:
                # Stratified content sampling (head + middle + tail) avoids expensive full hashing
                # on multi-hundred-MB datasets while detecting modifications across regions.
                h.update(f.read(65536))
                mid_offset = max(0, (st.st_size // 2) - 16384)
                f.seek(mid_offset)
                h.update(f.read(32768))
                tail_offset = max(0, st.st_size - 32768)
                f.seek(tail_offset)
                h.update(f.read(32768))
        return f"{st.st_size}_{st.st_mtime_ns}_{h.hexdigest()[:20]}"
    except Exception:
        return f"fallback_sz:{size_bytes}"


def compute_data_fingerprint(
    workspace_id: int,
    dataset_id: int,
    file_path: str = "",
    row_count: int = 0,
    col_count: int = 0,
    size_bytes: int = 0,
    overrides: Optional[Dict[str, Any]] = None,
    schema_columns: Optional[Sequence[str]] = None,
    column_dtypes: Optional[Dict[str, str]] = None,
    dataset_version: Optional[str] = None,
    filters: Optional[Any] = None,
    engine_version: str = ENGINE_VERSION,
) -> str:
    """
    Computes a deterministic fingerprint for purely analytical/statistical results.
    Reflects tenant, file content, row/col shape, schema & column types, dataset version,
    metadata overrides, active filters, and analytical engine version.
    """
    file_sig = _compute_file_signature(file_path, size_bytes=size_bytes)
    schema_payload = {
        "cols": list(schema_columns or []),
        "dtypes": {str(k): str(v) for k, v in sorted((column_dtypes or {}).items())},
    }
    schema_sig = _canonical_hash(schema_payload, 14)
    ovr_sig = _canonical_hash(overrides or {}, 12)
    flt_sig = _canonical_hash(filters or {}, 12)
    ver_sig = str(dataset_version or "v0")

    raw = (
        f"ws:{workspace_id}|ds:{dataset_id}|r:{row_count}|c:{col_count}|"
        f"{file_sig}|sch:{schema_sig}|dv:{ver_sig}|ovr:{ovr_sig}|flt:{flt_sig}|ev:{engine_version}"
    )
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:32]


def compute_intelligence_fingerprint(
    workspace_id: int,
    dataset_id: int,
    file_path: str = "",
    row_count: int = 0,
    col_count: int = 0,
    size_bytes: int = 0,
    overrides: Optional[Dict[str, Any]] = None,
    prompt_version: str = PROMPT_SCHEMA_VERSION,
    schema_columns: Optional[Sequence[str]] = None,
    column_dtypes: Optional[Dict[str, str]] = None,
    dataset_version: Optional[str] = None,
    filters: Optional[Any] = None,
    use_ai: bool = True,
    provider_signature: Optional[str] = None,
    engine_version: str = ENGINE_VERSION,
) -> str:
    """
    Computes a complete content + schema + filter + AI-context + tenant fingerprint.
    Guarantees cache isolation across workspace boundaries, file edits, schema/type edits,
    filters, provider/model configuration changes, and prompt/schema versions.
    """
    data_fp = compute_data_fingerprint(
        workspace_id=workspace_id,
        dataset_id=dataset_id,
        file_path=file_path,
        row_count=row_count,
        col_count=col_count,
        size_bytes=size_bytes,
        overrides=overrides,
        schema_columns=schema_columns,
        column_dtypes=column_dtypes,
        dataset_version=dataset_version,
        filters=filters,
        engine_version=engine_version,
    )
    ai_sig = f"ai:{int(bool(use_ai))}|prov:{provider_signature or 'default'}|pv:{prompt_version}"
    return hashlib.sha256(f"{data_fp}|{ai_sig}".encode("utf-8")).hexdigest()[:32]


def _make_key(layer: str, workspace_id: int, dataset_id: int, fingerprint: str) -> str:
    return f"ws_{workspace_id}:ds_{dataset_id}:{layer}:{fingerprint}"


def get_layer_cache(layer: str, workspace_id: int, dataset_id: int, fingerprint: str) -> Optional[Any]:
    try:
        with _CACHE_LOCK:
            store = _CACHE_LAYERS.get(layer)
            if store is None:
                return None
            key = _make_key(layer, workspace_id, dataset_id, fingerprint)
            entry = store.get(key)
            if not entry:
                _CACHE_STATS["misses"] += 1
                return None
            if time.time() > entry["expires_at"]:
                store.pop(key, None)
                _CACHE_STATS["misses"] += 1
                return None
            store.move_to_end(key)
            _CACHE_STATS["hits"] += 1
            return entry["data"]
    except Exception:
        with _CACHE_LOCK:
            _CACHE_STATS["errors"] += 1
        return None


def set_layer_cache(layer: str, workspace_id: int, dataset_id: int, fingerprint: str, data: Any) -> None:
    try:
        with _CACHE_LOCK:
            store = _CACHE_LAYERS.get(layer)
            if store is None:
                return
            key = _make_key(layer, workspace_id, dataset_id, fingerprint)
            if len(store) >= _LAYER_MAX_ENTRIES:
                store.popitem(last=False)
            store[key] = {
                "data": data,
                "expires_at": time.time() + _LAYER_TTL_SECONDS,
            }
            _CACHE_STATS["sets"] += 1
    except Exception:
        with _CACHE_LOCK:
            _CACHE_STATS["errors"] += 1


def invalidate_intelligence_cache(dataset_id: Optional[int] = None) -> None:
    """Evicts intelligence caches across all layers for a dataset (or all datasets)."""
    try:
        with _CACHE_LOCK:
            _CACHE_STATS["invalidations"] += 1
            if dataset_id is None:
                for store in _CACHE_LAYERS.values():
                    store.clear()
                return

            token = f":ds_{dataset_id}:"
            for store in _CACHE_LAYERS.values():
                keys = [k for k in list(store.keys()) if token in k]
                for k in keys:
                    store.pop(k, None)
    except Exception:
        with _CACHE_LOCK:
            _CACHE_STATS["errors"] += 1


def get_intelligence_cache_stats() -> Dict[str, Any]:
    with _CACHE_LOCK:
        return {
            **_CACHE_STATS,
            "layer_sizes": {k: len(v) for k, v in _CACHE_LAYERS.items()},
        }
