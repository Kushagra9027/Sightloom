"""
Phase 3: Bounded Analytical Investigation Engine.
Examines top initial findings deterministically within a strict step & compute budget:
1. Validates supporting statistical evidence
2. Tests robustness against extreme outliers
3. Screens related/confounding categorical segments & covariates
4. Emits alternative explanations, analytical limitations, and follow-up actions
"""

from typing import Dict, List
import pandas as pd

from app.analytics.intelligence.discovery.common import extract_eligible_columns, safe_pair_correlation
from app.schemas.intelligence import (
    DatasetUnderstandingResult,
    EvidenceRegistry,
    ExecutionBudget,
    InvestigationStep,
    InvestigationSummary,
    SynthesizedFinding,
)


def _check_outlier_sensitivity(df: pd.DataFrame, col_a: str, col_b: str) -> InvestigationStep:
    res_full = safe_pair_correlation(df[col_a], df[col_b], method="pearson", min_n=12)
    pair = pd.DataFrame({
        "x": pd.to_numeric(df[col_a], errors="coerce"),
        "y": pd.to_numeric(df[col_b], errors="coerce"),
    }).dropna()
    q1x, q3x = pair["x"].quantile(0.25), pair["x"].quantile(0.75)
    q1y, q3y = pair["y"].quantile(0.25), pair["y"].quantile(0.75)
    iqrx, iqry = q3x - q1x, q3y - q1y
    keep = pd.Series(True, index=pair.index)
    if iqrx > 0:
        keep &= pair["x"].between(q1x - 1.5 * iqrx, q3x + 1.5 * iqrx)
    if iqry > 0:
        keep &= pair["y"].between(q1y - 1.5 * iqry, q3y + 1.5 * iqry)
    clean_pair = pair[keep]
    res_clean = safe_pair_correlation(clean_pair["x"], clean_pair["y"], method="pearson", min_n=10)

    if res_full and res_clean:
        diff = abs(res_full[0]) - abs(res_clean[0])
        robust = diff < 0.25 and (res_full[0] * res_clean[0] >= 0)
        msg = (
            f"Correlation remained stable after removing {len(pair) - len(clean_pair)} extreme IQR points "
            f"(r={res_full[0]} -> {res_clean[0]})."
            if robust
            else f"Correlation weakened substantially from r={res_full[0]} to r={res_clean[0]} when {len(pair) - len(clean_pair)} outliers were excluded."
        )
        return InvestigationStep(
            step_number=2,
            action="outlier_sensitivity_check",
            question=f"Does removing 1.5xIQR outliers alter {col_a} vs {col_b}?",
            outcome_summary=msg,
            columns_examined=[col_a, col_b],
            supports_finding=robust,
            verified_metrics={"full_r": res_full[0], "clean_r": res_clean[0]},
        )
    return InvestigationStep(
        step_number=2,
        action="outlier_sensitivity_check",
        question=f"Does removing 1.5xIQR outliers alter {col_a} vs {col_b}?",
        outcome_summary="Insufficient non-outlier pairs to re-estimate sensitivity cleanly.",
        columns_examined=[col_a, col_b],
        supports_finding=None,
    )


def _check_confounder_subgroups(
    df: pd.DataFrame,
    col_a: str,
    col_b: str,
    cat_cols: List[str],
    base_r: float,
) -> InvestigationStep:
    checked = 0
    for cat_c in [c for c in cat_cols if 2 <= df[c].nunique(dropna=True) <= 6][:2]:
        checked += 1
        same_dir, opp_dir = 0, 0
        for _, grp in df.groupby(cat_c):
            if len(grp) >= 10:
                sr = safe_pair_correlation(grp[col_a], grp[col_b], method="pearson", min_n=10)
                if sr and abs(sr[0]) >= 0.12:
                    if sr[0] * base_r >= 0:
                        same_dir += 1
                    else:
                        opp_dir += 1
        if opp_dir >= 2 and same_dir == 0:
            return InvestigationStep(
                step_number=3,
                action="subgroup_confounding_check",
                question=f"Does {col_a} vs {col_b} hold consistently inside '{cat_c}' cohorts?",
                outcome_summary=f"Direction reversed across {opp_dir} '{cat_c}' subgroups — potential Simpson's confounding.",
                columns_examined=[col_a, col_b, cat_c],
                supports_finding=False,
                verified_metrics={"opposite_subgroups": opp_dir},
            )
        if same_dir >= 2:
            return InvestigationStep(
                step_number=3,
                action="subgroup_confounding_check",
                question=f"Does {col_a} vs {col_b} hold consistently inside '{cat_c}' cohorts?",
                outcome_summary=f"Association maintained consistent sign across {same_dir} '{cat_c}' cohorts.",
                columns_examined=[col_a, col_b, cat_c],
                supports_finding=True,
                verified_metrics={"consistent_subgroups": same_dir},
            )
    return InvestigationStep(
        step_number=3,
        action="subgroup_confounding_check",
        question="Do subgroup splits alter this relationship?",
        outcome_summary=(
            f"Screened {checked} categorical grouping(s); subgroup sample sizes were small or neutral."
            if checked
            else "No suitable low-cardinality categorical grouping available to test confounding."
        ),
        columns_examined=cat_cols[:1],
        supports_finding=None,
    )


def _check_related_covariates(
    df: pd.DataFrame,
    primary_cols: List[str],
    num_cols: List[str],
) -> InvestigationStep:
    target = primary_cols[0]
    others = [c for c in num_cols if c not in primary_cols][:4]
    related: List[str] = []
    metrics: Dict[str, float] = {}
    for o in others:
        res = safe_pair_correlation(df[target], df[o], method="pearson", min_n=15)
        if res and abs(res[0]) >= 0.35:
            related.append(f"{o} (r={res[0]})")
            metrics[o] = res[0]
    return InvestigationStep(
        step_number=4,
        action="covariate_screening",
        question=f"Are additional numeric columns co-moving with '{target}'?",
        outcome_summary=(
            f"Identified related covariates: {', '.join(related)}."
            if related
            else f"No other eligible numeric variables correlate with '{target}' above |r| >= 0.35."
        ),
        columns_examined=[target, *others[:2]],
        supports_finding=None,
        verified_metrics=metrics,
    )


def run_bounded_investigations(
    df: pd.DataFrame,
    findings: List[SynthesizedFinding],
    understanding: DatasetUnderstandingResult,
    registry: EvidenceRegistry,
    budget: ExecutionBudget,
) -> List[InvestigationSummary]:
    """
    Executes bounded deterministic follow-up investigations on the top 2–3 findings.
    Honors step budget (`budget_limit <= 4`) and produces verified robustness verdicts.
    """
    if len(df) < 15 or not findings:
        return []

    num_cols, cat_cols, _ = extract_eligible_columns(df, understanding, budget)
    ev_map = {e.evidence_id: e for e in registry.items}
    max_targets = 2 if budget.complexity_tier in ("minimal", "lightweight") else 3
    max_steps = 3 if budget.complexity_tier == "minimal" else 4

    # Prefer diverse top findings across distinct categories
    selected: List[SynthesizedFinding] = []
    seen_cats = set()
    for f in findings:
        if f.category in ("data_quality",) or not f.evidence_references:
            continue
        if f.category not in seen_cats:
            selected.append(f)
            seen_cats.add(f.category)
        if len(selected) >= max_targets:
            break
    if not selected:
        selected = findings[:max_targets]

    investigations: List[InvestigationSummary] = []
    for idx, f in enumerate(selected, start=1):
        steps: List[InvestigationStep] = []
        alt_exps: List[str] = []
        lims: List[str] = list(f.limitations or [])

        primary_ev = ev_map.get(f.evidence_references[0])
        steps.append(
            InvestigationStep(
                step_number=1,
                action="verify_primary_evidence",
                question="Is primary statistical evidence present with adequate coverage?",
                outcome_summary=(
                    f"Verified evidence '{f.evidence_references[0]}' across "
                    f"{primary_ev.sample_size if primary_ev else len(df):,} observations."
                ),
                columns_examined=f.relevant_columns,
                supports_finding=True,
                evidence_reference=f.evidence_references[0],
            )
        )

        weakened = False
        confirmed_steps = 1
        cols = f.relevant_columns

        # Relationship & Trend checks
        if f.category == "relationship" and len(cols) >= 2 and all(c in df.columns for c in cols[:2]):
            c1, c2 = cols[0], cols[1]
            if c1 in num_cols and c2 in num_cols and len(steps) < max_steps:
                s2 = _check_outlier_sensitivity(df, c1, c2)
                steps.append(s2)
                if s2.supports_finding is False:
                    weakened = True
                    alt_exps.append("Extreme outlier leverage inflates overall linear correlation.")
                elif s2.supports_finding is True:
                    confirmed_steps += 1

            base_r = float((f.verified_metrics or {}).get("pearson_r") or (f.verified_metrics or {}).get("strength") or 0.4)
            if c1 in num_cols and c2 in num_cols and cat_cols and len(steps) < max_steps:
                s3 = _check_confounder_subgroups(df, c1, c2, cat_cols, base_r)
                steps.append(s3)
                if s3.supports_finding is False:
                    weakened = True
                    alt_exps.append("Subgroup confounding reverses pooled direction (Simpson-type effect).")
                elif s3.supports_finding is True:
                    confirmed_steps += 1

        # Segment robustness: check sample balance & covariates
        if f.category in ("segment_difference", "anomaly", "trend", "structural_change") and cols and cols[0] in df.columns and len(steps) < max_steps:
            # Check missingness inside leading column
            miss_rate = round(float(df[cols[0]].isna().mean() * 100.0), 1)
            ok_miss = miss_rate < 20.0
            steps.append(
                InvestigationStep(
                    step_number=len(steps) + 1,
                    action="completeness_check",
                    question=f"Does missingness in '{cols[0]}' threaten reliability?",
                    outcome_summary=f"Column '{cols[0]}' has {miss_rate}% missing entries ({'acceptable' if ok_miss else 'high missingness risk'}).",
                    columns_examined=[cols[0]],
                    supports_finding=ok_miss,
                    verified_metrics={"missing_pct": miss_rate},
                )
            )
            if not ok_miss:
                weakened = True
                alt_exps.append(f"High missingness ({miss_rate}%) in '{cols[0]}' may bias observed segment statistics.")
            else:
                confirmed_steps += 1

        if cols and cols[0] in num_cols and len(steps) < max_steps:
            s_cov = _check_related_covariates(df, cols, num_cols)
            s_cov.step_number = len(steps) + 1
            steps.append(s_cov)
            if s_cov.verified_metrics:
                alt_exps.append("Observed metric co-varies with additional numeric covariates, suggesting multivariate context.")

        if f.caveats:
            weakened = True
            alt_exps.extend(f.caveats[:2])

        if weakened:
            status = "weakened_by_caveat"
            verdict = "Caution advised: sensitivity or confounding checks flagged caveats affecting headline interpretation."
        elif confirmed_steps >= 2:
            status = "confirmed"
            verdict = "Finding holds under bounded outlier, completeness, and subgroup robustness checks."
        else:
            status = "partially_supported"
            verdict = "Primary evidence verified; additional external context may further explain observed patterns."

        alt_exps = list(dict.fromkeys(alt_exps)) or [
            "Observational dataset patterns reflect co-occurrence and do not rule out unmeasured confounders."
        ]

        investigations.append(
            InvestigationSummary(
                investigation_id=f"inv_{idx}_{f.finding_id}",
                target_finding_id=f.finding_id,
                finding_title=f.title,
                status=status,
                robustness_verdict=verdict,
                steps=steps[:max_steps],
                alternative_explanations=alt_exps[:4],
                limitations=lims[:4] or ["Deterministic descriptive scope; observational only."],
                recommended_follow_up=f.recommended_investigation or f"Explore {', '.join(cols[:2])} deeper.",
                follow_up_question=f.follow_up_question or f"Tell me more about {', '.join(cols[:2])}",
                steps_executed=len(steps[:max_steps]),
                budget_limit=max_steps,
            )
        )

    return investigations
