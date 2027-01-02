"""
Findings Synthesis, Multi-Factor Ranking, and Dataset-Specific Narrative Engine (Phases 6–7).
Turns verified EvidenceRegistry + D1 insights into prioritized findings and a concise narrative.
"""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.analytics.insights.evidence_sanitizer import sanitize_evidence_dict, sanitize_untrusted_text
from app.analytics.insights.scoring import is_structural_or_identifier_association
from app.analytics.intelligence.evidence_verifier import (
    verify_narrative,
    verify_synthesized_findings,
)
from app.analytics.intelligence.ranking import rank_and_deduplicate_findings
from app.schemas.insights import DatasetInsightsResponse
from app.schemas.intelligence import (
    AnalyticalNarrative,
    AnalyticalPlan,
    CaveatItem,
    DatasetUnderstandingResult,
    EvidenceItem,
    EvidenceRegistry,
    FindingRankingFactors,
    SynthesizedFinding,
)
from app.services.ai.provider_router import get_provider_router


class _AISynthesisPayload(BaseModel):
    findings: List[SynthesizedFinding] = Field(default_factory=list)
    narrative: AnalyticalNarrative = Field(default_factory=AnalyticalNarrative)
    model_config = ConfigDict(extra="ignore")


def _score_finding(
    magnitude: float,
    stat_ev: float,
    conf_w: float,
    novelty: float,
    dq_impact: float,
    usefulness: float,
) -> tuple[float, FindingRankingFactors]:
    factors = FindingRankingFactors(
        magnitude=round(magnitude, 2),
        statistical_evidence=round(stat_ev, 2),
        confidence_weight=round(conf_w, 2),
        novelty=round(novelty, 2),
        data_quality_impact=round(dq_impact, 2),
        analytical_usefulness=round(usefulness, 2),
    )
    total = (
        0.24 * magnitude
        + 0.22 * stat_ev
        + 0.16 * conf_w
        + 0.14 * novelty
        + 0.12 * dq_impact
        + 0.12 * usefulness
    ) * 100.0
    return round(max(1.0, min(99.0, total)), 1), factors


def _enrich_phase4_fields(f: SynthesizedFinding) -> SynthesizedFinding:
    """Backfills structured Phase 4 explanation fields for plan/D1 findings that omit them."""
    tab_map = {
        "relationship": "relationships",
        "trend": "trends",
        "structural_change": "trends",
        "segment_difference": "comparisons",
        "data_quality": "quality",
        "caveat": "relationships",
        "anomaly": "distributions",
        "distribution": "distributions",
        "pattern": "overview",
        "discovery": "overview",
    }
    viz_map = {
        "relationship": "scatter",
        "trend": "line",
        "structural_change": "area",
        "segment_difference": "bar",
        "data_quality": "radial_gauge",
        "caveat": "scatter",
        "anomaly": "box_plot",
        "distribution": "histogram",
        "pattern": "pareto",
    }
    cols = f.relevant_columns or []
    default_q = (
        f"Analyze {cols[0]} and {cols[1]}"
        if len(cols) >= 2 and f.category == "relationship"
        else (f"Show details for {cols[0]}" if cols else "Summarize key metrics in this dataset")
    )
    return f.model_copy(
        update={
            "what_happened": f.what_happened or f.explanation,
            "why_interesting": f.why_interesting or "Highlights measurable statistical structure across analyzed records.",
            "reliability_summary": f.reliability_summary or f"Confidence: {f.confidence} ({f.epistemic_status.replace('_', ' ')}).",
            "potential_explanation": f.potential_explanation or "Observational finding grounded in empirical distributions; multiple domain drivers may apply.",
            "recommended_investigation": f.recommended_investigation or f.suggested_follow_up or (f"Explore {', '.join(cols[:2])} across cohorts." if cols else "Inspect quality and distributions across tabs."),
            "recommended_visualization": f.recommended_visualization or viz_map.get(f.category, "bar"),
            "explorations_tab": f.explorations_tab if f.explorations_tab != "overview" else tab_map.get(f.category, "overview"),
            "follow_up_question": f.follow_up_question or default_q,
        }
    )


def build_deterministic_findings(
    understanding: DatasetUnderstandingResult,
    registry: EvidenceRegistry,
    d1_insights: DatasetInsightsResponse,
    discovery_findings: Optional[List[SynthesizedFinding]] = None,
    caveats: Optional[List[CaveatItem]] = None,
) -> List[SynthesizedFinding]:
    """
    Synthesizes non-generic, analytical findings strictly from universal discovery detectors,
    executed EvidenceRegistry operations, and D1 statistical insights, ranked uniformly via 9-factor model.
    """
    findings: List[SynthesizedFinding] = list(discovery_findings or [])
    s = understanding.structural

    # 1. Surface executed statistical test & discovery evidence items
    for ev in registry.items:
        m = ev.metrics or {}
        if ev.operation == "correlation_association":
            top_rels = m.get("top_relationships") or []
            if top_rels:
                id_set = set(s.identifier_columns or [])
                prioritized_rels = [
                    rel for rel in top_rels
                    if not is_structural_or_identifier_association(
                        [rel.get("col_a", ""), rel.get("col_b", "")],
                        category="relationship",
                        identifier_cols=id_set,
                    )
                ]
                selected_rels = prioritized_rels[:2] if prioritized_rels else [top_rels[0]]
                top = selected_rels[0]
                strength = abs(float(top.get("strength") or 0.0))
                if strength >= 0.45:
                    for rel_idx, rel in enumerate(selected_rels):
                        rel_strength = abs(float(rel.get("strength") or 0.0))
                        if rel_strength < 0.45:
                            continue
                        score, factors = _score_finding(
                            magnitude=min(1.0, rel_strength),
                            stat_ev=min(1.0, rel_strength + 0.1),
                            conf_w=0.85,
                            novelty=0.75,
                            dq_impact=0.2,
                            usefulness=0.9,
                        )
                        suffix = "" if rel_idx == 0 else f"_{rel_idx}"
                        findings.append(
                            SynthesizedFinding(
                                finding_id=f"find_{ev.evidence_id}{suffix}",
                                title=f"Notable association between {rel['col_a']} and {rel['col_b']} ({rel['metric']} = {rel['strength']})",
                                explanation=(
                                    f"Pairwise screening shows {rel['col_a']} and {rel['col_b']} exhibit a "
                                    f"{'strong' if rel_strength >= 0.7 else 'moderate'} {rel['metric']} association "
                                    f"of {rel['strength']}. Because correlation is observational, causality is not implied."
                                ),
                                category="relationship",
                                importance_score=score,
                                ranking_factors=factors,
                                confidence="high" if ev.sample_size >= 30 else "medium",
                                epistemic_status="observed_fact",
                                relevant_columns=[rel["col_a"], rel["col_b"]],
                                evidence_references=[ev.evidence_id],
                                verified_metrics={"metric": rel["metric"], "strength": rel["strength"]},
                                suggested_follow_up=f"Inspect scatter or cohort breakdown of {rel['col_a']} vs {rel['col_b']}.",
                                limitations=ev.limitations or ["Observational association does not prove causation."],
                            )
                        )
                elif top:
                    score, factors = _score_finding(0.25, 0.35, 0.75, 0.45, 0.1, 0.55)
                    findings.append(
                        SynthesizedFinding(
                            finding_id=f"find_weak_{ev.evidence_id}",
                            title=f"Bivariate linear relationships appear weak (strongest {top['strength']})",
                            explanation=(
                                f"Across screened variables, the strongest measured association is only "
                                f"{top['strength']} ({top['metric']} between {top['col_a']} and {top['col_b']}), "
                                f"indicating largely independent features or non-linear effects."
                            ),
                            category="relationship",
                            importance_score=score,
                            ranking_factors=factors,
                            confidence="medium",
                            epistemic_status="observed_fact",
                            relevant_columns=[top["col_a"], top["col_b"]],
                            evidence_references=[ev.evidence_id],
                            verified_metrics={"strongest": top["strength"]},
                            limitations=["Linear/pairwise metrics may miss higher-order interactions."],
                        )
                    )

        elif ev.operation == "anova_test" and m.get("p_value") is not None:
            pval = float(m["p_value"])
            if pval < 0.05:
                p_str = "p < 0.001" if pval < 0.001 else f"p = {pval:.3f}"
                f_val = m.get("f_stat")
                f_str = f"{float(f_val):.2f}" if isinstance(f_val, (int, float)) else str(f_val)
                score, factors = _score_finding(0.75, min(1.0, 1.0 - pval), 0.85, 0.7, 0.15, 0.85)
                findings.append(
                    SynthesizedFinding(
                        finding_id=f"find_{ev.evidence_id}",
                        title=f"Notable difference in {ev.columns_used[1]} across {ev.columns_used[0]}",
                        explanation=(
                            f"Values of {ev.columns_used[1]} differ clearly across {m.get('groups_tested')} {ev.columns_used[0]} groups "
                            f"(F = {f_str}, {p_str})."
                        ),
                        category="segment_difference",
                        importance_score=score,
                        ranking_factors=factors,
                        confidence="high" if pval < 0.01 else "medium",
                        epistemic_status="observed_fact",
                        relevant_columns=ev.columns_used,
                        evidence_references=[ev.evidence_id],
                        verified_metrics={"f_stat": m.get("f_stat"), "p_value": pval},
                        suggested_follow_up=f"Compare top and bottom segments of {ev.columns_used[0]} directly.",
                    )
                )

        elif ev.operation == "chi_square_test" and m.get("p_value") is not None:
            pval = float(m["p_value"])
            cv = float(m.get("cramers_v") or 0.0)
            if pval < 0.05 and cv >= 0.15:
                score, factors = _score_finding(min(1.0, cv), min(1.0, 1.0 - pval), 0.8, 0.65, 0.1, 0.75)
                findings.append(
                    SynthesizedFinding(
                        finding_id=f"find_{ev.evidence_id}",
                        title=f"Categorical dependence between {' and '.join(ev.columns_used)} (V = {cv})",
                        explanation=(
                            f"Contingency chi-square test (chi2 = {m.get('chi2')}, p = {pval}, Cramér's V = {cv}) "
                            f"indicates these two categorical dimensions do not co-occur uniformly at random."
                        ),
                        category="relationship",
                        importance_score=score,
                        ranking_factors=factors,
                        confidence="high" if pval < 0.01 else "medium",
                        epistemic_status="observed_fact",
                        relevant_columns=ev.columns_used,
                        evidence_references=[ev.evidence_id],
                        verified_metrics={"chi2": m.get("chi2"), "p_value": pval, "cramers_v": cv},
                    )
                )

        elif ev.operation == "temporal_trend" and len(ev.chart_data) >= 3:
            vals = [float(pt["value"]) for pt in ev.chart_data if pt.get("value") is not None]
            if len(vals) >= 3 and vals[0] != 0:
                net_pct = round(((vals[-1] - vals[0]) / abs(vals[0])) * 100.0, 1)
                mag = min(1.0, abs(net_pct) / 100.0)
                score, factors = _score_finding(mag, 0.75, 0.8 if len(vals) >= 6 else 0.55, 0.72, 0.1, 0.88)
                findings.append(
                    SynthesizedFinding(
                        finding_id=f"find_{ev.evidence_id}",
                        title=f"Temporal shift of {net_pct}% across {len(vals)} periods",
                        explanation=(
                            f"Across {len(vals)} observed periods, the series moved from {vals[0]:,.2f} to {vals[-1]:,.2f} "
                            f"({net_pct}% net change)."
                        ),
                        category="trend",
                        importance_score=score,
                        ranking_factors=factors,
                        confidence="high" if len(vals) >= 6 else "medium",
                        epistemic_status="observed_fact",
                        relevant_columns=ev.columns_used,
                        evidence_references=[ev.evidence_id],
                        verified_metrics={"periods": len(vals), "net_change_pct": net_pct},
                        limitations=["Short period counts carry higher uncertainty."] if len(vals) < 6 else [],
                    )
                )

        elif ev.operation == "pca_summary" and m.get("total_explained_pct"):
            exp_pct = float(m["total_explained_pct"])
            top_c = (m.get("components") or [{}])[0]
            score, factors = _score_finding(exp_pct / 100.0, 0.7, 0.75, 0.65, 0.1, 0.7)
            findings.append(
                SynthesizedFinding(
                    finding_id=f"find_{ev.evidence_id}",
                    title=f"Top principal axes capture {exp_pct}% of numeric variance",
                    explanation=(
                        f"Standardized PCA across {len(m.get('features_used', []))} numeric variables captures "
                        f"{exp_pct}% of variance in {len(m.get('components', []))} components; "
                        f"'{top_c.get('top_feature')}' leads PC1 ({top_c.get('explained_variance_pct')}%)."
                    ),
                    category="discovery",
                    importance_score=score,
                    ranking_factors=factors,
                    confidence="medium",
                    epistemic_status="observed_fact",
                    relevant_columns=ev.columns_used[:4],
                    evidence_references=[ev.evidence_id],
                    verified_metrics={"total_explained_pct": exp_pct},
                )
            )

    # 2. Convert highest-value D1 statistical insights (skip noise tail singletons & map categories accurately)
    for ins in d1_insights.insights[:12]:
        cat_raw = str(ins.category or "").lower()
        id_raw = str(ins.id or "").lower()
        title_raw = str(ins.title or "").lower()

        # Skip single-point Gaussian noise outliers from dominating clean datasets
        if "outlier" in id_raw or "outlier" in title_raw:
            ev_dict = ins.evidence or {}
            out_cnt = ev_dict.get("extreme_outlier_count") or ev_dict.get("outlier_count") or ev_dict.get("extreme_count")
            if isinstance(out_cnt, (int, float)) and out_cnt < 3:
                continue
            mapped_cat = "anomaly"
        elif "corr-" in id_raw or "correlation" in cat_raw or "association" in title_raw:
            mapped_cat = "relationship"
        elif "missing" in id_raw or "duplicate" in id_raw or "quality" in cat_raw:
            mapped_cat = "data_quality"
        elif "trend" in id_raw or "temporal" in cat_raw:
            mapped_cat = "trend"
        elif "distribution" in cat_raw or "categorical" in cat_raw:
            mapped_cat = "distribution"
        else:
            mapped_cat = "statistical_finding"
        imp_norm = max(0.2, min(1.0, ins.importance_score / 100.0))
        dq_boost = 0.85 if mapped_cat == "data_quality" else 0.15
        score, factors = _score_finding(
            magnitude=imp_norm,
            stat_ev=imp_norm,
            conf_w=0.85 if ins.confidence == "high" else 0.6,
            novelty=0.6,
            dq_impact=dq_boost,
            usefulness=0.8,
        )
        findings.append(
            SynthesizedFinding(
                finding_id=f"find_{ins.id}",
                title=ins.title,
                explanation=ins.description,
                category=mapped_cat,  # type: ignore[arg-type]
                importance_score=score,
                ranking_factors=factors,
                confidence=ins.confidence if ins.confidence in ("high", "medium", "low") else "medium",
                epistemic_status="observed_fact",
                relevant_columns=ins.affected_columns,
                evidence_references=[ins.id],
                verified_metrics=ins.evidence,
                limitations=ins.limitations,
            )
        )

    # 3. Guarantee data quality finding if missingness/duplicates notable and not yet covered
    if s.missing_cells_pct >= 10.0 and not any(f.category == "data_quality" for f in findings):
        dq_ev = next((e.evidence_id for e in registry.items if e.operation == "data_quality_audit"), None)
        if dq_ev:
            score, factors = _score_finding(min(1.0, s.missing_cells_pct / 50.0), 0.9, 0.95, 0.5, 0.95, 0.9)
            findings.append(
                SynthesizedFinding(
                    finding_id="find_quality_missingness",
                    title=f"Dataset missingness reaches {s.missing_cells_pct:.1f}%",
                    explanation=f"Across {s.row_count:,} records, {s.missing_cells_pct:.1f}% of cells are null/missing, bringing the health score to {s.data_health_score:.0f}/100.",
                    category="data_quality",
                    importance_score=score,
                    ranking_factors=factors,
                    confidence="high",
                    epistemic_status="observed_fact",
                    relevant_columns=[],
                    evidence_references=[dq_ev],
                    verified_metrics={"missing_percentage": s.missing_cells_pct},
                )
            )

    # Enrich structured Phase 4 explanation fields & score/classify uniformly with 9-factor quality model
    enriched = [_enrich_phase4_fields(f) for f in findings]
    return rank_and_deduplicate_findings(
        enriched,
        understanding=understanding,
        registry=registry,
        caveats=caveats,
        max_findings=12,
    )


def build_deterministic_narrative(
    understanding: DatasetUnderstandingResult,
    findings: List[SynthesizedFinding],
    plan: AnalyticalPlan,
    registry: EvidenceRegistry,
) -> AnalyticalNarrative:
    s = understanding.structural
    sem = understanding.semantic
    obs = [f.explanation for f in findings[:3]] or [
        f"Evaluated {s.row_count:,} observations across {s.column_count} fields with a {s.data_health_score:.0f}/100 health score."
    ]
    patterns = [
        f.title for f in findings if f.category in ("relationship", "trend", "distribution", "segment_difference")
    ][:4]
    lims = list(dict.fromkeys([*sem.analytical_limitations, *(
        ["Results for high-cost operations reflect deterministic sampling disclosed in budget metadata."]
        if registry.sampling_applied
        else []
    )]))[:5]
    opps = plan.recommended_deep_dives[:4] or ["Inspect univariate spread and cohort comparisons across top dimensions."]

    return AnalyticalNarrative(
        dataset_overview=(
            f"{sem.likely_representation} Data completeness is {100.0 - s.missing_cells_pct:.1f}% "
            f"(health score {s.data_health_score:.0f}/100)."
        ),
        important_observations=obs,
        key_patterns=patterns or ["No strong linear correlation or multi-period trend exceeded prominence thresholds."],
        potential_limitations=lims or ["Observational findings indicate statistical patterns, not causal proof."],
        opportunities=opps,
        recommended_next_investigations=plan.suggested_next_questions[:5],
        narrative_source="deterministic",
        grounding_verified=True,
    )


_SYNTH_SYSTEM_PROMPT = """You are Sightloom's Chief Intelligence Synthesizer.
Synthesize prioritized findings and a concise, evidence-grounded narrative strictly from verified evidence items.

ANTI-HALLUCINATION RULES:
1. NEVER invent numbers. Every numeric metric stated in any finding or narrative bullet MUST appear in the provided evidence_metrics.
2. Every SynthesizedFinding MUST cite valid `evidence_references` from `valid_evidence_ids` and exact `relevant_columns` from the dataset.
3. Avoid generic filler like "The dataset contains numeric and categorical columns."
4. Distinguish statistical correlation from causality and statistical outliers from data corruption.
5. Keep the narrative concise (2-3 sentence overview, concrete observations, real limitations).
6. Return strictly valid JSON matching _AISynthesisPayload."""


def synthesize_findings_and_narrative(
    understanding: DatasetUnderstandingResult,
    plan: AnalyticalPlan,
    registry: EvidenceRegistry,
    d1_insights: DatasetInsightsResponse,
    use_ai: bool = True,
    db: Optional[Session] = None,
    discovery_findings: Optional[List[SynthesizedFinding]] = None,
    caveats: Optional[List[CaveatItem]] = None,
) -> tuple[List[SynthesizedFinding], AnalyticalNarrative]:
    det_findings = verify_synthesized_findings(
        build_deterministic_findings(
            understanding,
            registry,
            d1_insights,
            discovery_findings=discovery_findings,
            caveats=caveats,
        ),
        registry,
        understanding,
    )
    det_narrative = build_deterministic_narrative(understanding, det_findings, plan, registry)

    if (
        use_ai
        and registry.items
        and understanding.structural.row_count >= 10
        and understanding.semantic.metadata_sufficiency != "insufficient"
    ):
        try:
            router = get_provider_router()
            if router.is_globally_enabled():
                compact_ev = [
                    {
                        "evidence_id": e.evidence_id,
                        "operation": e.operation,
                        "columns_used": [sanitize_untrusted_text(c, 64) for c in e.columns_used[:6]],
                        "summary_text": sanitize_untrusted_text(e.summary_text, 220),
                        "metrics": sanitize_evidence_dict(e.metrics),
                        "limitations": [sanitize_untrusted_text(l, 120) for l in e.limitations[:2]],
                    }
                    for e in registry.items[:14]
                ]
                ai_resp = router.generate_structured_json(
                    system_prompt=_SYNTH_SYSTEM_PROMPT,
                    user_prompt=(
                        f"Domain: {understanding.semantic.domain_label}\n"
                        f"Valid evidence IDs: {registry.valid_ids}\n"
                        f"Verified evidence:\n{compact_ev}\n\n"
                        f"Produce ranked SynthesizedFinding items and AnalyticalNarrative JSON."
                    ),
                    schema_cls=_AISynthesisPayload,
                    timeout_seconds=16,
                    db=db,
                )
                if ai_resp.status == "success" and isinstance(ai_resp.payload, _AISynthesisPayload):
                    ai_findings_raw = [_enrich_phase4_fields(f) for f in ai_resp.payload.findings]
                    ai_findings = verify_synthesized_findings(ai_findings_raw, registry, understanding)
                    ai_findings = rank_and_deduplicate_findings(
                        ai_findings,
                        understanding=understanding,
                        registry=registry,
                        caveats=caveats,
                        max_findings=12,
                    )
                    ai_narrative, grounded_ok = verify_narrative(ai_resp.payload.narrative, registry, understanding)
                    final_findings = ai_findings if len(ai_findings) >= 2 else det_findings
                    if grounded_ok and ai_narrative.dataset_overview:
                        ai_narrative.narrative_source = "ai_synthesized"
                        return final_findings[:12], ai_narrative
                    return final_findings[:12], det_narrative
        except Exception:
            pass

    return det_findings[:12], det_narrative
