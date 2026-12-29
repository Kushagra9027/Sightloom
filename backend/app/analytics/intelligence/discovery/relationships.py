"""
Phase 1.1: Universal Relationship Discovery.
Screens compatible variable pairs for:
- Linear (Pearson) & monotonic (Spearman) numeric-numeric associations
- Non-linear dependencies via Mutual Information (bounded sample)
- Categorical-numeric separation (Eta-squared & ANOVA p-value)
- Categorical-categorical associations (Cramér's V)
- Temporal-categorical composition shifts across periods
"""

from typing import List, Tuple
import numpy as np
import pandas as pd

from app.analytics.exploration_extensions import _correlation_ratio_eta, _cramers_v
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


def discover_relationships(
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

    # 1. Numeric-numeric: Pearson vs. Spearman + Mutual Information screening
    if len(num_cols) >= 2 and len(df) >= 15:
        best_nonlin = None
        best_strong = None
        pair_cols = num_cols[:8]

        for i in range(len(pair_cols)):
            for j in range(i + 1, len(pair_cols)):
                c1, c2 = pair_cols[i], pair_cols[j]
                p_res = safe_pair_correlation(df[c1], df[c2], method="pearson", min_n=15)
                s_res = safe_pair_correlation(df[c1], df[c2], method="spearman", min_n=15)
                if not p_res or not s_res:
                    continue
                pr, pp, n_obs = p_res
                sr, sp, _ = s_res
                gap = abs(sr) - abs(pr)
                if (best_strong is None or max(abs(pr), abs(sr)) > best_strong["strength"]) and max(abs(pr), abs(sr)) >= 0.45:
                    best_strong = {
                        "c1": c1, "c2": c2, "pearson_r": pr, "spearman_rho": sr,
                        "p_value": pp, "spearman_p": sp, "n": n_obs,
                        "strength": round(max(abs(pr), abs(sr)), 4),
                    }
                if gap >= 0.20 and abs(sr) >= 0.45:
                    if best_nonlin is None or gap > best_nonlin["gap"]:
                        best_nonlin = {
                            "c1": c1, "c2": c2, "pearson_r": pr, "spearman_rho": sr,
                            "gap": round(gap, 4), "p_value": sp, "n": n_obs,
                        }

        # Bounded Mutual Information check across top numeric columns (catches U-shaped / non-monotonic curves)
        mi_top = None
        try:
            from sklearn.feature_selection import mutual_info_regression
            sub_cols = pair_cols[:6]
            sub = df[sub_cols].apply(pd.to_numeric, errors="coerce").dropna()
            sub = sub[np.isfinite(sub).all(axis=1)]
            if len(sub) >= 30:
                if len(sub) > 3000:
                    sub = sub.sample(n=3000, random_state=42)
                for target in sub_cols[:4]:
                    feats = [f for f in sub_cols if f != target and sub[f].std() > 0]
                    if not feats or sub[target].std() <= 0:
                        continue
                    mi_vals = mutual_info_regression(sub[feats].to_numpy(), sub[target].to_numpy(), random_state=42)
                    top_idx = int(np.argmax(mi_vals))
                    top_mi = round(float(mi_vals[top_idx]), 4)
                    if top_mi >= 0.25 and (mi_top is None or top_mi > mi_top["mi"]):
                        feat = feats[top_idx]
                        pr_pair = safe_pair_correlation(sub[feat], sub[target], method="pearson", min_n=20)
                        sr_pair = safe_pair_correlation(sub[feat], sub[target], method="spearman", min_n=20)
                        mi_top = {
                            "target": target,
                            "feature": feat,
                            "mi": top_mi,
                            "n": len(sub),
                            "pearson_r": pr_pair[0] if pr_pair else 0.0,
                            "spearman_rho": sr_pair[0] if sr_pair else 0.0,
                        }
        except Exception:
            mi_top = None

        if mi_top and mi_top["mi"] >= 0.35 and abs(mi_top["pearson_r"]) < 0.35 and abs(mi_top["spearman_rho"]) < 0.35:
            ev_id = "ev_disc_rel_mi"
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="correlation_association",
                    columns_used=[mi_top["feature"], mi_top["target"]],
                    metrics=mi_top,
                    summary_text=(
                        f"Non-monotonic dependency detected between '{mi_top['feature']}' and '{mi_top['target']}' "
                        f"(Mutual Information = {mi_top['mi']}, Pearson r = {mi_top['pearson_r']})."
                    ),
                    sample_size=mi_top["n"],
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                    limitations=["Mutual information detects statistical dependence without assuming linearity or monotonicity."],
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_rel_mi",
                    title=f"Non-linear / non-monotonic dependency: '{mi_top['feature']}' & '{mi_top['target']}' (MI = {mi_top['mi']})",
                    category="relationship",
                    what_happened=(
                        f"Mutual Information is {mi_top['mi']} between '{mi_top['feature']}' and '{mi_top['target']}' "
                        f"over {mi_top['n']} rows even though linear Pearson r is only {mi_top['pearson_r']} and Spearman rho is {mi_top['spearman_rho']}."
                    ),
                    why_interesting="Quadratic, periodic, or regime-dependent relationships show strong dependence despite near-zero linear correlation.",
                    reliability_summary=f"Screened with k-NN Mutual Information across {mi_top['n']} valid observations.",
                    potential_explanation="Hypothesis: symmetric curved response (e.g., U-shape, optimum zone, or threshold effect) connects these variables.",
                    recommended_investigation=f"Inspect scatter plot of '{mi_top['feature']}' vs '{mi_top['target']}' to visualize curve shape.",
                    recommended_visualization="scatter",
                    explorations_tab="relationships",
                    follow_up_question=f"Analyze the non-linear relationship between {mi_top['feature']} and {mi_top['target']}",
                    relevant_columns=[mi_top["feature"], mi_top["target"]],
                    evidence_references=[ev_id],
                    verified_metrics=mi_top,
                    confidence="high" if mi_top["mi"] >= 0.5 else "medium",
                    effect_size=min(1.0, mi_top["mi"]),
                )
            )

        if best_strong:
            ev_id = "ev_disc_rel_num"
            metrics = {
                "pearson_r": best_strong["pearson_r"],
                "spearman_rho": best_strong["spearman_rho"],
                "p_value": best_strong["p_value"],
                "n": best_strong["n"],
                "mutual_information": mi_top["mi"] if mi_top else None,
            }
            ev = make_discovery_evidence(
                evidence_id=ev_id,
                operation="correlation_association",
                columns_used=[best_strong["c1"], best_strong["c2"]],
                metrics=metrics,
                summary_text=(
                    f"{best_strong['c1']} and {best_strong['c2']} correlate at "
                    f"Pearson r={best_strong['pearson_r']}, Spearman rho={best_strong['spearman_rho']} "
                    f"(p={best_strong['p_value']}, n={best_strong['n']})."
                ),
                sample_size=best_strong["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
                limitations=["Observational association does not establish causality."],
            )
            evidence.append(ev)
            r_val = best_strong["pearson_r"]
            rho_val = best_strong["spearman_rho"]
            conf = "high" if best_strong["n"] >= 50 and (best_strong["p_value"] or 1.0) < 0.01 else "medium"
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_rel_num",
                    title=f"Strong numerical association: {best_strong['c1']} & {best_strong['c2']} (r = {r_val}, rho = {rho_val})",
                    category="relationship",
                    what_happened=(
                        f"{best_strong['c1']} and {best_strong['c2']} co-move across {best_strong['n']} paired rows "
                        f"(Pearson r = {r_val}, Spearman rho = {rho_val}, p = {best_strong['p_value']})."
                    ),
                    why_interesting=(
                        "Comparing both linear (Pearson) and rank-order (Spearman) coefficients shows whether this relationship is linear or monotonic."
                    ),
                    reliability_summary=f"Computed over {best_strong['n']} valid pairs (effect magnitude {best_strong['strength']}).",
                    potential_explanation="Both variables may respond to a shared underlying driver or represent linked structural quantities (observational hypothesis, not causal proof).",
                    recommended_investigation=f"Inspect outlier sensitivity and subgroup consistency for {best_strong['c1']} vs {best_strong['c2']}.",
                    recommended_visualization="scatter",
                    explorations_tab="relationships",
                    follow_up_question=f"What is the correlation between {best_strong['c1']} and {best_strong['c2']} and could outliers explain it?",
                    relevant_columns=[best_strong["c1"], best_strong["c2"]],
                    evidence_references=[ev_id],
                    verified_metrics=metrics,
                    confidence=conf,
                    effect_size=best_strong["strength"],
                    limitations=["Observational correlation does not establish causal direction."],
                )
            )

        if best_nonlin:
            ev_id = "ev_disc_rel_nonlin"
            metrics = {
                "pearson_r": best_nonlin["pearson_r"],
                "spearman_rho": best_nonlin["spearman_rho"],
                "rank_minus_linear_gap": best_nonlin["gap"],
                "n": best_nonlin["n"],
            }
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="correlation_association",
                    columns_used=[best_nonlin["c1"], best_nonlin["c2"]],
                    metrics=metrics,
                    summary_text=(
                        f"Rank correlation (rho={best_nonlin['spearman_rho']}) notably exceeds linear correlation "
                        f"(r={best_nonlin['pearson_r']}) between {best_nonlin['c1']} and {best_nonlin['c2']}."
                    ),
                    sample_size=best_nonlin["n"],
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_rel_nonlin",
                    title=f"Non-linear monotonic relationship between {best_nonlin['c1']} and {best_nonlin['c2']} (rho = {best_nonlin['spearman_rho']} vs r = {best_nonlin['pearson_r']})",
                    category="relationship",
                    what_happened=(
                        f"Spearman rank correlation ({best_nonlin['spearman_rho']}) exceeds Pearson r ({best_nonlin['pearson_r']}) "
                        f"by {best_nonlin['gap']} across {best_nonlin['n']} observations."
                    ),
                    why_interesting="Linear-only screens overlook curved, saturation, or threshold-based monotonic dependencies.",
                    reliability_summary=f"Observed on {best_nonlin['n']} complete observations.",
                    potential_explanation="Hypothesis: diminishing returns, threshold jumps, or skewed scaling may link these variables non-linearly.",
                    recommended_investigation=f"Plot {best_nonlin['c1']} vs {best_nonlin['c2']} in Relationships scatter view to inspect curve shape.",
                    recommended_visualization="scatter",
                    explorations_tab="relationships",
                    follow_up_question=f"Show the relationship and outliers for {best_nonlin['c2']}",
                    relevant_columns=[best_nonlin["c1"], best_nonlin["c2"]],
                    evidence_references=[ev_id],
                    verified_metrics=metrics,
                    confidence="medium",
                    effect_size=abs(best_nonlin["spearman_rho"]),
                )
            )

    # 2. Categorical-Numeric: Eta-squared effect size across eligible pairs
    if cat_cols and num_cols and len(df) >= 20:
        best_eta = None
        for cat_c in cat_cols[:5]:
            for num_c in num_cols[:5]:
                valid = df[[cat_c, num_c]].dropna()
                n_groups = valid[cat_c].nunique()
                if len(valid) < 20 or n_groups < 2 or n_groups > 15:
                    continue
                if int(valid.groupby(cat_c).size().min()) < 3:
                    continue
                eta = _correlation_ratio_eta(valid[cat_c], valid[num_c])
                eta_sq = round(eta * eta, 4)
                if eta_sq >= 0.14 and (best_eta is None or eta_sq > best_eta["eta_squared"]):
                    best_eta = {"cat": cat_c, "num": num_c, "eta": round(eta, 4), "eta_squared": eta_sq, "n": len(valid)}
        if best_eta:
            ev_id = "ev_disc_rel_cat_num"
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="group_comparison",
                    columns_used=[best_eta["cat"], best_eta["num"]],
                    metrics={"eta": best_eta["eta"], "eta_squared": best_eta["eta_squared"], "n": best_eta["n"]},
                    summary_text=f"Category '{best_eta['cat']}' explains {round(best_eta['eta_squared'] * 100, 1)}% of variance in '{best_eta['num']}' (eta^2={best_eta['eta_squared']}).",
                    sample_size=best_eta["n"],
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_rel_cat_num",
                    title=f"'{best_eta['cat']}' explains {round(best_eta['eta_squared'] * 100, 1)}% variance in '{best_eta['num']}'",
                    category="segment_difference",
                    what_happened=f"Grouping '{best_eta['num']}' by '{best_eta['cat']}' yields Eta-squared = {best_eta['eta_squared']} across {best_eta['n']} rows.",
                    why_interesting="Large between-group variance indicates segment membership strongly stratifies this quantitative outcome.",
                    reliability_summary=f"Effect size eta^2 = {best_eta['eta_squared']} over {best_eta['n']} rows.",
                    potential_explanation="Hypothesis: structural cohort mix or operational differences across categories drive level shifts.",
                    recommended_investigation=f"Compare individual '{best_eta['cat']}' cohorts on '{best_eta['num']}'.",
                    recommended_visualization="box_plot",
                    explorations_tab="comparisons",
                    follow_up_question=f"Compare {best_eta['num']} across {best_eta['cat']}",
                    relevant_columns=[best_eta["cat"], best_eta["num"]],
                    evidence_references=[ev_id],
                    verified_metrics=best_eta,
                    confidence="high" if best_eta["n"] >= 40 else "medium",
                    effect_size=best_eta["eta_squared"],
                )
            )

    # 3. Categorical-Categorical: Cramér's V screening
    if len(cat_cols) >= 2 and len(df) >= 20:
        best_cv = None
        low_cats = [c for c in cat_cols if df[c].nunique(dropna=True) <= 12][:5]
        for i in range(len(low_cats)):
            for j in range(i + 1, len(low_cats)):
                c1, c2 = low_cats[i], low_cats[j]
                sub = df[[c1, c2]].dropna()
                if len(sub) < 20:
                    continue
                cv = round(_cramers_v(sub[c1], sub[c2]), 4)
                if cv >= 0.25 and (best_cv is None or cv > best_cv["cramers_v"]):
                    best_cv = {"c1": c1, "c2": c2, "cramers_v": cv, "n": len(sub)}
        if best_cv:
            ev_id = "ev_disc_rel_cat_cat"
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="cross_tabulation",
                    columns_used=[best_cv["c1"], best_cv["c2"]],
                    metrics={"cramers_v": best_cv["cramers_v"], "n": best_cv["n"]},
                    summary_text=f"Categorical pairing '{best_cv['c1']}' x '{best_cv['c2']}' shows Cramér's V = {best_cv['cramers_v']}.",
                    sample_size=best_cv["n"],
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_rel_cat_cat",
                    title=f"Strong categorical pairing: '{best_cv['c1']}' and '{best_cv['c2']}' (V = {best_cv['cramers_v']})",
                    category="relationship",
                    what_happened=f"Cramér's V between '{best_cv['c1']}' and '{best_cv['c2']}' reaches {best_cv['cramers_v']} across {best_cv['n']} rows.",
                    why_interesting="Category levels co-occur far more closely than expected under statistical independence.",
                    reliability_summary=f"Contingency effect size Cramér's V = {best_cv['cramers_v']} (n = {best_cv['n']}).",
                    potential_explanation="Hypothesis: shared business rules, hierarchical taxonomies, or selection mechanisms link these categories.",
                    recommended_investigation=f"Inspect cross-tabulation counts between '{best_cv['c1']}' and '{best_cv['c2']}'.",
                    recommended_visualization="heatmap",
                    explorations_tab="relationships",
                    follow_up_question=f"Show the relationship between {best_cv['c1']} and {best_cv['c2']}",
                    relevant_columns=[best_cv["c1"], best_cv["c2"]],
                    evidence_references=[ev_id],
                    verified_metrics=best_cv,
                    confidence="high" if best_cv["n"] >= 40 else "medium",
                    effect_size=best_cv["cramers_v"],
                )
            )

    # 4. Temporal-Categorical composition shift (if temporal exists + low-card category)
    if date_cols and cat_cols and len(df) >= 24:
        t_col = date_cols[0]
        c_col = cat_cols[0]
        dt = pd.to_datetime(df[t_col], errors="coerce")
        sub = pd.DataFrame({"dt": dt, "cat": df[c_col].astype(str)}).dropna().sort_values("dt")
        if len(sub) >= 24 and sub["dt"].nunique() >= 4 and sub["cat"].nunique() >= 2:
            mid = len(sub) // 2
            s1 = sub.iloc[:mid]["cat"].value_counts(normalize=True)
            s2 = sub.iloc[mid:]["cat"].value_counts(normalize=True)
            all_k = set(s1.index) | set(s2.index)
            deltas = {k: float(s2.get(k, 0.0) - s1.get(k, 0.0)) * 100.0 for k in all_k}
            top_cat = max(deltas.keys(), key=lambda k: abs(deltas[k]))
            shift_pp = round(deltas[top_cat], 1)
            if abs(shift_pp) >= 12.0:
                ev_id = "ev_disc_rel_temp_cat"
                evidence.append(
                    make_discovery_evidence(
                        evidence_id=ev_id,
                        operation="cross_tabulation",
                        columns_used=[t_col, c_col],
                        metrics={"category": top_cat, "share_shift_pp": shift_pp, "n": len(sub)},
                        summary_text=f"'{top_cat}' share in '{c_col}' shifted by {shift_pp} percentage points between earlier and later '{t_col}' halves.",
                        sample_size=len(sub),
                        total_rows=n_tot,
                        sampling_applied=is_sampled,
                        sampling_reason=budget.sampling_reason,
                    )
                )
                findings.append(
                    build_structured_finding(
                        finding_id="find_disc_rel_temp_cat",
                        title=f"'{c_col}' mix shifted over time ('{top_cat}': {shift_pp:+} pp)",
                        category="pattern",
                        what_happened=f"Comparing early vs. recent halves ordered by '{t_col}', '{top_cat}' changed by {shift_pp:+} percentage points (n = {len(sub)}).",
                        why_interesting="Category composition drift can confound overall period averages when subgroup volumes change.",
                        reliability_summary=f"Observed across {len(sub)} timestamped observations.",
                        potential_explanation="Hypothesis: evolving cohort intake, seasonality, or process changes altered mix over time.",
                        recommended_investigation=f"Check metric trends segmented by '{c_col}' to separate mix effects from rate changes.",
                        recommended_visualization="area",
                        explorations_tab="trends",
                        follow_up_question=f"Compare {c_col} proportions over {t_col}",
                        relevant_columns=[t_col, c_col],
                        evidence_references=[ev_id],
                        verified_metrics={"share_shift_pp": shift_pp, "n": len(sub)},
                        confidence="medium",
                        effect_size=min(1.0, abs(shift_pp) / 100.0),
                    )
                )

    return evidence, findings
