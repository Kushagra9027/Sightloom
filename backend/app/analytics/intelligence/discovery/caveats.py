"""
Phase 1.7: Misleading Relationships & Analytical Caveats Engine.
Explicitly screens for statistical traps:
- Outliers dominating correlation (IQR sensitivity re-test)
- Simpson's Paradox-like subgroup sign reversal
- Subgroup missing-data bias (missingness concentrated in specific cohorts)
- High-cardinality / quasi-leakage category bias
- Small-sample / multiple-comparisons uncertainty caveats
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
    CaveatItem,
    DatasetUnderstandingResult,
    EvidenceItem,
    ExecutionBudget,
    SynthesizedFinding,
)


def discover_analytical_caveats(
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    is_sampled: bool = False,
    total_rows: int = 0,
) -> Tuple[List[EvidenceItem], List[SynthesizedFinding], List[CaveatItem]]:
    num_cols, cat_cols, _ = extract_eligible_columns(df, understanding, budget)
    evidence: List[EvidenceItem] = []
    findings: List[SynthesizedFinding] = []
    caveats: List[CaveatItem] = []
    n_tot = total_rows or len(df)
    s = understanding.structural

    # 1. Outlier Leverage Check on Top Correlated Pair
    if len(num_cols) >= 2 and len(df) >= 25:
        for i in range(min(4, len(num_cols))):
            broke = False
            for j in range(i + 1, min(4, len(num_cols))):
                c1, c2 = num_cols[i], num_cols[j]
                res_full = safe_pair_correlation(df[c1], df[c2], method="pearson", min_n=20)
                if not res_full or abs(res_full[0]) < 0.40:
                    continue
                x = pd.to_numeric(df[c1], errors="coerce")
                y = pd.to_numeric(df[c2], errors="coerce")
                pair = pd.DataFrame({"x": x, "y": y}).dropna()
                q1x, q3x = pair["x"].quantile(0.25), pair["x"].quantile(0.75)
                q1y, q3y = pair["y"].quantile(0.25), pair["y"].quantile(0.75)
                iqrx, iqry = q3x - q1x, q3y - q1y
                keep = pd.Series(True, index=pair.index)
                if iqrx > 0:
                    keep &= pair["x"].between(q1x - 1.5 * iqrx, q3x + 1.5 * iqrx)
                if iqry > 0:
                    keep &= pair["y"].between(q1y - 1.5 * iqry, q3y + 1.5 * iqry)
                clean_pair = pair[keep]
                res_clean = safe_pair_correlation(clean_pair["x"], clean_pair["y"], method="pearson", min_n=15)
                if res_clean and (abs(res_full[0]) - abs(res_clean[0]) >= 0.25 or (res_full[0] * res_clean[0] < 0)):
                    removed = len(pair) - len(clean_pair)
                    ev_id = "ev_disc_cav_outlier"
                    metrics = {
                        "full_r": res_full[0],
                        "clean_r": res_clean[0],
                        "outliers_removed": removed,
                    }
                    evidence.append(
                        make_discovery_evidence(
                            evidence_id=ev_id,
                            operation="correlation_association",
                            columns_used=[c1, c2],
                            metrics=metrics,
                            summary_text=f"Removing {removed} IQR outliers shifts '{c1}' vs '{c2}' correlation from r={res_full[0]} to r={res_clean[0]}.",
                            sample_size=len(pair),
                            total_rows=n_tot,
                            sampling_applied=is_sampled,
                            sampling_reason=budget.sampling_reason,
                        )
                    )
                    caveats.append(
                        CaveatItem(
                            id="cav_outlier_leverage",
                            caveat_type="outlier_leverage",
                            severity="high",
                            title=f"Outlier-driven correlation risk ({c1} vs {c2})",
                            description=f"Correlation drops from r = {res_full[0]} to r = {res_clean[0]} after removing {removed} extreme IQR observations.",
                            affected_columns=[c1, c2],
                            evidence_reference=ev_id,
                            verified_metrics=metrics,
                        )
                    )
                    findings.append(
                        build_structured_finding(
                            finding_id="find_disc_cav_outlier",
                            title=f"Caveat: '{c1}' vs '{c2}' correlation relies heavily on {removed} outlier(s) (r: {res_full[0]} → {res_clean[0]})",
                            category="caveat",
                            what_happened=f"Pearson correlation between '{c1}' and '{c2}' drops from {res_full[0]} to {res_clean[0]} when {removed} 1.5×IQR outliers are excluded.",
                            why_interesting="Headline correlation appears strong overall only because extreme observations pull the regression slope.",
                            reliability_summary=f"Sensitivity re-test on {len(clean_pair)} non-outlier pairs vs {len(pair)} total.",
                            potential_explanation="Hypothesis: a small cluster of high-leverage points masks weak association across the typical population.",
                            recommended_investigation=f"Check '{c1}' vs '{c2}' Spearman correlation and inspect outlier records.",
                            recommended_visualization="scatter",
                            explorations_tab="relationships",
                            follow_up_question=f"Are there any outliers in {c1}?",
                            relevant_columns=[c1, c2],
                            evidence_references=[ev_id],
                            verified_metrics=metrics,
                            confidence="high",
                            effect_size=min(1.0, abs(res_full[0] - res_clean[0])),
                        )
                    )
                    broke = True
                    break
            if broke:
                break

    # 2. Simpson's Paradox / Confounder Sign Reversal Check
    if len(num_cols) >= 2 and cat_cols and len(df) >= 30:
        c1, c2 = num_cols[0], num_cols[1]
        res_agg = safe_pair_correlation(df[c1], df[c2], method="pearson", min_n=25)
        if res_agg and abs(res_agg[0]) >= 0.25:
            agg_r = res_agg[0]
            for cat_c in [c for c in cat_cols if 2 <= df[c].nunique(dropna=True) <= 6][:3]:
                sub_rs = []
                for grp_val, grp_df in df.groupby(cat_c):
                    if len(grp_df) >= 10:
                        r_sub = safe_pair_correlation(grp_df[c1], grp_df[c2], method="pearson", min_n=10)
                        if r_sub and abs(r_sub[0]) >= 0.15:
                            sub_rs.append({"group": str(grp_val), "r": r_sub[0], "n": r_sub[2]})
                if len(sub_rs) >= 2 and all((sr["r"] * agg_r) < 0 for sr in sub_rs):
                    ev_id = "ev_disc_cav_simpson"
                    metrics = {"aggregate_r": agg_r, "subgroup_count": len(sub_rs), "confounder": cat_c}
                    evidence.append(
                        make_discovery_evidence(
                            evidence_id=ev_id,
                            operation="correlation_association",
                            columns_used=[c1, c2, cat_c],
                            metrics=metrics,
                            summary_text=f"Simpson's reversal: aggregate r={agg_r} between '{c1}' & '{c2}' reverses inside '{cat_c}' cohorts.",
                            sample_size=res_agg[2],
                            total_rows=n_tot,
                            sampling_applied=is_sampled,
                            sampling_reason=budget.sampling_reason,
                        )
                    )
                    caveats.append(
                        CaveatItem(
                            id="cav_simpson_reversal",
                            caveat_type="simpsons_paradox",
                            severity="high",
                            title=f"Confounding sign reversal across '{cat_c}' ({c1} vs {c2})",
                            description=f"Overall correlation r = {agg_r} reverses direction within {len(sub_rs)} '{cat_c}' strata.",
                            affected_columns=[c1, c2, cat_c],
                            evidence_reference=ev_id,
                            verified_metrics=metrics,
                        )
                    )
                    findings.append(
                        build_structured_finding(
                            finding_id="find_disc_cav_simpson",
                            title=f"Confounding risk (Simpson's reversal): '{c1}' vs '{c2}' flips inside '{cat_c}' cohorts",
                            category="caveat",
                            what_happened=f"Overall correlation between '{c1}' and '{c2}' is r = {agg_r}, yet reverses sign inside all {len(sub_rs)} valid '{cat_c}' subgroups.",
                            why_interesting="Acting on pooled aggregate trends when subgroup direction reverses leads to incorrect conclusions.",
                            reliability_summary=f"Verified independently across {len(sub_rs)} cohorts (each n >= 10).",
                            potential_explanation=f"Hypothesis: '{cat_c}' acts as a confounding variable shifting group baselines.",
                            recommended_investigation=f"Stratify '{c1}' vs '{c2}' scatter by '{cat_c}' before drawing conclusions.",
                            recommended_visualization="scatter",
                            explorations_tab="relationships",
                            follow_up_question=f"Compare {c1} and {c2} grouped by {cat_c}",
                            relevant_columns=[c1, c2, cat_c],
                            evidence_references=[ev_id],
                            verified_metrics=metrics,
                            confidence="high",
                            effect_size=min(1.0, abs(agg_r) + 0.3),
                        )
                    )
                    break

    # 3. Subgroup Missing-Data Bias Check
    if cat_cols and num_cols and s.missing_cells_pct >= 2.0 and len(df) >= 25:
        best_bias = None
        for cat_c in cat_cols[:4]:
            for col_c in (num_cols + cat_cols)[:5]:
                if cat_c == col_c:
                    continue
                miss_by_grp = df.groupby(df[cat_c].astype(str))[col_c].apply(lambda x: (len(x), float(x.isna().mean() * 100.0)))
                valid_rates = [(g, cnt, pct) for g, (cnt, pct) in miss_by_grp.items() if cnt >= 8]
                if len(valid_rates) >= 2:
                    hi = max(valid_rates, key=lambda t: t[2])
                    lo = min(valid_rates, key=lambda t: t[2])
                    gap_pp = round(hi[2] - lo[2], 1)
                    if gap_pp >= 20.0 and (best_bias is None or gap_pp > best_bias["gap_pp"]):
                        best_bias = {
                            "cat": cat_c, "col": col_c, "high_group": hi[0], "high_pct": round(hi[2], 1),
                            "low_group": lo[0], "low_pct": round(lo[2], 1), "gap_pp": gap_pp,
                        }
        if best_bias:
            ev_id = "ev_disc_cav_miss_bias"
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="data_quality_audit",
                    columns_used=[best_bias["cat"], best_bias["col"]],
                    metrics=best_bias,
                    summary_text=(
                        f"Missingness in '{best_bias['col']}' is concentrated in '{best_bias['high_group']}' "
                        f"({best_bias['high_pct']}% missing vs {best_bias['low_pct']}% in '{best_bias['low_group']}')."
                    ),
                    sample_size=len(df),
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                )
            )
            caveats.append(
                CaveatItem(
                    id="cav_missing_bias",
                    caveat_type="missing_data_bias",
                    severity="medium",
                    title=f"Non-random missingness bias on '{best_bias['col']}' across '{best_bias['cat']}'",
                    description=f"Null rate reaches {best_bias['high_pct']}% in '{best_bias['high_group']}' vs {best_bias['low_pct']}% in '{best_bias['low_group']}'.",
                    affected_columns=[best_bias["cat"], best_bias["col"]],
                    evidence_reference=ev_id,
                    verified_metrics=best_bias,
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_cav_miss_bias",
                    title=f"Missingness bias: '{best_bias['col']}' null rate reaches {best_bias['high_pct']}% in '{best_bias['high_group']}'",
                    category="caveat",
                    what_happened=(
                        f"Missing values in '{best_bias['col']}' are unevenly distributed across '{best_bias['cat']}': "
                        f"{best_bias['high_pct']}% missing in '{best_bias['high_group']}' vs {best_bias['low_pct']}% in '{best_bias['low_group']}' ({best_bias['gap_pp']} pp gap)."
                    ),
                    why_interesting="Non-random missingness can severely distort group comparisons and predictive models on this column.",
                    reliability_summary=f"Audited across all valid '{best_bias['cat']}' cohorts (gap = {best_bias['gap_pp']} percentage points).",
                    potential_explanation="Hypothesis: cohort-specific capture gaps, conditional optional fields, or subgroup dropouts.",
                    recommended_investigation=f"Inspect data quality and imputation impact for '{best_bias['col']}' grouped by '{best_bias['cat']}'.",
                    recommended_visualization="bar",
                    explorations_tab="quality",
                    follow_up_question=f"Check missingness in {best_bias['col']} across {best_bias['cat']}",
                    relevant_columns=[best_bias["cat"], best_bias["col"]],
                    evidence_references=[ev_id],
                    verified_metrics=best_bias,
                    confidence="high" if best_bias["gap_pp"] >= 35.0 else "medium",
                    effect_size=min(1.0, best_bias["gap_pp"] / 60.0),
                )
            )

    # 4. Small sample / High-cardinality categorical bias / Leakage warnings
    if 0 < s.row_count < 30:
        caveats.append(
            CaveatItem(
                id="cav_small_sample",
                caveat_type="small_sample_size",
                severity="high",
                title=f"Small sample caution ({s.row_count} rows)",
                description=f"With only {s.row_count} records, effect sizes and subgroup comparisons carry high sampling variance.",
                affected_columns=[],
                verified_metrics={"row_count": s.row_count},
            )
        )
    high_card_dims = [
        c for c in s.high_cardinality_columns
        if c not in set(s.date_columns) and c not in set(s.identifier_columns)
    ]
    if high_card_dims:
        caveats.append(
            CaveatItem(
                id="cav_high_card",
                caveat_type="high_cardinality_bias",
                severity="low",
                title=f"High-cardinality dimensions ({len(high_card_dims)} column(s))",
                description=f"High-cardinality fields ({', '.join(high_card_dims[:3])}) can inflate association metrics or leak row identity.",
                affected_columns=high_card_dims[:4],
                verified_metrics={"high_cardinality_count": len(high_card_dims)},
            )
        )
    if len(num_cols) >= 6:
        pairs_tested = len(num_cols) * (len(num_cols) - 1) // 2
        caveats.append(
            CaveatItem(
                id="cav_multiplicity",
                caveat_type="multiple_comparisons",
                severity="low",
                title=f"Multiple-comparisons awareness ({pairs_tested} numeric pairs screened)",
                description=f"Screening {pairs_tested} numeric pairings increases false-discovery odds; prioritize strong effect sizes and low p-values.",
                affected_columns=[],
                verified_metrics={"pairs_screened": pairs_tested},
            )
        )

    return evidence, findings, caveats
