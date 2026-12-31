"""
Phase 1.4: Trend and Temporal Discovery.
Strictly gated by the presence of valid temporal columns (never fabricates time series).
Detects:
- Directional trends (Spearman rank trend & net change across ordered periods)
- Structural breaks (split-half before vs. after mean comparison via Welch t-test)
- Periodicity / seasonality hints (lag autocorrelation on >= 12 periods)
- Temporal point anomalies (periods diverging >= 2.0 SD from neighboring levels)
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


def _choose_freq(dt_series: pd.Series) -> str:
    uniq = pd.Series(dt_series.dropna().unique()).sort_values()
    if len(uniq) >= 3:
        median_gap_days = float(uniq.diff().dropna().dt.total_seconds().median() / 86400.0)
        if median_gap_days <= 2.0:
            return "D"
        if median_gap_days <= 10.0:
            return "W"
        if median_gap_days <= 45.0:
            return "ME"
        return "QE"
    span_days = float((dt_series.max() - dt_series.min()).total_seconds() / 86400.0)
    if span_days > 900:
        return "QE"
    if span_days > 90:
        return "ME"
    return "D"


def discover_temporal_patterns(
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    is_sampled: bool = False,
    total_rows: int = 0,
) -> Tuple[List[EvidenceItem], List[SynthesizedFinding]]:
    num_cols, _, date_cols = extract_eligible_columns(df, understanding, budget)
    evidence: List[EvidenceItem] = []
    findings: List[SynthesizedFinding] = []
    n_tot = total_rows or len(df)

    if not date_cols or not num_cols or len(df) < 12:
        return evidence, findings

    from scipy.stats import levene, spearmanr, ttest_ind
    t_col = date_cols[0]
    dt_parsed = pd.to_datetime(df[t_col], errors="coerce")

    best_trend = None
    best_break = None
    best_var_shift = None
    best_season = None
    best_spike = None

    # Prioritize numeric series by completeness & variability across up to 5 candidates
    cand_cols = sorted(
        num_cols,
        key=lambda c: float(pd.to_numeric(df[c], errors="coerce").notna().mean())
        * (1.0 if pd.to_numeric(df[c], errors="coerce").std() > 0 else 0.0),
        reverse=True,
    )[:5]

    for m_col in cand_cols:
        m_parsed = pd.to_numeric(df[m_col], errors="coerce")
        work = pd.DataFrame({"dt": dt_parsed, "m": m_parsed}).dropna().sort_values("dt")
        if len(work) < 12 or work["dt"].nunique() < 4:
            continue

        freq = _choose_freq(work["dt"])
        grouped = work.set_index("dt")["m"].resample(freq).mean().dropna()
        if len(grouped) < 4:
            grouped = work.set_index("dt")["m"].resample("D").mean().dropna()
        if len(grouped) < 4:
            continue

        vals = grouped.to_numpy(dtype=float)
        periods = len(vals)

        # 1. Directional monotonic trend
        x_idx = np.arange(periods, dtype=float)
        rho, p_val = spearmanr(x_idx, vals)
        rho_v = round(float(rho), 4) if pd.notna(rho) else 0.0
        p_v = round(float(p_val), 6) if pd.notna(p_val) else 1.0
        first_v, last_v = float(vals[0]), float(vals[-1])
        net_pct = round(((last_v - first_v) / abs(first_v)) * 100.0, 1) if first_v != 0 else 0.0
        if abs(rho_v) >= 0.45 and (best_trend is None or abs(rho_v) > abs(best_trend["rho_v"])):
            best_trend = {
                "m_col": m_col, "periods": periods, "rho_v": rho_v, "p_v": p_v,
                "net_pct": net_pct, "first_v": first_v, "last_v": last_v, "n": len(work),
            }

        # 2. Structural break across plausible cut points (supports non-midpoint shifts at 30%, 50%, 70%)
        if periods >= 10:
            for frac in (0.3, 0.5, 0.7):
                split_idx = int(periods * frac)
                if split_idx < 4 or (periods - split_idx) < 4:
                    continue
                early, late = vals[:split_idx], vals[split_idx:]
                _, break_p = ttest_ind(late, early, equal_var=False)
                e_mean, l_mean = float(np.mean(early)), float(np.mean(late))
                pct_shift = round(((l_mean - e_mean) / abs(e_mean)) * 100.0, 1) if e_mean != 0 else 0.0
                bp = round(float(break_p), 6) if pd.notna(break_p) else 1.0
                if bp < 0.02 and abs(pct_shift) >= 15.0:
                    score_metric = abs(pct_shift) * (1.0 - min(0.99, bp))
                    if best_break is None or score_metric > best_break["score_metric"]:
                        split_date = str(grouped.index[split_idx].date())
                        best_break = {
                            "m_col": m_col, "periods": periods, "split_idx": split_idx,
                            "split_date": split_date, "e_mean": e_mean, "l_mean": l_mean,
                            "pct_shift": pct_shift, "bp": bp, "n": len(work), "score_metric": score_metric,
                        }

                # Variance regime change screening (Levene + SD ratio)
                e_std, l_std = float(np.std(early, ddof=1)), float(np.std(late, ddof=1))
                if e_std > 0 and l_std > 0:
                    ratio = round(max(l_std / e_std, e_std / l_std), 2)
                    _, lev_p = levene(early, late)
                    lp = round(float(lev_p), 6) if pd.notna(lev_p) else 1.0
                    if ratio >= 2.2 and lp < 0.01:
                        if best_var_shift is None or ratio > best_var_shift["ratio"]:
                            best_var_shift = {
                                "m_col": m_col, "split_date": str(grouped.index[split_idx].date()),
                                "early_std": round(e_std, 2), "late_std": round(l_std, 2),
                                "ratio": ratio, "p_value": lp, "periods": periods, "n": len(work),
                            }

        # 3. Seasonality check (>= 12 periods, detrended residual, cycles must oscillate rather than plateau)
        if periods >= 12:
            detrended = vals - np.polyval(np.polyfit(x_idx, vals, 1), x_idx)
            if float(np.std(detrended)) > 1e-6:
                s_pd = pd.Series(detrended)
                c_lag, c_acf = None, 0.0
                for lag in (4, 6, 7, 12):
                    if periods >= lag * 2 and periods > lag + 4:
                        acf_val = s_pd.autocorr(lag=lag)
                        half_val = s_pd.autocorr(lag=max(1, lag // 2))
                        if (
                            pd.notna(acf_val)
                            and float(acf_val) >= 0.55
                            and (pd.isna(half_val) or float(half_val) < float(acf_val) - 0.25)
                            and float(acf_val) > c_acf
                        ):
                            c_acf = round(float(acf_val), 3)
                            c_lag = lag
                if c_lag and (best_season is None or c_acf > best_season["acf"]):
                    best_season = {"m_col": m_col, "lag": c_lag, "acf": c_acf, "periods": periods, "n": len(work)}

        # 4. Temporal point spike/drop
        if periods >= 5:
            diffs = vals - float(np.median(vals))
            mad = float(np.median(np.abs(diffs)))
            scale = mad * 1.4826 if mad > 0 else float(np.std(vals))
            if scale > 0:
                z_scores = (vals - float(np.median(vals))) / scale
                peak_idx = int(np.argmax(np.abs(z_scores)))
                peak_z = round(float(z_scores[peak_idx]), 2)
                if abs(peak_z) >= 2.8 and (best_spike is None or abs(peak_z) > abs(best_spike["peak_z"])):
                    best_spike = {
                        "m_col": m_col, "peak_z": peak_z, "peak_period": str(grouped.index[peak_idx].date()),
                        "peak_val": round(float(vals[peak_idx]), 2), "periods": periods, "n": len(work),
                    }

    if best_trend:
        m_col = best_trend["m_col"]
        ev_id = "ev_disc_temp_trend"
        metrics = {
            "periods": best_trend["periods"],
            "spearman_time_rho": best_trend["rho_v"],
            "p_value": best_trend["p_v"],
            "net_change_pct": best_trend["net_pct"],
            "start_value": round(best_trend["first_v"], 2),
            "end_value": round(best_trend["last_v"], 2),
        }
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="temporal_trend",
                columns_used=[t_col, m_col],
                metrics=metrics,
                summary_text=f"'{m_col}' over '{t_col}' exhibits {'upward' if best_trend['rho_v'] > 0 else 'downward'} trend (rho={best_trend['rho_v']}, net {best_trend['net_pct']}% across {best_trend['periods']} periods).",
                sample_size=best_trend["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
                limitations=["Observed historical trajectory; not a forward causal forecast."],
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_temp_trend",
                title=f"Directional {'growth' if best_trend['rho_v'] > 0 else 'decline'} in '{m_col}' over '{t_col}' ({best_trend['net_pct']:+}%)",
                category="trend",
                what_happened=f"Across {best_trend['periods']} time periods on '{t_col}', '{m_col}' shifted from {best_trend['first_v']:,.2f} to {best_trend['last_v']:,.2f} ({best_trend['net_pct']:+}%, Spearman rho = {best_trend['rho_v']}, p = {best_trend['p_v']}).",
                why_interesting="Consistent monotonic direction indicates sustained level change rather than random period noise.",
                reliability_summary=f"Evaluated over {best_trend['periods']} aggregated time buckets ({best_trend['n']} records).",
                potential_explanation="Hypothesis: secular adoption, pricing/operational shifts, or cumulative mix evolution.",
                recommended_investigation=f"Check before/after split and inspect whether subgroup mix explains the shift in '{m_col}'.",
                recommended_visualization="line",
                explorations_tab="trends",
                follow_up_question=f"What is the trend of {m_col} over {t_col}?",
                relevant_columns=[t_col, m_col],
                evidence_references=[ev_id],
                verified_metrics=metrics,
                confidence="high" if best_trend["periods"] >= 8 and best_trend["p_v"] < 0.05 else "medium",
                effect_size=abs(best_trend["rho_v"]),
            )
        )

    if best_break:
        m_col = best_break["m_col"]
        ev_id = "ev_disc_temp_break"
        metrics = {
            "early_mean": round(best_break["e_mean"], 2),
            "late_mean": round(best_break["l_mean"], 2),
            "pct_shift": best_break["pct_shift"],
            "p_value": best_break["bp"],
            "periods": best_break["periods"],
        }
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="temporal_trend",
                columns_used=[t_col, m_col],
                metrics=metrics,
                summary_text=f"Before/after regime shift in '{m_col}': early half mean {best_break['e_mean']:.2f} vs recent half {best_break['l_mean']:.2f} ({best_break['pct_shift']:+}%, p={best_break['bp']}).",
                sample_size=best_break["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_temp_break",
                title=f"Structural shift in '{m_col}' around {best_break['split_date']} ({best_break['pct_shift']:+}%, p = {best_break['bp']})",
                category="structural_change",
                what_happened=f"Comparing before vs. after {best_break['split_date']} on '{t_col}', period mean moved from {best_break['e_mean']:,.2f} to {best_break['l_mean']:,.2f} ({best_break['pct_shift']:+}%, Welch p = {best_break['bp']}).",
                why_interesting="A statistically significant regime change alters historical baselines and model validity.",
                reliability_summary=f"Tested across {best_break['split_idx']} early vs {best_break['periods'] - best_break['split_idx']} later periods (p = {best_break['bp']}).",
                potential_explanation="Hypothesis: policy intervention, cohort shift, or data collection change occurred near that period.",
                recommended_investigation=f"Compare feature distributions before vs. after {best_break['split_date']} in '{t_col}'.",
                recommended_visualization="area",
                explorations_tab="trends",
                follow_up_question=f"Compare {m_col} across periods in {t_col}",
                relevant_columns=[t_col, m_col],
                evidence_references=[ev_id],
                verified_metrics=metrics,
                confidence="high" if best_break["periods"] >= 10 and best_break["bp"] < 0.01 else "medium",
                effect_size=min(1.0, abs(best_break["pct_shift"]) / 100.0),
                limitations=["Split-point screening is observational and exploratory rather than causal proof."],
            )
        )

    if best_var_shift:
        m_col = best_var_shift["m_col"]
        ev_id = "ev_disc_temp_variance"
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="temporal_trend",
                columns_used=[t_col, m_col],
                metrics=best_var_shift,
                summary_text=f"Variance regime shift in '{m_col}' near {best_var_shift['split_date']}: SD changed from {best_var_shift['early_std']} to {best_var_shift['late_std']} ({best_var_shift['ratio']}x, Levene p={best_var_shift['p_value']}).",
                sample_size=best_var_shift["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
                limitations=["Heteroscedastic regime screening reflects period volatility change, not necessarily structural failure."],
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_temp_variance",
                title=f"Volatility regime change in '{m_col}' near {best_var_shift['split_date']} ({best_var_shift['ratio']}x SD shift)",
                category="structural_change",
                what_happened=f"Standard deviation of '{m_col}' shifted from {best_var_shift['early_std']} before {best_var_shift['split_date']} to {best_var_shift['late_std']} after ({best_var_shift['ratio']}x, Levene p = {best_var_shift['p_value']}).",
                why_interesting="Variance changes alter outlier boundaries and forecast uncertainty intervals even when averages appear stable.",
                reliability_summary=f"Levene variance test across {best_var_shift['periods']} chronological buckets.",
                potential_explanation="Hypothesis: process instability, cohort mix diversification, or sensor precision shift.",
                recommended_investigation=f"Inspect rolling spread and anomalies in '{m_col}' across '{t_col}'.",
                recommended_visualization="line",
                explorations_tab="trends",
                follow_up_question=f"Check variance changes over {t_col} for {m_col}",
                relevant_columns=[t_col, m_col],
                evidence_references=[ev_id],
                verified_metrics=best_var_shift,
                confidence="high" if best_var_shift["p_value"] < 0.005 else "medium",
                effect_size=min(1.0, (best_var_shift["ratio"] - 1.0) / 3.0),
            )
        )

    if best_season:
        m_col = best_season["m_col"]
        ev_id = "ev_disc_temp_season"
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="temporal_trend",
                columns_used=[t_col, m_col],
                metrics={"lag": best_season["lag"], "autocorrelation": best_season["acf"], "periods": best_season["periods"]},
                summary_text=f"Periodic autocorrelation detected at lag={best_season['lag']} (r={best_season['acf']}) in '{m_col}'.",
                sample_size=best_season["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_temp_season",
                title=f"Periodic cycle detected in '{m_col}' at lag {best_season['lag']} (r = {best_season['acf']})",
                category="trend",
                what_happened=f"Aggregated '{m_col}' repeats at period lag {best_season['lag']} with autocorrelation r = {best_season['acf']} across {best_season['periods']} periods.",
                why_interesting="Cyclical regularity separates expected seasonal swings from genuine trend shifts.",
                reliability_summary=f"Autocorrelation evaluated across {best_season['periods']} chronological buckets.",
                potential_explanation="Hypothesis: recurring calendar cycles, weekly/quarterly reporting, or seasonal demand.",
                recommended_investigation=f"Inspect year-over-year or rolling averages in '{t_col}'.",
                recommended_visualization="line",
                explorations_tab="trends",
                follow_up_question=f"Show monthly trend of {m_col} over {t_col}",
                relevant_columns=[t_col, m_col],
                evidence_references=[ev_id],
                verified_metrics={"lag": best_season["lag"], "autocorrelation": best_season["acf"]},
                confidence="medium",
                effect_size=abs(best_season["acf"]),
            )
        )

    if best_spike:
        m_col = best_spike["m_col"]
        ev_id = "ev_disc_temp_spike"
        evidence.append(
            make_discovery_evidence(
                evidence_id=ev_id,
                operation="temporal_trend",
                columns_used=[t_col, m_col],
                metrics={"peak_z": best_spike["peak_z"], "peak_value": best_spike["peak_val"], "periods": best_spike["periods"]},
                summary_text=f"Temporal {'spike' if best_spike['peak_z'] > 0 else 'drop'} around {best_spike['peak_period']} in '{m_col}' (value={best_spike['peak_val']}, robust z={best_spike['peak_z']}).",
                sample_size=best_spike["n"],
                total_rows=n_tot,
                sampling_applied=is_sampled,
                sampling_reason=budget.sampling_reason,
            )
        )
        findings.append(
            build_structured_finding(
                finding_id="find_disc_temp_spike",
                title=f"Temporal {'spike' if best_spike['peak_z'] > 0 else 'drop'} in '{m_col}' near {best_spike['peak_period']}",
                category="anomaly",
                what_happened=(
                    f"Period {best_spike['peak_period']} recorded {best_spike['peak_val']:,.2f} for '{m_col}', "
                    f"standing out sharply from the typical period level."
                ),
                why_interesting="Isolated period shocks can distort aggregate means and correlation trends.",
                reliability_summary=f"Detected via median/MAD robust scale across {best_spike['periods']} periods.",
                potential_explanation="Hypothesis: one-time event, batch backfill, or recording anomaly during that period.",
                recommended_investigation=f"Drill into records around {best_spike['peak_period']} in Trends tab.",
                recommended_visualization="line",
                explorations_tab="trends",
                follow_up_question=f"Show outliers in {m_col}",
                relevant_columns=[t_col, m_col],
                evidence_references=[ev_id],
                verified_metrics={"peak_z": best_spike["peak_z"], "peak_value": best_spike["peak_val"]},
                confidence="medium",
                effect_size=min(1.0, abs(best_spike["peak_z"]) / 4.0),
            )
        )

    return evidence, findings
