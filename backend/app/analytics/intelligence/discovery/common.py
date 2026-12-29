"""
Shared helpers for modular analytical discovery modules.
Eliminates duplicated schema filtering, evidence packaging, and structured finding assembly.
"""

import math
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

from app.analytics.insights.evidence_sanitizer import is_sensitive_column_name, sanitize_untrusted_text
from app.analytics.profiling import sanitize_for_json
from app.schemas.intelligence import (
    ConfidenceLevel,
    DatasetUnderstandingResult,
    EpistemicStatus,
    EvidenceItem,
    ExecutionBudget,
    SynthesizedFinding,
)


def extract_eligible_columns(
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
) -> Tuple[List[str], List[str], List[str]]:
    """
    Returns (numeric_cols, categorical_cols, date_cols) excluding identifiers, constants,
    and sensitive fields, prioritizing high-signal columns even in 50+ wide datasets.
    """
    id_set = set(understanding.structural.identifier_columns)
    const_set = set(understanding.structural.constant_columns)
    max_cols = max(4, min(16, int(budget.max_matrix_columns or 12)))
    col_imp = {c.column: float(c.importance_score or 0.4) for c in understanding.columns}

    all_num = [
        c for c in understanding.structural.numeric_columns
        if c in df.columns
        and c not in id_set
        and c not in const_set
        and not is_sensitive_column_name(c)
    ]

    # For wide tables, preserve columns participating in strong bivariate correlations + top variance/completeness
    if len(all_num) > max_cols:
        wide_slice = all_num[:50]
        corr_boost: Dict[str, float] = {c: 0.0 for c in wide_slice}
        try:
            num_df = df[wide_slice].apply(pd.to_numeric, errors="coerce")
            if len(num_df) > 2000:
                num_df = num_df.sample(n=2000, random_state=42)
            corr_arr = np.nan_to_num(num_df.corr().abs().to_numpy(dtype=float, copy=True), nan=0.0)
            np.fill_diagonal(corr_arr, 0.0)
            row_max = corr_arr.max(axis=1)
            for idx_c, c in enumerate(wide_slice):
                corr_boost[c] = float(row_max[idx_c])
        except Exception:
            pass

        def _num_rank(c: str) -> float:
            s = pd.to_numeric(df[c], errors="coerce")
            comp = float(s.notna().mean())
            return corr_boost.get(c, 0.0) * 2.0 + col_imp.get(c, 0.4) * 0.5 + comp * 0.25

        num_cols = sorted(wide_slice, key=_num_rank, reverse=True)[:max_cols]
    else:
        num_cols = all_num[:max_cols]

    cat_candidates = understanding.structural.categorical_columns + understanding.structural.boolean_columns
    all_cat = [
        c for c in cat_candidates
        if c in df.columns
        and c not in id_set
        and c not in const_set
        and not is_sensitive_column_name(c)
        and 2 <= df[c].nunique(dropna=True) <= 25
    ]
    cat_cols = sorted(
        all_cat,
        key=lambda c: (col_imp.get(c, 0.4) + (0.3 if 2 <= df[c].nunique(dropna=True) <= 8 else 0.0)),
        reverse=True,
    )[:max_cols]

    date_cols = [
        c for c in understanding.structural.date_columns
        if c in df.columns and c not in const_set
    ][:4]
    return num_cols, cat_cols, date_cols


def make_discovery_evidence(
    evidence_id: str,
    operation: str,
    columns_used: List[str],
    metrics: Dict[str, Any],
    summary_text: str,
    sample_size: int,
    total_rows: int,
    sampling_applied: bool,
    sampling_reason: Optional[str] = None,
    chart_data: Optional[List[Dict[str, Any]]] = None,
    limitations: Optional[List[str]] = None,
    source_module: str = "intelligence.discovery",
) -> EvidenceItem:
    return EvidenceItem(
        evidence_id=evidence_id,
        operation=operation,
        columns_used=[str(c) for c in columns_used],
        metrics=sanitize_for_json(metrics),
        summary_text=sanitize_untrusted_text(summary_text, max_length=260),
        chart_data=sanitize_for_json((chart_data or [])[:60]),
        sample_size=int(sample_size),
        total_rows=int(total_rows),
        sampling_applied=bool(sampling_applied),
        sampling_note=sampling_reason,
        limitations=[sanitize_untrusted_text(l, 160) for l in (limitations or [])],
        source_module=source_module,
    )


def safe_pair_correlation(
    s1: pd.Series,
    s2: pd.Series,
    method: str = "pearson",
    min_n: int = 12,
) -> Optional[Tuple[float, Optional[float], int]]:
    valid = pd.DataFrame({
        "x": pd.to_numeric(s1, errors="coerce"),
        "y": pd.to_numeric(s2, errors="coerce"),
    }).dropna()
    valid = valid[np.isfinite(valid["x"]) & np.isfinite(valid["y"])]
    n = len(valid)
    if n < min_n or valid["x"].std() <= 0 or valid["y"].std() <= 0:
        return None

    from scipy.stats import pearsonr, spearmanr
    if method == "spearman":
        r, p = spearmanr(valid["x"], valid["y"])
    else:
        r, p = pearsonr(valid["x"], valid["y"])
    if pd.isna(r):
        return None
    p_clean = round(float(p), 6) if pd.notna(p) else None
    return round(float(r), 4), p_clean, int(n)


def build_structured_finding(
    finding_id: str,
    title: str,
    category: str,
    what_happened: str,
    why_interesting: str,
    reliability_summary: str,
    potential_explanation: str,
    recommended_investigation: str,
    recommended_visualization: str,
    explorations_tab: str,
    follow_up_question: str,
    relevant_columns: List[str],
    evidence_references: List[str],
    verified_metrics: Dict[str, Any],
    confidence: ConfidenceLevel = "medium",
    epistemic_status: EpistemicStatus = "observed_fact",
    effect_size: Optional[float] = None,
    limitations: Optional[List[str]] = None,
    caveats: Optional[List[str]] = None,
) -> SynthesizedFinding:
    return SynthesizedFinding(
        finding_id=finding_id,
        title=title,
        explanation=what_happened,
        category=category,  # type: ignore[arg-type]
        importance_score=50.0,
        confidence=confidence,
        epistemic_status=epistemic_status,
        relevant_columns=relevant_columns,
        evidence_references=evidence_references,
        verified_metrics=sanitize_for_json(verified_metrics),
        suggested_follow_up=recommended_investigation,
        limitations=limitations or [],
        what_happened=what_happened,
        why_interesting=why_interesting,
        reliability_summary=reliability_summary,
        potential_explanation=potential_explanation,
        recommended_investigation=recommended_investigation,
        recommended_visualization=recommended_visualization,
        explorations_tab=explorations_tab,
        follow_up_question=follow_up_question,
        caveats=caveats or [],
        effect_size=round(float(effect_size), 4) if effect_size is not None and math.isfinite(effect_size) else None,
    )
