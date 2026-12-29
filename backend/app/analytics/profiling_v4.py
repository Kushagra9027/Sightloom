"""
Sightloom V4 Data Correctness Engine:
- Missing-value token normalization & low-frequency outlier token detection
- Granular evidence-based column typing & role inference
- Weighted Data Health Score (floor, never 100 with non-zero penalties)
- Coarse dataset archetype inference (plain text, no confidence %)
- Smart default metric/dimension/time selection: choose_defaults(profile)
- Factual column summary string
"""

import math
import re
from typing import Any, Dict, List, Optional, Set, Tuple

import numpy as np
import pandas as pd

from app.analytics.profiling_config import (
    DEFAULT_MISSING_TOKENS,
    HEALTH_SCORE_CONFIG,
    INGESTION_CONFIG,
    MISSING_DETECTION_CONFIG,
    ROLE_CONFIG,
    WEAK_HINTS,
)

_CURRENCY_RE = re.compile(r"^[\s]*[$€£¥₹]\s*[+-]?[\d,]+(\.\d+)?$|^[+-]?[\d,]+(\.\d+)?\s*[$€£¥₹]$")
_PERCENT_RE = re.compile(r"^[+-]?[\d,]+(\.\d+)?\s*%$")
_TIME_ONLY_RE = re.compile(r"^\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(\s*[APap][Mm])?$")
_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")
_HEX_HASH_RE = re.compile(r"^[0-9a-fA-F]{32}$|^[0-9a-fA-F]{40}$|^[0-9a-fA-F]{64}$")
_JSON_RE = re.compile(r"^\s*(\{.*\}|\[.*\])\s*$")


# =============================================================================
# 1. MISSING-VALUE DETECTION & NORMALIZATION
# =============================================================================

def normalize_missing_values(
    df: pd.DataFrame,
    custom_tokens: Optional[List[str]] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Replaces default or user-configured missing tokens (case-insensitive, trimmed)
    with np.nan, and detects low-frequency unparseable outlier tokens in otherwise
    numeric/date columns (marking them np.nan and recording type-inconsistent counts).
    """
    df = df.copy()
    tokens_list = custom_tokens if custom_tokens is not None else DEFAULT_MISSING_TOKENS
    token_set: Set[str] = {str(t).strip().lower() for t in tokens_list}
    token_set.add("")  # Always treat empty string as missing

    inconsistent_by_col: Dict[str, int] = {}
    detected_outlier_tokens: Dict[str, List[str]] = {}
    total_inconsistent_cells = 0

    max_freq_ratio = MISSING_DETECTION_CONFIG["outlier_token_max_freq_ratio"]
    min_parse_ratio = MISSING_DETECTION_CONFIG["min_parseable_ratio_for_outlier"]

    for col in df.columns:
        series = df[col]
        if pd.api.types.is_numeric_dtype(series) or pd.api.types.is_bool_dtype(series) or pd.api.types.is_datetime64_any_dtype(series):
            inconsistent_by_col[str(col)] = 0
            continue

        # Convert string/object column: strip and check token_set
        str_vals = series.map(lambda v: v.strip() if isinstance(v, str) else v)
        is_token_missing = str_vals.map(
            lambda v: True if (v is None or (isinstance(v, float) and np.isnan(v)) or str(v).strip().lower() in token_set) else False
        )
        cleaned = str_vals.mask(is_token_missing, np.nan)

        # Check for low-frequency non-parseable outlier tokens in otherwise numeric or date columns
        non_null = cleaned.dropna()
        col_inconsistent = 0
        if len(non_null) >= 10:
            non_null_str = non_null.astype(str).str.strip()
            # Test numeric parseability (stripping commas, currency, %)
            num_stripped = non_null_str.str.replace(r"[$€£¥₹%,\s]", "", regex=True)
            num_parsed = pd.to_numeric(num_stripped, errors="coerce")
            num_ratio = float(num_parsed.notna().mean())

            bad_mask = None
            if num_ratio >= min_parse_ratio and num_ratio < 1.0:
                bad_mask = num_parsed.isna()
            else:
                # Test date parseability
                dt_parsed = pd.to_datetime(non_null_str, errors="coerce", format="mixed")
                dt_ratio = float(dt_parsed.notna().mean())
                if dt_ratio >= min_parse_ratio and dt_ratio < 1.0:
                    bad_mask = dt_parsed.isna()

            if bad_mask is not None and bad_mask.any():
                bad_vals = non_null_str[bad_mask]
                vc = bad_vals.value_counts()
                outlier_toks = [
                    tok for tok, cnt in vc.items()
                    if (cnt / len(non_null)) <= max_freq_ratio
                ]
                if outlier_toks:
                    outlier_set = set(outlier_toks)
                    is_outlier_token = cleaned.map(lambda v: isinstance(v, str) and v.strip() in outlier_set)
                    col_inconsistent = int(is_outlier_token.sum())
                    cleaned = cleaned.mask(is_outlier_token, np.nan)
                    detected_outlier_tokens[str(col)] = outlier_toks

        inconsistent_by_col[str(col)] = col_inconsistent
        total_inconsistent_cells += col_inconsistent
        df[col] = cleaned

    return df, {
        "tokens_used": sorted(token_set),
        "inconsistent_by_col": inconsistent_by_col,
        "total_inconsistent_cells": total_inconsistent_cells,
        "detected_outlier_tokens": detected_outlier_tokens,
    }


# =============================================================================
# 2. DATE PARSING HELPER (ISO, D/M/Y vs M/D/Y disambiguation, Epoch)
# =============================================================================

def parse_dates_smart(series: pd.Series) -> Tuple[pd.Series, Optional[str]]:
    """
    Attempts ISO, D/M/Y vs M/D/Y (disambiguated by value range), explicit formats,
    and Unix epoch timestamps (seconds or milliseconds).
    Returns (parsed_datetime_series, detected_format_label).
    """
    non_null = series.dropna()
    if non_null.empty:
        return pd.to_datetime(series, errors="coerce"), None

    # Check numeric epoch timestamps only if column values are in plausible 1990-2040 epoch range
    if pd.api.types.is_numeric_dtype(non_null):
        s_min, s_max = float(non_null.min()), float(non_null.max())
        if 631_152_000 <= s_min and s_max <= 2_524_608_000:  # seconds (1990-2050)
            return pd.to_datetime(series, unit="s", errors="coerce"), "epoch_s"
        if 631_152_000_000 <= s_min and s_max <= 2_524_608_000_000:  # ms
            return pd.to_datetime(series, unit="ms", errors="coerce"), "epoch_ms"
        return pd.Series(pd.NaT, index=series.index), None

    str_s = non_null.astype(str).str.strip()
    # Try ISO / explicit formats first
    for fmt in INGESTION_CONFIG["date_formats"]:
        try:
            attempt = pd.to_datetime(str_s.head(80), format=fmt, errors="coerce")
            if float(attempt.notna().mean()) >= 0.85:
                full = pd.to_datetime(series.astype(str).str.strip(), format=fmt, errors="coerce")
                return full, fmt
        except Exception:
            continue

    # Disambiguate D/M/Y vs M/D/Y by checking if first component > 12 or second component > 12
    p_mdy = pd.to_datetime(str_s.head(100), errors="coerce", dayfirst=False)
    p_dmy = pd.to_datetime(str_s.head(100), errors="coerce", dayfirst=True)
    r_mdy = float(p_mdy.notna().mean())
    r_dmy = float(p_dmy.notna().mean())

    use_dayfirst = r_dmy > r_mdy
    best_ratio = max(r_mdy, r_dmy)
    if best_ratio >= 0.75:
        full = pd.to_datetime(series, errors="coerce", dayfirst=use_dayfirst)
        return full, ("dayfirst" if use_dayfirst else "monthfirst")

    return pd.Series(pd.NaT, index=series.index), None


# =============================================================================
# 3. EVIDENCE-BASED COLUMN TYPING & ROLE INFERENCE
# =============================================================================

def _tokenize_name(col_name: str) -> Set[str]:
    return {t for t in re.split(r"[_\s.\-]+", str(col_name).strip().lower()) if t}


def _infer_granular_type(series: pd.Series, col_name: str) -> Tuple[str, Optional[pd.Series], List[str]]:
    """
    Infers granular type: integer, float, boolean, categorical, text, date, datetime,
    time, currency, percent, geo, json.
    Also returns a numeric-coerced series if currency/percent/string-numeric was stripped.
    """
    non_null = series.dropna()
    if non_null.empty:
        return "text", None, ["Column has no non-null values"]

    tokens = _tokenize_name(col_name)
    evidence: List[str] = []

    if pd.api.types.is_bool_dtype(series):
        return "boolean", None, ["Native boolean dtype"]

    if pd.api.types.is_datetime64_any_dtype(series):
        has_time = bool((non_null.dt.hour != 0).any() or (non_null.dt.minute != 0).any())
        return ("datetime" if has_time else "date"), None, ["Native datetime64 dtype"]

    # Numeric native
    if pd.api.types.is_numeric_dtype(series):
        num = pd.to_numeric(non_null, errors="coerce").dropna()
        if num.empty:
            return "text", None, ["No valid numeric values"]
        u_vals = set(num.unique())
        if u_vals.issubset({0, 1, 0.0, 1.0}) and len(u_vals) <= 2:
            return "boolean", num, ["Binary numeric values {0, 1}"]

        s_min, s_max = float(num.min()), float(num.max())
        # Geo lat/lon check: ONLY when both range AND weak name hint agree
        if tokens & WEAK_HINTS["lat"] and ROLE_CONFIG["geo_lat_range"][0] <= s_min and s_max <= ROLE_CONFIG["geo_lat_range"][1]:
            return "geo", num, [f"Values in latitude range [{s_min:.2f}, {s_max:.2f}] and name matches latitude hint"]
        if tokens & WEAK_HINTS["lon"] and ROLE_CONFIG["geo_lon_range"][0] <= s_min and s_max <= ROLE_CONFIG["geo_lon_range"][1]:
            return "geo", num, [f"Values in longitude range [{s_min:.2f}, {s_max:.2f}] and name matches longitude hint"]

        is_int = bool((num % 1 == 0).all())
        return ("integer" if is_int else "float"), num, [f"Native numeric ({'integer' if is_int else 'float'})"]

    # String / object inspection
    str_s = non_null.astype(str).str.strip()
    sample = str_s.head(100)
    u_lower = set(sample.str.lower().unique())
    if len(u_lower) <= 2 and (u_lower.issubset({"true", "false"}) or u_lower.issubset({"yes", "no"}) or u_lower.issubset({"y", "n"})):
        return "boolean", None, ["Boolean string values"]

    # JSON / object check
    if float(sample.map(lambda v: bool(_JSON_RE.match(v))).mean()) >= 0.80:
        return "json", None, ["Values match JSON object/array syntax"]

    # Time-only check
    if float(sample.map(lambda v: bool(_TIME_ONLY_RE.match(v))).mean()) >= 0.85:
        return "time", None, ["Values match HH:MM(:SS) time format"]

    # Currency check
    if float(sample.map(lambda v: bool(_CURRENCY_RE.match(v))).mean()) >= ROLE_CONFIG["type_parse_threshold"]:
        stripped = pd.to_numeric(str_s.str.replace(r"[$€£¥₹,\s]", "", regex=True), errors="coerce")
        if float(stripped.notna().mean()) >= ROLE_CONFIG["type_parse_threshold"]:
            return "currency", stripped, ["Currency symbols detected and stripped for numeric analysis"]

    # Percent check
    if float(sample.map(lambda v: bool(_PERCENT_RE.match(v))).mean()) >= ROLE_CONFIG["type_parse_threshold"]:
        stripped = pd.to_numeric(str_s.str.replace(r"[%,\s]", "", regex=True), errors="coerce")
        if float(stripped.notna().mean()) >= ROLE_CONFIG["type_parse_threshold"]:
            return "percent", stripped, ["Percent symbols detected and stripped for numeric analysis"]

    # Plain numeric stored as string (preserve leading-zero codes like zip/postal!)
    has_leading_zeros = bool(sample.map(lambda s: len(s) > 1 and s.startswith("0") and not s.startswith("0.") and s.isdigit()).any())
    if not has_leading_zeros:
        stripped = pd.to_numeric(str_s.str.replace(",", "", regex=False), errors="coerce")
        if float(stripped.notna().mean()) >= ROLE_CONFIG["type_parse_threshold"]:
            valid = stripped.dropna()
            is_int = bool((valid % 1 == 0).all()) if not valid.empty else False
            return ("integer" if is_int else "float"), stripped, ["String values parse cleanly as numbers"]

    # Date / Datetime check
    parsed_dt, dt_fmt = parse_dates_smart(series)
    if float(parsed_dt.notna().sum()) / max(len(non_null), 1) >= ROLE_CONFIG["type_parse_threshold"]:
        valid_dt = parsed_dt.dropna()
        has_time = bool((valid_dt.dt.hour != 0).any() or (valid_dt.dt.minute != 0).any())
        return ("datetime" if has_time else "date"), None, [f"Parsed as calendar {'datetime' if has_time else 'date'} ({dt_fmt})"]

    # Categorical vs Text
    n_unique = non_null.nunique()
    u_ratio = n_unique / max(len(non_null), 1)
    avg_len = float(sample.str.len().mean())
    if n_unique <= ROLE_CONFIG["dimension_max_cardinality"] or u_ratio <= ROLE_CONFIG["dimension_max_unique_ratio"]:
        evidence.append(f"{n_unique} distinct categories ({u_ratio * 100:.1f}% unique)")
        return "categorical", None, evidence

    if avg_len >= ROLE_CONFIG["free_text_min_avg_len"]:
        evidence.append(f"Average string length {avg_len:.1f} chars")
        return "text", None, evidence

    return "categorical" if u_ratio < 0.50 else "text", None, [f"Cardinality {n_unique} ({u_ratio * 100:.1f}% unique)"]


def infer_columns_types_and_roles(
    df: pd.DataFrame,
    role_overrides: Optional[Dict[str, str]] = None,
) -> Dict[str, Dict[str, Any]]:
    """
    Infers {type, role, confidence, evidence[], numeric_series} for every column in df,
    using cross-column correlations to detect weight-candidate and target-candidate roles.
    """
    role_overrides = role_overrides or {}
    total_rows = len(df)
    prelim: Dict[str, Dict[str, Any]] = {}
    numeric_df_cols: Dict[str, pd.Series] = {}

    for col in df.columns:
        col_str = str(col)
        series = df[col]
        g_type, num_s, type_ev = _infer_granular_type(series, col_str)
        prelim[col_str] = {
            "type": g_type,
            "numeric_series": num_s,
            "evidence": list(type_ev),
        }
        if g_type in ("integer", "float", "currency", "percent") and num_s is not None:
            numeric_df_cols[col_str] = pd.to_numeric(num_s, errors="coerce")

    # Compute pairwise numeric correlation matrix once (for weight-candidate check)
    corr_max_abs: Dict[str, float] = {}
    if len(numeric_df_cols) >= 2:
        num_df = pd.DataFrame(numeric_df_cols)
        corr_mat = num_df.corr().abs()
        for c in corr_mat.columns:
            others = corr_mat[c].drop(index=c, errors="ignore").dropna()
            corr_max_abs[c] = float(others.max()) if not others.empty else 0.0

    results: Dict[str, Dict[str, Any]] = {}
    for col in df.columns:
        col_str = str(col)
        series = df[col]
        non_null = series.dropna()
        n_non_null = len(non_null)
        n_unique = int(non_null.nunique()) if n_non_null > 0 else 0
        u_ratio = (n_unique / n_non_null) if n_non_null > 0 else 0.0
        tokens = _tokenize_name(col_str)
        info = prelim[col_str]
        g_type = info["type"]
        num_s = info["numeric_series"]
        ev = list(info["evidence"])

        role = "dimension"
        conf = 0.80

        if g_type in ("date", "datetime", "time"):
            role = "date"
            conf = 0.92
            ev.append("Temporal values suitable for time-series axis")

        elif g_type == "geo":
            role = "dimension"
            conf = 0.85
            ev.append("Geographic coordinate")

        elif g_type == "json":
            role = "free-text"
            conf = 0.85
            ev.append("Structured JSON/object payload")

        elif g_type == "boolean":
            # Binary column: potential target-candidate if dataset has measures
            role = "target-candidate" if len(numeric_df_cols) >= 1 else "dimension"
            conf = 0.80
            ev.append("Binary distribution (2 distinct states)")

        elif g_type in ("integer", "float", "currency", "percent") and num_s is not None:
            valid_num = num_s.dropna()
            std_val = float(valid_num.std(ddof=1)) if len(valid_num) > 1 else 0.0
            s_min = float(valid_num.min()) if not valid_num.empty else 0.0

            # Check monotonic integer sequence -> identifier
            is_monotonic_seq = False
            if g_type == "integer" and len(valid_num) >= ROLE_CONFIG["identifier_min_rows"]:
                arr = np.sort(valid_num.to_numpy())
                diffs = np.diff(arr)
                if len(diffs) > 0 and (diffs == 1).all():
                    is_monotonic_seq = True

            if is_monotonic_seq:
                role = "identifier"
                conf = 0.96
                ev.append("Monotonic integer sequence (+1 step)")
            elif u_ratio >= ROLE_CONFIG["identifier_unique_ratio"] and n_non_null >= ROLE_CONFIG["identifier_min_rows"] and (
                g_type == "integer" or bool(tokens & WEAK_HINTS["id"])
            ):
                role = "identifier"
                conf = 0.90 if (tokens & WEAK_HINTS["id"]) else 0.82
                ev.append(f"Near-unique integer values ({u_ratio * 100:.1f}% unique)")
            elif (
                u_ratio >= ROLE_CONFIG["weight_min_unique_ratio"]
                and s_min > 0
                and corr_max_abs.get(col_str, 0.0) <= ROLE_CONFIG["weight_max_abs_corr"]
                and bool(tokens & WEAK_HINTS["weight"])
            ):
                role = "weight-candidate"
                conf = 0.86
                ev.append("Always positive, high-cardinality, near-zero correlation with measures (sampling weight)")
            elif (
                g_type == "integer"
                and u_ratio >= 0.45
                and s_min > 0
                and corr_max_abs.get(col_str, 1.0) <= 0.08
                and n_non_null >= 50
                and float(valid_num.max()) > 10_000
                and not bool(tokens & WEAK_HINTS["sum"])
            ):
                # Purely statistical weight/ID-like high-cardinality positive integer with zero correlation
                role = "weight-candidate"
                conf = 0.72
                ev.append(f"High-cardinality positive integer (max {valid_num.max():,.0f}) uncorrelated with other measures")
            elif n_unique <= 2 or (
                g_type == "integer" and n_unique <= 10 and u_ratio <= 0.10 and not (tokens & WEAK_HINTS["sum"])
            ):
                role = "dimension"
                conf = 0.85
                ev.append(f"Low-cardinality discrete integer code ({n_unique} distinct values)")
            elif std_val > 0:
                role = "measure"
                conf = 0.92
                ev.append(f"Quantitative spread (std={std_val:,.2f})")
            else:
                role = "dimension"
                conf = 0.75
                ev.append("Zero-variance constant numeric column")

        else:
            # Categorical or text
            sample_str = non_null.astype(str).head(50)
            is_uuid_or_hash = bool(
                sample_str.map(lambda s: bool(_UUID_RE.match(s) or _HEX_HASH_RE.match(s))).all()
            ) if not sample_str.empty else False
            avg_len = float(sample_str.str.len().mean()) if not sample_str.empty else 0.0

            if is_uuid_or_hash:
                role = "identifier"
                conf = 0.98
                ev.append("Values match UUID/hex hash pattern")
            elif u_ratio >= ROLE_CONFIG["identifier_unique_ratio"] and n_non_null >= ROLE_CONFIG["identifier_min_rows"] and avg_len <= 32:
                role = "identifier"
                conf = 0.88 if (tokens & WEAK_HINTS["id"]) else 0.78
                ev.append(f"High uniqueness ({u_ratio * 100:.1f}%) with short discrete tokens")
            elif avg_len >= ROLE_CONFIG["free_text_min_avg_len"] and u_ratio >= ROLE_CONFIG["free_text_min_unique_ratio"]:
                role = "free-text"
                conf = 0.88
                ev.append(f"Long unstructured strings (avg {avg_len:.1f} chars)")
            elif 2 <= n_unique <= ROLE_CONFIG["target_max_cardinality"] and u_ratio <= 0.05 and len(numeric_df_cols) >= 1 and total_rows >= 30 and n_unique == 2:
                role = "target-candidate"
                conf = 0.76
                ev.append("Binary discrete outcome candidate")
            else:
                role = "dimension"
                conf = 0.88 if n_unique <= ROLE_CONFIG["dimension_max_cardinality"] else 0.72
                ev.append(f"Discrete grouping dimension ({n_unique} distinct values)")

        # Apply user override if present
        user_role = role_overrides.get(col_str)
        if user_role:
            ev.append(f"Role overridden by user from '{role}' to '{user_role}'")
            role = user_role
            conf = 1.0

        results[col_str] = {
            "type": g_type,
            "role": role,
            "confidence": round(conf, 2),
            "evidence": ev,
            "numeric_series": num_s,
        }

    return results


# =============================================================================
# 4. DATA HEALTH SCORE (Capped, Weighted Penalties, Floor Rule)
# =============================================================================

def compute_data_health_score(
    df: pd.DataFrame,
    column_profiles: List[Dict[str, Any]],
    inconsistent_by_col: Optional[Dict[str, int]] = None,
) -> Dict[str, Any]:
    """
    Score = 100 minus capped weighted penalties:
      - missing cells (weight 40)
      - duplicate rows (weight 25)
      - type-inconsistent cells (weight 20)
      - outlier share in measures by IQR/MAD (weight 15)
    Uses math.floor and guarantees score < 100 whenever ANY penalty is non-zero.
    """
    total_rows = len(df)
    total_cols = len(df.columns)
    total_cells = max(total_rows * total_cols, 1)
    inconsistent_by_col = inconsistent_by_col or {}

    # 1. Missing cells
    missing_cells = int(df.isnull().sum().sum())
    missing_ratio = missing_cells / total_cells
    missing_pts = min(HEALTH_SCORE_CONFIG["weight_missing"], missing_ratio * HEALTH_SCORE_CONFIG["weight_missing"])
    if missing_cells > 0 and missing_pts < 0.05:
        missing_pts = 0.05
    missing_cols = [c["column"] for c in column_profiles if (c.get("missing_count") or 0) > 0]

    # 2. Duplicate rows
    duplicate_rows = int(df.duplicated().sum()) if total_rows > 0 else 0
    dup_ratio = (duplicate_rows / total_rows) if total_rows > 0 else 0.0
    dup_pts = min(HEALTH_SCORE_CONFIG["weight_duplicates"], dup_ratio * HEALTH_SCORE_CONFIG["weight_duplicates"])
    if duplicate_rows > 0 and dup_pts < 0.1:
        dup_pts = 0.1

    # 3. Type-inconsistent cells
    inconsistent_cells = sum(inconsistent_by_col.values())
    inc_ratio = inconsistent_cells / total_cells
    inc_pts = min(HEALTH_SCORE_CONFIG["weight_type_inconsistent"], inc_ratio * HEALTH_SCORE_CONFIG["weight_type_inconsistent"])
    if inconsistent_cells > 0 and inc_pts < 0.05:
        inc_pts = 0.05
    inc_cols = [col for col, cnt in inconsistent_by_col.items() if cnt > 0]

    # 4. Outlier share in measure columns by IQR
    measure_cols = [c["column"] for c in column_profiles if c.get("role") == "measure"]
    outlier_cells = 0
    measure_total_cells = 0
    outlier_cols: List[str] = []
    iqr_mult = HEALTH_SCORE_CONFIG["iqr_multiplier"]

    for col in measure_cols:
        s = pd.to_numeric(df[col], errors="coerce").dropna()
        if len(s) < 8:
            continue
        measure_total_cells += len(s)
        q1 = float(s.quantile(0.25))
        q3 = float(s.quantile(0.75))
        iqr = q3 - q1
        if iqr > 0:
            lower = q1 - iqr_mult * iqr
            upper = q3 + iqr_mult * iqr
            n_out = int(((s < lower) | (s > upper)).sum())
            if n_out > 0:
                outlier_cells += n_out
                outlier_cols.append(col)

    outlier_ratio = (outlier_cells / measure_total_cells) if measure_total_cells > 0 else 0.0
    outlier_pts = min(HEALTH_SCORE_CONFIG["weight_outliers"], outlier_ratio * HEALTH_SCORE_CONFIG["weight_outliers"])
    if outlier_cells > 0 and outlier_pts < 0.05:
        outlier_pts = 0.05

    total_penalty = missing_pts + dup_pts + inc_pts + outlier_pts
    raw_score = max(0.0, 100.0 - total_penalty)
    score = int(math.floor(raw_score))
    if total_penalty > 0 and score >= 100:
        score = 99

    penalties = [
        {
            "name": "missing_cells",
            "label": "Missing Cells",
            "value": missing_cells,
            "weight": HEALTH_SCORE_CONFIG["weight_missing"],
            "points": round(missing_pts, 2),
            "affectedColumns": missing_cols,
        },
        {
            "name": "duplicate_rows",
            "label": "Duplicate Rows",
            "value": duplicate_rows,
            "weight": HEALTH_SCORE_CONFIG["weight_duplicates"],
            "points": round(dup_pts, 2),
            "affectedColumns": [],
        },
        {
            "name": "type_inconsistent",
            "label": "Type-Inconsistent Cells",
            "value": inconsistent_cells,
            "weight": HEALTH_SCORE_CONFIG["weight_type_inconsistent"],
            "points": round(inc_pts, 2),
            "affectedColumns": inc_cols,
        },
        {
            "name": "outliers",
            "label": "Measure Outliers (IQR)",
            "value": outlier_cells,
            "weight": HEALTH_SCORE_CONFIG["weight_outliers"],
            "points": round(outlier_pts, 2),
            "affectedColumns": outlier_cols,
        },
    ]

    return {"score": score, "penalties": penalties}


# =============================================================================
# 5. ARCHETYPE & FACTUAL SUMMARY
# =============================================================================

def infer_dataset_archetype(column_profiles: List[Dict[str, Any]], total_rows: int) -> str:
    """Infers coarse structural shape as plain text (no percentage confidence)."""
    roles = [c.get("role") for c in column_profiles]
    n_date = sum(1 for r in roles if r == "date")
    n_measure = sum(1 for r in roles if r == "measure")
    n_dim = sum(1 for r in roles if r == "dimension")
    n_id = sum(1 for r in roles if r == "identifier")

    if n_date >= 1 and n_id >= 1 and n_measure >= 1:
        return "Transactional"
    if n_date >= 1 and n_measure >= 1:
        return "Time-series"
    if n_date >= 1 and n_dim >= 1 and n_measure == 0:
        return "Event log"
    if n_measure >= 4 and n_dim <= 1:
        return "Numeric matrix"
    if n_dim >= max(2, n_measure * 2):
        return "Categorical / survey"
    return "Tabular dataset"


def build_factual_summary(column_profiles: List[Dict[str, Any]]) -> str:
    """
    Returns exact factual summary:
    '{N} columns: {a} numeric, {b} categorical, {c} date, {d} text'
    """
    n = len(column_profiles)
    num_cnt = sum(1 for c in column_profiles if c.get("type") in ("integer", "float", "currency", "percent", "geo"))
    cat_cnt = sum(1 for c in column_profiles if c.get("type") in ("categorical", "boolean"))
    date_cnt = sum(1 for c in column_profiles if c.get("type") in ("date", "datetime", "time"))
    text_cnt = max(0, n - num_cnt - cat_cnt - date_cnt)
    return f"{n} columns: {num_cnt} numeric, {cat_cnt} categorical, {date_cnt} date, {text_cnt} text"


# =============================================================================
# 6. SMART DEFAULT METRIC & VIEW SELECTION: choose_defaults(profile)
# =============================================================================

def _default_agg_for_measure(col_profile: Dict[str, Any]) -> Tuple[str, str]:
    """Chooses sum vs mean/median based on distribution and weak name hints."""
    name = col_profile.get("column", "")
    tokens = _tokenize_name(name)
    g_type = col_profile.get("type", "")
    stats = col_profile.get("statistics") or {}
    s_min = stats.get("min", 0)
    mean_v = stats.get("mean", 0)
    median_v = stats.get("median", 0)

    if g_type == "percent" or (tokens & WEAK_HINTS["rate"]):
        if median_v and mean_v and abs(mean_v) > abs(median_v) * 2.0:
            return "median", "Skewed rate/ratio column defaults to median"
        return "mean", "Rate, ratio, or bounded metric defaults to mean"

    if g_type == "currency" or (tokens & WEAK_HINTS["sum"]):
        if s_min >= 0:
            return "sum", "Non-negative additive quantity/amount defaults to sum"

    return "mean", "Continuous measure defaults to mean"


def choose_defaults(profile: Dict[str, Any]) -> Dict[str, Any]:
    """
    Selects sensible defaults from a dataset profile:
      - measure: '__row_count__' unless a valid role=='measure' exists (NEVER identifier or weight-candidate)
      - dimension: best role=='dimension' (moderate cardinality 2..20, low missingness)
      - timeColumn: best role=='date' (lowest missingness)
      - aggregation: 'count' for row count, else sum/mean/median per measure
      - alternatives: ranked alternate measures
      - reasons: explanation per choice
    """
    columns = profile.get("columns") or []

    # 1. Measure selection (strictly role == 'measure')
    measures = [
        c for c in columns
        if c.get("role") == "measure" and not c.get("is_constant")
    ]
    # Score measures: prefer low missingness, meaningful variance, non-id/non-weight
    def _measure_score(c: Dict[str, Any]) -> float:
        miss = float(c.get("missing_percentage") or 0.0)
        stats = c.get("statistics") or {}
        std = float(stats.get("std") or 0.0)
        spread_bonus = 15.0 if std > 0 else 0.0
        currency_bonus = 10.0 if c.get("type") in ("currency", "percent") else 0.0
        return (100.0 - miss) + spread_bonus + currency_bonus

    measures_sorted = sorted(measures, key=_measure_score, reverse=True)
    if measures_sorted:
        best_m = measures_sorted[0]
        measure_name = best_m["column"]
        agg, agg_reason = _default_agg_for_measure(best_m)
        m_reason = f"Selected measure '{measure_name}' ({agg_reason})"
        alternatives = [m["column"] for m in measures_sorted[1:5]]
    else:
        measure_name = "__row_count__"
        agg = "count"
        m_reason = "No non-identifier numeric measure found; defaulting to Row count"
        alternatives = []

    # 2. Dimension selection (prefer cardinality 2..20, low missingness)
    dims = [
        c for c in columns
        if c.get("role") in ("dimension", "target-candidate") and 2 <= (c.get("unique_count") or 0) <= 50
    ]

    def _dim_score(c: Dict[str, Any]) -> float:
        u = int(c.get("unique_count") or 0)
        miss = float(c.get("missing_percentage") or 0.0)
        card_score = 40.0 if 3 <= u <= 12 else (25.0 if 2 <= u <= 20 else 10.0)
        return card_score + (100.0 - miss)

    dims_sorted = sorted(dims, key=_dim_score, reverse=True)
    dimension_name = dims_sorted[0]["column"] if dims_sorted else None
    d_reason = (
        f"Selected '{dimension_name}' ({dims_sorted[0].get('unique_count')} categories, {dims_sorted[0].get('missing_percentage')}% missing)"
        if dims_sorted else "No suitable categorical dimension available"
    )

    # 3. Time column selection
    dates = [c for c in columns if c.get("role") == "date"]
    dates_sorted = sorted(dates, key=lambda c: float(c.get("missing_percentage") or 0.0))
    time_col = dates_sorted[0]["column"] if dates_sorted else None
    t_reason = (
        f"Selected temporal column '{time_col}'" if time_col else "No date/time column detected"
    )

    return {
        "measure": measure_name,
        "dimension": dimension_name,
        "timeColumn": time_col,
        "aggregation": agg,
        "alternatives": alternatives,
        "reasons": {
            "measure": m_reason,
            "dimension": d_reason,
            "timeColumn": t_reason,
        },
    }
