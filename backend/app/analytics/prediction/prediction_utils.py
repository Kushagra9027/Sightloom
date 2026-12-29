import math
from typing import Any, Dict, Optional, Tuple
import numpy as np
import pandas as pd

from app.analytics.profiling import classify_column_semantics


def safe_float(val: Any) -> Optional[float]:
    """Converts a value to finite float or None, ensuring RFC 8259 compliance."""
    if val is None:
        return None
    try:
        f_val = float(val)
        if math.isnan(f_val) or math.isinf(f_val):
            return None
        return round(f_val, 4)
    except (TypeError, ValueError):
        return None


def get_non_null_series(series: pd.Series) -> pd.Series:
    """Returns series without nulls or infinite values."""
    s = series.dropna()
    if pd.api.types.is_numeric_dtype(s):
        s = s[~np.isinf(s)]
    return s


def is_constant_series(series: pd.Series) -> bool:
    """Checks if a series contains only 0 or 1 distinct non-null value."""
    clean = get_non_null_series(series)
    return len(clean) == 0 or clean.nunique() <= 1


def calculate_numeric_variance(series: pd.Series) -> Optional[float]:
    """Calculates sample variance safely on numeric data."""
    num_s = pd.to_numeric(series, errors="coerce").dropna()
    num_s = num_s[~np.isinf(num_s)]
    if len(num_s) < 2:
        return None
    try:
        var_val = float(num_s.var(ddof=1))
        return safe_float(var_val)
    except Exception:
        return None


def is_identifier_column(
    series: pd.Series,
    schema_info: Optional[Dict[str, Any]] = None
) -> Tuple[bool, Optional[str]]:
    """
    Universal identifier detector reusing semantic profiling and heuristics.
    Returns (is_id, reason).
    """
    col_name = str(series.name or "")
    
    # 1. Check if already semantically classified in schema_info
    if schema_info and "columns" in schema_info:
        for c in schema_info["columns"]:
            if isinstance(c, dict) and c.get("name") == col_name:
                if c.get("is_identifier") or c.get("semantic_type") == "identifier":
                    return True, "Identified as entity key or index in semantic schema profile."

    # 2. Re-evaluate semantics if not present
    semantics = classify_column_semantics(series)
    if semantics["semantic_type"] == "identifier":
        reason = semantics["reasons"][0] if semantics.get("reasons") else "Matches entity identifier characteristics."
        return True, reason

    return False, None

