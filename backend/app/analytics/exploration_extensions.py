"""
Step 4 Analytical Extensions for Sightloom Explorations:
- Non-destructive cleaning steps executor (deduplicate, drop/fill missing, clip IQR outliers)
- Association matrix (Pearson/Spearman for numeric, Cramér's V for categorical, Eta for mixed)
- Segment A vs Segment B comparison with Welch's t-test significance hint
- Scatter regression trendline + R^2
"""

import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd


def apply_cleaning_steps(df: pd.DataFrame, steps: Optional[List[Dict[str, Any]]]) -> pd.DataFrame:
    """Applies enabled non-destructive cleaning steps to a working copy of df."""
    if not steps:
        return df
    work = df.copy()
    for step in steps:
        if not step or step.get("enabled") is False:
            continue
        kind = step.get("type")
        col = step.get("column")
        if kind == "deduplicate":
            work = work.drop_duplicates().reset_index(drop=True)
        elif kind == "drop_missing_rows" and col and col in work.columns:
            work = work[work[col].notna()].reset_index(drop=True)
        elif kind == "fill_missing" and col and col in work.columns:
            fill_val = step.get("value", "Missing")
            work[col] = work[col].fillna(fill_val)
        elif kind == "clip_outliers" and col and col in work.columns:
            s = pd.to_numeric(work[col], errors="coerce")
            q1 = s.quantile(0.25)
            q3 = s.quantile(0.75)
            iqr = q3 - q1
            if pd.notna(iqr) and iqr > 0:
                low = q1 - 1.5 * iqr
                high = q3 + 1.5 * iqr
                work[col] = s.clip(lower=low, upper=high)
    return work


def compute_linear_regression(x_vals: np.ndarray, y_vals: np.ndarray) -> Optional[Dict[str, float]]:
    """Computes OLS slope, intercept, and R^2 for finite pairs."""
    if len(x_vals) < 3:
        return None
    x_mean = float(np.mean(x_vals))
    y_mean = float(np.mean(y_vals))
    dx = x_vals - x_mean
    dy = y_vals - y_mean
    denom = float(np.sum(dx * dx))
    if denom <= 0:
        return None
    slope = float(np.sum(dx * dy) / denom)
    intercept = y_mean - slope * x_mean
    ss_tot = float(np.sum(dy * dy))
    y_pred = slope * x_vals + intercept
    ss_res = float(np.sum((y_vals - y_pred) ** 2))
    r2 = max(0.0, min(1.0, 1.0 - (ss_res / ss_tot))) if ss_tot > 0 else 0.0
    return {
        "slope": round(slope, 6),
        "intercept": round(intercept, 6),
        "r_squared": round(r2, 4),
    }


def _cramers_v(x: pd.Series, y: pd.Series) -> float:
    ct = pd.crosstab(x.astype(str), y.astype(str))
    n = ct.to_numpy().sum()
    if n < 2:
        return 0.0
    r, k = ct.shape
    if min(r, k) <= 1:
        return 0.0
    row_sums = ct.sum(axis=1).to_numpy()[:, None]
    col_sums = ct.sum(axis=0).to_numpy()[None, :]
    expected = (row_sums @ col_sums) / n
    with np.errstate(divide="ignore", invalid="ignore"):
        chi2 = np.nansum(((ct.to_numpy() - expected) ** 2) / np.where(expected > 0, expected, np.nan))
    denom = n * (min(r, k) - 1)
    return float(math.sqrt(max(0.0, chi2 / denom))) if denom > 0 else 0.0


def _correlation_ratio_eta(categories: pd.Series, numeric: pd.Series) -> float:
    valid = pd.DataFrame({"cat": categories.astype(str), "num": pd.to_numeric(numeric, errors="coerce")}).dropna()
    if len(valid) < 3 or valid["cat"].nunique() < 2:
        return 0.0
    y_mean = float(valid["num"].mean())
    ss_tot = float(((valid["num"] - y_mean) ** 2).sum())
    if ss_tot <= 0:
        return 0.0
    grouped = valid.groupby("cat")["num"]
    ss_between = float(sum(len(g) * ((float(g.mean()) - y_mean) ** 2) for _, g in grouped))
    return float(math.sqrt(max(0.0, min(1.0, ss_between / ss_tot))))


def compute_unified_association(df: pd.DataFrame, method: str = "pearson", max_cols: int = 25) -> Dict[str, Any]:
    """
    Computes:
      - Numeric-numeric correlation matrix (Pearson or Spearman)
      - Unified association matrix (Pearson/Spearman, Cramér's V, Correlation Ratio Eta)
      - Ranked top relationships list
    """
    cols = list(df.columns)[:max_cols]
    num_cols = [c for c in cols if pd.api.types.is_numeric_dtype(df[c])]
    cat_cols = [c for c in cols if c not in num_cols and 2 <= df[c].nunique(dropna=True) <= 40]

    # Numeric correlation matrix
    num_matrix: List[Dict[str, Any]] = []
    if len(num_cols) >= 2:
        m_clean = "spearman" if (method or "").lower() == "spearman" else "pearson"
        corr = df[num_cols].corr(method=m_clean)
        for r in num_cols:
            row_dict = {"column": r}
            for c in num_cols:
                v = corr.loc[r, c]
                row_dict[c] = round(float(v), 4) if pd.notna(v) else 0.0
            num_matrix.append(row_dict)

    # Top relationships across all pairs
    selected_cols = (num_cols + cat_cols)[:16]
    top_pairs: List[Dict[str, Any]] = []
    assoc_matrix: List[Dict[str, Any]] = []

    for i, c1 in enumerate(selected_cols):
        row_obj = {"column": c1}
        for j, c2 in enumerate(selected_cols):
            if i == j:
                row_obj[c2] = 1.0
                continue
            is_n1 = c1 in num_cols
            is_n2 = c2 in num_cols
            if is_n1 and is_n2:
                m_clean = "spearman" if (method or "").lower() == "spearman" else "pearson"
                val = df[[c1, c2]].corr(method=m_clean).iloc[0, 1]
                strength = round(float(val), 4) if pd.notna(val) else 0.0
                metric_name = m_clean.capitalize()
            elif (not is_n1) and (not is_n2):
                strength = round(_cramers_v(df[c1], df[c2]), 4)
                metric_name = "Cramér's V"
            else:
                cat_c, num_c = (c1, c2) if not is_n1 else (c2, c1)
                strength = round(_correlation_ratio_eta(df[cat_c], df[num_c]), 4)
                metric_name = "Eta (η)"

            row_obj[c2] = strength
            if j > i:
                top_pairs.append({
                    "col_a": c1,
                    "col_b": c2,
                    "strength": abs(strength),
                    "signed_value": strength,
                    "metric": metric_name,
                    "pair_type": "numeric" if (is_n1 and is_n2) else ("categorical" if (not is_n1 and not is_n2) else "mixed"),
                })
        assoc_matrix.append(row_obj)

    top_pairs.sort(key=lambda x: x["strength"], reverse=True)
    dense_matrix = [[row_obj.get(c2, 0.0) for c2 in selected_cols] for row_obj in assoc_matrix]
    return {
        "numeric_columns": num_cols,
        "numeric_matrix": num_matrix,
        "columns": selected_cols,
        "matrix": dense_matrix,
        "association_columns": selected_cols,
        "association_matrix": assoc_matrix,
        "top_relationships": top_pairs[:20],
        "method": method,
    }


def compute_segment_comparison(
    df_a: pd.DataFrame,
    df_b: pd.DataFrame,
    metric_col: str,
) -> Dict[str, Any]:
    """
    Compares Segment A vs Segment B on a numeric measure with Welch's t-test significance hint.
    """
    s_a = pd.to_numeric(df_a[metric_col], errors="coerce").dropna() if metric_col in df_a.columns else pd.Series([], dtype=float)
    s_b = pd.to_numeric(df_b[metric_col], errors="coerce").dropna() if metric_col in df_b.columns else pd.Series([], dtype=float)

    mean_a = float(s_a.mean()) if len(s_a) > 0 else 0.0
    mean_b = float(s_b.mean()) if len(s_b) > 0 else 0.0
    abs_diff = mean_a - mean_b
    rel_diff_pct = ((abs_diff / abs(mean_b)) * 100.0) if mean_b != 0 else 0.0

    # Welch's t-test approximation
    p_hint = None
    hint_text = "Insufficient sample size for statistical significance test."
    if len(s_a) >= 5 and len(s_b) >= 5:
        v_a = float(s_a.var(ddof=1))
        v_b = float(s_b.var(ddof=1))
        se = math.sqrt((v_a / len(s_a)) + (v_b / len(s_b)))
        if se > 0:
            t_stat = abs(mean_a - mean_b) / se
            # Normal approximation for large samples
            p_hint = round(math.erfc(t_stat / math.sqrt(2.0)), 4)
            if p_hint < 0.01:
                hint_text = f"Statistically notable difference (Welch t-test p ≈ {p_hint:.4f} < 0.01)."
            elif p_hint < 0.05:
                hint_text = f"Moderate difference detected (Welch t-test p ≈ {p_hint:.4f} < 0.05)."
            else:
                hint_text = f"Difference may be due to sampling variation (Welch t-test p ≈ {p_hint:.4f})."

    return {
        "metric": metric_col,
        "segment_a": {"n": int(len(s_a)), "count": int(len(s_a)), "mean": round(mean_a, 4), "median": round(float(s_a.median()), 4) if len(s_a) else 0.0},
        "segment_b": {"n": int(len(s_b)), "count": int(len(s_b)), "mean": round(mean_b, 4), "median": round(float(s_b.median()), 4) if len(s_b) else 0.0},
        "abs_diff": round(abs_diff, 4),
        "pct_diff": round(rel_diff_pct, 2),
        "rel_diff_pct": round(rel_diff_pct, 2),
        "significance_note": hint_text,
        "significance_hint": {"test": "Welch t-test (hint)", "p_value": p_hint, "note": hint_text},
    }
