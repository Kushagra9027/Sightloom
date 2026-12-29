"""
Phase 1.2: Pattern Discovery.
Detects Pareto / dominant concentration, repeated value spikes / discretization,
and non-random category-pair concentrations while distinguishing facts from hypotheses.
"""

from typing import List, Tuple
import pandas as pd

from app.analytics.intelligence.discovery.common import (
    build_structured_finding,
    extract_eligible_columns,
    make_discovery_evidence,
)
from app.schemas.intelligence import (
    DatasetUnderstandingResult,
    EvidenceItem,
    ExecutionBudget,
    SynthesizedFinding,
)


def discover_patterns(
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    is_sampled: bool = False,
    total_rows: int = 0,
) -> Tuple[List[EvidenceItem], List[SynthesizedFinding]]:
    num_cols, cat_cols, _ = extract_eligible_columns(df, understanding, budget)
    evidence: List[EvidenceItem] = []
    findings: List[SynthesizedFinding] = []
    n_tot = total_rows or len(df)
    if len(df) < 15:
        return evidence, findings

    # 1. Dominant concentration / Pareto skew in categorical -> numeric allocation
    if cat_cols and num_cols:
        cat_c = cat_cols[0]
        num_c = num_cols[0]
        sub = pd.DataFrame({"c": df[cat_c].astype(str), "m": pd.to_numeric(df[num_c], errors="coerce")}).dropna()
        if len(sub) >= 15 and (sub["m"] >= 0).all():
            agg = sub.groupby("c")["m"].sum().sort_values(ascending=False)
            total_val = float(agg.sum())
            if len(agg) >= 3 and total_val > 0:
                top_k = max(1, len(agg) // 5 or 1)
                top_share = round(float(agg.iloc[:top_k].sum() / total_val) * 100.0, 1)
                if top_share >= 60.0:
                    ev_id = "ev_disc_pat_pareto"
                    top_label = str(agg.index[0])
                    evidence.append(
                        make_discovery_evidence(
                            evidence_id=ev_id,
                            operation="categorical_distribution",
                            columns_used=[cat_c, num_c],
                            metrics={"top_groups_count": top_k, "total_groups": len(agg), "top_share_pct": top_share},
                            summary_text=f"Top {top_k} of {len(agg)} '{cat_c}' groups (led by '{top_label}') account for {top_share}% of total '{num_c}'.",
                            sample_size=len(sub),
                            total_rows=n_tot,
                            sampling_applied=is_sampled,
                            sampling_reason=budget.sampling_reason,
                        )
                    )
                    findings.append(
                        build_structured_finding(
                            finding_id="find_disc_pat_pareto",
                            title=f"High Pareto concentration: {top_k} '{cat_c}' segment(s) hold {top_share}% of '{num_c}'",
                            category="pattern",
                            what_happened=f"Out of {len(agg)} '{cat_c}' categories, the leading {top_k} segment(s) account for {top_share}% of cumulative '{num_c}'.",
                            why_interesting="Heavily skewed volume concentration means overall aggregates mostly mirror the dominant segment(s).",
                            reliability_summary=f"Observed across {len(sub)} valid rows and {len(agg)} segments.",
                            potential_explanation="Hypothesis: power-law demand, tier specialization, or imbalanced entity volume produces this tail concentration.",
                            recommended_investigation=f"Inspect '{num_c}' averages per record alongside totals across '{cat_c}'.",
                            recommended_visualization="pareto",
                            explorations_tab="overview",
                            follow_up_question=f"Which {cat_c} groups have the highest total {num_c}?",
                            relevant_columns=[cat_c, num_c],
                            evidence_references=[ev_id],
                            verified_metrics={"top_share_pct": top_share, "total_groups": len(agg)},
                            confidence="high" if len(sub) >= 30 else "medium",
                            effect_size=top_share / 100.0,
                        )
                    )

    # 2. Repeated value dominance in continuous-looking numeric measures (e.g. sentinel zeros/caps)
    for col in num_cols[:5]:
        s = pd.to_numeric(df[col], errors="coerce").dropna()
        if len(s) < 20 or s.nunique() < 3:
            continue
        vc = s.value_counts(normalize=True)
        top_pct = round(float(vc.iloc[0]) * 100.0, 1)
        if top_pct >= 40.0:
            ev_id = f"ev_disc_pat_rep_{len(evidence) + 1}"
            top_v = float(vc.index[0])
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="numeric_distribution",
                    columns_used=[col],
                    metrics={"dominant_value": top_v, "dominant_pct": top_pct, "distinct_count": int(s.nunique())},
                    summary_text=f"Value {top_v} repeats in {top_pct}% of non-null '{col}' observations (zero-inflation or capping).",
                    sample_size=len(s),
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id=f"find_disc_pat_rep_{len(findings) + 1}",
                    title=f"Repeated value concentration in '{col}': {top_v} appears in {top_pct}% of rows",
                    category="pattern",
                    what_happened=f"Although '{col}' has {s.nunique()} distinct numeric values, {top_v} accounts for {top_pct}% of {len(s)} records.",
                    why_interesting="Zero-inflation, default defaults, or ceiling/floor clamping distorts means and standard parametric tests.",
                    reliability_summary=f"Observed directly across {len(s)} non-null numeric entries.",
                    potential_explanation="Hypothesis: default placeholders (e.g., 0 when inactive), capped thresholds, or discretized tiers.",
                    recommended_investigation=f"Evaluate '{col}' distribution excluding {top_v} vs. full population.",
                    recommended_visualization="histogram",
                    explorations_tab="distributions",
                    follow_up_question=f"How many records have {col} > {top_v}?",
                    relevant_columns=[col],
                    evidence_references=[ev_id],
                    verified_metrics={"dominant_pct": top_pct, "dominant_value": top_v},
                    confidence="high",
                    effect_size=top_pct / 100.0,
                )
            )
            break

    return evidence, findings
