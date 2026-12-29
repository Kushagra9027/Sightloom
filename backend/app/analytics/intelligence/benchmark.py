"""
Phase 2.1 (Part A): Deterministic Analytical Quality Benchmark Suite.
Evaluates Sightloom's Universal Intelligence & Discovery Engine against
controlled synthetic datasets with known ground-truth patterns, caveats, and negative controls.
"""

from dataclasses import dataclass, field
import time
from types import SimpleNamespace
from typing import Any, Callable, Dict, List, Optional, Set, Tuple

import numpy as np
import pandas as pd

from app.analytics.intelligence.cache import invalidate_intelligence_cache
from app.analytics.intelligence.orchestrator import generate_universal_intelligence
from app.schemas.intelligence import UniversalIntelligencePackage


@dataclass
class BenchmarkScenario:
    name: str
    description: str
    generator: Callable[[int], pd.DataFrame]
    expected_categories: Set[str]
    expected_columns: Set[str] = field(default_factory=set)
    expected_caveat_types: Set[str] = field(default_factory=set)
    min_quality_tiers: Set[str] = field(default_factory=lambda: {"strong", "moderate", "exploratory"})
    forbid_categories: Set[str] = field(default_factory=set)
    expect_no_strong_findings: bool = False


def _gen_strong_linear(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 120
    x = rng.normal(50.0, 12.0, n)
    y = 2.6 * x + 15.0 + rng.normal(0.0, 3.0, n)
    return pd.DataFrame({
        "signal_x": x,
        "target_y": y,
        "noise_u": rng.normal(0.0, 1.0, n),
        "noise_v": rng.uniform(10.0, 20.0, n),
    })


def _gen_nonlinear_relationship(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 150
    # Centered symmetric parabola -> Pearson r ~ 0, Spearman rho ~ 0; only nonlinear/MI catches it
    x = np.linspace(-10.0, 10.0, n)
    rng.shuffle(x)
    y = (x ** 2) + rng.normal(0.0, 3.0, n)
    return pd.DataFrame({
        "noise_lead": rng.normal(100.0, 10.0, n),
        "latent_driver": x,
        "curved_outcome": y,
        "noise_tail": rng.uniform(0.0, 50.0, n),
    })


def _gen_hidden_group_difference(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    groups = (["Cohort_A"] * 45) + (["Cohort_B"] * 45) + (["Cohort_C"] * 45)
    vals = np.concatenate([
        rng.normal(40.0, 4.0, 45),
        rng.normal(42.0, 4.0, 45),
        rng.normal(78.0, 4.5, 45),
    ])
    return pd.DataFrame({
        "noise_metric": rng.normal(50.0, 10.0, 135),
        "measurement": vals,
        "cohort": groups,
    })


def _gen_confounded_relationship(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    xa = rng.uniform(1.0, 6.0, 45)
    ya = -2.2 * xa + 24.0 + rng.normal(0.0, 0.7, 45)
    xb = rng.uniform(16.0, 22.0, 45)
    yb = -2.2 * xb + 98.0 + rng.normal(0.0, 0.7, 45)
    return pd.DataFrame({
        "exposure": np.concatenate([xa, xb]),
        "response": np.concatenate([ya, yb]),
        "stratum": (["LowTier"] * 45) + (["HighTier"] * 45),
    })


def _gen_multivariate_anomaly(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 110
    a = rng.normal(50.0, 4.0, n)
    b = 1.8 * a + rng.normal(0.0, 2.0, n)
    c = rng.normal(25.0, 3.0, n)
    # Controlled joint structural anomalies inside realistic marginal bounds or extreme joint plane breaks
    a[:5] = [63.0, 64.0, 36.0, 37.0, 62.5]
    b[:5] = [52.0, 50.0, 128.0, 126.0, 54.0]
    return pd.DataFrame({
        "feature_a": a,
        "feature_b": b,
        "feature_c": c,
        "noise_d": rng.uniform(0.0, 10.0, n),
    })


def _gen_temporal_trend(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 48
    dates = pd.date_range("2024-01-01", periods=n, freq="W").astype(str)
    noise_first = rng.normal(50.0, 6.0, n)
    trend_second = 100.0 + np.arange(n) * 2.4 + rng.normal(0.0, 3.5, n)
    return pd.DataFrame({
        "observed_date": dates,
        "noise_channel": noise_first,
        "core_series": trend_second,
    })


def _gen_temporal_seasonality(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 60
    dates = pd.date_range("2022-01-01", periods=n, freq="ME").astype(str)
    t = np.arange(n)
    seasonal = 18.0 * np.sin(2.0 * np.pi * t / 12.0) + rng.normal(0.0, 1.5, n) + 100.0
    return pd.DataFrame({
        "period_date": dates,
        "noise_first": rng.normal(20.0, 3.0, n),
        "cyclic_signal": seasonal,
    })


def _gen_temporal_structural_change(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 60
    dates = pd.date_range("2024-01-01", periods=n, freq="W").astype(str)
    shift = np.where(np.arange(n) >= 30, 45.0, 0.0)
    vals = 80.0 + shift + rng.normal(0.0, 3.0, n)
    return pd.DataFrame({
        "event_date": dates,
        "noise_first": rng.normal(10.0, 1.2, n),
        "level_series": vals,
    })


def _gen_pure_noise_non_temporal(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 80
    return pd.DataFrame({
        "alpha": rng.normal(0.0, 1.0, n),
        "beta": rng.normal(10.0, 2.0, n),
        "gamma": rng.uniform(0.0, 100.0, n),
        "bucket": rng.choice(["G1", "G2", "G3", "G4"], size=n),
    })


DEFAULT_BENCHMARK_SCENARIOS: List[BenchmarkScenario] = [
    BenchmarkScenario(
        name="1_strong_linear_relationship",
        description="Strong linear relationship amid orthogonal noise columns.",
        generator=_gen_strong_linear,
        expected_categories={"relationship"},
        expected_columns={"signal_x", "target_y"},
        min_quality_tiers={"strong", "moderate"},
    ),
    BenchmarkScenario(
        name="2_nonlinear_relationship",
        description="U-shaped quadratic dependency missed by Pearson r and Spearman rho.",
        generator=_gen_nonlinear_relationship,
        expected_categories={"relationship", "pattern"},
        expected_columns={"latent_driver", "curved_outcome"},
    ),
    BenchmarkScenario(
        name="3_hidden_group_difference",
        description="Pronounced outcome divergence across categorical cohorts.",
        generator=_gen_hidden_group_difference,
        expected_categories={"segment_difference"},
        expected_columns={"cohort", "measurement"},
        min_quality_tiers={"strong", "moderate"},
    ),
    BenchmarkScenario(
        name="4_confounded_relationship",
        description="Simpson's Paradox sign reversal inside subgroups.",
        generator=_gen_confounded_relationship,
        expected_categories={"caveat"},
        expected_columns={"exposure", "response", "stratum"},
        expected_caveat_types={"simpsons_paradox"},
    ),
    BenchmarkScenario(
        name="5_multivariate_anomaly",
        description="Off-plane multivariate anomalies breaking bivariate covariance.",
        generator=_gen_multivariate_anomaly,
        expected_categories={"anomaly"},
        expected_columns={"feature_a", "feature_b"},
    ),
    BenchmarkScenario(
        name="6_temporal_trend",
        description="Directional trend on a secondary numeric series over time.",
        generator=_gen_temporal_trend,
        expected_categories={"trend", "structural_change"},
        expected_columns={"observed_date", "core_series"},
    ),
    BenchmarkScenario(
        name="7_temporal_seasonality",
        description="60-month periodic seasonal series spanning > 900 days.",
        generator=_gen_temporal_seasonality,
        expected_categories={"trend"},
        expected_columns={"period_date", "cyclic_signal"},
    ),
    BenchmarkScenario(
        name="8_temporal_structural_change",
        description="Chronological regime jump in a secondary numeric metric.",
        generator=_gen_temporal_structural_change,
        expected_categories={"structural_change", "trend"},
        expected_columns={"event_date", "level_series"},
    ),
    BenchmarkScenario(
        name="9_pure_noise_negative_control",
        description="Random noise without dates: must avoid false strong or trend claims.",
        generator=_gen_pure_noise_non_temporal,
        expected_categories=set(),
        forbid_categories={"trend"},
        expect_no_strong_findings=True,
    ),
]


def evaluate_scenario(
    scenario: BenchmarkScenario,
    seed: int = 42,
    tmp_dir: Optional[str] = None,
) -> Dict[str, Any]:
    df = scenario.generator(seed)
    fake_path = f"{tmp_dir or 'benchmark'}/{scenario.name}_{seed}.csv"
    ds = SimpleNamespace(
        id=abs(hash((scenario.name, seed))) % 100000 + 1,
        workspace_id=1,
        name=scenario.name,
        original_filename=f"{scenario.name}.csv",
        stored_path=fake_path,
        file_type="csv",
        size_bytes=int(df.memory_usage(deep=True).sum()),
        row_count=len(df),
        column_count=len(df.columns),
    )
    invalidate_intelligence_cache(ds.id)
    t0 = time.perf_counter()
    pkg: UniversalIntelligencePackage = generate_universal_intelligence(
        dataset=ds,
        df=df,
        file_path="",
        use_ai=False,
        force_regenerate=True,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)

    findings = pkg.findings or []
    caveat_types = {c.caveat_type for c in (pkg.caveats or [])}
    forbidden_hits = [f.finding_id for f in findings if f.category in scenario.forbid_categories]
    strong_hits = [f.finding_id for f in findings if f.quality_tier == "strong"]

    matched_finding = None
    if scenario.expected_categories:
        for f in findings:
            cat_ok = f.category in scenario.expected_categories
            cols_ok = True
            if scenario.expected_columns:
                overlap = set(f.relevant_columns) & scenario.expected_columns
                cols_ok = len(overlap) >= min(2, len(scenario.expected_columns))
            if cat_ok and cols_ok:
                matched_finding = f
                break

    if scenario.expect_no_strong_findings:
        passed = (not forbidden_hits) and (not strong_hits)
        score = 1.0 if passed else 0.0
    else:
        cat_found = matched_finding is not None
        cav_found = (not scenario.expected_caveat_types) or bool(caveat_types & scenario.expected_caveat_types)
        tier_ok = (not matched_finding) or (not scenario.min_quality_tiers) or (matched_finding.quality_tier in scenario.min_quality_tiers)
        passed = cat_found and cav_found and tier_ok and (not forbidden_hits)
        score = (0.55 if cat_found else 0.0) + (0.25 if cav_found else 0.0) + (0.20 if (cat_found and tier_ok) else 0.0)
        if forbidden_hits:
            score = max(0.0, score - 0.5)

    return {
        "scenario": scenario.name,
        "description": scenario.description,
        "passed": bool(passed),
        "score": round(score, 2),
        "latency_ms": elapsed_ms,
        "matched_finding_id": matched_finding.finding_id if matched_finding else None,
        "matched_title": matched_finding.title if matched_finding else None,
        "matched_quality_tier": matched_finding.quality_tier if matched_finding else None,
        "matched_importance": matched_finding.importance_score if matched_finding else None,
        "caveats_detected": sorted(caveat_types),
        "forbidden_hits": forbidden_hits,
        "strong_false_positives": strong_hits if scenario.expect_no_strong_findings else [],
        "total_findings": len(findings),
        "dashboard_kpis": len(pkg.overview.kpis) if pkg.overview else 0,
        "dashboard_charts": len(pkg.overview.charts) if pkg.overview else 0,
    }


def run_quality_benchmark(
    seed: int = 42,
    scenarios: Optional[List[BenchmarkScenario]] = None,
) -> Dict[str, Any]:
    items = scenarios or DEFAULT_BENCHMARK_SCENARIOS
    results = [evaluate_scenario(sc, seed=seed) for sc in items]
    passed_cnt = sum(1 for r in results if r["passed"])
    avg_score = round((sum(r["score"] for r in results) / max(len(results), 1)) * 100.0, 1)
    total_ms = round(sum(r["latency_ms"] for r in results), 1)
    return {
        "seed": seed,
        "scenarios_total": len(results),
        "scenarios_passed": passed_cnt,
        "scenarios_failed": len(results) - passed_cnt,
        "overall_quality_score": avg_score,
        "total_latency_ms": total_ms,
        "results": results,
    }
