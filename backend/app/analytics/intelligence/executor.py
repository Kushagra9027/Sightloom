"""
Adaptive Deterministic Execution Engine (Phase 4).
Executes validated AnalyticalPlan operations strictly through Python statistical modules
and constructs an immutable EvidenceRegistry grounding every downstream number & chart.
"""

import math
import time
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

from app.analytics.advanced_eda import generate_advanced_eda
from app.analytics.exploration_engine import execute_exploration_query
from app.analytics.exploration_extensions import compute_unified_association
from app.analytics.insights.engine import generate_statistical_insights
from app.analytics.intelligence.budget import get_working_dataframe
from app.analytics.intelligence.discovery import run_universal_discovery
from app.analytics.prediction.feasibility import PredictionFeasibilityEngine
from app.analytics.profiling import sanitize_for_json
from app.schemas.exploration import ExploreQueryRequest
from app.schemas.intelligence import (
    AnalyticalOperationSpec,
    AnalyticalPlan,
    DatasetUnderstandingResult,
    EvidenceItem,
    EvidenceRegistry,
    ExecutionBudget,
)


def _exec_chi_square(df: pd.DataFrame, col_a: str, col_b: str) -> Dict[str, Any]:
    ct = pd.crosstab(df[col_a].astype(str), df[col_b].astype(str))
    if ct.shape[0] < 2 or ct.shape[1] < 2 or ct.to_numpy().sum() < 5:
        return {"chi2": None, "p_value": None, "dof": 0, "cramers_v": 0.0, "note": "Insufficient table dimensions."}
    from scipy.stats import chi2_contingency  # local import to keep startup lean

    chi2, p_val, dof, _ = chi2_contingency(ct.to_numpy())
    n = float(ct.to_numpy().sum())
    denom = n * (min(ct.shape) - 1)
    cramers_v = math.sqrt(max(0.0, chi2 / denom)) if denom > 0 else 0.0
    return {
        "chi2": round(float(chi2), 4),
        "p_value": round(float(p_val), 6),
        "dof": int(dof),
        "cramers_v": round(float(cramers_v), 4),
        "n": int(n),
    }


def _exec_anova(df: pd.DataFrame, group_col: str, metric_col: str) -> Dict[str, Any]:
    from scipy.stats import f_oneway

    work = pd.DataFrame({
        "g": df[group_col].astype(str),
        "m": pd.to_numeric(df[metric_col], errors="coerce"),
    }).dropna()
    top_groups = work["g"].value_counts().head(10).index.tolist()
    samples = [work.loc[work["g"] == g, "m"].to_numpy() for g in top_groups if (work["g"] == g).sum() >= 3]
    if len(samples) < 2:
        return {"f_stat": None, "p_value": None, "groups_tested": len(samples), "note": "Need >= 2 groups with >= 3 rows."}
    f_stat, p_val = f_oneway(*samples)
    return {
        "f_stat": round(float(f_stat), 4) if pd.notna(f_stat) else None,
        "p_value": round(float(p_val), 6) if pd.notna(p_val) else None,
        "groups_tested": len(samples),
        "n": int(len(work)),
    }


def _exec_pca(df: pd.DataFrame, num_cols: List[str]) -> Dict[str, Any]:
    from sklearn.decomposition import PCA
    from sklearn.preprocessing import StandardScaler

    sub = df[num_cols].apply(pd.to_numeric, errors="coerce").dropna()
    if len(sub) < 15 or sub.shape[1] < 3:
        return {"components": [], "note": "Insufficient complete numeric rows for PCA."}
    # Drop zero-variance cols
    non_const = [c for c in sub.columns if sub[c].std() > 0]
    if len(non_const) < 3:
        return {"components": [], "note": "Fewer than 3 variable numeric columns."}
    scaled = StandardScaler().fit_transform(sub[non_const].to_numpy())
    n_comp = min(3, len(non_const), len(sub))
    pca = PCA(n_components=n_comp)
    pca.fit(scaled)
    components = []
    for idx, ratio in enumerate(pca.explained_variance_ratio_):
        loadings = pca.components_[idx]
        top_idx = int(np.argmax(np.abs(loadings)))
        components.append({
            "component": f"PC{idx + 1}",
            "explained_variance_pct": round(float(ratio) * 100.0, 2),
            "top_feature": non_const[top_idx],
            "top_loading": round(float(loadings[top_idx]), 4),
        })
    return {
        "sample_size": int(len(sub)),
        "features_used": non_const,
        "total_explained_pct": round(float(sum(pca.explained_variance_ratio_) * 100.0), 2),
        "components": components,
    }


def execute_intelligence_plan(
    df: pd.DataFrame,
    plan: AnalyticalPlan,
    understanding: DatasetUnderstandingResult,
    budget: ExecutionBudget,
    profile: Dict[str, Any],
    dataset_id: int = 0,
    dataset_name: str = "Dataset",
    advanced_eda: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Executes every validated analysis and chart query deterministically,
    collecting EvidenceItem records plus D1 insights & feasibility metrics.
    """
    work_df, is_sampled = get_working_dataframe(df, budget)
    eda = advanced_eda or (generate_advanced_eda(work_df) if len(work_df) > 0 and len(work_df.columns) > 0 else {})
    d1_insights = generate_statistical_insights(work_df, dataset_name=dataset_name, dataset_id=dataset_id)

    evidence_items: List[EvidenceItem] = []

    def _run_op(spec: AnalyticalOperationSpec, ev_id: str) -> EvidenceItem:
        t0 = time.perf_counter()
        op = spec.operation
        metrics: Dict[str, Any] = {}
        chart_data: List[Dict[str, Any]] = []
        summary_text = ""
        limitations: List[str] = []
        src = "exploration_engine"

        try:
            if op == "data_quality_audit":
                ov = profile.get("overview") or {}
                hl = profile.get("health") or {}
                metrics = {
                    "total_rows": ov.get("total_rows", len(df)),
                    "total_columns": ov.get("total_columns", len(df.columns)),
                    "missing_percentage": ov.get("missing_percentage", 0.0),
                    "duplicate_rows": ov.get("duplicate_rows", 0),
                    "duplicate_percentage": ov.get("duplicate_percentage", 0.0),
                    "health_score": hl.get("score", 100.0),
                    "constant_columns": understanding.structural.constant_columns,
                }
                summary_text = (
                    f"Dataset health score {metrics['health_score']}/100 across {metrics['total_rows']:,} rows; "
                    f"{metrics['missing_percentage']}% missing cells and {metrics['duplicate_rows']:,} duplicates."
                )
                src = "profiling"

            elif op == "summary_stats":
                col = spec.metric_column or (spec.required_columns[0] if spec.required_columns else None)
                c_meta = next((c for c in (profile.get("columns") or []) if c["column"] == col), None)
                metrics = dict((c_meta or {}).get("statistics") or {})
                metrics["column"] = col
                summary_text = f"Summary statistics computed for '{col}'."
                src = "profiling"

            elif op == "numeric_distribution":
                col = spec.metric_column or (spec.required_columns[0] if spec.required_columns else None)
                req = ExploreQueryRequest(query_type="distribution", column=col)
                res = execute_exploration_query(work_df, req, dataset_id=dataset_id)
                chart_data = res.data_points
                metrics = res.summary
                stats = metrics.get("statistics") or {}
                summary_text = (
                    f"Numeric distribution for '{col}': mean={stats.get('mean')}, "
                    f"median={stats.get('median')}, std={stats.get('std')}, skew={stats.get('skewness')}."
                )

            elif op == "categorical_distribution":
                col = spec.group_by or (spec.required_columns[0] if spec.required_columns else None)
                req = ExploreQueryRequest(query_type="distribution", column=col, top_n=spec.top_n or 12)
                res = execute_exploration_query(work_df, req, dataset_id=dataset_id)
                chart_data = res.data_points
                metrics = res.summary
                top = chart_data[0] if chart_data else {}
                summary_text = (
                    f"Categorical distribution for '{col}' ({metrics.get('unique_count', 0)} unique): "
                    f"top category '{top.get('name')}' holds {top.get('share_pct', 0)}% share."
                )

            elif op == "temporal_trend":
                t_col = spec.time_column or (spec.required_columns[0] if spec.required_columns else None)
                m_col = spec.metric_column or "__row_count__"
                agg = spec.aggregation or ("mean" if m_col != "__row_count__" else "count")
                req = ExploreQueryRequest(
                    query_type="trend",
                    x_column=t_col,
                    metric_column=None if m_col == "__row_count__" else m_col,
                    aggregation=agg,
                    time_granularity=spec.time_granularity or "month",
                )
                res = execute_exploration_query(work_df, req, dataset_id=dataset_id)
                chart_data = res.data_points
                metrics = res.summary
                summary_text = (
                    f"Temporal trend of '{m_col}' by '{t_col}' ({spec.time_granularity or 'month'}): "
                    f"{len(chart_data)} periods evaluated."
                )

            elif op == "group_comparison":
                g_col = spec.group_by or (spec.required_columns[0] if spec.required_columns else None)
                m_col = spec.metric_column or (spec.required_columns[1] if len(spec.required_columns) > 1 else None)
                req = ExploreQueryRequest(
                    query_type="group_comparison",
                    category_column=g_col,
                    metric_column=m_col,
                    aggregation=spec.aggregation or "mean",
                    top_n=spec.top_n or 10,
                )
                res = execute_exploration_query(work_df, req, dataset_id=dataset_id)
                chart_data = res.data_points
                metrics = res.summary
                top = chart_data[0] if chart_data else {}
                summary_text = (
                    f"Group comparison of '{m_col}' across '{g_col}' ({spec.aggregation or 'mean'}): "
                    f"highest cohort '{top.get('category', top.get('name'))}' = {top.get('value')}."
                )

            elif op == "scatter_relationship":
                x_col, y_col = spec.required_columns[0], spec.required_columns[1]
                req = ExploreQueryRequest(
                    query_type="scatter",
                    x_column=x_col,
                    y_column=y_col,
                    max_points=budget.max_scatter_points or 500,
                )
                res = execute_exploration_query(work_df, req, dataset_id=dataset_id)
                chart_data = res.data_points
                metrics = res.summary
                limitations.append("Observational correlation does not imply causality.")
                summary_text = (
                    f"Bivariate scatter '{x_col}' vs '{y_col}': r={metrics.get('correlation')}, "
                    f"R²={metrics.get('r_squared')} across {metrics.get('total_valid_pairs', 0)} pairs."
                )

            elif op == "correlation_association":
                assoc = compute_unified_association(work_df, method="pearson", max_cols=budget.max_matrix_columns)
                top_rels = assoc.get("top_relationships") or []
                chart_data = top_rels[:12]
                metrics = {"top_relationships": top_rels[:10], "columns": assoc.get("columns", [])}
                limitations.append("Associations measure statistical co-movement, not causation.")
                top_str = (
                    f"strongest pair {top_rels[0]['col_a']} <-> {top_rels[0]['col_b']} ({top_rels[0]['metric']}={top_rels[0]['strength']})"
                    if top_rels
                    else "no prominent bivariate pairs detected"
                )
                summary_text = f"Unified association analysis: {top_str}."
                src = "exploration_extensions"

            elif op == "cross_tabulation":
                r_col, c_col = spec.required_columns[0], spec.required_columns[1]
                req = ExploreQueryRequest(query_type="cross_tab", x_column=r_col, y_column=c_col)
                res = execute_exploration_query(work_df, req, dataset_id=dataset_id)
                chart_data = res.data_points
                metrics = res.summary
                summary_text = (
                    f"Cross-tabulation '{r_col}' x '{c_col}': {metrics.get('row_count', 0)}x"
                    f"{metrics.get('column_count', 0)} contingency matrix over {metrics.get('total_observations', 0)} rows."
                )

            elif op == "anomaly_detection":
                col = spec.metric_column or (spec.required_columns[0] if spec.required_columns else None)
                out_list = eda.get("outliers") or []
                match_out = next((o for o in out_list if o.get("column") == col), None)
                if match_out:
                    metrics = dict(match_out)
                else:
                    s_num = pd.to_numeric(work_df[col], errors="coerce").dropna() if col in work_df.columns else pd.Series([], dtype=float)
                    q1, q3 = float(s_num.quantile(0.25)) if len(s_num) else 0.0, float(s_num.quantile(0.75)) if len(s_num) else 0.0
                    iqr = q3 - q1
                    n_out = int(((s_num < q1 - 1.5 * iqr) | (s_num > q3 + 1.5 * iqr)).sum()) if iqr > 0 else 0
                    metrics = {"column": col, "outlier_count": n_out, "outlier_pct": round((n_out / max(len(s_num), 1)) * 100, 2)}
                limitations.append("Statistical outliers beyond IQR fences may represent valid extreme cases rather than errors.")
                summary_text = (
                    f"Anomaly scan on '{col}': {metrics.get('outlier_count', 0)} IQR outlier(s) "
                    f"({metrics.get('outlier_pct', 0)}%)."
                )
                src = "advanced_eda"

            elif op == "chi_square_test":
                metrics = _exec_chi_square(work_df, spec.required_columns[0], spec.required_columns[1])
                summary_text = (
                    f"Chi-square test '{spec.required_columns[0]}' vs '{spec.required_columns[1]}': "
                    f"chi2={metrics.get('chi2')}, p={metrics.get('p_value')}, Cramér's V={metrics.get('cramers_v')}."
                )
                src = "scipy.stats"

            elif op == "anova_test":
                g_col = spec.group_by or spec.required_columns[0]
                m_col = spec.metric_column or spec.required_columns[1]
                metrics = _exec_anova(work_df, g_col, m_col)
                summary_text = f"One-way ANOVA '{m_col}' by '{g_col}': F={metrics.get('f_stat')}, p={metrics.get('p_value')}."
                src = "scipy.stats"

            elif op == "pca_summary":
                pca_cols = [c for c in spec.required_columns if c in work_df.columns]
                metrics = _exec_pca(work_df, pca_cols)
                chart_data = metrics.get("components") or []
                summary_text = (
                    f"PCA across {len(metrics.get('features_used', []))} numeric features: "
                    f"top {len(chart_data)} components explain {metrics.get('total_explained_pct', 0)}% variance."
                )
                src = "sklearn.PCA"

            elif op == "predictive_feasibility":
                pf = PredictionFeasibilityEngine().evaluate_dataset(work_df, dataset_id=dataset_id, dataset_name=dataset_name)
                metrics = {
                    "eligible": bool(getattr(pf, "is_feasible", True)),
                    "tracks": [t.model_dump() if hasattr(t, "model_dump") else t for t in getattr(pf, "tracks", [])],
                    "recommended_targets": [c for c in getattr(pf, "candidate_targets", [])][:4] if hasattr(pf, "candidate_targets") else [],
                }
                summary_text = "Predictive feasibility evaluated across regression, classification, and time-series tracks."
                src = "prediction.feasibility"
        except Exception as exc:
            from app.services.ai.provider_router import sanitize_provider_message
            safe_exc = sanitize_provider_message(str(exc), max_length=140)
            metrics = {"error": "operation_incomplete"}
            limitations.append(f"Operation '{op}' did not complete cleanly ({safe_exc}).")
            summary_text = f"Operation '{op}' could not be computed cleanly."

        elapsed = round((time.perf_counter() - t0) * 1000.0, 2)
        return EvidenceItem(
            evidence_id=ev_id,
            operation=op,
            columns_used=[c for c in spec.required_columns if c in df.columns],
            metrics=sanitize_for_json(metrics),
            summary_text=summary_text,
            chart_data=sanitize_for_json(chart_data[:120]),
            sample_size=len(work_df),
            total_rows=len(df),
            sampling_applied=is_sampled,
            sampling_note=budget.sampling_reason,
            limitations=limitations,
            execution_time_ms=elapsed,
            source_module=src,
        )

    # Execute analyses
    analysis_ev_map: Dict[str, str] = {}
    for spec in plan.recommended_analyses:
        ev_id = f"ev_{spec.id}"
        ev_item = _run_op(spec, ev_id)
        evidence_items.append(ev_item)
        sig = f"{spec.operation}:{','.join(sorted(spec.required_columns))}"
        analysis_ev_map[sig] = ev_id

    # Ensure every planned visualization has an executed chart evidence backing it
    viz_ev_map: Dict[str, EvidenceItem] = {}
    for viz in plan.recommended_visualizations:
        sig = f"{viz.operation}:{','.join(sorted(viz.columns))}"
        existing = next((e for e in evidence_items if e.evidence_id == analysis_ev_map.get(sig) and e.chart_data), None)
        if existing:
            viz_ev_map[viz.id] = existing
            continue
        viz_spec = AnalyticalOperationSpec(
            id=viz.id,
            operation=viz.operation,
            reason=viz.reason,
            required_columns=viz.columns,
            chart_type=viz.chart_type,
            aggregation=viz.aggregation,
            group_by=viz.group_by,
            metric_column=viz.metric_column,
            time_column=viz.time_column,
            time_granularity=viz.time_granularity,
        )
        ev_item = _run_op(viz_spec, f"ev_{viz.id}")
        evidence_items.append(ev_item)
        viz_ev_map[viz.id] = ev_item

    # Register D1 insights as citable evidence entries too
    for ins in d1_insights.insights[:15]:
        evidence_items.append(
            EvidenceItem(
                evidence_id=ins.id,
                operation=f"d1_{ins.category}",
                columns_used=ins.affected_columns,
                metrics=sanitize_for_json(ins.evidence),
                summary_text=ins.description,
                sample_size=ins.sample_size or len(work_df),
                total_rows=len(df),
                sampling_applied=is_sampled,
                sampling_note=budget.sampling_reason,
                limitations=ins.limitations,
                source_module="insights.engine",
            )
        )

    # Execute Universal Analytical Discovery suite (fault-isolated per detector)
    discovery_res = run_universal_discovery(
        work_df=work_df,
        understanding=understanding,
        budget=budget,
        is_sampled=is_sampled,
        total_rows=len(df),
    )
    evidence_items.extend(discovery_res["evidence_items"])

    registry = EvidenceRegistry(
        items=evidence_items,
        valid_ids=[e.evidence_id for e in evidence_items],
        total_rows_analyzed=len(df),
        sampling_applied=is_sampled,
        sample_size=len(work_df) if is_sampled else None,
    )

    return {
        "registry": registry,
        "viz_evidence": viz_ev_map,
        "d1_insights": d1_insights,
        "advanced_eda": eda,
        "is_sampled": is_sampled,
        "discovery_findings": discovery_res["findings"],
        "caveats": discovery_res["caveats"],
        "discovery_summary": discovery_res["summary"],
    }
