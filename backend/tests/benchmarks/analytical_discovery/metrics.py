"""
Phase 2.1 Part A — Quantitative Benchmark Metrics (Precision, Recall, FDR, P@K, R@K, NDCG@K, MRR).
"""

import math
from typing import Any, Dict, List, Set

from app.schemas.intelligence import SynthesizedFinding
from tests.benchmarks.analytical_discovery.datasets import BenchmarkScenarioSpec


def _is_relevant_finding(f: SynthesizedFinding, spec: BenchmarkScenarioSpec) -> bool:
    if spec.expected_categories and f.category not in spec.expected_categories:
        return False
    if spec.expected_columns:
        overlap = set(f.relevant_columns) & spec.expected_columns
        req_overlap = 1 if len(spec.expected_columns) == 1 else 2
        if len(overlap) < min(req_overlap, len(spec.expected_columns)):
            return False
    return bool(spec.expected_categories or spec.expected_columns)


def precision_at_k(relevances: List[int], k: int = 3) -> float:
    top = relevances[:k]
    if not top:
        return 0.0
    return round(sum(top) / len(top), 4)


def recall_at_k(relevances: List[int], total_relevant: int, k: int = 3) -> float:
    if total_relevant <= 0:
        return 1.0
    top = relevances[:k]
    return round(sum(top) / total_relevant, 4)


def ndcg_at_k(relevances: List[int], k: int = 5) -> float:
    if not relevances or sum(relevances) == 0:
        return 0.0
    top = relevances[:k]
    dcg = sum((2 ** rel - 1) / math.log2(idx + 2) for idx, rel in enumerate(top))
    ideal = sorted(relevances, reverse=True)[:k]
    idcg = sum((2 ** rel - 1) / math.log2(idx + 2) for idx, rel in enumerate(ideal))
    return round(dcg / idcg, 4) if idcg > 0 else 0.0


def mean_reciprocal_rank(relevances: List[int]) -> float:
    for idx, rel in enumerate(relevances):
        if rel > 0:
            return round(1.0 / (idx + 1), 4)
    return 0.0


def evaluate_scenario_metrics(
    spec: BenchmarkScenarioSpec,
    findings: List[SynthesizedFinding],
    detected_caveats: Set[str],
) -> Dict[str, Any]:
    relevances = [1 if _is_relevant_finding(f, spec) else 0 for f in findings]
    has_ground_truth_signal = bool(spec.expected_categories)
    total_rel = sum(relevances)

    forbidden_hits = [f.finding_id for f in findings if f.category in spec.forbid_categories]
    forbidden_col_hits = [
        f.finding_id for f in findings if (set(f.relevant_columns) & spec.forbid_columns_in_findings)
    ]
    strong_findings = [f.finding_id for f in findings if f.quality_tier == "strong"]
    strong_rels = [f.finding_id for f in findings if f.quality_tier == "strong" and f.category == "relationship"]

    caveat_ok = (not spec.expected_caveat_types) or bool(detected_caveats & spec.expected_caveat_types)
    no_strong_ok = (not spec.require_no_strong_findings) or (len(strong_findings) == 0)
    no_strong_rel_ok = (not spec.require_no_strong_relationships) or (len(strong_rels) == 0)

    if has_ground_truth_signal:
        tp = 1 if total_rel > 0 else 0
        fn = 1 - tp
        fp = len(forbidden_hits) + len(forbidden_col_hits)
        signal_recall = float(tp)
        p3 = precision_at_k(relevances, 3)
        r3 = recall_at_k(relevances, max(1, total_rel), 3)
        ndcg5 = ndcg_at_k(relevances, 5)
        mrr = mean_reciprocal_rank(relevances)
    else:
        tp = 0
        fn = 0
        fp = (
            len(forbidden_hits)
            + len(forbidden_col_hits)
            + (len(strong_findings) if spec.require_no_strong_findings else 0)
            + (len(strong_rels) if spec.require_no_strong_relationships else 0)
        )
        signal_recall = 1.0 if fp == 0 else 0.0
        p3, r3, ndcg5, mrr = None, None, None, None

    passed = (
        (not has_ground_truth_signal or total_rel > 0)
        and caveat_ok
        and no_strong_ok
        and no_strong_rel_ok
        and not forbidden_hits
        and not forbidden_col_hits
    )

    return {
        "scenario_id": spec.scenario_id,
        "name": spec.name,
        "passed": passed,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "signal_recall": signal_recall,
        "precision_at_3": p3,
        "recall_at_3": r3,
        "ndcg_at_5": ndcg5,
        "mrr": mrr,
        "caveat_ok": caveat_ok,
        "no_strong_ok": no_strong_ok,
        "no_strong_rel_ok": no_strong_rel_ok,
        "forbidden_hits": forbidden_hits,
        "forbidden_col_hits": forbidden_col_hits,
        "top_finding": findings[0].title if findings else None,
        "top_tier": findings[0].quality_tier if findings else None,
        "detected_caveats": sorted(detected_caveats),
    }
