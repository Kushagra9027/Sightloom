"""
Centralized configuration for Sightloom profiling, ingestion, header detection,
missing-value normalization, role inference, health scoring, and default selection.

All heuristics and thresholds live here (no magic numbers scattered across modules).
No dataset-specific column names, dataset names, or domain vocabularies are permitted.
"""

from typing import Dict, List, Set

# =============================================================================
# 1. HEADER DETECTION CONFIGURATION
# =============================================================================
HEADER_DETECTION_CONFIG: Dict[str, float] = {
    "confidence_threshold": 0.62,       # Below this, prompt user with header banner
    "sample_rows": 40,                  # Rows below candidate header to inspect
    "weight_type_disagreement": 0.42,   # First row text while column below is numeric/date
    "weight_uniqueness": 0.20,          # All non-empty cells in first row are unique
    "weight_non_recurrence": 0.20,      # First row values do not reappear in data rows
    "weight_name_likeness": 0.18,       # Short, non-numeric-only, identifier-like labels
    "max_header_cell_length": 64,       # Longer strings are unlikely to be headers
    "xlsx_max_scan_rows": 12,           # Top N rows scanned in XLSX to locate header row
}

# =============================================================================
# 2. INGESTION & DIALECT CONFIGURATION
# =============================================================================
INGESTION_CONFIG = {
    "candidate_delimiters": [",", ";", "\t", "|"],
    "candidate_encodings": [
        ("utf-8-sig", False),
        ("utf-8", False),
        ("cp1252", True),
        ("latin-1", True),
        ("iso-8859-1", True),
    ],
    "candidate_quotes": ['"', "'"],
    "max_warnings": 50,
    "sample_bytes_for_dialect": 65536,
    "date_formats": [
        "%Y-%m-%d",
        "%Y/%m/%d",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S",
        "%d-%m-%Y",
        "%d/%m/%Y",
        "%m/%d/%Y",
        "%m-%d-%Y",
        "%d.%m.%Y",
    ],
}

# =============================================================================
# 3. MISSING-VALUE DETECTION CONFIGURATION
# =============================================================================
DEFAULT_MISSING_TOKENS: List[str] = [
    "",
    "?",
    "na",
    "n/a",
    "null",
    "none",
    "nan",
    "-",
    "--",
]

MISSING_DETECTION_CONFIG = {
    "outlier_token_max_freq_ratio": 0.05,   # Non-parseable token <= 5% of col in numeric/date col
    "min_parseable_ratio_for_outlier": 0.85,  # Rest of column >= 85% parseable as numeric/date
}

# =============================================================================
# 4. EVIDENCE-BASED TYPING & ROLE CONFIGURATION
# =============================================================================
ROLE_CONFIG = {
    "identifier_unique_ratio": 0.95,
    "identifier_min_rows": 10,
    "dimension_max_cardinality": 50,
    "dimension_max_unique_ratio": 0.10,
    "free_text_min_avg_len": 32,
    "free_text_min_unique_ratio": 0.50,
    "target_max_cardinality": 12,
    "weight_min_unique_ratio": 0.30,
    "weight_max_abs_corr": 0.15,        # Low correlation with other measures
    "type_parse_threshold": 0.80,
    "geo_lat_range": (-90.0, 90.0),
    "geo_lon_range": (-180.0, 180.0),
    # Weak structural name hints (low-weight tiebreakers, never overrides strong data evidence)
    "weak_id_tokens": {"id", "uuid", "guid", "key", "pk", "code"},
    "weak_date_tokens": {"date", "time", "timestamp", "datetime", "created", "updated", "at"},
    "weak_weight_tokens": {"weight", "wt", "fnlwgt", "freq", "sample_weight"},
    "weak_rate_tokens": {"rate", "ratio", "pct", "percent", "percentage", "age", "avg", "mean", "score", "index", "price", "unit_price"},
    "weak_sum_tokens": {"count", "qty", "quantity", "units", "total", "amount", "sum", "volume", "revenue", "sales"},
    "weak_lat_tokens": {"lat", "latitude"},
    "weak_lon_tokens": {"lon", "lng", "longitude"},
}

# =============================================================================
# 5. DATA HEALTH SCORE CONFIGURATION
# =============================================================================
HEALTH_SCORE_CONFIG: Dict[str, float] = {
    "weight_missing": 40.0,
    "weight_duplicates": 25.0,
    "weight_type_inconsistent": 20.0,
    "weight_outliers": 15.0,
    "iqr_multiplier": 1.5,
    "min_score": 0.0,
}

# =============================================================================
# 6. AGGREGATION & FORMATTING CONFIGURATION
# =============================================================================
AGGREGATION_CONFIG = {
    "default_top_n": 15,
    "max_top_n": 100,
    "default_include_missing_distributions": True,
    "default_include_missing_aggregates": False,
}

# Weak name-based hint sets exported as frozensets
WEAK_HINTS: Dict[str, Set[str]] = {
    "id": set(ROLE_CONFIG["weak_id_tokens"]),
    "date": set(ROLE_CONFIG["weak_date_tokens"]),
    "weight": set(ROLE_CONFIG["weak_weight_tokens"]),
    "rate": set(ROLE_CONFIG["weak_rate_tokens"]),
    "sum": set(ROLE_CONFIG["weak_sum_tokens"]),
    "lat": set(ROLE_CONFIG["weak_lat_tokens"]),
    "lon": set(ROLE_CONFIG["weak_lon_tokens"]),
}
