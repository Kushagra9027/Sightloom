import datetime
import json
import math
import os
import re
import zipfile
from collections import OrderedDict
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

import numpy as np
import pandas as pd

from app.core.config import settings
from app.analytics.ingestion import ingest_dataset_file, load_dataset_overrides
from app.analytics.profiling_v4 import (
    build_factual_summary,
    choose_defaults,
    compute_data_health_score,
    infer_columns_types_and_roles,
    infer_dataset_archetype,
    normalize_missing_values,
)


# =============================================================================
# TASK 6 — Centralized RFC 8259 JSON Safety Utility
# =============================================================================

def sanitize_for_json(obj: Any) -> Any:
    """
    Recursively replaces NaN, Infinity, -Infinity with None or valid numbers,
    converts NumPy scalars and arrays to native Python types, and serializes
    datetime objects to ISO strings, ensuring 100% compliance with RFC 8259.
    """
    if obj is None:
        return None
    elif isinstance(obj, (bool, np.bool_)):
        return bool(obj)
    elif isinstance(obj, (int, np.integer)):
        return int(obj)
    elif isinstance(obj, (float, np.floating)):
        val = float(obj)
        if math.isnan(val) or math.isinf(val):
            return None
        return val
    elif isinstance(obj, (datetime.datetime, datetime.date, pd.Timestamp)):
        if pd.isna(obj):
            return None
        return obj.isoformat()
    elif isinstance(obj, dict):
        return {str(k): sanitize_for_json(v) for k, v in obj.items()}
    elif isinstance(obj, (list, tuple, np.ndarray, pd.Series, pd.Index)):
        return [sanitize_for_json(item) for item in obj]
    elif pd.isna(obj):
        return None
    return obj


# =============================================================================
# TASK 1 — Unified Dataset Loading (load_dataset_safe)
# =============================================================================

def validate_spreadsheet_integrity(path: Path, extension: str) -> None:
    """
    Validates spreadsheet file headers and protects against archive bombs / corruption.
    """
    if extension == "xlsx":
        if not zipfile.is_zipfile(path):
            raise ValueError("Invalid XLSX file: Not a valid ZIP archive.")
        
        try:
            with zipfile.ZipFile(path, "r") as zf:
                # Security: Check for zip bomb characteristics
                total_uncompressed = 0
                total_compressed = 0
                file_count = len(zf.infolist())

                if file_count > 10_000:
                    raise ValueError("Suspicious XLSX archive: Too many internal XML entries.")

                has_workbook = False
                for info in zf.infolist():
                    total_uncompressed += info.file_size
                    total_compressed += info.compress_size
                    if "workbook.xml" in info.filename or "[Content_Types].xml" in info.filename:
                        has_workbook = True

                if not has_workbook:
                    raise ValueError("Invalid XLSX file: Missing essential Excel XML structures.")

                # Expansion ratio protection (uncompressed > 150MB or ratio > 100)
                if total_uncompressed > 150 * 1024 * 1024:
                    raise ValueError("XLSX file exceeds maximum uncompressed safe expansion threshold (150 MB).")

                if total_compressed > 0 and (total_uncompressed / total_compressed) > 100:
                    raise ValueError("Suspicious XLSX archive: High compression expansion ratio detected.")

        except zipfile.BadZipFile:
            raise ValueError("Corrupted XLSX file: Bad ZIP archive.")

    elif extension == "xls":
        # Validate OLE2 Compound Document header
        with path.open("rb") as f:
            header = f.read(8)
        if header != b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
            raise ValueError("Invalid XLS file: Missing expected OLE2 binary header signature.")


# In-memory LRU cache for parsed DataFrames (avoids repetitive disk I/O on parallel analytical queries)
_LOADED_DF_CACHE: "OrderedDict[Tuple[str, int, int, str], Tuple[pd.DataFrame, Dict[str, Any]]]" = OrderedDict()
_DF_CACHE_MAX_ENTRIES = 16


def invalidate_loaded_df_cache(file_path_substr: Optional[str] = None) -> None:
    """Invalidates the in-memory parsed DataFrame cache for a specific file or all files."""
    if file_path_substr is None:
        _LOADED_DF_CACHE.clear()
    else:
        keys_to_evict = [k for k in list(_LOADED_DF_CACHE.keys()) if file_path_substr in k[0]]
        for k in keys_to_evict:
            _LOADED_DF_CACHE.pop(k, None)


def load_dataset_safe(
    file_path: Union[str, Path],
    file_type: Optional[str] = None,
    dataset_id: Optional[Union[int, str]] = None,
    overrides: Optional[Dict[str, Any]] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Production-grade dataset loader using general dialect, header, and missing-value detection.
    """
    path = Path(file_path).resolve()

    if not path.exists():
        raise FileNotFoundError(f"Dataset file does not exist: {path.name}")

    if not path.is_file():
        raise ValueError(f"Target path is not a regular file: {path.name}")

    stat_res = path.stat()
    file_size = stat_res.st_size
    if file_size == 0:
        raise ValueError("Dataset file is empty (0 bytes).")

    ext = (file_type or path.suffix).lower().lstrip(".")
    if not ext:
        raise ValueError("Unable to determine file type from filename or arguments.")

    resolved_overrides = dict(overrides) if overrides is not None else (
        load_dataset_overrides(dataset_id) if dataset_id is not None else {}
    )
    overrides_sig = json.dumps(resolved_overrides, sort_keys=True)

    # High-performance LRU cache check based on file path, timestamp, size, ext, and overrides
    cache_key = (str(path), stat_res.st_mtime_ns, file_size, ext, overrides_sig)
    if cache_key in _LOADED_DF_CACHE:
        cached_df, cached_meta = _LOADED_DF_CACHE[cache_key]
        _LOADED_DF_CACHE.move_to_end(cache_key)
        df_copy = cached_df.copy(deep=False)
        df_copy.attrs["load_metadata"] = dict(cached_meta)
        df_copy.attrs["overrides"] = dict(resolved_overrides)
        return df_copy, dict(cached_meta)

    if ext in ("xlsx", "xls"):
        validate_spreadsheet_integrity(path, ext)

    raw_df, load_metadata = ingest_dataset_file(
        path=path,
        ext=ext,
        overrides=resolved_overrides,
        max_rows=settings.MAX_DATASET_ROWS + 5,
    )
    load_metadata["size_bytes"] = file_size

    if raw_df is None or raw_df.empty or len(raw_df.columns) == 0:
        raise ValueError("Dataset is empty or contains no readable columns or rows.")

    if len(raw_df) > settings.MAX_DATASET_ROWS:
        raise ValueError(f"Dataset exceeds maximum supported row limit of {settings.MAX_DATASET_ROWS:,} rows.")

    if len(raw_df.columns) > settings.MAX_DATASET_COLUMNS:
        raise ValueError(f"Dataset exceeds maximum supported column limit of {settings.MAX_DATASET_COLUMNS:,} columns.")

    # Normalize missing-value tokens & detect low-frequency unparseable tokens
    norm_df, missing_info = normalize_missing_values(
        raw_df,
        custom_tokens=resolved_overrides.get("missing_tokens"),
    )
    load_metadata["missing_info"] = missing_info

    # Conservative string trimming without altering original column names
    cleaned_df = norm_df.dropna(axis=0, how="all").reset_index(drop=True)
    cleaned_df.attrs["load_metadata"] = dict(load_metadata)
    cleaned_df.attrs["overrides"] = dict(resolved_overrides)

    # Store in DataFrame LRU cache
    if len(_LOADED_DF_CACHE) >= _DF_CACHE_MAX_ENTRIES:
        _LOADED_DF_CACHE.popitem(last=False)
    _LOADED_DF_CACHE[cache_key] = (cleaned_df, dict(load_metadata))

    return cleaned_df.copy(deep=False), load_metadata


def load_dataset(file_path: str, file_type: str) -> pd.DataFrame:
    """
    Backward-compatible wrapper around load_dataset_safe.
    """
    df, _ = load_dataset_safe(file_path, file_type)
    return df


# =============================================================================
# TASK 2 — Conservative Data Cleaning
# =============================================================================

def clean_dataset(df: pd.DataFrame) -> pd.DataFrame:
    """
    Non-destructive, conservative cleaning pipeline:
    - Resolves duplicate column names safely (e.g. Revenue, Revenue_1, Revenue_2).
    - Normalizes blank column headers to column_N.
    - Strips surrounding whitespace from string values without altering internal content.
    - Removes completely empty rows and columns.
    - NEVER automatically converts numeric-looking object columns based on arbitrary thresholds.
    - Preserves leading zeros in identifiers, postal codes, phone numbers, and codes.
    - Preserves all original data values without silent replacement.
    """
    df = df.copy()

    # 1. Safe Duplicate and Blank Column Disambiguation
    new_columns = []
    seen_counts: Dict[str, int] = {}

    for idx, col in enumerate(df.columns):
        col_str = str(col).strip()
        if not col_str or col_str.lower().startswith("unnamed:"):
            base_name = f"column_{idx + 1}"
        else:
            base_name = col_str

        count = seen_counts.get(base_name, 0)
        if count == 0:
            seen_counts[base_name] = 1
            new_columns.append(base_name)
        else:
            seen_counts[base_name] += 1
            new_columns.append(f"{base_name}_{count}")

    df.columns = new_columns

    # 2. Drop Completely Empty Columns
    df = df.dropna(axis=1, how="all")

    # 3. Drop Completely Empty Rows
    df = df.dropna(axis=0, how="all")

    if df.empty:
        return df

    # 4. Conservative String Cleaning (Whitespace trimming only)
    for col in df.select_dtypes(include=["object", "string"]).columns:
        df[col] = df[col].map(lambda v: v.strip() if isinstance(v, str) else v)

    return df.reset_index(drop=True)


# =============================================================================
# TASK 3 — Semantic Type Detection with Confidence and Reasons
# =============================================================================

def classify_column_semantics(series: pd.Series) -> Dict[str, Any]:
    """
    Exhaustive semantic classification returning semantic_type, confidence score,
    and supporting reasoning.
    
    Supported types:
    'numeric', 'categorical', 'binary', 'boolean', 'datetime', 'temporal',
    'identifier', 'text', 'empty', 'mixed'
    """
    col_name = str(series.name or "")
    col_name_lower = col_name.lower().strip()

    if series.empty or series.isna().all():
        return {
            "semantic_type": "empty",
            "confidence": 1.0,
            "reasons": ["All observations in the column are null or missing."]
        }

    non_null = series.dropna()
    total_non_null = len(non_null)
    if total_non_null == 0:
        return {
            "semantic_type": "empty",
            "confidence": 1.0,
            "reasons": ["Column has zero non-null values."]
        }

    unique_count = non_null.nunique()
    cardinality_ratio = unique_count / total_non_null if total_non_null > 0 else 0.0

    # -------------------------------------------------------------------------
    # 1. Boolean Verification
    # -------------------------------------------------------------------------
    if pd.api.types.is_bool_dtype(series):
        return {
            "semantic_type": "boolean",
            "confidence": 1.0,
            "reasons": ["Native boolean data type."]
        }

    if unique_count <= 2:
        str_sample = set(non_null.astype(str).str.lower().str.strip().unique())
        if str_sample.issubset({"true", "false"}):
            return {
                "semantic_type": "boolean",
                "confidence": 0.95,
                "reasons": ["Column values consist strictly of boolean string representations (true/false)."]
            }
        if str_sample.issubset({"yes", "no"}) or str_sample.issubset({"y", "n"}):
            return {
                "semantic_type": "boolean",
                "confidence": 0.90,
                "reasons": ["Column values consist strictly of affirmative/negative binary responses (yes/no)."]
            }
        if str_sample.issubset({"0", "1", "0.0", "1.0"}):
            # Check if name is flag/is_/has_
            is_flag_name = bool(re.search(r"\b(is|has|flag|active|enabled|selected)\b", col_name_lower))
            return {
                "semantic_type": "binary",
                "confidence": 0.90 if is_flag_name else 0.80,
                "reasons": ["Column values are binary indicator codes (0 and 1)."]
            }

    # -------------------------------------------------------------------------
    # 2. Native Datetime
    # -------------------------------------------------------------------------
    if pd.api.types.is_datetime64_any_dtype(series):
        return {
            "semantic_type": "datetime",
            "confidence": 1.0,
            "reasons": ["Native datetime64 data type."]
        }

    # -------------------------------------------------------------------------
    # 3. Temporal & Date String Patterns (Checked with token boundaries)
    # -------------------------------------------------------------------------
    # Token-boundary regex to prevent false matches like 'candidate' matching 'date'
    temporal_name_match = bool(re.search(
        r"\b(date|datetime|timestamp|time|year|quarter|month|week|day|dob|period)\b",
        col_name_lower.replace("_", " ")
    ))

    if temporal_name_match or pd.api.types.is_string_dtype(series) or series.dtype == "object":
        sample = non_null.head(50)
        # Check standard date patterns: YYYY-MM-DD, MM/DD/YYYY, ISO8601
        date_pattern = re.compile(
            r"^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}"  # 2024-01-01
            r"|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}"  # 01/01/2024
            r"|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}"  # ISO8601
        )
        sample_str = sample.astype(str).str.strip()
        date_matches = sample_str.map(lambda s: bool(date_pattern.search(s))).sum()
        date_match_ratio = date_matches / len(sample)

        if date_match_ratio >= 0.70:
            try:
                # Try standard parsing first, then dayfirst=True for DD-MM-YYYY formats
                parsed = pd.to_datetime(sample, errors="coerce", dayfirst=False)
                parse_success_ratio = parsed.notna().sum() / len(sample)
                if parse_success_ratio < 0.75:
                    # Retry with dayfirst for DD-MM-YYYY style dates (e.g. 15-04-2023)
                    alt_parsed = pd.to_datetime(sample, errors="coerce", dayfirst=True)
                    alt_ratio = alt_parsed.notna().sum() / len(sample)
                    if alt_ratio > parse_success_ratio:
                        parsed = alt_parsed
                        parse_success_ratio = alt_ratio
                if parse_success_ratio >= 0.75:
                    return {
                        "semantic_type": "datetime",
                        "confidence": round(float(parse_success_ratio), 2),
                        "reasons": [
                            f"Sample values successfully parsed as calendar dates ({int(parse_success_ratio * 100)}% match rate)."
                        ]
                    }
            except Exception:
                pass

        # Dedicated numeric year/quarter/month columns
        if temporal_name_match and pd.api.types.is_numeric_dtype(series):
            min_val = float(non_null.min())
            max_val = float(non_null.max())
            if 1800 <= min_val <= 2100 and 1800 <= max_val <= 2100:
                return {
                    "semantic_type": "temporal",
                    "confidence": 0.90,
                    "reasons": [f"Numeric column with header '{col_name}' and values in standard year range [{int(min_val)}, {int(max_val)}]."]
                }
            return {
                "semantic_type": "temporal",
                "confidence": 0.75,
                "reasons": [f"Column name signal '{col_name}' suggests temporal periodicity."]
            }

    # -------------------------------------------------------------------------
    # 4. Universal Identifier Detection
    # -------------------------------------------------------------------------
    col_tokens = set(re.split(r"[_\s\-.]+", col_name_lower))

    id_keywords = {
        "id", "uuid", "guid", "key", "pk", "fk", "sku", "ssn", "ein", "serial",
        "barcode", "vin", "code", "token", "hash", "ref", "reference", "seq",
        "sequence", "index"
    }
    id_name_match = bool(col_tokens.intersection(id_keywords)) or bool(re.search(
        r"\b(account|order|cust|customer|user|invoice|client|patient|member|employee|record|ticket|entry|case|sample|specimen)[\s_]*(no|num|number|id|code|key)\b",
        col_name_lower.replace("_", " ")
    )) or col_name_lower.endswith(("_id", "_pk", "_fk", "_key", "_code", "_num", "_no")) or col_name_lower.startswith(("id_", "pk_", "fk_", "key_"))

    sample_strings = non_null.astype(str).head(50)

    # Check for UUID format
    uuid_pattern = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
    if sample_strings.map(lambda s: bool(uuid_pattern.match(s))).all():
        return {
            "semantic_type": "identifier",
            "confidence": 1.0,
            "reasons": ["Values strictly match UUID (Universally Unique Identifier) format."]
        }

    # Check for standard cryptographic hash format (MD5: 32 hex, SHA1: 40 hex, SHA256: 64 hex)
    hex_hash_pattern = re.compile(r"^[0-9a-fA-F]{32}$|^[0-9a-fA-F]{40}$|^[0-9a-fA-F]{64}$")
    if len(sample_strings) >= 5 and sample_strings.map(lambda s: bool(hex_hash_pattern.match(s))).all():
        return {
            "semantic_type": "identifier",
            "confidence": 1.0,
            "reasons": ["Values strictly match standard cryptographic hash (hex token) format."]
        }

    # Measure / Metric keyword guard: legitimate numeric measures should not be classified as identifiers
    measure_keywords = {
        "revenue", "sales", "profit", "amount", "cost", "price", "fee", "tax", "margin", "salary", "balance", "budget",
        "score", "rating", "rank", "grade", "weight", "height", "depth", "width", "length", "distance", "size", "area", "volume",
        "count", "qty", "quantity", "units", "frequency", "rate", "ratio", "percent", "percentage", "pct",
        "temp", "temperature", "pressure", "voltage", "current", "power", "energy", "speed", "velocity", "acceleration",
        "duration", "latency", "seconds", "minutes", "hours", "days", "weeks", "months", "years", "age",
        "val", "value", "metric", "stat", "statistic", "reading", "measurement", "level"
    }
    measure_name_match = bool(col_tokens.intersection(measure_keywords))

    # Check for monotonic integer sequences (e.g. surrogate keys, auto-incrementing IDs, row indices)
    # A strictly sorted integer sequence with step == 1 is universally an index/identifier
    if pd.api.types.is_numeric_dtype(series) and not measure_name_match:
        numeric_non_null = pd.to_numeric(non_null, errors="coerce").dropna()
        if len(numeric_non_null) >= 10:
            is_int_like = (numeric_non_null % 1 == 0).all()
            if is_int_like:
                sorted_vals = np.sort(numeric_non_null.to_numpy())
                diffs = np.diff(sorted_vals)
                if len(diffs) > 0 and (diffs == 1).all():
                    # Surrogate keys / row indices: either start near 0/1 or match id name signal
                    if sorted_vals[0] in (0, 1) or id_name_match or "unnamed" in col_name_lower:
                        return {
                            "semantic_type": "identifier",
                            "confidence": 0.95,
                            "reasons": ["Monotonically increasing integer sequence characteristic of a surrogate key or row index."]
                        }
                if cardinality_ratio == 1.0 and (id_name_match or "unnamed" in col_name_lower or col_name_lower in ("index", "rec", "entry")):
                    return {
                        "semantic_type": "identifier",
                        "confidence": 0.95,
                        "reasons": ["100% unique integer values matching entity identifier characteristics."]
                    }

    # High cardinality identifier matching name pattern
    if id_name_match and not measure_name_match:
        if cardinality_ratio >= 0.70 or unique_count >= min(50, total_non_null):
            return {
                "semantic_type": "identifier",
                "confidence": 0.95,
                "reasons": [
                    f"Identifier naming pattern matched and high uniqueness ratio ({round(cardinality_ratio * 100, 1)}%)."
                ]
            }

    # Leading zeros check (postal codes, account numbers)
    has_leading_zeros = sample_strings.map(
        lambda s: len(s) > 1 and s.startswith("0") and not s.startswith("0.") and s.isdigit()
    ).any()
    if has_leading_zeros:
        is_zip = bool(re.search(r"\b(zip|postal|postcode)\b", col_name_lower))
        return {
            "semantic_type": "identifier" if not is_zip else "categorical",
            "confidence": 0.85,
            "reasons": [
                "Leading zeros detected in numerical string. Preserved as non-numeric identifier/code."
            ]
        }

    # High cardinality string / object tokens (short discrete strings without measure keywords)
    if (pd.api.types.is_string_dtype(series) or series.dtype == "object") and not measure_name_match:
        if cardinality_ratio >= 0.95 and total_non_null >= 20:
            avg_len = sample_strings.str.len().mean()
            if avg_len <= 30:
                return {
                    "semantic_type": "identifier",
                    "confidence": 0.80,
                    "reasons": [f"High cardinality ratio ({round(cardinality_ratio * 100, 1)}%) with short discrete tokens."]
                }

    # -------------------------------------------------------------------------
    # 5. Quantitative Numeric Metrics
    # -------------------------------------------------------------------------
    if pd.api.types.is_numeric_dtype(series):
        if unique_count == 2:
            return {
                "semantic_type": "binary",
                "confidence": 0.85,
                "reasons": ["Numeric column with exactly two unique values."]
            }
        return {
            "semantic_type": "numeric",
            "confidence": 0.95,
            "reasons": ["Continuous or discrete quantitative numeric data type."]
        }

    # -------------------------------------------------------------------------
    # 6. Categorical vs. Free Text vs. Mixed Types
    # -------------------------------------------------------------------------
    # Mixed check: ratio of numeric-parseable vs text
    num_test = pd.to_numeric(sample_strings, errors="coerce")
    parseable_ratio = num_test.notna().sum() / len(sample_strings)
    if 0.15 <= parseable_ratio <= 0.85:
        return {
            "semantic_type": "mixed",
            "confidence": 0.85,
            "reasons": [
                f"Mixed data types detected ({int(parseable_ratio * 100)}% numeric entries, remainder text)."
            ]
        }

    if unique_count <= 50 or cardinality_ratio <= 0.05:
        return {
            "semantic_type": "categorical",
            "confidence": 0.90,
            "reasons": [
                f"Low unique cardinality ({unique_count} distinct categories across {total_non_null} observations)."
            ]
        }

    avg_length = sample_strings.str.len().mean()
    if avg_length > 50:
        return {
            "semantic_type": "text",
            "confidence": 0.85,
            "reasons": [f"Free-form unstructured text with high average string length ({avg_length:.1f} characters)."]
        }

    return {
        "semantic_type": "text",
        "confidence": 0.70,
        "reasons": ["High-cardinality discrete text entries."]
    }


def detect_column_type(series: pd.Series) -> str:
    """
    Backward-compatible string-returning semantic type detector.
    """
    result = classify_column_semantics(series)
    return result["semantic_type"]


# =============================================================================
# TASK 4 — Production-Grade Dataset Profiling
# =============================================================================

def profile_dataset(df: pd.DataFrame) -> dict:
    """
    Exhaustive dataset profile generation:
    - Retains all existing frontend response fields.
    - Exposes semantic classification confidence and supporting reasons.
    - Captures data quality warnings (missingness > 50%, zero variance, near constant, duplicate rows).
    - Guarantees valid JSON serialization with zero unescaped NaN or Infinity.
    """
    total_rows = len(df)
    total_columns = len(df.columns)

    if total_rows == 0:
        return sanitize_for_json({
            "overview": {
                "total_rows": 0,
                "total_columns": total_columns,
                "missing_values": 0,
                "duplicate_rows": 0,
                "duplicate_percentage": 0.0,
                "warnings": ["The dataset is completely empty (0 rows)."]
            },
            "columns": []
        })

    missing_values = int(df.isnull().sum().sum())
    duplicate_rows = int(df.duplicated().sum())
    duplicate_pct = round(duplicate_rows / total_rows * 100, 2) if total_rows > 0 else 0.0

    column_profiles = []
    overall_warnings = []

    if duplicate_pct > 10.0:
        overall_warnings.append(f"High duplicate row frequency ({duplicate_pct}%). Consider evaluating deduplication.")

    load_meta = getattr(df, "attrs", {}).get("load_metadata") or {}
    overrides = getattr(df, "attrs", {}).get("overrides") or {}
    role_overrides = overrides.get("role_overrides") or {}
    column_renames = overrides.get("column_renames") or {}
    inconsistent_by_col = (load_meta.get("missing_info") or {}).get("inconsistent_by_col") or {}

    v4_roles = infer_columns_types_and_roles(df, role_overrides=role_overrides)

    for column in df.columns:
        col_str = str(column)
        series = df[column]
        missing_count = int(series.isnull().sum())
        non_null_count = total_rows - missing_count
        missing_pct = round(missing_count / total_rows * 100, 2) if total_rows > 0 else 0.0
        unique_count = int(series.nunique())
        cardinality_ratio = round(unique_count / non_null_count, 4) if non_null_count > 0 else 0.0

        classification = classify_column_semantics(series)
        column_type = classification["semantic_type"]
        confidence = classification["confidence"]
        reasons = classification["reasons"]

        v4_info = v4_roles.get(col_str, {})
        g_type = v4_info.get("type", column_type)
        g_role = v4_info.get("role", "dimension")
        g_conf = v4_info.get("confidence", confidence)
        g_ev = v4_info.get("evidence", reasons)
        v4_num_series = v4_info.get("numeric_series")

        # Keep backward-compatible semantic_type consistent with evidence-based role/type
        if g_role == "identifier" and column_type != "numeric":
            column_type = "identifier"
        elif g_role == "date":
            column_type = "datetime" if g_type in ("datetime", "date") else "temporal"
        elif g_type in ("integer", "float", "currency", "percent", "geo") and column_type not in ("binary", "mixed"):
            column_type = "numeric"
        elif g_type == "boolean" and column_type != "binary":
            column_type = "boolean"
        elif g_type == "categorical":
            column_type = "categorical"

        col_warnings = []
        if missing_pct >= 50.0:
            col_warnings.append(f"Severe missing rate ({missing_pct}%).")
        if unique_count <= 1:
            col_warnings.append("Constant column (zero variance).")
        elif non_null_count > 10 and cardinality_ratio <= 0.01 and unique_count <= 2:
            col_warnings.append("Near-constant column (over 95% single-value dominance).")

        # Potential numeric representation warning in text columns
        if column_type in ("text", "mixed"):
            cleaned_num = pd.to_numeric(series.dropna().astype(str).str.replace(",", "", regex=False), errors="coerce")
            num_ratio = cleaned_num.notna().sum() / non_null_count if non_null_count > 0 else 0.0
            if num_ratio >= 0.70:
                col_warnings.append(
                    f"{int(num_ratio * 100)}% of non-null entries appear numeric. Preserved as text to avoid silent truncation."
                )

        sample_vals = [
            str(val)[:120]
            for val in series.dropna().head(5).tolist()
        ]

        profile: Dict[str, Any] = {
            "column": col_str,
            "display_name": column_renames.get(col_str, col_str),
            "data_type": str(series.dtype),
            "type": g_type,
            "role": g_role,
            "confidence": g_conf,
            "evidence": g_ev,
            "semantic_type": column_type,
            "semantic_confidence": confidence,
            "semantic_reasons": reasons,
            "missing_count": missing_count,
            "missing_percentage": missing_pct,
            "type_inconsistent_count": int(inconsistent_by_col.get(col_str, 0)),
            "unique_count": unique_count,
            "cardinality_ratio": cardinality_ratio,
            "sample_values": sample_vals,
            "is_constant": unique_count <= 1,
            "is_near_constant": (unique_count <= 1) or (
                non_null_count > 0 and (series.value_counts().max() / non_null_count >= 0.95)
            ),
            "is_potential_identifier": g_role == "identifier",
            "warnings": col_warnings
        }

        # Numeric Statistics (using currency/percent-stripped numeric series if available)
        if column_type in ("numeric", "temporal", "binary") or g_type in ("currency", "percent", "integer", "float"):
            numeric = (
                pd.to_numeric(v4_num_series, errors="coerce").dropna()
                if v4_num_series is not None
                else pd.to_numeric(series, errors="coerce").dropna()
            )
            numeric = numeric[~np.isinf(numeric)]

            if not numeric.empty:
                mean_val = float(numeric.mean())
                median_val = float(numeric.median())
                std_val = float(numeric.std(ddof=1)) if len(numeric) > 1 else 0.0

                profile["statistics"] = {
                    "min": float(numeric.min()),
                    "max": float(numeric.max()),
                    "mean": round(mean_val, 4) if not math.isnan(mean_val) else 0.0,
                    "median": round(median_val, 4) if not math.isnan(median_val) else 0.0,
                    "std": round(std_val, 4) if not math.isnan(std_val) else 0.0
                }
            else:
                profile["statistics"] = None
        else:
            profile["statistics"] = None

        # Categorical / Discrete Top Values
        if column_type in ("categorical", "text", "binary", "boolean", "mixed"):
            top_counts = (
                series.dropna()
                .astype(str)
                .value_counts()
                .head(10)
            )

            profile["top_values"] = [
                {
                    "value": str(val)[:100],
                    "count": int(cnt)
                }
                for val, cnt in top_counts.items()
            ]
        else:
            profile["top_values"] = None

        # Datetime Minimum and Maximum
        if column_type in ("datetime", "temporal"):
            try:
                parsed_dates = pd.to_datetime(series.dropna(), errors="coerce").dropna()
                if not parsed_dates.empty:
                    profile["datetime_range"] = {
                        "min": str(parsed_dates.min()),
                        "max": str(parsed_dates.max())
                    }
            except Exception:
                profile["datetime_range"] = None

        column_profiles.append(profile)

    health = compute_data_health_score(df, column_profiles, inconsistent_by_col=inconsistent_by_col)
    archetype = infer_dataset_archetype(column_profiles, total_rows)
    factual_summary = build_factual_summary(column_profiles)

    result: Dict[str, Any] = {
        "overview": {
            "total_rows": total_rows,
            "total_columns": total_columns,
            "missing_values": missing_values,
            "duplicate_rows": duplicate_rows,
            "duplicate_percentage": duplicate_pct,
            "warnings": overall_warnings,
            "health_score": health["score"],
            "archetype": archetype,
            "factual_summary": factual_summary,
        },
        "columns": column_profiles,
        "health": health,
        "archetype": archetype,
        "factual_summary": factual_summary,
        "header_info": load_meta.get("header_info"),
        "parse_warnings": load_meta.get("parse_warnings") or [],
        "sheets": load_meta.get("sheets"),
        "selected_sheet": load_meta.get("selected_sheet"),
        "missing_info": load_meta.get("missing_info"),
        "overrides": overrides,
    }
    result["defaults"] = choose_defaults(result)

    return sanitize_for_json(result)
