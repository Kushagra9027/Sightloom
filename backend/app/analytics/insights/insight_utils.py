import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
from scipy import stats


def format_number(val: Optional[float], max_decimals: int = 2) -> str:
    """Format float cleanly with thousand separators."""
    if val is None or math.isnan(val) or math.isinf(val):
        return "N/A"
    if abs(val) >= 1000:
        return f"{val:,.{max_decimals}f}"
    if abs(val) < 0.01 and val != 0:
        return f"{val:.4f}"
    return f"{val:.{max_decimals}f}"


def format_pct(val: Optional[float], max_decimals: int = 1) -> str:
    """Format percentage value cleanly."""
    if val is None or math.isnan(val) or math.isinf(val):
        return "N/A"
    return f"{val:.{max_decimals}f}%"


def calculate_sample_confidence(
    sample_size: int,
    missing_ratio: float = 0.0,
    base_confidence: float = 0.90
) -> Tuple[str, float]:
    """
    Computes statistical confidence label and numeric score based on sample size and missingness.
    - Sample sizes under 30 receive a heavy small-sample penalty.
    - High missingness (>20%) degrades statistical certainty.
    """
    if sample_size == 0:
        return "low", 0.10

    # Base scale from sample size
    if sample_size >= 250:
        n_factor = 1.0
    elif sample_size >= 100:
        n_factor = 0.90
    elif sample_size >= 30:
        n_factor = 0.75
    elif sample_size >= 10:
        n_factor = 0.55
    else:
        n_factor = 0.35

    # Missingness penalty
    missing_penalty = max(0.0, (missing_ratio - 0.10) * 0.5)

    final_score = max(0.10, min(1.0, (base_confidence * n_factor) - missing_penalty))
    final_score = round(final_score, 2)

    if final_score >= 0.80:
        label = "high"
    elif final_score >= 0.55:
        label = "medium"
    else:
        label = "low"

    return label, final_score


def calculate_normalized_entropy(series: pd.Series) -> float:
    """
    Computes Shannon entropy normalized to [0, 1].
    - 0.0 indicates 100% dominance by a single category (extreme concentration).
    - 1.0 indicates a perfectly uniform distribution across all categories.
    """
    non_null = series.dropna()
    k = non_null.nunique()
    if k <= 1 or len(non_null) == 0:
        return 0.0

    counts = non_null.value_counts().values
    probs = counts / counts.sum()
    shannon_entropy = float(stats.entropy(probs))
    max_entropy = float(np.log(k))

    if max_entropy <= 0:
        return 0.0

    return max(0.0, min(1.0, shannon_entropy / max_entropy))


def compute_linear_trend(
    dates: pd.Series,
    values: pd.Series
) -> Optional[Dict[str, Any]]:
    """
    Computes chronological trend slope, R-squared, and p-value.
    Dates are converted to elapsed days from the earliest observation.
    """
    clean_df = pd.DataFrame({"dt": dates, "val": values}).dropna()
    if len(clean_df) < 5:
        return None

    clean_df["dt"] = pd.to_datetime(clean_df["dt"], errors="coerce")
    clean_df = clean_df.dropna().sort_values("dt").reset_index(drop=True)
    if len(clean_df) < 5:
        return None

    min_date = clean_df["dt"].min()
    elapsed_days = (clean_df["dt"] - min_date).dt.total_seconds() / 86400.0

    # Ensure variation in time
    if elapsed_days.nunique() < 2 or clean_df["val"].nunique() < 2:
        return None

    x = elapsed_days.values
    y = clean_df["val"].values

    slope, intercept, r_value, p_value, std_err = stats.linregress(x, y)

    r_squared = float(r_value ** 2)
    daily_pct_change = (slope / y.mean() * 100.0) if abs(y.mean()) > 1e-6 else 0.0

    return {
        "slope": float(slope),
        "daily_pct_change": float(daily_pct_change),
        "r_squared": float(r_squared),
        "p_value": float(p_value),
        "r_value": float(r_value),
        "sample_size": len(clean_df),
        "start_date": str(min_date),
        "end_date": str(clean_df["dt"].max())
    }

