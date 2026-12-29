"""
Phase 1.5: Bounded Segment Discovery.
Identifies high/low outcome segments (with Cohen's d standardized effect size, min cohort size >= 5)
and bounded 2-way categorical interaction hotspots without combinatorial explosion.
"""

import math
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


def discover_segments(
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
    if not cat_cols or not num_cols or len(df) < 20:
        return evidence, findings

    min_grp_n = max(5, int(len(df) * 0.02))
    best_gap = None

    for cat_c in [c for c in cat_cols if 2 <= df[c].nunique(dropna=True) <= 12][:4]:
        for num_c in num_cols[:4]:
            valid = pd.DataFrame({
                "g": df[cat_c].astype(str),
                "m": pd.to_numeric(df[num_c], errors="coerce"),
            }).dropna()
            if len(valid) < 20:
                continue
            stats = valid.groupby("g")["m"].agg(["count", "mean", "std"]).dropna(subset=["mean"])
            stats = stats[stats["count"] >= min_grp_n]
            if len(stats) < 2:
                continue

            top_g = str(stats["mean"].idxmax())
            bot_g = str(stats["mean"].idxmin())
            if top_g == bot_g:
                continue
            top_m = float(stats.loc[top_g, "mean"])
            bot_m = float(stats.loc[bot_g, "mean"])
            top_s = float(stats.loc[top_g, "std"]) if pd.notna(stats.loc[top_g, "std"]) else 0.0
            bot_s = float(stats.loc[bot_g, "std"]) if pd.notna(stats.loc[bot_g, "std"]) else 0.0
            pooled = math.sqrt(((top_s ** 2) + (bot_s ** 2)) / 2.0)
            if pooled <= 0:
                continue
            cohen_d = round(abs(top_m - bot_m) / pooled, 3)
            if cohen_d >= 0.65 and (best_gap is None or cohen_d > best_gap["cohen_d"]):
                best_gap = {
                    "cat": cat_c,
                    "num": num_c,
                    "top_group": top_g,
                    "bottom_group": bot_g,
                    "top_mean": round(top_m, 2),
                    "bottom_mean": round(bot_m, 2),
                    "cohen_d": cohen_d,
                    "n": len(valid),
                }

    if best_gap:
        ev_id = "ev_disc_seg_gap"
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="segment_difference",
                columns_used=[best_gap["cat"], best_gap["num"]],
                metrics=best_gap,
                summary_text=(
                    f"Largest segment disparity on '{best_gap['num']}' across '{best_gap['cat']}': "
                    f"'{best_gap['top_group']}' ({best_gap['top_mean']}) vs '{best_gap['bottom_group']}' "
                    f"({best_gap['bottom_mean']}), Cohen's d={best_gap['cohen_d']}."
                ),
                sample_size=best_gap["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_seg_gap",
                title=f"Sharp segment gap in '{best_gap['num']}': '{best_gap['top_group']}' vs '{best_gap['bottom_group']}' (d = {best_gap['cohen_d']})",
                category="segment_difference",
                what_happened=(
                    f"Across '{best_gap['cat']}' cohorts with >= {min_grp_n} rows, '{best_gap['top_group']}' averages "
                    f"{best_gap['top_mean']:,} vs {best_gap['bottom_mean']:,} for '{best_gap['bottom_group']}' (Cohen's d = {best_gap['cohen_d']})."
                ),
                why_interesting="A large standardized effect size shows segment differences remain meaningful even relative to within-segment variance.",
                reliability_summary=f"Cohort minimum size >= {min_grp_n}; overall n = {best_gap['n']}.",
                potential_explanation="Hypothesis: group composition, eligibility criteria, or segment-level behavior differs systematically.",
                recommended_investigation=f"Run Segment A ('{best_gap['top_group']}') vs Segment B ('{best_gap['bottom_group']}') comparison.",
                recommended_visualization="bar",
                explorations_tab="comparisons",
                follow_up_question=f"Compare average {best_gap['num']} across {best_gap['cat']}",
                relevant_columns=[best_gap["cat"], best_gap["num"]],
                evidence_references=[ev_id],
                verified_metrics=best_gap,
                confidence="high" if best_gap["cohen_d"] >= 0.8 and best_gap["n"] >= 40 else "medium",
                effect_size=min(1.0, best_gap["cohen_d"] / 2.0),
            )
        )

    # Bounded 2-way interaction check (only top 2 low-cardinality dims <= 6 values each)
    low_dims = [c for c in cat_cols if 2 <= df[c].nunique(dropna=True) <= 6]
    if len(low_dims) >= 2 and num_cols and len(df) >= 35:
        d1, d2 = low_dims[0], low_dims[1]
        m_c = num_cols[0]
        sub = pd.DataFrame({
            "d1": df[d1].astype(str),
            "d2": df[d2].astype(str),
            "m": pd.to_numeric(df[m_c], errors="coerce"),
        }).dropna()
        if len(sub) >= 35:
            combo = sub.groupby(["d1", "d2"])["m"].agg(["count", "mean"])
            combo = combo[combo["count"] >= 8]
            if len(combo) >= 4 and sub["m"].std() > 0:
                pop_mean = float(sub["m"].mean())
                combo["z"] = (combo["mean"] - pop_mean) / float(sub["m"].std())
                best_idx = combo["z"].abs().idxmax()
                best_z = round(float(combo.loc[best_idx, "z"]), 2)
                if abs(best_z) >= 1.25:
                    combo_mean = round(float(combo.loc[best_idx, "mean"]), 2)
                    combo_n = int(combo.loc[best_idx, "count"])
                    ev_id = "ev_disc_seg_inter"
                    label_combo = f"{best_idx[0]} × {best_idx[1]}"
                    metrics = {"combo_mean": combo_mean, "pop_mean": round(pop_mean, 2), "z": best_z, "combo_n": combo_n}
                    evidence.append(
                        make_discovery_evidence(
                            evidence_id=ev_id,
                            operation="segment_difference",
                            columns_used=[d1, d2, m_c],
                            metrics=metrics,
                            summary_text=f"2-way segment '{label_combo}' ({combo_n} rows) averages {combo_mean} on '{m_c}' vs overall {pop_mean:.2f} (z={best_z}).",
                            sample_size=len(sub),
                            total_rows=n_tot,
                            sampling_applied=is_sampled,
                            sampling_reason=budget.sampling_reason,
                        )
                    )
                    findings.append(
                        build_structured_finding(
                            finding_id="find_disc_seg_inter",
                            title=f"Subgroup hotspot: '{label_combo}' on '{m_c}' (mean {combo_mean}, z = {best_z})",
                            category="segment_difference",
                            what_happened=f"Combining '{d1}' and '{d2}', subgroup '{label_combo}' (n = {combo_n}) averages {combo_mean:,} vs overall {pop_mean:,.2f}.",
                            why_interesting="Two-factor interactions often hide inside single-column group averages.",
                            reliability_summary=f"Bounded interaction screen (min subgroup n = 8); subgroup size {combo_n}.",
                            potential_explanation="Hypothesis: joint interaction between two categorical attributes amplifies outcome differences.",
                            recommended_investigation=f"Check cross-tabulation of '{d1}' × '{d2}' and filter '{m_c}' in Comparisons.",
                            recommended_visualization="heatmap",
                            explorations_tab="comparisons",
                            follow_up_question=f"Compare {m_c} across {d1} and {d2}",
                            relevant_columns=[d1, d2, m_c],
                            evidence_references=[ev_id],
                            verified_metrics=metrics,
                            confidence="medium",
                            effect_size=min(1.0, abs(best_z) / 2.5),
                        )
                    )

    return evidence, findings
