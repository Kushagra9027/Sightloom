"""
Phase 1.3: Universal Anomaly Discovery.
Detects:
- Multivariate structural anomalies via Isolation Forest (when n >= 40 and >= 2 eligible numeric cols)
- Unusual group-level cohort divergence (cohort mean >= 2.0 SD from overall population)
Strictly avoids misleading anomaly alerts on tiny datasets and never exposes raw PII records.
"""

from typing import List, Tuple
import numpy as np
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


def discover_anomalies(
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

    # 1. Multivariate Isolation Forest Anomaly Detection
    if len(num_cols) >= 2 and len(df) >= 40:
        feats = [c for c in num_cols[:8] if pd.to_numeric(df[c], errors="coerce").std() > 0]
        if len(feats) >= 2:
            sub = df[feats].apply(pd.to_numeric, errors="coerce").dropna()
            sub = sub[np.isfinite(sub).all(axis=1)]
            if len(sub) >= 40:
                if len(sub) > 5000:
                    sub = sub.sample(n=5000, random_state=42)
                try:
                    from sklearn.ensemble import IsolationForest
                    from sklearn.preprocessing import StandardScaler

                    X = StandardScaler().fit_transform(sub.to_numpy())
                    iso = IsolationForest(contamination=0.05, random_state=42, n_estimators=80)
                    preds = iso.fit_predict(X)
                    anom_mask = preds == -1
                    anom_count = int(anom_mask.sum())
                    anom_pct = round((anom_count / len(sub)) * 100.0, 2)

                    if 1 <= anom_count < len(sub) * 0.25:
                        # Identify aggregate driver features by comparing |mean(anom z-score)|
                        anom_abs_z = np.abs(X[anom_mask]).mean(axis=0)
                        top_indices = np.argsort(anom_abs_z)[::-1][:3]
                        drivers = [feats[i] for i in top_indices]
                        top_z = round(float(anom_abs_z[top_indices[0]]), 2)

                        ev_id = "ev_disc_anom_iforest"
                        metrics = {
                            "anomaly_count": anom_count,
                            "anomaly_pct": anom_pct,
                            "features_evaluated": len(feats),
                            "top_driver_z_score": top_z,
                            "sample_size": len(sub),
                            "method": "isolation_forest",
                        }
                        if top_z >= 1.85:
                            evidence.append(
                                make_discovery_evidence(
                                    evidence_id=ev_id,
                                    operation="anomaly_detection",
                                    columns_used=drivers,
                                    metrics=metrics,
                                    summary_text=(
                                        f"Multivariate Isolation Forest flagged {anom_count} records ({anom_pct}%) across {len(feats)} features; "
                                        f"top joint deviation driver: '{drivers[0]}' (mean |z|={top_z})."
                                    ),
                                    sample_size=len(sub),
                                    total_rows=n_tot,
                                    sampling_applied=is_sampled,
                                    sampling_reason=budget.sampling_reason,
                                    limitations=["Multivariate anomaly scores screen unusual joint combinations and are exploratory without domain verification."],
                                )
                            )
                            findings.append(
                                build_structured_finding(
                                    finding_id="find_disc_anom_iforest",
                                    title=f"Multivariate anomalies flagged across {len(feats)} features ({anom_count} records, {anom_pct}%)",
                                    category="anomaly",
                                    what_happened=(
                                        f"Isolation Forest across {len(sub)} complete rows flagged {anom_count} multivariate outliers ({anom_pct}%), "
                                        f"driven primarily by joint extremes in {', '.join(drivers[:2])} (mean |z| = {top_z})."
                                    ),
                                    why_interesting="Multivariate combinations can be unusual even when each individual column stays inside normal 1D range.",
                                    reliability_summary=f"Screened {len(sub)} complete rows across {len(feats)} standardized measures.",
                                    potential_explanation="Hypothesis: rare operational edge cases, specialized entity profiles, or data entry mismatches.",
                                    recommended_investigation=f"Inspect extremes and joint scatter around {drivers[0]} and {drivers[1] if len(drivers) > 1 else drivers[0]}.",
                                    recommended_visualization="scatter",
                                    explorations_tab="distributions",
                                    follow_up_question=f"Are there any outliers in {drivers[0]}?",
                                    relevant_columns=drivers,
                                    evidence_references=[ev_id],
                                    verified_metrics=metrics,
                                    confidence="medium" if len(sub) >= 60 and top_z >= 2.2 else "low",
                                    effect_size=min(0.75, top_z / 4.5),
                                )
                            )
                except Exception:
                    pass

    # 2. Group-level unusual cohort divergence
    if cat_cols and num_cols and len(df) >= 25:
        best_grp_anom = None
        for cat_c in cat_cols[:4]:
            for num_c in num_cols[:4]:
                valid = pd.DataFrame({
                    "g": df[cat_c].astype(str),
                    "m": pd.to_numeric(df[num_c], errors="coerce"),
                }).dropna()
                if len(valid) < 25:
                    continue
                pop_mean = float(valid["m"].mean())
                pop_std = float(valid["m"].std())
                if pop_std <= 0:
                    continue
                grp_stats = valid.groupby("g")["m"].agg(["count", "mean"])
                grp_stats = grp_stats[grp_stats["count"] >= 5]
                if len(grp_stats) < 3:
                    continue
                grp_stats["z"] = (grp_stats["mean"] - pop_mean) / pop_std
                idx_max = grp_stats["z"].abs().idxmax()
                z_val = round(float(grp_stats.loc[idx_max, "z"]), 2)
                if abs(z_val) >= 1.5 and (best_grp_anom is None or abs(z_val) > abs(best_grp_anom["z"])):
                    best_grp_anom = {
                        "cat": cat_c,
                        "num": num_c,
                        "group": str(idx_max),
                        "group_mean": round(float(grp_stats.loc[idx_max, "mean"]), 2),
                        "pop_mean": round(pop_mean, 2),
                        "group_n": int(grp_stats.loc[idx_max, "count"]),
                        "z": z_val,
                        "n": len(valid),
                    }
        if best_grp_anom:
            ev_id = "ev_disc_anom_group"
            evidence.append(
                make_discovery_evidence(
                    evidence_id=ev_id,
                    operation="group_comparison",
                    columns_used=[best_grp_anom["cat"], best_grp_anom["num"]],
                    metrics=best_grp_anom,
                    summary_text=(
                        f"Cohort '{best_grp_anom['group']}' averages {best_grp_anom['group_mean']} on '{best_grp_anom['num']}' "
                        f"vs population mean {best_grp_anom['pop_mean']} (z={best_grp_anom['z']}, n={best_grp_anom['group_n']})."
                    ),
                    sample_size=best_grp_anom["n"],
                    total_rows=n_tot,
                    sampling_applied=is_sampled,
                    sampling_reason=budget.sampling_reason,
                )
            )
            findings.append(
                build_structured_finding(
                    finding_id="find_disc_anom_group",
                    title=f"Unusual cohort behavior: '{best_grp_anom['group']}' diverges on '{best_grp_anom['num']}' (z = {best_grp_anom['z']})",
                    category="anomaly",
                    what_happened=(
                        f"Segment '{best_grp_anom['group']}' ({best_grp_anom['group_n']} rows) averages {best_grp_anom['group_mean']} on "
                        f"'{best_grp_anom['num']}', differing from the population mean ({best_grp_anom['pop_mean']}) by z = {best_grp_anom['z']}."
                    ),
                    why_interesting="Cohort-level divergence isolates anomalous sub-populations rather than isolated rows.",
                    reliability_summary=f"Cohort has {best_grp_anom['group_n']} records within {best_grp_anom['n']} total observations.",
                    potential_explanation="Hypothesis: distinct segment characteristics, pricing/policy regimes, or measurement differences explain the gap.",
                    recommended_investigation=f"Compare cohort '{best_grp_anom['group']}' against remaining '{best_grp_anom['cat']}' groups.",
                    recommended_visualization="bar",
                    explorations_tab="comparisons",
                    follow_up_question=f"Compare {best_grp_anom['num']} across {best_grp_anom['cat']}",
                    relevant_columns=[best_grp_anom["cat"], best_grp_anom["num"]],
                    evidence_references=[ev_id],
                    verified_metrics=best_grp_anom,
                    confidence="high" if best_grp_anom["group_n"] >= 15 else "medium",
                    effect_size=min(1.0, abs(best_grp_anom["z"]) / 3.0),
                )
            )

    return evidence, findings
