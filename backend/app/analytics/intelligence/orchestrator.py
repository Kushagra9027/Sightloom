"""
Universal Intelligence Orchestrator (Phases 1–10 & Hardening Phases 2, 4, 6, 7).
Coordinates dataset-versioned fingerprinting, multi-layer caching (including evidence reuse),
AI quota/rate-limit enforcement, correlation-ID observability, and stage latency telemetry.
"""

import logging
import time
import uuid
from typing import Any, Dict, Optional
import pandas as pd
from sqlalchemy.orm import Session

from app.analytics.intelligence.budget import compute_execution_budget, get_working_dataframe
from app.analytics.intelligence.cache import (
    ENGINE_VERSION,
    PROMPT_SCHEMA_VERSION,
    compute_data_fingerprint,
    compute_intelligence_fingerprint,
    get_layer_cache,
    invalidate_intelligence_cache,
    set_layer_cache,
)
from app.analytics.intelligence.executor import execute_intelligence_plan
from app.analytics.intelligence.investigator import run_bounded_investigations
from app.analytics.intelligence.overview_builder import build_adaptive_overview
from app.analytics.intelligence.planner import generate_analytical_plan
from app.analytics.intelligence.synthesizer import synthesize_findings_and_narrative
from app.analytics.intelligence.understanding import understand_dataset
from app.analytics.profiling import profile_dataset, sanitize_for_json
from app.models.ai_usage import AIUsageLog
from app.models.dataset import Dataset
from app.schemas.insights import DatasetInsightsResponse
from app.schemas.intelligence import (
    AnalyticalPlan,
    CaveatItem,
    DatasetUnderstandingResult,
    EvidenceItem,
    EvidenceRegistry,
    PlanValidationReport,
    SynthesizedFinding,
    UniversalIntelligencePackage,
)
from app.services.ai.provider_router import get_provider_router, sanitize_provider_message
from app.services.ai_cache import check_user_ai_rate_limit

logger = logging.getLogger(__name__)


def _resolve_provider_signature(use_ai: bool) -> str:
    if not use_ai:
        return "deterministic"
    try:
        return get_provider_router().get_ai_context_signature()
    except Exception:
        return "provider_default"


def _resolve_dataset_version(dataset: Dataset) -> str:
    parts = [str(getattr(dataset, "id", 0) or 0)]
    stored = getattr(dataset, "stored_path", None)
    if stored:
        parts.append(str(hash(stored) & 0xFFFFFFFF))
    updated = getattr(dataset, "updated_at", None) or getattr(dataset, "created_at", None)
    if updated is not None:
        parts.append(str(updated))
    return ":".join(parts)


def generate_universal_intelligence(
    dataset: Dataset,
    df: pd.DataFrame,
    file_path: str = "",
    overrides: Optional[Dict[str, Any]] = None,
    use_ai: bool = True,
    force_regenerate: bool = False,
    db: Optional[Session] = None,
    user_id: Optional[int] = None,
    filters: Optional[Any] = None,
    correlation_id: Optional[str] = None,
) -> UniversalIntelligencePackage:
    """
    Runs or retrieves the complete Universal AI Analytics Intelligence Package for `dataset`.
    Tenant-isolated, schema+content+filter fingerprinted, evidence-reusing, and verified.
    """
    t0 = time.perf_counter()
    cid = correlation_id or uuid.uuid4().hex[:12]
    workspace_id = int(dataset.workspace_id or 0)
    dataset_id = int(dataset.id or 0)

    # Check AI hourly quota cleanly before checking AI cache key
    effective_use_ai = bool(use_ai)
    rate_limited = False
    if effective_use_ai and db is not None and user_id is not None:
        try:
            allowed, _ = check_user_ai_rate_limit(user_id, db)
            if not allowed:
                effective_use_ai = False
                rate_limited = True
        except Exception as exc:
            logger.warning(f"[intel:{cid}] AI rate-limit check degraded safely: {sanitize_provider_message(str(exc))}")

    schema_cols = [str(c) for c in df.columns]
    col_dtypes = {str(c): str(df[c].dtype) for c in df.columns}
    ds_version = _resolve_dataset_version(dataset)
    prov_sig = _resolve_provider_signature(effective_use_ai)

    data_fp = compute_data_fingerprint(
        workspace_id=workspace_id,
        dataset_id=dataset_id,
        file_path=file_path,
        row_count=len(df),
        col_count=len(df.columns),
        size_bytes=int(dataset.size_bytes or 0),
        overrides=overrides,
        schema_columns=schema_cols,
        column_dtypes=col_dtypes,
        dataset_version=ds_version,
        filters=filters,
        engine_version=ENGINE_VERSION,
    )
    fp = compute_intelligence_fingerprint(
        workspace_id=workspace_id,
        dataset_id=dataset_id,
        file_path=file_path,
        row_count=len(df),
        col_count=len(df.columns),
        size_bytes=int(dataset.size_bytes or 0),
        overrides=overrides,
        prompt_version=PROMPT_SCHEMA_VERSION,
        schema_columns=schema_cols,
        column_dtypes=col_dtypes,
        dataset_version=ds_version,
        filters=filters,
        use_ai=effective_use_ai,
        provider_signature=prov_sig,
        engine_version=ENGINE_VERSION,
    )

    if not force_regenerate:
        cached_pkg = get_layer_cache("package", workspace_id, dataset_id, fp)
        if isinstance(cached_pkg, dict):
            pkg = UniversalIntelligencePackage(**cached_pkg)
            pkg.is_cached = True
            logger.info(f"[intel:{cid}] Cache HIT (package) ds={dataset_id} ws={workspace_id} fp={fp[:8]}")
            return pkg
    else:
        invalidate_intelligence_cache(dataset_id)

    stage_ms: Dict[str, float] = {}

    # 1. Profile & Structural + Semantic Understanding
    t_s1 = time.perf_counter()
    profile = profile_dataset(df) if len(df.columns) > 0 else {
        "overview": {
            "total_rows": len(df),
            "total_columns": 0,
            "duplicate_rows": 0,
            "duplicate_percentage": 0.0,
            "missing_values": 0,
            "missing_percentage": 0.0,
        },
        "health": {"score": 100.0, "grade": "Empty"},
        "columns": [],
    }
    cached_und = None if force_regenerate else get_layer_cache("understanding", workspace_id, dataset_id, fp)
    if isinstance(cached_und, dict):
        understanding = DatasetUnderstandingResult(**cached_und)
    else:
        understanding = understand_dataset(
            df=df,
            dataset_name=dataset.name,
            profile=profile,
            use_ai=effective_use_ai,
            db=db,
        )
        set_layer_cache("understanding", workspace_id, dataset_id, fp, understanding.model_dump())
    stage_ms["understanding"] = round((time.perf_counter() - t_s1) * 1000.0, 2)

    # 2. Execution Budget
    s = understanding.structural
    budget = compute_execution_budget(
        row_count=s.row_count,
        col_count=s.column_count,
        numeric_count=len(s.numeric_columns),
        categorical_count=len(s.categorical_columns) + len(s.boolean_columns),
        temporal_count=len(s.date_columns),
    )

    # 3. AI Analytical Plan + Strict Validation
    t_s3 = time.perf_counter()
    cached_plan = None if force_regenerate else get_layer_cache("plan", workspace_id, dataset_id, fp)
    if isinstance(cached_plan, dict):
        plan = AnalyticalPlan(**cached_plan["plan"])
        validation_report = PlanValidationReport(**cached_plan["validation_report"])
    else:
        plan, validation_report = generate_analytical_plan(
            understanding=understanding,
            profile=profile,
            budget=budget,
            use_ai=effective_use_ai,
            db=db,
        )
        set_layer_cache(
            "plan",
            workspace_id,
            dataset_id,
            fp,
            {"plan": plan.model_dump(), "validation_report": validation_report.model_dump()},
        )
    stage_ms["planning"] = round((time.perf_counter() - t_s3) * 1000.0, 2)

    # 4. Deterministic Plan Execution -> EvidenceRegistry (reuse evidence cache across AI/non-AI runs when data+plan ops match)
    t_s4 = time.perf_counter()
    plan_ops_sig = "|".join(
        f"{op.operation}:{','.join(sorted(op.required_columns))}"
        for op in plan.recommended_analyses
    ) + "||" + "|".join(
        f"{v.operation}:{','.join(sorted(v.columns))}"
        for v in plan.recommended_visualizations
    )
    ev_cache_key = f"{data_fp}:{hash(plan_ops_sig) & 0xFFFFFFFF}"
    cached_ev = None if force_regenerate else get_layer_cache("evidence", workspace_id, dataset_id, ev_cache_key)
    if isinstance(cached_ev, dict):
        registry = EvidenceRegistry(**cached_ev["registry"])
        viz_evidence = {k: EvidenceItem(**v) for k, v in (cached_ev.get("viz_evidence") or {}).items()}
        d1_insights = DatasetInsightsResponse(**cached_ev["d1_insights"])
        discovery_findings = [SynthesizedFinding(**f) for f in (cached_ev.get("discovery_findings") or [])]
        caveats = [CaveatItem(**c) for c in (cached_ev.get("caveats") or [])]
        discovery_summary = cached_ev.get("discovery_summary") or {}
    else:
        exec_res = execute_intelligence_plan(
            df=df,
            plan=plan,
            understanding=understanding,
            budget=budget,
            profile=profile,
            dataset_id=dataset_id,
            dataset_name=dataset.name,
        )
        registry = exec_res["registry"]
        viz_evidence = exec_res["viz_evidence"]
        d1_insights = exec_res["d1_insights"]
        discovery_findings = exec_res.get("discovery_findings") or []
        caveats = exec_res.get("caveats") or []
        discovery_summary = exec_res.get("discovery_summary") or {}
        set_layer_cache(
            "evidence",
            workspace_id,
            dataset_id,
            ev_cache_key,
            {
                "registry": registry.model_dump(),
                "viz_evidence": {k: v.model_dump() for k, v in viz_evidence.items()},
                "d1_insights": d1_insights.model_dump(),
                "discovery_findings": [f.model_dump() for f in discovery_findings],
                "caveats": [c.model_dump() for c in caveats],
                "discovery_summary": discovery_summary,
            },
        )
    stage_ms["execution"] = round((time.perf_counter() - t_s4) * 1000.0, 2)

    # 5. Findings Synthesis + Unified 9-Factor Quality Ranking + Narrative
    t_s5 = time.perf_counter()
    findings, narrative = synthesize_findings_and_narrative(
        understanding=understanding,
        plan=plan,
        registry=registry,
        d1_insights=d1_insights,
        use_ai=effective_use_ai,
        db=db,
        discovery_findings=discovery_findings,
        caveats=caveats,
    )
    stage_ms["synthesis"] = round((time.perf_counter() - t_s5) * 1000.0, 2)

    # 6. Bounded Analytical Investigation Engine (tests robustness, confounding & covariates on top findings)
    t_s6 = time.perf_counter()
    work_df, _ = get_working_dataframe(df, budget)
    investigations = run_bounded_investigations(
        df=work_df,
        findings=findings,
        understanding=understanding,
        registry=registry,
        budget=budget,
    )
    stage_ms["investigation"] = round((time.perf_counter() - t_s6) * 1000.0, 2)

    # 7. Finding-Driven Adaptive Overview (Importance-Ranked KPIs w/ Mini-Charts + Grounded Charts)
    t_s7 = time.perf_counter()
    overview = build_adaptive_overview(
        df=work_df,
        plan=plan,
        understanding=understanding,
        budget=budget,
        profile=profile,
        registry=registry,
        viz_evidence=viz_evidence,
        findings=findings,
        caveats=caveats,
        investigations=investigations,
    )
    stage_ms["overview"] = round((time.perf_counter() - t_s7) * 1000.0, 2)

    # 8. Evidence-driven non-repetitive next analyses (Phase 6)
    recommendations = []
    seen_rec_titles = set()

    def _add_rec(title: str, reason: str, priority: str, conf: str, cols: list, op: str, val: str, tab: str = "overview", follow_q: str = "") -> None:
        key = title.strip().lower()[:60]
        if not title or key in seen_rec_titles or len(recommendations) >= 5:
            return
        seen_rec_titles.add(key)
        recommendations.append({
            "id": f"rec_{len(recommendations) + 1}",
            "title": title,
            "reason": reason,
            "priority": priority,
            "confidence": conf,
            "columns": cols,
            "operation": op,
            "explorations_tab": tab,
            "follow_up_question": follow_q,
            "expected_analytical_value": val,
        })

    for inv in investigations:
        target_f = next((f for f in findings if f.finding_id == inv.target_finding_id), None)
        _add_rec(
            title=inv.recommended_follow_up,
            reason=inv.robustness_verdict,
            priority="high" if inv.status in ("confirmed", "weakened_by_caveat") else "medium",
            conf=target_f.confidence if target_f else "medium",
            cols=target_f.relevant_columns if target_f else [],
            op="group_comparison" if target_f and target_f.category == "segment_difference" else "correlation_association",
            val=inv.alternative_explanations[0] if inv.alternative_explanations else "Validates finding robustness.",
            tab=target_f.explorations_tab if target_f else "relationships",
            follow_q=inv.follow_up_question,
        )

    for cav in caveats:
        if cav.severity in ("high", "medium"):
            _add_rec(
                title=f"Validate {cav.title}",
                reason=cav.description,
                priority="high" if cav.severity == "high" else "medium",
                conf="high",
                cols=cav.affected_columns,
                op="data_quality_audit" if "missing" in cav.caveat_type else "scatter_relationship",
                val="Prevents misleading conclusions from statistical traps or bias.",
                tab="quality" if "missing" in cav.caveat_type else "relationships",
                follow_q=f"Check quality or outliers on {', '.join(cav.affected_columns[:2])}" if cav.affected_columns else "Check missing values and duplicates",
            )

    for f in findings:
        _add_rec(
            title=f.recommended_investigation or f.title,
            reason=f.why_interesting or f.explanation,
            priority="high" if f.quality_tier == "strong" else "medium",
            conf=f.confidence,
            cols=f.relevant_columns,
            op="temporal_trend" if f.category == "trend" else ("group_comparison" if f.category == "segment_difference" else "numeric_distribution"),
            val=f.recommended_visualization or "Deepens understanding of top verified finding.",
            tab=f.explorations_tab,
            follow_q=f.follow_up_question,
        )

    for idx, dd in enumerate(plan.recommended_deep_dives[:5]):
        _add_rec(
            title=dd,
            reason=f"Derived from {understanding.semantic.domain_label} structural schema.",
            priority="low",
            conf=findings[0].confidence if findings else "medium",
            cols=understanding.semantic.key_columns[:2],
            op=plan.recommended_analyses[idx].operation if idx < len(plan.recommended_analyses) else "numeric_distribution",
            val="Uncovers deeper segment drivers or distributional anomalies.",
            tab="distributions",
            follow_q=plan.suggested_next_questions[idx] if idx < len(plan.suggested_next_questions) else "",
        )

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    used_ai_flag = (
        understanding.semantic.source == "ai_hybrid"
        or plan.plan_source == "ai_planned"
        or narrative.narrative_source == "ai_synthesized"
    )
    status_val = (
        "empty"
        if s.row_count == 0
        else ("rate_limited" if rate_limited else ("success" if used_ai_flag or not effective_use_ai else "fallback"))
    )

    pkg = UniversalIntelligencePackage(
        dataset_id=dataset_id,
        dataset_name=dataset.name,
        workspace_id=workspace_id,
        status=status_val,
        model_used="hybrid_ai" if used_ai_flag else "deterministic",
        provider_used="provider_router" if used_ai_flag else "deterministic_engine",
        fallback_used=not used_ai_flag and effective_use_ai,
        is_cached=False,
        content_fingerprint=fp,
        prompt_version=PROMPT_SCHEMA_VERSION,
        execution_time_ms=elapsed_ms,
        understanding=understanding,
        budget=budget,
        plan=plan,
        validation_report=validation_report,
        evidence=registry,
        overview=overview,
        findings=findings,
        narrative=narrative,
        recommendations=sanitize_for_json(recommendations),
        suggested_next_questions=plan.suggested_next_questions,
        investigations=investigations,
        caveats=caveats,
        discovery_summary=sanitize_for_json(discovery_summary),
        fallback_message=(
            "Hourly AI quota reached; generated full intelligence package via deterministic analytics engine."
            if rate_limited
            else None
        ),
    )

    if db is not None and user_id is not None and used_ai_flag:
        try:
            db.add(
                AIUsageLog(
                    user_id=user_id,
                    workspace_id=workspace_id,
                    dataset_id=dataset_id,
                    provider=pkg.provider_used,
                    model=pkg.model_used,
                    fallback_used=pkg.fallback_used,
                    status="success",
                    execution_time_ms=elapsed_ms,
                )
            )
            db.commit()
        except Exception as log_exc:
            db.rollback()
            logger.warning(f"[intel:{cid}] AI usage logging error: {sanitize_provider_message(str(log_exc))}")

    set_layer_cache("package", workspace_id, dataset_id, fp, pkg.model_dump())
    logger.info(
        f"[intel:{cid}] Generated package ds={dataset_id} ws={workspace_id} status={status_val} "
        f"total_ms={elapsed_ms} stages={stage_ms} findings={len(findings)}"
    )
    return pkg
