"""
Finding-Driven & Importance-Ranked Adaptive Dashboard Builder (Phase 2.1 Part B).
Selects dataset-specific priority KPIs (with Recharts-ready mini-charts/sparklines),
converts top statistical discoveries & bounded investigations into grounded executive charts,
ranks visual placement strictly by analytical importance & quality, and attaches drilldown metadata.
"""

from typing import Any, Dict, List, Optional, Set, Tuple
import numpy as np
import pandas as pd

from app.analytics.insights.evidence_sanitizer import is_sensitive_column_name
from app.analytics.intelligence.dashboard_planner import select_and_validate_dashboard_charts
from app.analytics.profiling import sanitize_for_json
from app.schemas.intelligence import (
    AdaptiveChart,
    AdaptiveKPI,
    AdaptiveOverviewConfig,
    AnalyticalPlan,
    CaveatItem,
    DatasetUnderstandingResult,
    EvidenceItem,
    EvidenceRegistry,
    ExecutionBudget,
    InvestigationSummary,
    KPISparklinePoint,
    PlannedChartSpec,
    PlannedKPISpec,
    SynthesizedFinding,
)


def _format_num(val: Optional[float], metric_type: str = "average") -> str:
    if val is None or pd.isna(val):
        return "—"
    v = float(val)
    if metric_type == "percentage":
        return f"{v:.1f}%"
    if abs(v) >= 1_000_000_000:
        return f"{v / 1_000_000_000:.2f}B"
    if abs(v) >= 1_000_000:
        return f"{v / 1_000_000:.2f}M"
    if abs(v) >= 10_000:
        return f"{v / 1_000:.1f}k"
    if float(v).is_integer():
        return f"{int(v):,}"
    return f"{v:,.2f}"


def _column_importance_map(
    understanding: DatasetUnderstandingResult,
    findings: List[SynthesizedFinding],
) -> Dict[str, float]:
    """Combines finding importance scores with schema-level column scores."""
    scores: Dict[str, float] = {}
    for col_info in understanding.columns:
        scores[col_info.column] = round(float(col_info.importance_score or 0.4) * 35.0, 2)
    for f in findings:
        f_score = float(f.importance_score or 50.0)
        weight = 1.0 if f.quality_tier == "strong" else (0.78 if f.quality_tier == "moderate" else 0.45)
        for col in f.relevant_columns:
            if col not in understanding.structural.identifier_columns:
                scores[col] = round(scores.get(col, 0.0) + (f_score * weight * 0.65), 2)
    return scores


def _build_sparkline_for_column(
    df: pd.DataFrame,
    col: str,
    understanding: DatasetUnderstandingResult,
    registry: EvidenceRegistry,
) -> Tuple[List[KPISparklinePoint], Optional[str]]:
    """Generates bounded mini-chart points for numeric KPIs (temporal line/area or binned shape)."""
    if col not in df.columns:
        return [], None

    # 1. Reuse chronological evidence chart_data when directly matching
    for ev in registry.items:
        if ev.operation == "temporal_trend" and col in ev.columns_used and len(ev.chart_data) >= 3:
            pts: List[KPISparklinePoint] = []
            for row in ev.chart_data[-16:]:
                lbl = str(row.get("date") or row.get("period") or "")[:10]
                val = row.get("value")
                if lbl and isinstance(val, (int, float)) and not pd.isna(val):
                    pts.append(KPISparklinePoint(label=lbl, value=round(float(val), 2)))
            if len(pts) >= 3:
                return pts, "area"

    # 2. Build temporal sparkline if a valid date column exists
    dates = [d for d in understanding.structural.date_columns if d in df.columns]
    num_s = pd.to_numeric(df[col], errors="coerce")
    if dates:
        dt_s = pd.to_datetime(df[dates[0]], errors="coerce")
        sub = pd.DataFrame({"dt": dt_s, "v": num_s}).dropna().sort_values("dt")
        if len(sub) >= 6 and sub["dt"].nunique() >= 4:
            # Resample into up to 14 adaptive chronological buckets
            span_days = float((sub["dt"].max() - sub["dt"].min()).total_seconds() / 86400.0)
            freq = "D" if span_days <= 45 else ("W" if span_days <= 240 else "ME")
            grouped = sub.set_index("dt")["v"].resample(freq).mean().dropna().tail(14)
            if len(grouped) >= 3:
                return (
                    [KPISparklinePoint(label=str(idx.date()), value=round(float(val), 2)) for idx, val in grouped.items()],
                    "area",
                )

    # 3. Non-temporal fallback: bounded 10-bin distribution histogram mini-bars
    valid_vals = num_s.dropna()
    valid_vals = valid_vals[np.isfinite(valid_vals)]
    if len(valid_vals) >= 10 and valid_vals.nunique() >= 4:
        counts, edges = np.histogram(valid_vals.to_numpy(dtype=float), bins=10)
        pts = [
            KPISparklinePoint(label=f"{round(float(edges[i]), 1)}-{round(float(edges[i + 1]), 1)}", value=float(counts[i]))
            for i in range(len(counts))
        ]
        return pts, "bar"
    return [], None


def _compute_kpi_from_spec(
    spec: PlannedKPISpec,
    df: pd.DataFrame,
    profile: Dict[str, Any],
    understanding: DatasetUnderstandingResult,
    registry: EvidenceRegistry,
    col_scores: Dict[str, float],
    findings: List[SynthesizedFinding],
) -> Optional[AdaptiveKPI]:
    s = understanding.structural
    cols_by_name = {c["column"]: c for c in (profile.get("columns") or [])}
    agg = (spec.aggregation or "mean").lower()
    ev_default = next((e.evidence_id for e in registry.items if e.operation == "data_quality_audit"), registry.valid_ids[0] if registry.valid_ids else "ev_profile")

    if spec.column in (None, "__row_count__"):
        if agg == "pct" or spec.metric_type == "percentage":
            comp = round(max(0.0, 100.0 - s.missing_cells_pct), 1)
            return AdaptiveKPI(
                id=spec.id,
                label=spec.label,
                formatted_value=f"{comp:.1f}%",
                raw_value=comp,
                unit="%",
                column=None,
                metric_type="percentage",
                calculation_method="100 - missing_cells_pct",
                explanation=f"Health score {s.data_health_score:.0f}/100 ({s.missing_cells_pct:.1f}% missing, {s.duplicate_rows:,} duplicate rows).",
                confidence="high",
                evidence_reference=ev_default,
                sparkline_data=[
                    KPISparklinePoint(label="Complete", value=comp),
                    KPISparklinePoint(label="Health", value=round(float(s.data_health_score), 1)),
                    KPISparklinePoint(label="Unique", value=round(max(0.0, 100.0 - s.duplicate_pct), 1)),
                ],
                sparkline_type="bar",
                importance_score=74.0 if s.missing_cells_pct >= 5.0 or s.duplicate_rows > 0 else 58.0,
                why_important="Tracks dataset completeness and analytical reliability across all features.",
                drilldown_tab="quality",
                badge="Needs review" if s.data_health_score < 80 else "Healthy",
            )
        return AdaptiveKPI(
            id=spec.id,
            label=spec.label,
            formatted_value=f"{s.row_count:,}",
            raw_value=s.row_count,
            column=None,
            metric_type="count",
            calculation_method="COUNT(*)",
            explanation=f"Measured across {s.column_count} columns.",
            confidence="high",
            evidence_reference=ev_default,
            importance_score=55.0,
            why_important="Establishes statistical sample size backing all confidence and effect-size checks.",
            drilldown_tab="profile",
        )

    col = spec.column
    if col not in df.columns:
        return None

    c_meta = cols_by_name.get(col) or {}
    stats = c_meta.get("statistics") or {}
    col_ev = next((e.evidence_id for e in registry.items if col in e.columns_used), ev_default)
    related_f = [f for f in findings if col in f.relevant_columns]
    top_f = max(related_f, key=lambda x: x.importance_score) if related_f else None
    rel_cols = list(dict.fromkeys([c for f in related_f[:3] for c in f.relevant_columns if c != col]))[:3]
    imp_val = round(min(99.0, max(45.0, col_scores.get(col, 48.0))), 1)

    if agg == "distinct" or spec.metric_type == "unique_count":
        uniq = int(c_meta.get("unique_count") or df[col].nunique(dropna=True))
        top_vals = c_meta.get("top_values") or []
        top_txt = f"Top: {top_vals[0]['value']} ({round((top_vals[0]['count'] / max(s.row_count, 1)) * 100, 1)}%)" if top_vals else None
        cat_spark = [
            KPISparklinePoint(label=str(tv.get("value", ""))[:14], value=float(tv.get("count", 0)))
            for tv in top_vals[:6]
            if tv.get("count") is not None
        ]
        return AdaptiveKPI(
            id=spec.id,
            label=spec.label,
            formatted_value=f"{uniq:,}",
            raw_value=uniq,
            column=col,
            metric_type="unique_count",
            calculation_method=f'COUNT(DISTINCT "{col}")',
            explanation=spec.reason or f"{uniq:,} unique values observed in '{col}'.",
            comparison_text=top_txt,
            confidence=spec.confidence,
            evidence_reference=col_ev,
            sparkline_data=cat_spark,
            sparkline_type="bar" if len(cat_spark) >= 2 else None,
            sparkline_source="top_category_counts" if len(cat_spark) >= 2 else "",
            importance_score=imp_val,
            quality_tier=top_f.quality_tier if top_f else "moderate",
            why_important=top_f.title if top_f else f"Key grouping dimension stratifying '{col}' behavior.",
            drilldown_tab="comparisons",
            related_columns=rel_cols,
            finding_id=top_f.finding_id if top_f else None,
            caveats=top_f.caveats if top_f else [],
            follow_up_question=top_f.follow_up_question if top_f else f"Compare outcomes across '{col}' categories",
            detail_specification=sanitize_for_json({
                "unique_count": uniq,
                "row_count": s.row_count,
                "top_values": top_vals[:5],
                "sql_equivalent": f'SELECT "{col}", COUNT(*) FROM dataset GROUP BY "{col}" ORDER BY COUNT(*) DESC;',
            }),
        )

    num_s = pd.to_numeric(df[col], errors="coerce").dropna()
    if len(num_s) == 0:
        return None

    val_map = {
        "mean": stats.get("mean") if stats.get("mean") is not None else float(num_s.mean()),
        "median": stats.get("median") if stats.get("median") is not None else float(num_s.median()),
        "sum": float(num_s.sum()),
        "min": stats.get("min") if stats.get("min") is not None else float(num_s.min()),
        "max": stats.get("max") if stats.get("max") is not None else float(num_s.max()),
        "std": stats.get("std") if stats.get("std") is not None else (float(num_s.std()) if len(num_s) > 1 else 0.0),
        "p25": float(num_s.quantile(0.25)),
        "p75": float(num_s.quantile(0.75)),
    }
    raw_val = val_map.get(agg, float(num_s.mean()))

    spark_pts, spark_kind = _build_sparkline_for_column(df, col, understanding, registry)
    comp_text: Optional[str] = None
    comp_delta: Optional[float] = None
    if spark_kind == "area" and len(spark_pts) >= 2 and spark_pts[-2].value != 0:
        last_v, prev_v = spark_pts[-1].value, spark_pts[-2].value
        comp_delta = round(((last_v - prev_v) / abs(prev_v)) * 100.0, 1)
        comp_text = f"{'+' if comp_delta >= 0 else ''}{comp_delta}% latest bucket"

    sql_fn = "PERCENTILE_CONT(0.5)" if agg == "median" else agg.upper()
    return AdaptiveKPI(
        id=spec.id,
        label=spec.label,
        formatted_value=_format_num(raw_val, spec.metric_type),
        raw_value=sanitize_for_json(round(float(raw_val), 4)),
        column=col,
        metric_type=spec.metric_type,
        calculation_method=f'{agg.upper()}("{col}")',
        explanation=spec.reason or f"Computed {agg} over {len(num_s):,} non-null values in '{col}'.",
        comparison_text=comp_text,
        comparison_delta=comp_delta,
        confidence=spec.confidence,
        evidence_reference=col_ev,
        sparkline_data=spark_pts,
        sparkline_type=spark_kind,
        sparkline_source=("temporal_buckets" if spark_kind == "area" else ("distribution_bins" if spark_kind == "bar" else "")),
        importance_score=imp_val,
        quality_tier=top_f.quality_tier if top_f else "moderate",
        why_important=top_f.title if top_f else f"Key quantitative signal covering {len(num_s):,} valid rows.",
        drilldown_tab=top_f.explorations_tab if top_f else "distributions",
        related_columns=rel_cols,
        badge=top_f.quality_tier if top_f else None,
        finding_id=top_f.finding_id if top_f else None,
        caveats=top_f.caveats if top_f else [],
        follow_up_question=top_f.follow_up_question if top_f else f"Analyze the distribution and drivers of {col}",
        detail_specification=sanitize_for_json({
            "mean": round(float(val_map["mean"]), 4),
            "median": round(float(val_map["median"]), 4),
            "min": round(float(val_map["min"]), 4),
            "max": round(float(val_map["max"]), 4),
            "std": round(float(val_map["std"]), 4),
            "p25": round(float(val_map["p25"]), 4),
            "p75": round(float(val_map["p75"]), 4),
            "sample_size": len(num_s),
            "sql_equivalent": f'SELECT {sql_fn}("{col}") AS value FROM dataset;',
        }),
    )


def _select_prioritized_kpis(
    df: pd.DataFrame,
    plan: AnalyticalPlan,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    profile: Dict[str, Any],
    registry: EvidenceRegistry,
    col_scores: Dict[str, float],
    findings: List[SynthesizedFinding],
) -> List[AdaptiveKPI]:
    """Builds candidate KPIs from plan + top discovered metrics, then ranks by analytical usefulness."""
    specs = list(plan.recommended_kpis)
    seen_cols = {s.column for s in specs if s.column}
    id_set = set(understanding.structural.identifier_columns)
    eligible_num = [
        c for c in understanding.structural.numeric_columns
        if c not in id_set and c in df.columns
    ]
    # Add high-finding-importance numeric columns missing from pre-discovery plan
    ranked_num = sorted(eligible_num, key=lambda c: col_scores.get(c, 0.0), reverse=True)
    for idx, col in enumerate(ranked_num[:3]):
        if col not in seen_cols:
            seen_cols.add(col)
            specs.append(
                PlannedKPISpec(
                    id=f"kpi_disc_{idx + 1}_{col[:12]}",
                    label=f"Mean {col.replace('_', ' ')}",
                    metric_type="average",
                    column=col,
                    aggregation="mean",
                    reason=f"Prioritized by verified analytical discoveries referencing '{col}'.",
                    priority="high",
                    confidence="high",
                )
            )

    built: List[AdaptiveKPI] = []
    seen_kpi_keys: Set[Tuple[Optional[str], str]] = set()
    for sp in specs:
        kpi = _compute_kpi_from_spec(sp, df, profile, understanding, registry, col_scores, findings)
        if kpi is None:
            continue
        dedup_key = (kpi.column, kpi.metric_type)
        if dedup_key in seen_kpi_keys:
            continue
        seen_kpi_keys.add(dedup_key)
        built.append(kpi)

    built.sort(key=lambda k: (1 if k.column not in (None, "__row_count__") else 0, k.importance_score), reverse=True)
    return built[:budget.max_kpis]


def _infer_axis_keys(viz: PlannedChartSpec, data_points: List[Dict[str, Any]]) -> tuple[Optional[str], Optional[str]]:
    if not data_points:
        return None, None
    sample = data_points[0]
    if viz.operation == "temporal_trend":
        return ("date" if "date" in sample else None), ("value" if "value" in sample else None)
    if viz.operation == "scatter_relationship":
        return ("x" if "x" in sample else None), ("y" if "y" in sample else None)
    if viz.operation == "group_comparison":
        return ("category" if "category" in sample else "name"), ("value" if "value" in sample else None)
    if viz.operation == "numeric_distribution":
        return ("bin" if "bin" in sample else ("name" if "name" in sample else None)), ("count" if "count" in sample else None)
    if viz.operation == "categorical_distribution":
        return ("name" if "name" in sample else "category"), ("count" if "count" in sample else "value")
    keys = list(sample.keys())
    return (keys[0] if len(keys) > 0 else None), (keys[1] if len(keys) > 1 else None)


def _chart_from_finding(
    finding: SynthesizedFinding,
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    inv_map: Dict[str, InvestigationSummary],
) -> Optional[AdaptiveChart]:
    """Materializes a grounded Recharts chart directly from a verified top finding."""
    cols = [c for c in finding.relevant_columns if c in df.columns]
    if not cols:
        return None
    inv = inv_map.get(finding.finding_id)
    ev_ref = finding.evidence_references[0] if finding.evidence_references else f"ev_{finding.finding_id}"
    drilldown = {
        "why_interesting": finding.why_interesting,
        "reliability_summary": finding.reliability_summary,
        "potential_explanation": finding.potential_explanation,
        "recommended_investigation": finding.recommended_investigation,
        "robustness_verdict": inv.robustness_verdict if inv else "",
        "alternative_explanations": inv.alternative_explanations if inv else [],
    }
    num_set = set(understanding.structural.numeric_columns)
    cat_set = set(understanding.structural.categorical_columns) | set(understanding.structural.boolean_columns)
    date_set = set(understanding.structural.date_columns)
    sample_note = budget.sampling_reason if budget.sampling_applied else None

    # 1. Relationship scatter (numeric-numeric)
    if finding.category in ("relationship", "caveat") and len(cols) >= 2 and cols[0] in num_set and cols[1] in num_set:
        c1, c2 = cols[0], cols[1]
        pair = pd.DataFrame({
            "x": pd.to_numeric(df[c1], errors="coerce"),
            "y": pd.to_numeric(df[c2], errors="coerce"),
        }).dropna()
        pair = pair[np.isfinite(pair).all(axis=1)]
        if len(pair) < 8:
            return None
        cap = min(160, budget.max_scatter_points or 160)
        if len(pair) > cap:
            pair = pair.sample(n=cap, random_state=42)
            sample_note = f"Showing {cap} sampled observations of {len(df):,} rows."
        pts = [{"x": round(float(r.x), 3), "y": round(float(r.y), 3)} for r in pair.itertuples(index=False)]
        return AdaptiveChart(
            id=f"chart_{finding.finding_id}",
            title=f"{c1.replace('_', ' ')} vs {c2.replace('_', ' ')}",
            subtitle=finding.what_happened[:140] if finding.what_happened else finding.title[:140],
            chart_type="scatter",
            role="supporting",
            columns=[c1, c2],
            data_points=pts,
            summary=sanitize_for_json(finding.verified_metrics),
            explanation=finding.what_happened or finding.explanation,
            evidence_reference=ev_ref,
            x_key="x",
            y_key="y",
            sampling_note=sample_note,
            importance_score=finding.importance_score,
            quality_tier=finding.quality_tier,
            finding_id=finding.finding_id,
            why_selected=finding.why_interesting or "Surfaced top verified variable association.",
            explorations_tab=finding.explorations_tab or "relationships",
            follow_up_question=finding.follow_up_question,
            caveats=finding.caveats,
            drilldown_summary=sanitize_for_json(drilldown),
        )

    # 2. Temporal trend / structural break / seasonality chart
    if finding.category in ("trend", "structural_change") and any(c in date_set for c in cols):
        t_col = next(c for c in cols if c in date_set)
        m_col = next((c for c in cols if c in num_set), None)
        if m_col:
            work = pd.DataFrame({
                "dt": pd.to_datetime(df[t_col], errors="coerce"),
                "val": pd.to_numeric(df[m_col], errors="coerce"),
            }).dropna().sort_values("dt")
            if len(work) >= 6 and work["dt"].nunique() >= 4:
                uniq_dts = work["dt"].drop_duplicates()
                gap_days = float(uniq_dts.diff().dropna().dt.total_seconds().median() / 86400.0) if len(uniq_dts) >= 3 else 30.0
                freq = "D" if gap_days <= 2.0 else ("W" if gap_days <= 10.0 else ("ME" if gap_days <= 45.0 else "QE"))
                grouped = work.set_index("dt")["val"].resample(freq).mean().dropna().tail(36)
                if len(grouped) >= 4:
                    pts = [{"date": str(idx.date()), "value": round(float(v), 2)} for idx, v in grouped.items()]
                    return AdaptiveChart(
                        id=f"chart_{finding.finding_id}",
                        title=f"{m_col.replace('_', ' ')} over {t_col.replace('_', ' ')}",
                        subtitle=finding.what_happened[:140] if finding.what_happened else finding.title[:140],
                        chart_type="area" if finding.category == "trend" else "line",
                        role="supporting",
                        columns=[t_col, m_col],
                        data_points=pts,
                        summary=sanitize_for_json(finding.verified_metrics),
                        explanation=finding.what_happened or finding.explanation,
                        evidence_reference=ev_ref,
                        x_key="date",
                        y_key="value",
                        sampling_note=sample_note,
                        importance_score=finding.importance_score,
                        quality_tier=finding.quality_tier,
                        finding_id=finding.finding_id,
                        why_selected=finding.why_interesting or "Significant chronological pattern prioritized.",
                        explorations_tab="trends",
                        follow_up_question=finding.follow_up_question,
                        caveats=finding.caveats,
                        drilldown_summary=sanitize_for_json(drilldown),
                    )

    # 3. Segment difference bar chart
    if finding.category == "segment_difference" and len(cols) >= 2:
        cat_c = next((c for c in cols if c in cat_set), None)
        num_c = next((c for c in cols if c in num_set), None)
        if cat_c and num_c:
            work = pd.DataFrame({
                "cat": df[cat_c].astype(str),
                "val": pd.to_numeric(df[num_c], errors="coerce"),
            }).dropna()
            grp = work.groupby("cat")["val"].agg(["mean", "count"]).reset_index()
            grp = grp[grp["count"] >= 3].sort_values("mean", ascending=False).head(10)
            if len(grp) >= 2:
                pts = [
                    {"category": str(r.cat)[:24], "value": round(float(r.mean), 2), "count": int(r.count)}
                    for r in grp.itertuples(index=False)
                ]
                return AdaptiveChart(
                    id=f"chart_{finding.finding_id}",
                    title=f"Mean {num_c.replace('_', ' ')} across {cat_c.replace('_', ' ')}",
                    subtitle=finding.what_happened[:140] if finding.what_happened else finding.title[:140],
                    chart_type="horizontal_bar",
                    role="supporting",
                    columns=[cat_c, num_c],
                    data_points=pts,
                    summary=sanitize_for_json(finding.verified_metrics),
                    explanation=finding.what_happened or finding.explanation,
                    evidence_reference=ev_ref,
                    x_key="category",
                    y_key="value",
                    sampling_note=sample_note,
                    importance_score=finding.importance_score,
                    quality_tier=finding.quality_tier,
                    finding_id=finding.finding_id,
                    why_selected=finding.why_interesting or "Largest standardized cohort separation highlighted.",
                    explorations_tab="comparisons",
                    follow_up_question=finding.follow_up_question,
                    caveats=finding.caveats,
                    drilldown_summary=sanitize_for_json(drilldown),
                )

    # 4. Multivariate / Univariate anomaly or structural shift histogram
    if finding.category in ("anomaly", "structural_change") and any(c in num_set for c in cols):
        num_c = next(c for c in cols if c in num_set)
        valid_vals = pd.to_numeric(df[num_c], errors="coerce").dropna()
        valid_vals = valid_vals[np.isfinite(valid_vals)]
        if len(valid_vals) >= 12 and valid_vals.nunique() >= 4:
            counts, edges = np.histogram(valid_vals.to_numpy(dtype=float), bins=min(12, max(6, valid_vals.nunique())))
            pts = [
                {"bin": f"{round(float(edges[i]), 1)}–{round(float(edges[i + 1]), 1)}", "count": int(counts[i])}
                for i in range(len(counts))
            ]
            return AdaptiveChart(
                id=f"chart_{finding.finding_id}",
                title=f"Distribution & Outliers: {num_c.replace('_', ' ')}",
                subtitle=finding.what_happened[:140] if finding.what_happened else finding.title[:140],
                chart_type="histogram",
                role="supporting",
                columns=[num_c],
                data_points=pts,
                summary=sanitize_for_json(finding.verified_metrics),
                explanation=finding.what_happened or finding.explanation,
                evidence_reference=ev_ref,
                x_key="bin",
                y_key="count",
                sampling_note=sample_note,
                importance_score=finding.importance_score,
                quality_tier=finding.quality_tier,
                finding_id=finding.finding_id,
                why_selected=finding.why_interesting or "Distribution tail / structural anomaly surfaced.",
                explorations_tab="distributions" if finding.category == "structural_change" else "quality",
                follow_up_question=finding.follow_up_question,
                caveats=finding.caveats,
                drilldown_summary=sanitize_for_json(drilldown),
            )
    return None


def _build_adaptive_composition_donut(
    df: pd.DataFrame,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    col_scores: Dict[str, float],
    findings: List[SynthesizedFinding],
    existing_candidates: List[AdaptiveChart],
    registry: EvidenceRegistry,
) -> Optional[AdaptiveChart]:
    """
    Adaptively selects an informative categorical Hyper Donut composition chart
    (measure-weighted sum when an additive non-negative measure applies, else row counts),
    strictly rejecting identifiers, high-cardinality keys, single/constant categories,
    and duplicates of identical column charts.
    """
    if len(df) < 15:
        return None

    s = understanding.structural
    id_set = set(s.identifier_columns)
    high_card_set = set(s.high_cardinality_columns)
    date_set = set(s.date_columns)
    num_set = set(s.numeric_columns)

    existing_single_cols = {
        c.columns[0]
        for c in existing_candidates
        if len(c.columns) == 1 or c.chart_type in ("donut", "pareto")
    }

    cat_candidates = [
        c for c in (s.categorical_columns + s.boolean_columns)
        if c in df.columns
        and c not in id_set
        and c not in high_card_set
        and c not in date_set
        and not is_sensitive_column_name(c)
        and 2 <= df[c].nunique(dropna=True) <= 12
    ]
    if not cat_candidates:
        return None

    def _cat_rank(c: str) -> float:
        uniq = int(df[c].nunique(dropna=True))
        # Sweet spot for clean donut legibility is 2..7 slices; prefer dimensions not duplicated yet
        legibility = 25.0 if 2 <= uniq <= 7 else 10.0
        novelty = 15.0 if c not in existing_single_cols else 0.0
        finding_boost = col_scores.get(c, 0.0) * 0.5
        return legibility + novelty + finding_boost

    dim_col = max(cat_candidates, key=_cat_rank)
    uniq_cnt = int(df[dim_col].nunique(dropna=True))

    # Pick an additive non-negative measure not already used as group_comparison bar on this exact dim
    comp_bar_pairs = {
        tuple(sorted(c.columns))
        for c in existing_candidates
        if c.chart_type in ("bar", "horizontal_bar") and len(c.columns) == 2
    }
    eligible_measures = sorted(
        [
            m for m in s.numeric_columns
            if m in df.columns and m not in id_set and not is_sensitive_column_name(m)
        ],
        key=lambda m: col_scores.get(m, 0.0),
        reverse=True,
    )

    chosen_measure: Optional[str] = None
    for m_col in eligible_measures:
        if tuple(sorted([dim_col, m_col])) in comp_bar_pairs:
            continue
        num_s = pd.to_numeric(df[m_col], errors="coerce").dropna()
        if len(num_s) >= 15 and float(num_s.min()) >= 0.0 and float(num_s.sum()) > 0.0:
            chosen_measure = m_col
            break

    # Aggregate into non-negative slices and collapse >6 tails cleanly into Other
    if chosen_measure:
        work = pd.DataFrame({
            "name": df[dim_col].astype(str),
            "val": pd.to_numeric(df[chosen_measure], errors="coerce"),
        }).dropna()
        if len(work) < 12:
            return None
        grouped = work.groupby("name")["val"].agg(["sum", "count"]).reset_index()
        grouped = grouped[grouped["sum"] > 0].sort_values("sum", ascending=False)
        mode_label = "measure_sum"
        val_col = "sum"
    else:
        counts = df[dim_col].dropna().astype(str).value_counts()
        grouped = pd.DataFrame({
            "name": counts.index.astype(str),
            "sum": counts.values.astype(float),
            "count": counts.values.astype(int),
        })
        mode_label = "row_count"
        val_col = "sum"

    if len(grouped) < 2:
        return None

    total_val = float(grouped[val_col].sum())
    if total_val <= 0:
        return None

    if len(grouped) > 6:
        top6 = grouped.iloc[:6].copy()
        tail = grouped.iloc[6:]
        other_row = pd.DataFrame([{
            "name": f"Other ({len(tail)})",
            val_col: float(tail[val_col].sum()),
            "count": int(tail["count"].sum()),
        }])
        grouped = pd.concat([top6, other_row], ignore_index=True)

    pts: List[Dict[str, Any]] = []
    for row in grouped.itertuples(index=False):
        v = float(getattr(row, val_col))
        pts.append({
            "name": str(row.name)[:32],
            "value": round(v, 2),
            "count": int(row.count),
            "share_pct": round((v / total_val) * 100.0, 1),
        })

    if pts and pts[0]["share_pct"] >= 99.5:
        return None

    matched_f = next(
        (f for f in findings if dim_col in f.relevant_columns and f.category in ("pattern", "segment_difference", "relationship")),
        None,
    )
    ev_default = next(
        (e.evidence_id for e in registry.items if dim_col in e.columns_used),
        registry.valid_ids[0] if registry.valid_ids else "ev_composition",
    )
    title = (
        f"{chosen_measure.replace('_', ' ')} share by {dim_col.replace('_', ' ')}"
        if chosen_measure
        else f"Composition by {dim_col.replace('_', ' ')}"
    )
    top_slice = pts[0]
    subtitle = (
        f"'{top_slice['name']}' accounts for {top_slice['share_pct']}% across {len(pts)} segments"
    )
    comp_score = round(
        max(74.0, matched_f.importance_score * 0.92 if matched_f else (76.0 if 2 <= uniq_cnt <= 7 else 68.0)),
        1,
    )

    return AdaptiveChart(
        id=f"chart_donut_{dim_col[:16]}",
        title=title,
        subtitle=subtitle,
        chart_type="donut",
        role="supporting",
        columns=[dim_col] + ([chosen_measure] if chosen_measure else []),
        data_points=pts,
        summary=sanitize_for_json({
            "metric_column": chosen_measure or "row_count",
            "dimension_column": dim_col,
            "total_value": round(total_val, 2),
            "total_rows": s.row_count,
            "unique_categories": uniq_cnt,
            "composition_mode": mode_label,
            "top_category": top_slice["name"],
            "top_share_pct": top_slice["share_pct"],
        }),
        explanation=(
            f"Shows proportional {'total ' + chosen_measure if chosen_measure else 'record count'} share across "
            f"'{dim_col}' ({uniq_cnt} distinct categories)."
        ),
        evidence_reference=matched_f.evidence_references[0] if matched_f and matched_f.evidence_references else ev_default,
        x_key="name",
        y_key="value",
        sampling_note=budget.sampling_reason if budget.sampling_applied else None,
        importance_score=comp_score,
        quality_tier=matched_f.quality_tier if matched_f else "moderate",
        finding_id=matched_f.finding_id if matched_f else None,
        why_selected=(
            f"Adaptive composition selected on '{dim_col}' ({uniq_cnt} categories, "
            f"{'weighted by ' + chosen_measure if chosen_measure else 'count-based'})."
        ),
        explorations_tab="distributions",
        follow_up_question=f"Break down key differences across '{dim_col}' categories",
        caveats=matched_f.caveats if matched_f else [],
        drilldown_summary=sanitize_for_json({
            "composition_mode": mode_label,
            "unique_categories": uniq_cnt,
            "recommended_investigation": f"Inspect long-tail categories and subgroup averages inside '{dim_col}'.",
        }),
    )


def build_adaptive_overview(
    df: pd.DataFrame,
    plan: AnalyticalPlan,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    profile: Dict[str, Any],
    registry: EvidenceRegistry,
    viz_evidence: Dict[str, EvidenceItem],
    findings: Optional[List[SynthesizedFinding]] = None,
    caveats: Optional[List[CaveatItem]] = None,
    investigations: Optional[List[InvestigationSummary]] = None,
) -> AdaptiveOverviewConfig:
    """
    Builds importance-ranked, finding-driven adaptive KPI cards (with mini-charts)
    and prioritized non-redundant visualizations backed strictly by EvidenceRegistry.
    """
    f_list = list(findings or [])
    inv_map = {inv.target_finding_id: inv for inv in (investigations or [])}
    col_scores = _column_importance_map(understanding, f_list)

    # 1. Importance-ranked KPIs with sparklines
    kpis = _select_prioritized_kpis(
        df=df,
        plan=plan,
        understanding=understanding,
        budget=budget,
        profile=profile,
        registry=registry,
        col_scores=col_scores,
        findings=f_list,
    )

    # 2. Candidate charts from top discovered findings + validated plan visualizations
    candidates: List[AdaptiveChart] = []
    seen_sigs: Set[Tuple[str, Tuple[str, ...]]] = set()

    for f in f_list[:8]:
        f_chart = _chart_from_finding(f, df, understanding, budget, inv_map)
        if f_chart is not None and f_chart.data_points:
            sig = (f_chart.chart_type, tuple(sorted(f_chart.columns)))
            if sig not in seen_sigs:
                seen_sigs.add(sig)
                candidates.append(f_chart)

    for viz in plan.recommended_visualizations:
        ev = viz_evidence.get(viz.id)
        if not ev or not ev.chart_data:
            continue
        sig = (viz.chart_type, tuple(sorted(viz.columns)))
        if sig in seen_sigs:
            continue
        seen_sigs.add(sig)
        xk, yk = _infer_axis_keys(viz, ev.chart_data)
        matched_f = next(
            (f for f in f_list if viz.columns and set(viz.columns) <= set(f.relevant_columns)),
            None,
        )
        tab_map = {
            "temporal_trend": "trends",
            "scatter_relationship": "relationships",
            "group_comparison": "comparisons",
            "numeric_distribution": "distributions",
            "categorical_distribution": "distributions",
        }
        candidates.append(
            AdaptiveChart(
                id=viz.id,
                title=viz.title,
                subtitle=ev.summary_text[:140] if ev.summary_text else "",
                chart_type=viz.chart_type,
                role=viz.role,
                columns=viz.columns,
                data_points=ev.chart_data,
                summary=ev.metrics,
                explanation=viz.reason or ev.summary_text,
                evidence_reference=ev.evidence_id,
                x_key=xk,
                y_key=yk,
                sampling_note=ev.sampling_note,
                importance_score=round(matched_f.importance_score if matched_f else (72.0 if viz.role == "hero" else 56.0), 1),
                quality_tier=matched_f.quality_tier if matched_f else None,
                finding_id=matched_f.finding_id if matched_f else None,
                why_selected=viz.reason or "Core structural view selected by analytical plan.",
                explorations_tab=tab_map.get(viz.operation, "overview"),
                follow_up_question=matched_f.follow_up_question if matched_f else f"Explain trends and anomalies in {', '.join(viz.columns[:2])}",
                caveats=matched_f.caveats if matched_f else [],
            )
        )

    # Upgrade categorical composition with adaptive measure/count-aware Hyper Donut when valid
    donut_chart = _build_adaptive_composition_donut(
        df=df,
        understanding=understanding,
        budget=budget,
        col_scores=col_scores,
        findings=f_list,
        existing_candidates=candidates,
        registry=registry,
    )
    if donut_chart is not None:
        candidates = [c for c in candidates if not (c.id == "chart_cat_share" and c.chart_type == "donut")]
        candidates.append(donut_chart)

    # Validate, score, remove weak noise charts, and assign hero role via dedicated planner
    charts = select_and_validate_dashboard_charts(
        candidates=candidates,
        df=df,
        understanding=understanding,
        budget=budget,
    )

    priority_metrics = [k.column for k in kpis if k.column][:4]
    hero_summary = f_list[0].what_happened or f_list[0].title if f_list else None
    rationale = (
        f"Adaptive dashboard prioritized by analytical importance for '{understanding.semantic.domain_label}' "
        f"({understanding.structural.row_count:,} rows, {len(f_list)} verified discoveries, {len(charts)} executive visuals)."
    )

    return AdaptiveOverviewConfig(
        kpis=kpis,
        charts=charts,
        prioritized_sections=plan.prioritized_sections,
        layout_rationale=rationale,
        hero_finding_summary=hero_summary,
        priority_metrics=priority_metrics,
        selection_strategy="finding_and_importance_ranked",
    )
