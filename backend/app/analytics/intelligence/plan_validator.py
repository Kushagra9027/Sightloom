"""
Strict Plan Validator for Sightloom Universal AI Analytical Planner (Phases 3–4).
Enforces:
- Allowlisted analytical operations, chart types, and aggregations
- Column existence against dataset schema
- Semantic compatibility (no temporal ops without date cols, no correlation with identifiers/constants)
- Rejection of embedded SQL, Python code, eval/exec attempts
- Budget enforcement and non-redundant chart selection (max 1 donut, no duplicate column+type pairs)
"""

import re
from typing import List, Set, Tuple

from app.schemas.intelligence import (
    AnalyticalOperationSpec,
    AnalyticalPlan,
    DatasetUnderstandingResult,
    ExecutionBudget,
    PlannedChartSpec,
    PlannedKPISpec,
    PlanValidationRejection,
    PlanValidationReport,
)

ALLOWED_OPERATIONS: Set[str] = {
    "summary_stats",
    "numeric_distribution",
    "categorical_distribution",
    "temporal_trend",
    "scatter_relationship",
    "correlation_association",
    "group_comparison",
    "cross_tabulation",
    "anomaly_detection",
    "data_quality_audit",
    "segment_difference",
    "predictive_feasibility",
    "chi_square_test",
    "anova_test",
    "pca_summary",
}

ALLOWED_CHARTS: Set[str] = {
    "bar",
    "horizontal_bar",
    "histogram",
    "line",
    "area",
    "scatter",
    "box_plot",
    "heatmap",
    "donut",
    "pareto",
    "kpi_card",
    "liquid_fill",
    "radial_gauge",
}

ALLOWED_AGGREGATIONS: Set[str] = {
    "count",
    "distinct",
    "sum",
    "mean",
    "median",
    "min",
    "max",
    "std",
    "var",
    "p25",
    "p75",
    "pct",
}

ADVANCED_OPERATIONS: Set[str] = {"chi_square_test", "anova_test", "pca_summary"}

_UNSAFE_CODE_SQL_RE = re.compile(
    r"(?i)(\bselect\s+.+\s+from\b|\bdrop\s+table\b|\bdelete\s+from\b|\binsert\s+into\b|"
    r"\bupdate\s+\w+\s+set\b|__import__|eval\s*\(|exec\s*\(|os\.system|subprocess\.|"
    r"import\s+os\b|import\s+sys\b|;\s*--)"
)


def _contains_unsafe_payload(*values: object) -> bool:
    for v in values:
        if v is None:
            continue
        if isinstance(v, (list, tuple)):
            if _contains_unsafe_payload(*v):
                return True
        elif isinstance(v, dict):
            if _contains_unsafe_payload(*v.keys(), *v.values()):
                return True
        else:
            if _UNSAFE_CODE_SQL_RE.search(str(v)):
                return True
    return False


def validate_analytical_plan(
    plan: AnalyticalPlan,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
) -> Tuple[AnalyticalPlan, PlanValidationReport]:
    """
    Validates every analysis, KPI, and visualization in `plan` against schema,
    semantic roles, safety constraints, and computational budget.
    """
    structural = understanding.structural
    all_cols: Set[str] = {c.column for c in understanding.columns}
    num_cols: Set[str] = set(structural.numeric_columns)
    cat_cols: Set[str] = set(structural.categorical_columns) | set(structural.boolean_columns)
    date_cols: Set[str] = set(structural.date_columns)
    const_cols: Set[str] = set(structural.constant_columns)
    id_cols: Set[str] = set(structural.identifier_columns)

    rejections: List[PlanValidationRejection] = []

    def _reject(item_id: str, kind: str, reason: str) -> None:
        rejections.append(PlanValidationRejection(item_id=item_id, item_kind=kind, reason=reason))  # type: ignore[arg-type]

    def _cols_exist(cols: List[str]) -> bool:
        return all(c in all_cols for c in cols)

    def _is_op_semantically_valid(op: str, cols: List[str], time_col: str = "", metric_col: str = "", group_col: str = "") -> Tuple[bool, str]:
        if op not in ALLOWED_OPERATIONS:
            return False, f"Unsupported analytical operation '{op}'."
        if op in ADVANCED_OPERATIONS and not budget.allow_multivariate_advanced:
            return False, f"Advanced operation '{op}' exceeds dataset size/budget threshold."
        if structural.row_count == 0 and op not in ("data_quality_audit",):
            return False, "Cannot run statistical analysis on empty dataset (0 rows)."

        used = [c for c in [*cols, time_col, metric_col, group_col] if c]
        if not _cols_exist(used):
            missing = [c for c in used if c not in all_cols]
            return False, f"Unknown column(s): {missing}."

        if op == "temporal_trend":
            t = time_col or (cols[0] if cols else "")
            if not date_cols or t not in date_cols:
                return False, "Temporal trend requires a valid date/datetime column."
            if metric_col and metric_col not in num_cols and metric_col != "__row_count__":
                return False, f"Trend metric '{metric_col}' must be numeric."
        elif op in ("numeric_distribution", "anomaly_detection"):
            target = metric_col or (cols[0] if cols else "")
            if target and target not in num_cols:
                return False, f"Operation '{op}' requires numeric column; '{target}' is not numeric."
            if target in const_cols:
                return False, f"Column '{target}' has zero variance (constant)."
        elif op == "categorical_distribution":
            target = group_col or (cols[0] if cols else "")
            if target and target not in cat_cols:
                return False, f"Categorical distribution requires categorical/boolean column; '{target}' is not."
        elif op == "scatter_relationship":
            if len(cols) < 2 or not (cols[0] in num_cols and cols[1] in num_cols):
                return False, "Scatter relationship requires 2 numeric columns."
            if cols[0] == cols[1]:
                return False, "Scatter requires two distinct numeric columns."
        elif op == "correlation_association":
            if len(num_cols) < 2 and len(cat_cols) < 2 and not (num_cols and cat_cols):
                return False, "Association analysis requires at least two analytical variables."
        elif op in ("group_comparison", "anova_test", "segment_difference"):
            g = group_col or (cols[0] if cols else "")
            m = metric_col or (cols[1] if len(cols) > 1 else "")
            if g not in cat_cols or m not in num_cols:
                return False, f"'{op}' requires 1 categorical/boolean dimension and 1 numeric measure."
        elif op in ("cross_tabulation", "chi_square_test"):
            if len(cols) < 2 or not (cols[0] in cat_cols and cols[1] in cat_cols) or cols[0] == cols[1]:
                return False, f"'{op}' requires 2 distinct categorical/boolean columns."
        elif op == "pca_summary":
            eligible_num = [c for c in num_cols if c not in const_cols and c not in id_cols]
            if len(eligible_num) < 3 or structural.row_count < 25:
                return False, "PCA requires at least 3 variable numeric columns and 25+ rows."
        elif op == "predictive_feasibility":
            if structural.row_count < 30 or len(all_cols) < 2:
                return False, "Predictive feasibility screening requires >= 30 rows and >= 2 columns."

        return True, ""

    # 1. Validate Analyses
    valid_analyses: List[AnalyticalOperationSpec] = []
    seen_analysis_sigs: Set[str] = set()
    for spec in plan.recommended_analyses:
        if _contains_unsafe_payload(spec.id, spec.operation, spec.reason, spec.required_columns, spec.parameters):
            _reject(spec.id, "analysis", "Rejected unsafe code/SQL pattern in specification.")
            continue
        if spec.aggregation and spec.aggregation.lower() not in ALLOWED_AGGREGATIONS:
            _reject(spec.id, "analysis", f"Unsupported aggregation '{spec.aggregation}'.")
            continue
        ok, err = _is_op_semantically_valid(
            spec.operation,
            spec.required_columns,
            time_col=spec.time_column or "",
            metric_col=spec.metric_column or "",
            group_col=spec.group_by or "",
        )
        if not ok:
            _reject(spec.id, "analysis", err)
            continue
        if spec.chart_type and spec.chart_type not in ALLOWED_CHARTS:
            spec.chart_type = None

        sig = f"{spec.operation}:{','.join(sorted(spec.required_columns))}:{spec.metric_column}:{spec.group_by}:{spec.time_column}"
        if sig in seen_analysis_sigs:
            continue
        seen_analysis_sigs.add(sig)
        valid_analyses.append(spec)
        if len(valid_analyses) >= budget.max_analyses:
            break

    # 2. Validate KPIs
    valid_kpis: List[PlannedKPISpec] = []
    seen_kpi_sigs: Set[str] = set()
    for kpi in plan.recommended_kpis:
        if _contains_unsafe_payload(kpi.id, kpi.label, kpi.column, kpi.reason):
            _reject(kpi.id, "kpi", "Rejected unsafe code/SQL pattern in KPI.")
            continue
        agg_l = (kpi.aggregation or "mean").lower()
        if agg_l not in ALLOWED_AGGREGATIONS:
            _reject(kpi.id, "kpi", f"Unsupported KPI aggregation '{kpi.aggregation}'.")
            continue
        if kpi.column and kpi.column != "__row_count__":
            if kpi.column not in all_cols:
                _reject(kpi.id, "kpi", f"Unknown KPI column '{kpi.column}'.")
                continue
            if agg_l in ("sum", "mean", "median", "min", "max", "std", "var", "p25", "p75") and kpi.column not in num_cols:
                _reject(kpi.id, "kpi", f"Aggregation '{agg_l}' requires numeric column; '{kpi.column}' is not numeric.")
                continue
        sig = f"{kpi.column}:{agg_l}:{kpi.metric_type}"
        if sig in seen_kpi_sigs:
            continue
        seen_kpi_sigs.add(sig)
        valid_kpis.append(kpi)
        if len(valid_kpis) >= budget.max_kpis:
            break

    # 3. Validate Visualizations (deduplicate + cap donut at 1)
    valid_charts: List[PlannedChartSpec] = []
    seen_chart_sigs: Set[str] = set()
    donut_count = 0
    for viz in plan.recommended_visualizations:
        if _contains_unsafe_payload(viz.id, viz.title, viz.columns, viz.operation, viz.reason):
            _reject(viz.id, "visualization", "Rejected unsafe code/SQL pattern in visualization.")
            continue
        if viz.chart_type not in ALLOWED_CHARTS:
            _reject(viz.id, "visualization", f"Unsupported chart type '{viz.chart_type}'.")
            continue
        if viz.chart_type == "donut":
            if donut_count >= 1:
                _reject(viz.id, "visualization", "Skipped duplicate donut chart to avoid pie overuse.")
                continue
            donut_count += 1
        ok, err = _is_op_semantically_valid(
            viz.operation,
            viz.columns,
            time_col=viz.time_column or "",
            metric_col=viz.metric_column or "",
            group_col=viz.group_by or "",
        )
        if not ok:
            _reject(viz.id, "visualization", err)
            continue
        sig = f"{viz.chart_type}:{viz.operation}:{','.join(sorted(viz.columns))}"
        if sig in seen_chart_sigs:
            _reject(viz.id, "visualization", "Duplicate visualization specification removed.")
            continue
        seen_chart_sigs.add(sig)
        valid_charts.append(viz)
        if len(valid_charts) >= budget.max_charts:
            break

    clean_plan = AnalyticalPlan(
        dataset_understanding_summary=plan.dataset_understanding_summary,
        domain_inference=plan.domain_inference,
        domain_confidence=plan.domain_confidence,
        dataset_purpose=plan.dataset_purpose,
        key_columns=[c for c in plan.key_columns if c in all_cols][:6],
        important_dimensions=[c for c in plan.important_dimensions if c in all_cols][:8],
        important_measures=[c for c in plan.important_measures if c in all_cols][:8],
        important_time_dimensions=[c for c in plan.important_time_dimensions if c in all_cols][:4],
        analytical_limitations=plan.analytical_limitations[:8],
        data_quality_concerns=plan.data_quality_concerns[:8],
        recommended_analyses=valid_analyses,
        recommended_visualizations=valid_charts,
        recommended_kpis=valid_kpis,
        important_relationships=plan.important_relationships[:8],
        potential_discoveries=plan.potential_discoveries[:8],
        suggested_next_questions=plan.suggested_next_questions[:6],
        recommended_deep_dives=plan.recommended_deep_dives[:6],
        prioritized_sections=plan.prioritized_sections[:8],
        plan_source=plan.plan_source,
    )

    report = PlanValidationReport(
        accepted_analyses=len(valid_analyses),
        accepted_kpis=len(valid_kpis),
        accepted_visualizations=len(valid_charts),
        rejected_count=len(rejections),
        rejections=rejections,
    )
    return clean_plan, report
