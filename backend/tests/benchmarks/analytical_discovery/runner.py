"""
Phase 2.1 Part A — Benchmark Runner & Explicit Analytical Quality Gates.
"""

import time
from types import SimpleNamespace
from typing import Any, Dict, List, Optional

from app.analytics.intelligence.cache import invalidate_intelligence_cache
from app.analytics.intelligence.orchestrator import generate_universal_intelligence
from tests.benchmarks.analytical_discovery.datasets import BENCHMARK_SCENARIOS_P21, BenchmarkScenarioSpec
from tests.benchmarks.analytical_discovery.metrics import evaluate_scenario_metrics


def run_analytical_discovery_benchmark(
    seed: int = 42,
    scenarios: Optional[List[BenchmarkScenarioSpec]] = None,
) -> Dict[str, Any]:
    specs = scenarios or BENCHMARK_SCENARIOS_P21
    rows: List[Dict[str, Any]] = []
    t_total = time.perf_counter()

    for spec in specs:
        df = spec.generator(seed)
        ds = SimpleNamespace(
            id=1000 + sum(ord(ch) for ch in spec.scenario_id + spec.name),
            workspace_id=1,
            name=f"bench_{spec.scenario_id}_{spec.name}",
            original_filename=f"{spec.name}.csv",
            stored_path="",
            file_type="csv",
            size_bytes=int(df.memory_usage(deep=True).sum()),
            row_count=len(df),
            column_count=len(df.columns),
        )
        invalidate_intelligence_cache(ds.id)
        t0 = time.perf_counter()
        pkg = generate_universal_intelligence(ds, df, file_path="", use_ai=False, force_regenerate=True)
        ms = round((time.perf_counter() - t0) * 1000.0, 2)

        ev = evaluate_scenario_metrics(
            spec=spec,
            findings=pkg.findings or [],
            detected_caveats={c.caveat_type for c in (pkg.caveats or [])},
        )
        ev["latency_ms"] = ms
        ev["kpi_count"] = len(pkg.overview.kpis)
        ev["chart_count"] = len(pkg.overview.charts)
        ev["investigations"] = len(pkg.investigations)
        rows.append(ev)

    tp_sum = sum(r["tp"] for r in rows)
    fp_sum = sum(r["fp"] for r in rows)
    fn_sum = sum(r["fn"] for r in rows)
    precision = round(tp_sum / (tp_sum + fp_sum), 4) if (tp_sum + fp_sum) > 0 else 1.0
    recall = round(tp_sum / (tp_sum + fn_sum), 4) if (tp_sum + fn_sum) > 0 else 1.0
    fdr = round(fp_sum / (tp_sum + fp_sum), 4) if (tp_sum + fp_sum) > 0 else 0.0

    ir_rows = [r for r in rows if r["mrr"] is not None]
    mean_mrr = round(sum(r["mrr"] for r in ir_rows) / max(len(ir_rows), 1), 4)
    mean_ndcg5 = round(sum(r["ndcg_at_5"] for r in ir_rows) / max(len(ir_rows), 1), 4)
    mean_p3 = round(sum(r["precision_at_3"] for r in ir_rows) / max(len(ir_rows), 1), 4)

    passed_cnt = sum(1 for r in rows if r["passed"])
    by_id = {r["scenario_id"]: r for r in rows}

    # Explicit Quality Gates (Part 3.4)
    quality_gates = {
        "null_dataset_no_strong_claims": by_id["M"]["passed"] if "M" in by_id else True,
        "strong_linear_discoverable": by_id["A"]["passed"] if "A" in by_id else True,
        "nonlinear_independent_of_pearson": by_id["B"]["passed"] if "B" in by_id else True,
        "weak_signal_never_promoted_strong": by_id["L"]["passed"] if "L" in by_id else True,
        "anomalies_not_overconfident_strong": (by_id["F"]["top_tier"] != "strong") if "F" in by_id else True,
        "temporal_sufficiency_respected": by_id["M"]["passed"] and (by_id.get("G", {}).get("passed", True)),
        "identifiers_excluded_from_findings": by_id["P"]["passed"] if "P" in by_id else True,
        "wide_50_col_signal_recovered": by_id["N"]["passed"] if "N" in by_id else True,
    }

    return {
        "seed": seed,
        "scenarios_total": len(rows),
        "scenarios_passed": passed_cnt,
        "scenarios_failed": len(rows) - passed_cnt,
        "precision": precision,
        "recall": recall,
        "false_discovery_rate": fdr,
        "mean_precision_at_3": mean_p3,
        "mean_ndcg_at_5": mean_ndcg5,
        "mean_mrr": mean_mrr,
        "all_quality_gates_passed": all(quality_gates.values()),
        "quality_gates": quality_gates,
        "total_latency_ms": round((time.perf_counter() - t_total) * 1000.0, 1),
        "results": rows,
    }
