"""
Phase 2.1 (Part 5 & Part 9 & Part 10): Dedicated Adaptive Dashboard Planner & Validator.
Accepts validated discovery findings, investigations, caveats, structural understanding,
and chart capabilities to plan and validate grounded dashboard charts without hardcoding
fixed chart counts or domain templates.
"""

from typing import List, Optional, Tuple
import pandas as pd

from app.analytics.insights.evidence_sanitizer import is_sensitive_column_name
from app.schemas.intelligence import (
    AdaptiveChart,
    DatasetUnderstandingResult,
    ExecutionBudget,
)

SUPPORTED_CHART_TYPES = {
    "area",
    "line",
    "bar",
    "horizontal_bar",
    "grouped_bar",
    "stacked_bar",
    "scatter",
    "distribution",
    "histogram",
    "box_plot",
    "correlation_heatmap",
    "donut",
}


def validate_chart_candidate(
    chart: AdaptiveChart,
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
) -> Tuple[bool, Optional[str]]:
    """
    Validates chart safety, column existence, compatibility, cardinality bounds,
    temporal suitability, and data adequacy before inclusion in dashboard output.
    """
    if chart.chart_type not in SUPPORTED_CHART_TYPES:
        return False, f"Unsupported chart_type '{chart.chart_type}'"
    if not chart.data_points:
        return False, "Empty chart data points"
    if len(df) < 12:
        return False, "Insufficient rows (< 12) for reliable dashboard visualization"

    id_set = set(understanding.structural.identifier_columns)
    date_set = set(understanding.structural.date_columns)
    num_set = set(understanding.structural.numeric_columns)

    for col in chart.columns:
        if col not in df.columns:
            return False, f"Unknown column '{col}'"
        if col in id_set or is_sensitive_column_name(col):
            return False, f"Sensitive or identifier column '{col}' cannot drive dashboard chart"

    if chart.chart_type in ("area", "line") and not (date_set & set(chart.columns)):
        # Line/area series strictly require a genuine temporal axis
        return False, "Temporal chart lacks validated date column"

    if chart.chart_type == "scatter":
        if len(chart.columns) < 2 or not all(c in num_set for c in chart.columns[:2]):
            return False, "Scatter chart requires two numeric columns"
        if len(chart.data_points) < 8:
            return False, "Insufficient scatter points (< 8)"

    if chart.chart_type == "donut":
        if len(chart.data_points) < 2 or len(chart.data_points) > 8:
            return False, "Composition donut requires 2 to 8 categories"
        dim_col = chart.columns[0] if chart.columns else None
        high_card_set = set(understanding.structural.high_cardinality_columns)
        if not dim_col or dim_col in id_set or dim_col in high_card_set or dim_col in date_set:
            return False, "Composition donut requires a valid non-identifier categorical column"
        vals = []
        for pt in chart.data_points:
            v = pt.get("value", pt.get("count"))
            if not isinstance(v, (int, float)) or isinstance(v, bool) or v < 0:
                return False, "Composition donut requires non-negative numeric values"
            vals.append(float(v))
        tot = sum(vals)
        if tot <= 0:
            return False, "Composition donut total must be positive"
        if (max(vals) / tot) >= 0.995:
            return False, "Composition donut rejected for near-constant single category (>=99.5%)"

    return True, None


def compute_chart_rank_score(chart: AdaptiveChart) -> float:
    """
    Ranks chart usefulness separately from raw finding score:
    combines finding importance, visual suitability, readability, and caveat penalties.
    """
    base_imp = float(chart.importance_score or 50.0)
    clarity_bonus = {
        "area": 8.0,
        "line": 8.0,
        "donut": 7.5,
        "scatter": 7.0,
        "horizontal_bar": 6.0,
        "bar": 5.0,
        "histogram": 4.0,
    }.get(chart.chart_type, 3.0)
    tier_adj = {
        "strong": 8.0,
        "moderate": 4.0,
        "exploratory": -6.0,
        "low_confidence": -14.0,
    }.get(chart.quality_tier or "moderate", 0.0)
    caveat_pen = min(12.0, len(chart.caveats or []) * 4.0)
    pts_bonus = 2.0 if len(chart.data_points) >= 5 else -6.0
    score = round(max(1.0, min(99.0, base_imp * 0.78 + clarity_bonus + tier_adj + pts_bonus - caveat_pen)), 1)
    return score


def select_and_validate_dashboard_charts(
    candidates: List[AdaptiveChart],
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
) -> List[AdaptiveChart]:
    """
    Filters candidates through strict compatibility validation, removes weak noise charts
    when data is tiny/weak, eliminates duplicate column+type pairs, caps donuts at 1,
    and adapts chart count cleanly.
    """
    scored_valid: List[AdaptiveChart] = []
    seen_sigs = set()

    for ch in candidates:
        ok, _reason = validate_chart_candidate(ch, df, understanding)
        if not ok:
            continue
        sig = (ch.chart_type, tuple(sorted(ch.columns)))
        if sig in seen_sigs:
            continue
        seen_sigs.add(sig)
        rank_val = compute_chart_rank_score(ch)
        # Skip low-value noise filler on weak/uninformative charts unless paired with strong finding
        if rank_val < 44.0 and not ch.finding_id:
            continue
        scored_valid.append(ch.model_copy(update={"importance_score": rank_val}))

    scored_valid.sort(key=lambda c: (c.importance_score, 1 if c.finding_id else 0), reverse=True)
    filtered: List[AdaptiveChart] = []
    donut_count = 0
    for ch in scored_valid:
        if ch.chart_type == "donut":
            if donut_count >= 1:
                continue
            donut_count += 1
        filtered.append(ch)

    selected: List[AdaptiveChart] = []
    for idx, ch in enumerate(filtered[:budget.max_charts]):
        selected.append(ch.model_copy(update={"role": "hero" if idx == 0 else "supporting"}))
    return selected
