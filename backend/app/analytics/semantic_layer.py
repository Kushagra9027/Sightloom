"""Shared semantic classification and derived-column detection for Sightloom.

Used across Profiling, Explorations, Ask Sightloom, and Predictive Studio so
every screen agrees on:
- What a column IS (identifier, measure, category, date, boolean, free_text)
- Whether a numeric measure is additive (money/quantity) vs non-additive (rate/unit_price)
- Whether a column is deterministically derived from other columns (a = b*c, b+c, b-c, b/c)
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.analytics.date_parser import parse_dates_smart

_ID_NAME_RE = re.compile(r"(?:^|_)(id|uuid|guid|code|sku|zip|postal|phone|ssn|account|invoice|order_no|ref)(?:$|_)", re.I)
_RATE_NAME_RE = re.compile(r"(?:^|_)(rate|ratio|pct|percent|percentage|price|unit_price|cost_per|margin|avg|average|mean|score|index|rating|share|yield|tax_rate|discount)(?:$|_)", re.I)
_ADDITIVE_NAME_RE = re.compile(r"(?:^|_)(amount|total|revenue|sales|profit|cost|qty|quantity|units|count|volume|spend|balance|salary|income|weight|distance|hours|minutes|seconds|fee|tax|discount_amount)(?:$|_)", re.I)


def classify_column(series: pd.Series, col_name: str, override: Optional[str] = None) -> Dict[str, Any]:
    """Classify a single column into a canonical semantic role.

    Canonical roles: ``identifier``, ``measure``, ``category``, ``date``, ``boolean``, ``free_text``.
    """
    valid_overrides = {"identifier", "measure", "category", "date", "boolean", "free_text"}
    if override and override.lower() in valid_overrides:
        role = override.lower()
        return {
            "column": col_name,
            "role": role,
            "measure_kind": _infer_measure_kind(col_name, series) if role == "measure" else None,
            "is_additive": (_infer_measure_kind(col_name, series) == "additive") if role == "measure" else False,
            "overridden": True,
        }

    non_null = series.dropna()
    n_total = len(series)
    n_valid = len(non_null)
    if n_valid == 0:
        return {"column": col_name, "role": "category", "measure_kind": None, "is_additive": False, "overridden": False}

    n_unique = int(non_null.nunique())
    unique_ratio = n_unique / max(n_valid, 1)

    # 1. Boolean
    if pd.api.types.is_bool_dtype(series):
        return {"column": col_name, "role": "boolean", "measure_kind": None, "is_additive": False, "overridden": False}
    if n_unique == 2:
        norm_vals = {str(v).strip().lower() for v in non_null.unique()}
        if norm_vals.issubset({"0", "1", "0.0", "1.0", "true", "false", "yes", "no", "y", "n", "t", "f"}):
            return {"column": col_name, "role": "boolean", "measure_kind": None, "is_additive": False, "overridden": False}

    # 2. Date / Datetime
    if pd.api.types.is_datetime64_any_dtype(series):
        return {"column": col_name, "role": "date", "measure_kind": None, "is_additive": False, "overridden": False}
    if series.dtype == "object" or pd.api.types.is_string_dtype(series):
        parsed_dt, _fmt = parse_dates_smart(non_null.head(200))
        if float(parsed_dt.notna().mean()) >= 0.85:
            return {"column": col_name, "role": "date", "measure_kind": None, "is_additive": False, "overridden": False}

    # 3. Identifier (name pattern or near-unique integer/code sequence)
    name_is_id = bool(_ID_NAME_RE.search(col_name))
    if name_is_id and (unique_ratio >= 0.7 or n_unique >= min(n_total, 20)):
        return {"column": col_name, "role": "identifier", "measure_kind": None, "is_additive": False, "overridden": False}
    if pd.api.types.is_integer_dtype(series) and n_total >= 10 and unique_ratio >= 0.98:
        # Check monotonic step-1 sequence (classic surrogate key)
        sorted_vals = non_null.sort_values().to_numpy()
        diffs = np.diff(sorted_vals)
        if len(diffs) > 0 and float(np.mean(diffs == 1)) >= 0.9:
            return {"column": col_name, "role": "identifier", "measure_kind": None, "is_additive": False, "overridden": False}

    # 4. Numeric measure (additive vs rate/price)
    if pd.api.types.is_numeric_dtype(series):
        kind = _infer_measure_kind(col_name, non_null)
        return {
            "column": col_name,
            "role": "measure",
            "measure_kind": kind,
            "is_additive": kind == "additive",
            "overridden": False,
        }

    # 5. Free text vs Category
    str_vals = non_null.astype(str)
    avg_len = float(str_vals.str.len().mean())
    if avg_len >= 32 and unique_ratio >= 0.5:
        return {"column": col_name, "role": "free_text", "measure_kind": None, "is_additive": False, "overridden": False}

    if name_is_id or (unique_ratio >= 0.95 and n_total >= 10 and avg_len <= 24):
        return {"column": col_name, "role": "identifier", "measure_kind": None, "is_additive": False, "overridden": False}

    return {"column": col_name, "role": "category", "measure_kind": None, "is_additive": False, "overridden": False}


def _infer_measure_kind(col_name: str, series: pd.Series) -> str:
    """Distinguish additive measures (money/qty) from non-additive rates/prices."""
    if _RATE_NAME_RE.search(col_name):
        return "rate_or_price"
    if _ADDITIVE_NAME_RE.search(col_name):
        return "additive"
    return "additive"


def classify_dataframe(
    df: pd.DataFrame,
    role_overrides: Optional[Dict[str, str]] = None,
) -> Dict[str, Dict[str, Any]]:
    """Classify every column in a DataFrame using one shared semantic contract."""
    overrides = role_overrides or {}
    return {col: classify_column(df[col], str(col), overrides.get(str(col))) for col in df.columns}


def detect_derived_columns(
    df: pd.DataFrame,
    tolerance: float = 0.02,
    sample_size: int = 200,
) -> List[Dict[str, Any]]:
    """Detect numeric columns that are exact or near-exact arithmetic combinations of others.

    Checks ``a = b * c``, ``a = b + c``, ``a = b - c``, and ``a = b / c`` on up to
    ``sample_size`` valid rows to flag data leakage before model training and enrich insights.
    """
    num_cols = [c for c in df.columns if pd.api.types.is_numeric_dtype(df[c]) and not pd.api.types.is_bool_dtype(df[c])]
    if len(num_cols) < 3:
        return []

    sample = df[num_cols].dropna().head(sample_size)
    if len(sample) < 10:
        return []

    # Cap combinations to stay fast on wide datasets
    cols = list(sample.columns)[:16]
    arrs = {c: sample[c].to_numpy(dtype=float) for c in cols}
    findings: List[Dict[str, Any]] = []
    seen_targets = set()

    def _matches(target: np.ndarray, candidate: np.ndarray) -> float:
        denom = np.maximum(np.abs(target), 1.0)
        rel_err = np.abs(target - candidate) / denom
        return float(np.mean(rel_err <= tolerance))

    for t in cols:
        if t in seen_targets:
            continue
        yt = arrs[t]
        if float(np.std(yt)) == 0.0:
            continue
        found = None
        for i, b in enumerate(cols):
            if b == t:
                continue
            yb = arrs[b]
            for j in range(i + 1, len(cols)):
                c = cols[j]
                if c == t:
                    continue
                yc = arrs[c]
                if _matches(yt, yb * yc) >= 0.95:
                    found = (f"{b} * {c}", [b, c], "product")
                    break
                if _matches(yt, yb + yc) >= 0.95:
                    found = (f"{b} + {c}", [b, c], "sum")
                    break
                if _matches(yt, yb - yc) >= 0.95:
                    found = (f"{b} - {c}", [b, c], "difference")
                    break
                if _matches(yt, yc - yb) >= 0.95:
                    found = (f"{c} - {b}", [c, b], "difference")
                    break
                with np.errstate(divide="ignore", invalid="ignore"):
                    if np.all(yc != 0) and _matches(yt, yb / yc) >= 0.95:
                        found = (f"{b} / {c}", [b, c], "ratio")
                        break
                    if np.all(yb != 0) and _matches(yt, yc / yb) >= 0.95:
                        found = (f"{c} / {b}", [c, b], "ratio")
                        break
            if found:
                break
        if found:
            expr, sources, op = found
            seen_targets.add(t)
            findings.append({
                "column": str(t),
                "formula": expr,
                "source_columns": [str(s) for s in sources],
                "operation": op,
            })

    return findings
