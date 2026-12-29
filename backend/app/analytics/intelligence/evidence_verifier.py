"""
Evidence Verification & Numerical Grounding Layer (Phases 4, 6, 7, 11 & Hardening Phase 3).
Guarantees:
- Every finding's evidence_references exist in EvidenceRegistry.valid_ids (deduplicated)
- Every relevant_column exists in the dataset schema
- Metric-type-aware tolerance checks (counts vs percentages vs correlations vs p-values vs means/continuous)
- Percentage & unit validation, confidence normalization, and contradiction detection
- Unsupported claims are rejected (or flagged unverified for narrative) without silent fabrication
"""

from dataclasses import dataclass, field
import re
from typing import Any, Dict, List, Optional, Set, Tuple

from app.schemas.intelligence import (
    AnalyticalNarrative,
    DatasetUnderstandingResult,
    EvidenceItem,
    EvidenceRegistry,
    SynthesizedFinding,
)


# Matches optional sign, number (with optional thousands commas and decimals), plus optional unit/suffix (% or k/M/B)
_NUM_WITH_UNIT_RE = re.compile(r"(?<![A-Za-z_])(-?\d+(?:,\d{3})*(?:\.\d+)?)\s*(%|k\b|K\b|M\b|B\b)?")

_CORR_VALUE_RE = re.compile(r"(?i)\b(?:r|r2|r\^2|pearson|spearman|cramer'?s?\s*v|eta)\s*(?:=|is|:)?\s*(-?\d+(?:\.\d+)?)")
_P_VALUE_RE = re.compile(r"(?i)\bp(?:-value|\s*val(?:ue)?)?\s*(?:<=|>=|<|>|=|:)\s*(0?\.\d+(?:e-?\d+)?|\d+(?:\.\d+)?)")

_COUNT_KEYS = (
    "count", "rows", "row_count", "size", "sample_size", "total_rows",
    "duplicate", "unique", "outlier_count", "n", "dof", "observations",
)
_PCT_KEYS = (
    "pct", "percent", "percentage", "completeness", "explained", "share", "rate",
)
_RATIO_KEYS = ("ratio", "proportion")
_CORR_KEYS = ("pearson", "spearman", "cramers_v", "eta", "r2", "r_squared", "corr")
_PVAL_KEYS = ("p_value", "pval", "p")


@dataclass
class _GroundTruthIndex:
    counts: Set[int] = field(default_factory=set)
    percentages: Set[float] = field(default_factory=set)
    correlations: Set[float] = field(default_factory=set)
    p_values: Set[float] = field(default_factory=set)
    continuous: Set[float] = field(default_factory=set)
    all_raw: Set[float] = field(default_factory=set)


def _walk_metrics(obj: Any, key_hint: str, idx: _GroundTruthIndex) -> None:
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        val = float(obj)
        if not (-1e18 < val < 1e18):  # guard inf/nan
            return
        idx.all_raw.add(val)
        kl = (key_hint or "").lower()

        if (kl in _PVAL_KEYS or kl.endswith("_p") or "p_val" in kl) and 0.0 <= val <= 1.0:
            idx.p_values.add(val)
            idx.continuous.add(val)
        elif any(k == kl or k in kl for k in _CORR_KEYS) and -1.0 <= val <= 1.0:
            idx.correlations.add(val)
            idx.continuous.add(val)
            if abs(val) <= 1.0:
                idx.percentages.add(abs(val) * 100.0)
        elif any(k in kl for k in _PCT_KEYS):
            if 0.0 <= val <= 1.0 and "ratio" in kl:
                idx.percentages.add(val * 100.0)
            idx.percentages.add(val)
            idx.continuous.add(val)
        elif any(k in kl for k in _RATIO_KEYS):
            idx.continuous.add(val)
            if -1.0 <= val <= 1.0:
                idx.percentages.add(val * 100.0)
        elif any(k in kl for k in _COUNT_KEYS) and float(val).is_integer() and val >= 0:
            idx.counts.add(int(round(val)))
            idx.continuous.add(val)
        else:
            idx.continuous.add(val)
            if float(val).is_integer() and val >= 0:
                idx.counts.add(int(round(val)))
            if 0.0 <= val <= 1.0:
                idx.percentages.add(val * 100.0)
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _walk_metrics(v, str(k), idx)
    elif isinstance(obj, list):
        for item in obj[:100]:
            _walk_metrics(item, key_hint, idx)


def _build_ground_truth_index(
    registry: EvidenceRegistry,
    understanding: DatasetUnderstandingResult,
    items_subset: Optional[List[EvidenceItem]] = None,
) -> _GroundTruthIndex:
    idx = _GroundTruthIndex()
    s = understanding.structural

    for cnt in (s.row_count, s.column_count, s.duplicate_rows):
        idx.counts.add(int(cnt))
        idx.continuous.add(float(cnt))
        idx.all_raw.add(float(cnt))

    for pct in (s.duplicate_pct, s.missing_cells_pct, round(max(0.0, 100.0 - s.missing_cells_pct), 2)):
        idx.percentages.add(float(pct))
        idx.continuous.add(float(pct))
        idx.all_raw.add(float(pct))

    idx.continuous.add(float(s.data_health_score))
    idx.percentages.add(float(s.data_health_score))
    idx.all_raw.add(float(s.data_health_score))

    source_items = items_subset if items_subset is not None else registry.items
    for ev in source_items:
        idx.counts.add(int(ev.sample_size))
        idx.counts.add(int(ev.total_rows))
        idx.continuous.add(float(ev.sample_size))
        idx.continuous.add(float(ev.total_rows))
        _walk_metrics(ev.metrics, "", idx)
        _walk_metrics(ev.chart_data[:30], "", idx)

    # Small ordinal phrasing tokens (0..10: "top 3", "2 groups")
    for n in range(0, 11):
        idx.counts.add(n)
        idx.continuous.add(float(n))

    return idx


def _scale_suffix(suffix: str) -> float:
    if not suffix:
        return 1.0
    low = suffix.lower()
    if low == "k":
        return 1_000.0
    if low == "m":
        return 1_000_000.0
    if low == "b":
        return 1_000_000_000.0
    return 1.0


def _is_percentage_grounded(val: float, idx: _GroundTruthIndex) -> bool:
    if val < -100.0 or (val > 100.0 and not any(p > 100.0 for p in idx.percentages)):
        return False
    for ref in idx.percentages:
        tol = max(0.15, abs(ref) * 0.015)
        if abs(val - ref) <= tol:
            return True
    # Also allow normalized small-ordinal %? No — percentages must cite an observed pct/rate/health!
    return False


def _is_token_grounded(raw_num: str, suffix: str, idx: _GroundTruthIndex) -> bool:
    try:
        base_val = float(raw_num.replace(",", ""))
    except ValueError:
        return True

    if suffix == "%":
        return _is_percentage_grounded(base_val, idx)

    mult = _scale_suffix(suffix)
    val = base_val * mult
    has_abbrev = mult > 1.0

    # Abbreviated numbers (e.g. 25.0k, 1.2M) allow precision rounding up to 1.5%
    if has_abbrev:
        tol = max(0.05 * mult, abs(val) * 0.015)
        return any(abs(val - ref) <= tol for ref in idx.continuous)

    # Exact small integer check (< 10_000): must match exact integer count OR continuous rounding
    is_int_token = ("." not in raw_num)
    if is_int_token and abs(val) < 10_000:
        ival = int(round(val))
        if ival in idx.counts:
            return True
        # Check rounded continuous stats (e.g. "health score 92" when 91.6)
        return any(abs(val - ref) <= 0.6 for ref in idx.continuous)

    # General continuous / large numeric metric: strict relative tolerance (2%, min 0.05)
    for ref in idx.continuous:
        tol = max(0.05, abs(ref) * 0.02)
        if abs(val - ref) <= tol:
            return True
    return False


def _has_ungrounded_numbers(text: str, idx: _GroundTruthIndex) -> bool:
    if not text:
        return False

    # Validate explicit correlation tokens within [-1, 1] and tight 0.02 tolerance
    for m in _CORR_VALUE_RE.finditer(text):
        try:
            cval = float(m.group(1))
        except ValueError:
            continue
        if abs(cval) > 1.0:
            return True
        if idx.correlations and not any(abs(cval - ref) <= 0.025 for ref in idx.correlations):
            return True

    # Validate explicit p-value tokens within [0, 1] and tight significance boundary consistency
    for m in _P_VALUE_RE.finditer(text):
        try:
            pval = float(m.group(1))
        except ValueError:
            continue
        if pval < 0.0 or pval > 1.0:
            return True
        # Allow threshold phrasing like "p < 0.05" or "p = 0.01" when evidence actually contains a p-value honoring it
        if idx.p_values:
            op_slice = m.group(0)
            if "<" in op_slice:
                if not any(ref < pval for ref in idx.p_values):
                    return True
            elif ">" in op_slice:
                if not any(ref > pval for ref in idx.p_values):
                    return True
            else:
                if not any(abs(pval - ref) <= max(0.005, abs(ref) * 0.05) for ref in idx.p_values):
                    return True

    # Mask ISO dates (e.g. 2023-10-22) before numeric token verification so calendar stamps aren't flagged
    scrubbed_text = re.sub(r"\b\d{4}[-/]\d{1,2}[-/]\d{1,2}\b", " DATE ", text)
    for raw_num, suffix in _NUM_WITH_UNIT_RE.findall(scrubbed_text):
        if not _is_token_grounded(raw_num, suffix or "", idx):
            return True
    return False


_CAUSAL_CLAIM_RE = re.compile(
    r"(?i)\b(?:proves causality|proves that .+ causes|directly causes|is caused solely by|causally drives)\b"
)


def _has_contradictory_claim(
    finding: SynthesizedFinding,
    cited_items: List[EvidenceItem],
    understanding: DatasetUnderstandingResult,
) -> bool:
    combined = f"{finding.title} {finding.explanation}".lower()
    s = understanding.structural

    # 1. Completeness contradiction (negative lookbehind avoids matching "50.0% missing" at the ".0%")
    if re.search(r"(?<![\d.])(?:no\s+missing|zero\s+missing|0(?:\.0+)?%\s+missing)\b", combined) and s.missing_cells_pct >= 1.0:
        return True

    # 2. Correlation direction / strength contradiction
    corr_vals: List[float] = []
    p_vals: List[float] = []
    for ev in cited_items:
        for k, v in (ev.metrics or {}).items():
            kl = k.lower()
            if isinstance(v, (int, float)) and not isinstance(v, bool):
                if any(ck in kl for ck in ("pearson", "spearman", "correlation", "r")) and kl not in ("row_count", "var"):
                    if -1.0 <= float(v) <= 1.0:
                        corr_vals.append(float(v))
                if kl in ("p_value", "pval") and 0.0 <= float(v) <= 1.0:
                    p_vals.append(float(v))

    if corr_vals:
        if "positive correlation" in combined and all(c < 0.0 for c in corr_vals):
            return True
        if "negative correlation" in combined and all(c > 0.0 for c in corr_vals):
            return True
        if "strong correlation" in combined and all(abs(c) < 0.25 for c in corr_vals):
            return True

    if p_vals:
        if "statistically significant" in combined and "not statistically significant" not in combined:
            if all(p >= 0.05 for p in p_vals):
                return True
        if "not statistically significant" in combined and all(p < 0.01 for p in p_vals):
            return True

    return False


def verify_synthesized_findings(
    findings: List[SynthesizedFinding],
    registry: EvidenceRegistry,
    understanding: DatasetUnderstandingResult,
) -> List[SynthesizedFinding]:
    """
    Filters and validates findings so every returned item:
    - Cites valid, unique evidence IDs belonging to `registry.valid_ids`
    - References only existing schema columns
    - Passes metric-typed numerical grounding (counts, percentages, correlations, p-values, continuous)
    - Contains no contradictory statistical or data-quality claims
    - Carries a valid normalized confidence tier
    """
    valid_ev_ids = set(registry.valid_ids)
    ev_by_id: Dict[str, EvidenceItem] = {e.evidence_id: e for e in registry.items}
    valid_cols = {c.column for c in understanding.columns}
    global_idx = _build_ground_truth_index(registry, understanding)

    verified: List[SynthesizedFinding] = []
    for f in findings:
        # Deduplicate while strictly validating existence in this dataset's registry
        clean_refs = list(dict.fromkeys(r for r in f.evidence_references if r in valid_ev_ids))
        if not clean_refs:
            continue

        cited_items = [ev_by_id[r] for r in clean_refs if r in ev_by_id]
        clean_cols = list(dict.fromkeys(c for c in f.relevant_columns if c in valid_cols))

        if _has_contradictory_claim(f, cited_items, understanding):
            continue

        # Reject unsupported causal claims in observational findings
        claim_text = f"{f.title} {f.explanation} {f.what_happened}"
        if f.category in ("relationship", "segment_difference", "pattern", "trend") and _CAUSAL_CLAIM_RE.search(claim_text):
            continue

        # Verify numerical grounding across title, explanation, and structured what_happened
        if (
            _has_ungrounded_numbers(f.explanation, global_idx)
            or _has_ungrounded_numbers(f.title, global_idx)
            or _has_ungrounded_numbers(f.what_happened, global_idx)
        ):
            continue

        conf = f.confidence if f.confidence in ("high", "medium", "low", "unknown") else "low"
        verified.append(
            f.model_copy(
                update={
                    "evidence_references": clean_refs,
                    "relevant_columns": clean_cols,
                    "confidence": conf,
                }
            )
        )
    return verified


def verify_narrative(
    narrative: AnalyticalNarrative,
    registry: EvidenceRegistry,
    understanding: DatasetUnderstandingResult,
) -> tuple[AnalyticalNarrative, bool]:
    """Checks that narrative statements pass metric-typed numerical grounding without fabricated numbers."""
    idx = _build_ground_truth_index(registry, understanding)
    all_texts = [
        narrative.dataset_overview,
        *narrative.important_observations,
        *narrative.key_patterns,
        *narrative.potential_limitations,
        *narrative.opportunities,
        *narrative.recommended_next_investigations,
    ]
    clean_observations = [t for t in narrative.important_observations if not _has_ungrounded_numbers(t, idx)]
    clean_patterns = [t for t in narrative.key_patterns if not _has_ungrounded_numbers(t, idx)]
    had_ungrounded = any(_has_ungrounded_numbers(t, idx) for t in all_texts)

    updated = narrative.model_copy(
        update={
            "important_observations": clean_observations,
            "key_patterns": clean_patterns,
            "grounding_verified": not had_ungrounded,
        }
    )
    return updated, (not had_ungrounded)
