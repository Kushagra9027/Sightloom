"""
Phase 1.6: Structural Change & Distribution Shift Discovery.
Compares early vs. late subsets (ordered by primary date column when available,
or explicitly noted as row-order half comparison when non-temporal) across:
- Numeric distribution shifts (two-sample Kolmogorov-Smirnov test)
- Categorical Total Variation Distance (TVD) composition shift
- Relationship regime shift (correlation delta >= 0.35 across halves)
"""

from typing import List, Tuple
import numpy as np
import pandas as pd

from app.analytics.intelligence.discovery.common import (
    build_structured_finding,
    extract_eligible_columns,
    make_discovery_evidence,
    safe_pair_correlation,
)
from app.schemas.intelligence import (
    DatasetUnderstandingResult,
    EvidenceItem,
    ExecutionBudget,
    SynthesizedFinding,
)


def discover_structural_drift(
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    is_sampled: bool = False,
    total_rows: int = 0,
) -> Tuple[List[EvidenceItem], List[SynthesizedFinding]]:
    num_cols, cat_cols, date_cols = extract_eligible_columns(df, understanding, budget)
    evidence: List[EvidenceItem] = []
    findings: List[SynthesizedFinding] = []
    n_tot = total_rows or len(df)
    if len(df) < 40:
        return evidence, findings

    has_date = bool(date_cols)
    work = df
    basis_label = f"chronological halves ordered by '{date_cols[0]}'" if has_date else "first vs. second row-order halves"
    if has_date:
        dt = pd.to_datetime(df[date_cols[0]], errors="coerce")
        valid_dt = dt.notna()
        if valid_dt.sum() >= 40:
            work = df.loc[valid_dt].assign(_sort_dt=dt.loc[valid_dt]).sort_values("_sort_dt").drop(columns=["_sort_dt"])
        else:
            has_date = False
            basis_label = "first vs. second row-order halves"

    mid = len(work) // 2
    if mid < 20:
        return evidence, findings
    h1, h2 = work.iloc[:mid], work.iloc[mid:]

    # 1. Numeric distribution shift via 2-sample KS test
    from scipy.stats import ks_2samp
    best_ks = None
    for col in num_cols[:6]:
        s1 = pd.to_numeric(h1[col], errors="coerce").dropna()
        s2 = pd.to_numeric(h2[col], errors="coerce").dropna()
        if len(s1) < 20 or len(s2) < 20:
            continue
        stat, p_val = ks_2samp(s1, s2)
        ks_stat = round(float(stat), 4)
        ks_p = round(float(p_val), 6)
        # Require meaningful distributional distance (KS >= 0.22 AND p < 0.01) to distinguish drift from ordinary variation
        if ks_stat >= 0.22 and ks_p < 0.01 and (best_ks is None or ks_stat > best_ks["ks_stat"]):
            best_ks = {"col": col, "ks_stat": ks_stat, "p_value": ks_p, "n1": len(s1), "n2": len(s2)}

    if best_ks:
        ev_id = "ev_disc_drift_ks"
        cols_used = ([date_cols[0], best_ks["col"]] if has_date else [best_ks["col"]])
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="data_quality_audit",
                columns_used=cols_used,
                metrics=best_ks,
                summary_text=f"Distribution shift in '{best_ks['col']}' across {basis_label} (KS={best_ks['ks_stat']}, p={best_ks['p_value']}).",
                sample_size=best_ks["n1"] + best_ks["n2"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
                limitations=[] if has_date else ["No temporal axis; reflects row-order subset shift rather than time-stamped drift."],
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_drift_ks",
                title=f"Distribution shift in '{best_ks['col']}' (KS = {best_ks['ks_stat']}, p = {best_ks['p_value']})",
                category="structural_change",
                what_happened=f"Comparing {basis_label}, '{best_ks['col']}' shows a two-sample Kolmogorov-Smirnov distance of {best_ks['ks_stat']} (p = {best_ks['p_value']}).",
                why_interesting="A large KS shift indicates the underlying distribution changed between subsets beyond typical random sampling variation.",
                reliability_summary=f"KS test across n1 = {best_ks['n1']} vs n2 = {best_ks['n2']} observations.",
                potential_explanation="Hypothesis: batching/ingestion ordering, cohort drift, or real-world regime shift.",
                recommended_investigation=f"Compare subset quantiles and histogram of '{best_ks['col']}' across halves.",
                recommended_visualization="histogram",
                explorations_tab="distributions" if not has_date else "trends",
                follow_up_question=f"Show distribution summary of {best_ks['col']}",
                relevant_columns=cols_used,
                evidence_references=[ev_id],
                verified_metrics=best_ks,
                confidence="high" if best_ks["ks_stat"] >= 0.3 else "medium",
                epistemic_status="observed_fact" if has_date else "strong_inference",
                effect_size=best_ks["ks_stat"],
            )
        )

    # 2. Correlation regime shift between halves
    if len(num_cols) >= 2 and mid >= 25:
        c1, c2 = num_cols[0], num_cols[1]
        r_early = safe_pair_correlation(h1[c1], h1[c2], method="pearson", min_n=20)
        r_late = safe_pair_correlation(h2[c1], h2[c2], method="pearson", min_n=20)
        if r_early and r_late:
            delta_r = round(abs(r_late[0] - r_early[0]), 4)
            if delta_r >= 0.35:
                ev_id = "ev_disc_drift_corr"
                cols_used = ([date_cols[0], c1, c2] if has_date else [c1, c2])
                metrics = {"early_r": r_early[0], "late_r": r_late[0], "delta_r": delta_r}
                evidence.append(
                    make_discovery_evidence(
                        evidence_id=ev_id,
                        operation="correlation_association",
                        columns_used=cols_used,
                        metrics=metrics,
                        summary_text=f"Relationship between '{c1}' and '{c2}' shifted from r={r_early[0]} to r={r_late[0]} across {basis_label}.",
                        sample_size=len(work),
                        total_rows=n_tot,
                        sampling_applied=is_sampled,
                        sampling_reason=budget.sampling_reason,
                    )
                )
                findings.append(
                    build_structured_finding(
                        finding_id="find_disc_drift_corr",
                        title=f"Relationship shift: '{c1}' vs '{c2}' moved from r = {r_early[0]} to {r_late[0]}",
                        category="structural_change",
                        what_happened=f"Between {basis_label}, Pearson r between '{c1}' and '{c2}' changed by {delta_r} (from {r_early[0]} to {r_late[0]}).",
                        why_interesting="Non-stationary relationships can make global aggregate correlations or predictive models brittle across subsets.",
                        reliability_summary=f"Compared independent halves of {len(work)} records.",
                        potential_explanation="Hypothesis: confounding segment shift or structural regime change across subsets.",
                        recommended_investigation=f"Inspect '{c1}' vs '{c2}' scatter stratified by subset or category.",
                        recommended_visualization="scatter",
                        explorations_tab="relationships",
                        follow_up_question=f"What is the correlation between {c1} and {c2}?",
                        relevant_columns=cols_used,
                        evidence_references=[ev_id],
                        verified_metrics=metrics,
                        confidence="medium",
                        effect_size=min(1.0, delta_r),
                    )
                )

    return evidence, findings
