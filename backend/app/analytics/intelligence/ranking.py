"""
Phase 2: Unified Finding Quality & Prioritization Engine.
Evaluates every verified finding across 9 transparent analytical factors and assigns a deterministic
quality tier: Strong | Moderate | Exploratory | Low confidence.
Never relies on p-values alone and keeps statistical ranking immune to LLM overrides.
"""

from typing import Dict, List, Optional, Tuple
from app.analytics.insights.scoring import (
    is_core_analytical_dimension,
    is_outcome_metric_column,
    is_primary_value_or_volume_column,
    is_structural_catalog_column,
    is_structural_or_identifier_association,
)
from app.schemas.intelligence import (
    CaveatItem,
    DatasetUnderstandingResult,
    EvidenceRegistry,
    FindingRankingFactors,
    QualityTier,
    SynthesizedFinding,
)


_WEIGHTS = {
    "statistical_evidence": 0.18,
    "magnitude": 0.18,
    "sample_adequacy": 0.12,
    "confidence_weight": 0.12,
    "reliability": 0.12,
    "data_quality_impact": 0.08,
    "novelty": 0.08,
    "analytical_usefulness": 0.07,
    "interpretability": 0.05,
}


def _sample_adequacy(n: int) -> float:
    if n <= 0:
        return 0.1
    if n < 15:
        return 0.25
    if n < 30:
        return 0.50
    if n < 100:
        return 0.78
    if n < 500:
        return 0.92
    return 1.0


def _confidence_weight(conf: str) -> float:
    return {"high": 0.95, "medium": 0.68, "low": 0.40, "unknown": 0.20}.get(conf, 0.55)


def _novelty_weight(cat: str) -> float:
    return {
        "caveat": 0.92,
        "structural_change": 0.88,
        "anomaly": 0.82,
        "relationship": 0.76,
        "segment_difference": 0.76,
        "trend": 0.74,
        "pattern": 0.72,
        "discovery": 0.70,
        "data_quality": 0.65,
        "distribution": 0.60,
        "statistical_finding": 0.55,
    }.get(cat, 0.60)


def _interpretability_weight(f: SynthesizedFinding) -> float:
    ncols = len(f.relevant_columns)
    base = 0.90 if 1 <= ncols <= 2 else (0.75 if ncols == 3 else 0.60)
    if f.what_happened and f.recommended_visualization:
        base = min(1.0, base + 0.08)
    return round(base, 2)


def _extract_sample_size(f: SynthesizedFinding, registry: EvidenceRegistry, understanding: DatasetUnderstandingResult) -> int:
    ev_map = {e.evidence_id: e for e in registry.items}
    sizes = [ev_map[r].sample_size for r in f.evidence_references if r in ev_map and ev_map[r].sample_size > 0]
    if sizes:
        return max(sizes)
    return max(0, int(understanding.structural.row_count or 0))


def _extract_stat_strength(f: SynthesizedFinding) -> Tuple[float, float]:
    vm = f.verified_metrics or {}
    mag = float(f.effect_size) if f.effect_size is not None else 0.0

    # Derive effect magnitude from known verified keys when effect_size is unset
    if mag <= 0.0:
        for k in ("strength", "pearson_r", "spearman_rho", "cramers_v", "eta_squared", "ks_stat", "autocorrelation"):
            if isinstance(vm.get(k), (int, float)):
                mag = max(mag, abs(float(vm[k])))
        if isinstance(vm.get("cohen_d"), (int, float)):
            mag = max(mag, min(1.0, abs(float(vm["cohen_d"])) / 2.0))
        if isinstance(vm.get("missing_percentage"), (int, float)):
            mag = max(mag, min(1.0, float(vm["missing_percentage"]) / 50.0))
        if isinstance(vm.get("net_change_pct"), (int, float)):
            mag = max(mag, min(1.0, abs(float(vm["net_change_pct"])) / 100.0))
    if mag <= 0.0:
        mag = max(0.35, min(0.85, float(f.importance_score or 55.0) / 100.0))

    stat_ev = mag
    if isinstance(vm.get("p_value"), (int, float)):
        p = max(0.0, min(1.0, float(vm["p_value"])))
        # Combine statistical significance with effect magnitude cleanly (never p-value alone!)
        p_term = 1.0 - min(1.0, p * 4.0)
        stat_ev = min(1.0, 0.60 * mag + 0.40 * p_term)
    elif f.category in ("data_quality", "caveat"):
        stat_ev = max(mag, 0.78)

    return round(min(1.0, max(0.0, mag)), 3), round(min(1.0, max(0.0, stat_ev)), 3)


def classify_quality_tier(
    score: float,
    sample_size: int,
    confidence: str,
    caveat_penalty: float = 0.0,
    category: str = "",
    effect_mag: float = 0.5,
) -> QualityTier:
    if sample_size < 15 or confidence == "unknown" or caveat_penalty >= 0.45:
        return "low_confidence"
    # Weak effects or low confidence must not be promoted to Moderate/Strong
    if confidence == "low" or (effect_mag < 0.30 and category in ("relationship", "segment_difference", "trend")):
        return "exploratory" if score >= 36.0 else "low_confidence"
    # Unsupervised/outlier anomaly scores never become 'strong' without corroborated high confidence
    if category == "anomaly":
        return "moderate" if score >= 54.0 and sample_size >= 30 and caveat_penalty < 0.25 else "exploratory"
    if score >= 74.0 and sample_size >= 30 and confidence == "high" and caveat_penalty < 0.25:
        return "strong"
    if score >= 54.0 and sample_size >= 20:
        return "moderate"
    if score >= 36.0:
        return "exploratory"
    return "low_confidence"


def score_and_classify_finding(
    finding: SynthesizedFinding,
    understanding: DatasetUnderstandingResult,
    registry: EvidenceRegistry,
    caveats: Optional[List[CaveatItem]] = None,
) -> SynthesizedFinding:
    s = understanding.structural
    n = _extract_sample_size(finding, registry, understanding)
    mag, stat_ev = _extract_stat_strength(finding)
    sample_w = _sample_adequacy(n)
    conf_w = _confidence_weight(finding.confidence)
    nov_w = _novelty_weight(finding.category)
    dq_imp = 0.90 if finding.category in ("data_quality", "caveat") else max(0.10, min(0.60, s.missing_cells_pct / 100.0))
    # Prefer money/volume/outcome measures over time/region/category; demote structural & identifier-like pairs
    cols = list(finding.relevant_columns or [])
    id_set = set(s.identifier_columns or [])
    text_blob = f"{finding.title or ''} {finding.what_happened or ''} {finding.explanation or ''}".lower()
    has_temporal_shift = any(
        kw in text_blob
        for kw in ("declin", "drop", "fall", "peak", "spike", "season", "trend", "change", "yoy", "shift", "growth")
    )
    is_structural_assoc = is_structural_or_identifier_association(
        cols,
        category=finding.category,
        text_blob=text_blob,
        identifier_cols=id_set,
    )
    has_money_vol = any(is_primary_value_or_volume_column(c) for c in cols)
    has_outcome = any(is_outcome_metric_column(c) for c in cols)
    has_core_dim = any(is_core_analytical_dimension(c) for c in cols) or bool(
        set(cols) & set(s.date_columns or [])
    )
    only_structural_attr = bool(cols) and all(is_structural_catalog_column(c) for c in cols) and not has_temporal_shift

    is_actionable_signal = (
        not is_structural_assoc
        and not only_structural_attr
        and (
            has_money_vol
            or has_outcome
            or finding.category in ("trend", "structural_change")
            or has_temporal_shift
        )
    )
    ranking_offset = 0.0
    if is_structural_assoc or only_structural_attr:
        usefulness = 0.18
        nov_w = min(nov_w, 0.22)
        mag = round(mag * 0.45, 3)
        stat_ev = round(stat_ev * 0.55, 3)
        ranking_offset = -22.0
    elif is_actionable_signal:
        usefulness = 0.96
        nov_w = max(nov_w, 0.88)
        if has_money_vol and (has_core_dim or finding.category in ("trend", "structural_change", "segment_difference")):
            ranking_offset = 8.0
        elif has_money_vol or (has_outcome and has_core_dim):
            ranking_offset = 5.0
    elif finding.category in ("segment_difference", "caveat"):
        usefulness = 0.84
    else:
        usefulness = 0.65
    interp_w = _interpretability_weight(finding)

    # Check whether active analytical caveats weaken this finding's reliability
    caveat_penalty = 0.0
    attached_caveats: List[str] = list(finding.caveats or [])
    if caveats and finding.category != "caveat":
        rel_set = set(finding.relevant_columns)
        for cav in caveats:
            cav_cols = set(cav.affected_columns or [])
            if cav.caveat_type in ("small_sample_size",) or (rel_set and cav_cols & rel_set):
                caveat_penalty += 0.25 if cav.severity == "high" else (0.12 if cav.severity == "medium" else 0.05)
                if cav.title not in attached_caveats:
                    attached_caveats.append(cav.title)
    caveat_penalty = min(0.6, caveat_penalty)
    rel_score = max(0.15, round(1.0 - caveat_penalty - min(0.25, s.missing_cells_pct / 200.0), 3))

    factors = FindingRankingFactors(
        magnitude=round(mag, 2),
        statistical_evidence=round(stat_ev, 2),
        confidence_weight=round(conf_w, 2),
        novelty=round(nov_w, 2),
        data_quality_impact=round(dq_imp, 2),
        analytical_usefulness=round(usefulness, 2),
        sample_adequacy=round(sample_w, 2),
        reliability=round(rel_score, 2),
        interpretability=round(interp_w, 2),
    )

    weighted_sum = (
        _WEIGHTS["statistical_evidence"] * stat_ev
        + _WEIGHTS["magnitude"] * mag
        + _WEIGHTS["sample_adequacy"] * sample_w
        + _WEIGHTS["confidence_weight"] * conf_w
        + _WEIGHTS["reliability"] * rel_score
        + _WEIGHTS["data_quality_impact"] * dq_imp
        + _WEIGHTS["novelty"] * nov_w
        + _WEIGHTS["analytical_usefulness"] * usefulness
        + _WEIGHTS["interpretability"] * interp_w
    )
    score = round(max(1.0, min(99.0, weighted_sum * 100.0 + ranking_offset)), 1)
    q_tier = classify_quality_tier(
        score,
        n,
        finding.confidence,
        caveat_penalty=caveat_penalty,
        category=finding.category,
        effect_mag=mag,
    )

    return finding.model_copy(
        update={
            "importance_score": score,
            "quality_tier": q_tier,
            "ranking_factors": factors,
            "caveats": attached_caveats[:5],
        }
    )


def rank_and_deduplicate_findings(
    findings: List[SynthesizedFinding],
    understanding: DatasetUnderstandingResult,
    registry: EvidenceRegistry,
    caveats: Optional[List[CaveatItem]] = None,
    max_findings: int = 12,
) -> List[SynthesizedFinding]:
    """
    Scores all candidate findings uniformly, assigns quality tiers,
    and deduplicates overlapping findings on identical (category, columns).
    """
    scored = [score_and_classify_finding(f, understanding, registry, caveats=caveats) for f in findings]
    seen_keys = set()
    unique: List[SynthesizedFinding] = []
    for f in sorted(scored, key=lambda x: x.importance_score, reverse=True):
        key = (f.category, tuple(sorted(f.relevant_columns)))
        if key in seen_keys and f.relevant_columns:
            continue
        seen_keys.add(key)
        unique.append(f)
    return unique[:max_findings]
