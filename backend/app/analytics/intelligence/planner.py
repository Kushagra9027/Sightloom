"""
Universal AI Analytical Planner (Phases 2–3).
Dynamically chooses dataset-appropriate analyses, KPIs, and visualizations
based on DatasetUnderstandingResult + ExecutionBudget — zero hardcoded domain metrics.
Falls back seamlessly to deterministic planning when offline or unconfigured.
"""

from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from app.analytics.insights.evidence_sanitizer import sanitize_untrusted_text
from app.analytics.intelligence.plan_validator import validate_analytical_plan
from app.schemas.intelligence import (
    AnalyticalOperationSpec,
    AnalyticalPlan,
    DatasetUnderstandingResult,
    ExecutionBudget,
    PlannedChartSpec,
    PlannedKPISpec,
    PlanValidationReport,
)
from app.services.ai.provider_router import get_provider_router


def _pick_ranked_columns(understanding: DatasetUnderstandingResult, stypes: Tuple[str, ...]) -> List[str]:
    id_set = set(understanding.structural.identifier_columns)
    const_set = set(understanding.structural.constant_columns)
    ranked = sorted(
        [
            c for c in understanding.columns
            if c.semantic_type in stypes and c.column not in id_set and c.column not in const_set
        ],
        key=lambda c: c.importance_score,
        reverse=True,
    )
    return [c.column for c in ranked]


def build_deterministic_plan(
    understanding: DatasetUnderstandingResult,
    profile: Dict[str, Any],
    budget: ExecutionBudget,
) -> AnalyticalPlan:
    """
    Constructs a dataset-specific analytical plan deterministically from observed types,
    cardinality, variance, temporal presence, and data quality.
    Never hardcodes business domains like revenue, sales, or orders unless actually present.
    """
    s = understanding.structural
    sem = understanding.semantic
    cols_by_name = {c["column"]: c for c in (profile.get("columns") or [])}

    measures = _pick_ranked_columns(understanding, ("numeric",))
    dimensions = _pick_ranked_columns(understanding, ("categorical", "boolean", "binary"))
    dates = _pick_ranked_columns(understanding, ("temporal", "datetime"))

    analyses: List[AnalyticalOperationSpec] = []
    kpis: List[PlannedKPISpec] = []
    charts: List[PlannedChartSpec] = []
    sections: List[str] = []

    # 1. Always audit data quality first
    analyses.append(
        AnalyticalOperationSpec(
            id="op_quality_audit",
            operation="data_quality_audit",
            reason="Measure missingness, duplicate observations, constant fields, and structural integrity.",
            priority="high" if s.data_health_score < 85 else "medium",
            confidence="high",
            required_columns=[],
            expected_analytical_value="Establishes reliability bounds before interpreting downstream metrics.",
        )
    )

    # 2. Adaptive KPIs grounded in actual dataset structure
    kpis.append(
        PlannedKPISpec(
            id="kpi_total_rows",
            label="Total Observations",
            metric_type="count",
            column="__row_count__",
            aggregation="count",
            reason="Establishes total dataset sample size across columns.",
            priority="high",
            confidence="high",
            expected_analytical_value="Baseline denominator for proportions and statistical confidence.",
        )
    )

    kpis.append(
        PlannedKPISpec(
            id="kpi_completeness",
            label="Completeness Score",
            metric_type="percentage",
            column="__row_count__",
            aggregation="pct",
            reason="Quantifies overall cell completeness and health index.",
            priority="high" if s.missing_cells_pct > 5 else "medium",
            confidence="high",
            expected_analytical_value="Highlights whether missingness distorts cohort summaries.",
        )
    )

    # Numeric measures KPIs (use median when highly skewed, else mean)
    for idx, m_col in enumerate(measures[:2]):
        c_meta = cols_by_name.get(m_col) or {}
        stats = c_meta.get("statistics") or {}
        skew = abs(float(stats.get("skewness") or 0.0)) if stats.get("skewness") is not None else 0.0
        agg = "median" if skew >= 1.5 else "mean"
        pretty = m_col.replace("_", " ").strip()
        kpis.append(
            PlannedKPISpec(
                id=f"kpi_measure_{idx + 1}",
                label=f"{'Median' if agg == 'median' else 'Average'} {pretty}",
                metric_type="median" if agg == "median" else "average",
                column=m_col,
                aggregation=agg,
                reason=(
                    f"Selected median because '{m_col}' exhibits skewness ({skew:.2f})."
                    if agg == "median"
                    else f"Selected mean for balanced numeric feature '{m_col}'."
                ),
                priority="high" if idx == 0 else "medium",
                confidence="high",
                expected_analytical_value=f"Summarizes central tendency of primary measure '{m_col}'.",
            )
        )

    # Categorical mode KPI if few/no numeric measures exist
    if dimensions and len(kpis) < budget.max_kpis:
        top_dim = dimensions[0]
        pretty_d = top_dim.replace("_", " ").strip()
        kpis.append(
            PlannedKPISpec(
                id="kpi_top_segment",
                label=f"Distinct {pretty_d}",
                metric_type="unique_count",
                column=top_dim,
                aggregation="distinct",
                reason=f"Measures segment diversity across categorical dimension '{top_dim}'.",
                priority="medium",
                confidence="high",
                expected_analytical_value=f"Shows cardinality across '{top_dim}' cohorts.",
            )
        )

    # 3. Temporal trend hero if true date column exists
    if dates and s.row_count >= 3:
        t_col = dates[0]
        target_m = measures[0] if measures else "__row_count__"
        agg_fn = "mean" if target_m != "__row_count__" else "count"
        analyses.append(
            AnalyticalOperationSpec(
                id="op_temporal_trend",
                operation="temporal_trend",
                reason=f"Evaluate chronological change and period shifts in '{target_m}' along '{t_col}'.",
                priority="high",
                confidence="high",
                required_columns=[t_col] + ([target_m] if target_m != "__row_count__" else []),
                time_column=t_col,
                metric_column=target_m,
                aggregation=agg_fn,
                time_granularity="month",
                chart_type="area",
                expected_analytical_value="Reveals growth, decline, seasonality, or inflection points over time.",
            )
        )
        charts.append(
            PlannedChartSpec(
                id="chart_hero_trend",
                title=f"{target_m.replace('_', ' ') if target_m != '__row_count__' else 'Record volume'} over {t_col.replace('_', ' ')}",
                chart_type="area",
                role="hero",
                columns=[t_col] + ([target_m] if target_m != "__row_count__" else []),
                operation="temporal_trend",
                time_column=t_col,
                metric_column=target_m,
                aggregation=agg_fn,
                time_granularity="month",
                reason="Temporal axis detected; chronological trend belongs at top of executive hierarchy.",
                priority="high",
                confidence="high",
            )
        )
        sections.append("trends")

    # 4. Segment / Group comparison when categorical + numeric coexist
    if dimensions and measures:
        dim = dimensions[0]
        meas = measures[0]
        analyses.append(
            AnalyticalOperationSpec(
                id="op_group_compare",
                operation="group_comparison",
                reason=f"Compare average/sum '{meas}' across '{dim}' cohorts.",
                priority="high",
                confidence="high",
                required_columns=[dim, meas],
                group_by=dim,
                metric_column=meas,
                aggregation="mean",
                chart_type="horizontal_bar",
                expected_analytical_value="Surfaces high- and low-performing cohorts.",
            )
        )
        charts.append(
            PlannedChartSpec(
                id="chart_group_bar",
                title=f"Mean {meas.replace('_', ' ')} by {dim.replace('_', ' ')}",
                chart_type="horizontal_bar",
                role="hero" if not charts else "supporting",
                columns=[dim, meas],
                operation="group_comparison",
                group_by=dim,
                metric_column=meas,
                aggregation="mean",
                reason=f"Contrasts '{meas}' across top '{dim}' cohorts.",
                priority="high",
                confidence="high",
            )
        )
        sections.append("comparisons")

        if budget.allow_multivariate_advanced:
            analyses.append(
                AnalyticalOperationSpec(
                    id="op_anova",
                    operation="anova_test",
                    reason=f"Test whether mean differences of '{meas}' across '{dim}' are statistically significant.",
                    priority="medium",
                    confidence="medium",
                    required_columns=[dim, meas],
                    group_by=dim,
                    metric_column=meas,
                    expected_analytical_value="Distinguishes true cohort divergence from sampling noise.",
                )
            )

    # 5. Distribution & Anomaly analysis for key numeric features
    for idx, m_col in enumerate(measures[:2]):
        analyses.append(
            AnalyticalOperationSpec(
                id=f"op_num_dist_{idx + 1}",
                operation="numeric_distribution",
                reason=f"Profile histogram, quartiles, skewness, and tail behavior for '{m_col}'.",
                priority="high" if idx == 0 else "medium",
                confidence="high",
                required_columns=[m_col],
                metric_column=m_col,
                chart_type="histogram" if idx == 0 else "box_plot",
                expected_analytical_value="Identifies multimodality, concentration, and Tukey outliers.",
            )
        )
        if idx == 0 and len(charts) < budget.max_charts:
            charts.append(
                PlannedChartSpec(
                    id="chart_primary_dist",
                    title=f"Distribution of {m_col.replace('_', ' ')}",
                    chart_type="histogram",
                    role="hero" if not charts else "supporting",
                    columns=[m_col],
                    operation="numeric_distribution",
                    metric_column=m_col,
                    reason=f"Reveals spread, central mass, and skew in '{m_col}'.",
                    priority="high",
                    confidence="high",
                )
            )
    if measures:
        analyses.append(
            AnalyticalOperationSpec(
                id="op_anomalies",
                operation="anomaly_detection",
                reason=f"Flag statistical outliers beyond Tukey IQR fences in '{measures[0]}'.",
                priority="medium",
                confidence="high",
                required_columns=[measures[0]],
                metric_column=measures[0],
                expected_analytical_value="Quantifies extreme value prevalence separately from errors.",
            )
        )
        sections.append("distributions")
        sections.append("anomalies")

    # 6. Categorical distribution (composition / Pareto)
    if dimensions:
        dim = dimensions[0]
        uniq = int((cols_by_name.get(dim) or {}).get("unique_count") or 0)
        analyses.append(
            AnalyticalOperationSpec(
                id="op_cat_dist",
                operation="categorical_distribution",
                reason=f"Inspect category frequency concentration and long-tail skew in '{dim}'.",
                priority="high" if not measures else "medium",
                confidence="high",
                required_columns=[dim],
                group_by=dim,
                chart_type="donut" if 2 <= uniq <= 7 else "pareto",
                expected_analytical_value="Shows dominant classes and imbalanced distributions.",
            )
        )
        if len(charts) < budget.max_charts:
            c_type = "donut" if (2 <= uniq <= 7 and not any(c.chart_type == "donut" for c in charts)) else "pareto"
            charts.append(
                PlannedChartSpec(
                    id="chart_cat_share",
                    title=f"{dim.replace('_', ' ')} Composition",
                    chart_type=c_type,
                    role="hero" if not charts else "supporting",
                    columns=[dim],
                    operation="categorical_distribution",
                    group_by=dim,
                    reason=f"Shows frequency shares across '{dim}' ({uniq} unique categories).",
                    priority="medium",
                    confidence="high",
                )
            )

    # 7. Pairwise relationships, correlation, cross-tab & optional multivariate PCA/chi2
    if len(measures) >= 2:
        x_m, y_m = measures[0], measures[1]
        analyses.append(
            AnalyticalOperationSpec(
                id="op_correlation_matrix",
                operation="correlation_association",
                reason="Compute pairwise Pearson/Spearman/Eta/Cramér's V association strengths.",
                priority="high",
                confidence="high",
                required_columns=measures[:6] + dimensions[:3],
                expected_analytical_value="Identifies collinearity and strongest non-trivial feature links.",
            )
        )
        analyses.append(
            AnalyticalOperationSpec(
                id="op_scatter_top",
                operation="scatter_relationship",
                reason=f"Examine joint variation and OLS linear fit between '{x_m}' and '{y_m}'.",
                priority="medium",
                confidence="high",
                required_columns=[x_m, y_m],
                chart_type="scatter",
                expected_analytical_value="Reveals linear vs non-linear structure and bivariate outliers.",
            )
        )
        if len(charts) < budget.max_charts:
            charts.append(
                PlannedChartSpec(
                    id="chart_scatter_pair",
                    title=f"{x_m.replace('_', ' ')} vs {y_m.replace('_', ' ')}",
                    chart_type="scatter",
                    role="deep_dive",
                    columns=[x_m, y_m],
                    operation="scatter_relationship",
                    reason="Examines joint distribution and correlation magnitude.",
                    priority="medium",
                    confidence="high",
                )
            )
        sections.append("relationships")

    if len(dimensions) >= 2:
        d1, d2 = dimensions[0], dimensions[1]
        analyses.append(
            AnalyticalOperationSpec(
                id="op_cross_tab",
                operation="cross_tabulation",
                reason=f"Analyze joint frequency matrix across '{d1}' and '{d2}'.",
                priority="medium",
                confidence="high",
                required_columns=[d1, d2],
                expected_analytical_value="Identifies co-occurrence concentration across two categorical dimensions.",
            )
        )
        if budget.allow_multivariate_advanced:
            analyses.append(
                AnalyticalOperationSpec(
                    id="op_chi_square",
                    operation="chi_square_test",
                    reason=f"Evaluate statistical independence between '{d1}' and '{d2}'.",
                    priority="low",
                    confidence="medium",
                    required_columns=[d1, d2],
                    expected_analytical_value="Checks whether categorical pairings depart from independence.",
                )
            )
        if "relationships" not in sections:
            sections.append("relationships")

    if budget.allow_multivariate_advanced and len(measures) >= 3 and s.row_count >= 25:
        analyses.append(
            AnalyticalOperationSpec(
                id="op_pca",
                operation="pca_summary",
                reason="Assess intrinsic dimensionality and dominant variance axes across numeric features.",
                priority="low",
                confidence="medium",
                required_columns=measures[:8],
                expected_analytical_value="Summarizes multi-column variance structure into principal components.",
            )
        )

    if s.row_count >= 30 and len(s.numeric_columns) + len(s.categorical_columns) >= 2:
        analyses.append(
            AnalyticalOperationSpec(
                id="op_pred_feas",
                operation="predictive_feasibility",
                reason="Screen whether the dataset supports tabular regression, classification, or forecasting.",
                priority="low",
                confidence="medium",
                required_columns=(measures[:1] or dimensions[:1]),
                expected_analytical_value="Identifies viable target columns and data-readiness blockers.",
            )
        )

    if s.data_health_score < 80 or s.missing_cells_pct >= 10:
        sections.insert(0, "data_quality")
    else:
        sections.append("data_quality")

    # Deduplicate sections preserving order
    ordered_sections = list(dict.fromkeys(sections or ["data_quality", "distributions"]))

    questions: List[str] = []
    if dimensions and measures:
        questions.append(f"Which {dimensions[0]} cohort has the highest median {measures[0]}?")
    if dates and measures:
        questions.append(f"How did {measures[0]} change across recent periods in {dates[0]}?")
    if len(measures) >= 2:
        questions.append(f"How strongly are {measures[0]} and {measures[1]} correlated after excluding outliers?")
    if s.missing_cells_pct > 1:
        questions.append("Which segments concentrate the missing or extreme records?")

    return AnalyticalPlan(
        dataset_understanding_summary=sem.likely_representation,
        domain_inference=sem.domain_label,
        domain_confidence=sem.domain_confidence,
        dataset_purpose=sem.analytical_purpose,
        key_columns=sem.key_columns,
        important_dimensions=dimensions[:6],
        important_measures=measures[:6],
        important_time_dimensions=dates[:3],
        analytical_limitations=sem.analytical_limitations,
        data_quality_concerns=(
            [f"{s.missing_cells_pct:.1f}% missing cells across dataset."] if s.missing_cells_pct >= 5 else []
        )
        + ([f"{s.duplicate_rows:,} duplicate rows detected."] if s.duplicate_rows > 0 else []),
        recommended_analyses=analyses,
        recommended_visualizations=charts,
        recommended_kpis=kpis,
        important_relationships=sem.potential_relationships,
        potential_discoveries=[
            "Skewness or tail concentration in primary quantitative measures",
            "Disparities across leading categorical cohorts",
        ],
        suggested_next_questions=questions[:5],
        recommended_deep_dives=[
            f"Inspect {c} distribution & outliers" for c in measures[:2]
        ] + ([f"Cross-tabulate {dimensions[0]} vs {dimensions[1]}"] if len(dimensions) >= 2 else []),
        prioritized_sections=ordered_sections,
        plan_source="deterministic",
    )


_PLANNER_SYSTEM_PROMPT = """You are Sightloom's AI Analytical Planner.
Design an adaptive, dataset-specific analytical execution plan from the sanitized dataset understanding & budget.

STRICT RULES:
1. NEVER hardcode or invent column names (use ONLY exact columns listed in the schema).
2. NEVER generate SQL, Python code, or shell commands.
3. Choose strictly from allowlisted operations:
   summary_stats, numeric_distribution, categorical_distribution, temporal_trend,
   scatter_relationship, correlation_association, group_comparison, cross_tabulation,
   anomaly_detection, data_quality_audit, segment_difference, predictive_feasibility,
   chi_square_test, anova_test, pca_summary.
4. Choose strictly from allowlisted chart types:
   bar, horizontal_bar, histogram, line, area, scatter, box_plot, heatmap, donut, pareto.
   Use at most ONE donut chart and only for <= 7 categories. Never force temporal_trend if date_columns is empty.
5. Respect budget limits (max_analyses, max_kpis, max_charts, allow_multivariate_advanced).
6. Do NOT repeat business words (revenue/sales/profit/orders) unless those actual concepts appear in column names.
7. Return strictly valid JSON matching AnalyticalPlan."""


def generate_analytical_plan(
    understanding: DatasetUnderstandingResult,
    profile: Dict[str, Any],
    budget: ExecutionBudget,
    use_ai: bool = True,
    db: Optional[Session] = None,
) -> Tuple[AnalyticalPlan, PlanValidationReport]:
    """
    Generates an AI-planned AnalyticalPlan (with automatic deterministic fallback)
    and runs it through strict schema/semantic/safety validation.
    """
    det_plan = build_deterministic_plan(understanding, profile, budget)
    chosen_plan = det_plan

    if use_ai and understanding.structural.row_count >= 10 and understanding.structural.column_count >= 2 and understanding.semantic.metadata_sufficiency != "insufficient":
        try:
            router = get_provider_router()
            if router.is_globally_enabled():
                compact_ctx = {
                    "domain": sanitize_untrusted_text(understanding.semantic.domain_label, 80),
                    "subject": sanitize_untrusted_text(understanding.semantic.likely_subject, 120),
                    "metadata_sufficiency": understanding.semantic.metadata_sufficiency,
                    "structural": {
                        "rows": understanding.structural.row_count,
                        "cols": understanding.structural.column_count,
                        "missing_pct": understanding.structural.missing_cells_pct,
                        "health_score": understanding.structural.data_health_score,
                        "numeric_columns": [sanitize_untrusted_text(c, 64) for c in understanding.structural.numeric_columns[:15]],
                        "categorical_columns": [sanitize_untrusted_text(c, 64) for c in (understanding.structural.categorical_columns + understanding.structural.boolean_columns)[:15]],
                        "date_columns": [sanitize_untrusted_text(c, 64) for c in understanding.structural.date_columns[:6]],
                        "constant_columns": [sanitize_untrusted_text(c, 64) for c in understanding.structural.constant_columns[:10]],
                        "identifier_columns": [sanitize_untrusted_text(c, 64) for c in understanding.structural.identifier_columns[:10]],
                    },
                    "budget": {
                        "max_analyses": budget.max_analyses,
                        "max_kpis": budget.max_kpis,
                        "max_charts": budget.max_charts,
                        "allow_multivariate_advanced": budget.allow_multivariate_advanced,
                    },
                }
                ai_resp = router.generate_structured_json(
                    system_prompt=_PLANNER_SYSTEM_PROMPT,
                    user_prompt=f"Dataset context & budget:\n{compact_ctx}\nGenerate an adaptive AnalyticalPlan JSON.",
                    schema_cls=AnalyticalPlan,
                    timeout_seconds=14,
                    db=db,
                )
                if ai_resp.status == "success" and isinstance(ai_resp.payload, AnalyticalPlan):
                    ai_plan = ai_resp.payload
                    ai_plan.plan_source = "ai_planned"
                    validated_ai, report_ai = validate_analytical_plan(ai_plan, understanding, budget)
                    # Supplement with deterministic items if AI plan was sparse
                    if validated_ai.recommended_analyses and validated_ai.recommended_kpis:
                        if not validated_ai.recommended_visualizations:
                            validated_ai.recommended_visualizations = det_plan.recommended_visualizations[:budget.max_charts]
                        return validated_ai, report_ai
        except Exception:
            pass

    return validate_analytical_plan(chosen_plan, understanding, budget)
