"""
Phase 2.1 Part A — Reproducible 16-Scenario Benchmark Datasets (A through P).
Every scenario is deterministically generated with fixed RNG seeds and explicit
ground-truth expectations (no external uncontrolled datasets required).
"""

from dataclasses import dataclass, field
from typing import Callable, Dict, List, Set
import numpy as np
import pandas as pd


@dataclass
class BenchmarkScenarioSpec:
    scenario_id: str
    name: str
    description: str
    generator: Callable[[int], pd.DataFrame]
    expected_categories: Set[str] = field(default_factory=set)
    expected_columns: Set[str] = field(default_factory=set)
    expected_caveat_types: Set[str] = field(default_factory=set)
    forbid_categories: Set[str] = field(default_factory=set)
    forbid_columns_in_findings: Set[str] = field(default_factory=set)
    require_no_strong_relationships: bool = False
    require_no_strong_findings: bool = False
    require_cautious_or_low_tier: bool = False
    max_expected_charts: int = 8


def _gen_a_linear(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 120
    x = rng.normal(50.0, 10.0, n)
    y = 2.4 * x + 12.0 + rng.normal(0.0, 2.5, n)
    return pd.DataFrame({
        "signal_x": x,
        "target_y": y,
        "noise_a": rng.normal(0, 1, n),
        "noise_b": rng.uniform(5, 15, n),
    })


def _gen_b_nonlinear(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 150
    x = np.linspace(-10.0, 10.0, n)
    rng.shuffle(x)
    y = (x ** 2) + rng.normal(0.0, 2.5, n)
    return pd.DataFrame({
        "noise_lead": rng.normal(50.0, 5.0, n),
        "curved_input": x,
        "curved_output": y,
    })


def _gen_c_periodic(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 60
    dates = pd.date_range("2022-01-01", periods=n, freq="ME").astype(str)
    vals = 100.0 + 20.0 * np.sin(2.0 * np.pi * np.arange(n) / 12.0) + rng.normal(0.0, 1.2, n)
    return pd.DataFrame({
        "obs_month": dates,
        "noise_m": rng.normal(15.0, 2.0, n),
        "seasonal_metric": vals,
    })


def _gen_d_group_diff(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    groups = (["Alpha"] * 45) + (["Beta"] * 45) + (["Gamma"] * 45)
    vals = np.concatenate([
        rng.normal(30.0, 3.5, 45),
        rng.normal(32.0, 3.5, 45),
        rng.normal(75.0, 4.0, 45),
    ])
    return pd.DataFrame({
        "noise_num": rng.normal(50, 10, 135),
        "outcome_val": vals,
        "cohort": groups,
    })


def _gen_e_confounded(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    xa = rng.uniform(1.0, 5.0, 45)
    ya = -2.0 * xa + 22.0 + rng.normal(0.0, 0.5, 45)
    xb = rng.uniform(15.0, 20.0, 45)
    yb = -2.0 * xb + 95.0 + rng.normal(0.0, 0.5, 45)
    return pd.DataFrame({
        "driver": np.concatenate([xa, xb]),
        "outcome": np.concatenate([ya, yb]),
        "stratum": (["S1"] * 45) + (["S2"] * 45),
    })


def _gen_f_multivariate_anomalies(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 110
    a = rng.normal(50.0, 4.0, n)
    b = 1.8 * a + rng.normal(0.0, 1.5, n)
    c = rng.normal(25.0, 2.0, n)
    # Orthogonal joint-plane outliers
    a[:5] = [62.0, 63.0, 37.0, 38.0, 61.5]
    b[:5] = [52.0, 50.0, 128.0, 126.0, 53.0]
    return pd.DataFrame({"dim_a": a, "dim_b": b, "dim_c": c})


def _gen_g_temporal_trend(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 48
    dates = pd.date_range("2024-01-01", periods=n, freq="W").astype(str)
    return pd.DataFrame({
        "recorded_at": dates,
        "noise_col": rng.normal(25.0, 3.0, n),
        "trending_metric": 100.0 + np.arange(n) * 2.5 + rng.normal(0.0, 2.0, n),
    })


def _gen_h_temporal_non_midpoint_change(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 50
    dates = pd.date_range("2023-01-01", periods=n, freq="W").astype(str)
    # Regime shift at index 35 (70% mark — non-midpoint!)
    shift = np.where(np.arange(n) >= 35, 55.0, 0.0)
    return pd.DataFrame({
        "week_date": dates,
        "noise_0": rng.normal(10.0, 1.0, n),
        "regime_metric": 70.0 + shift + rng.normal(0.0, 2.0, n),
    })


def _gen_i_variance_change(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 60
    dates = pd.date_range("2023-01-01", periods=n, freq="W").astype(str)
    # Constant mean (100), abrupt heteroscedastic variance expansion after 70% mark (sigma 1.2 -> 14.0)
    early = rng.normal(100.0, 1.2, 42)
    late = rng.normal(100.0, 14.0, 18)
    return pd.DataFrame({
        "period_at": dates,
        "volatility_metric": np.concatenate([early, late]),
    })


def _gen_j_missingness_bias(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    vals_a = np.concatenate([np.full(25, np.nan), rng.normal(40.0, 2.0, 25)])
    vals_b = rng.normal(40.0, 2.0, 50)
    return pd.DataFrame({
        "cohort_grp": (["MissingHeavy"] * 50) + (["CompleteGrp"] * 50),
        "lab_measure": np.concatenate([vals_a, vals_b]),
        "aux_val": rng.normal(10.0, 1.0, 100),
    })


def _gen_k_dominant_category(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    cats = (["CoreCategory"] * 85) + (["MinorA"] * 10) + (["MinorB"] * 5)
    return pd.DataFrame({
        "category_mode": cats,
        "value_num": rng.normal(50.0, 5.0, 100),
    })


def _gen_l_weak_signal(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 80
    x = rng.normal(0.0, 1.0, n)
    # Intentional weak correlation r ~ 0.24 amidst heavy noise
    y = 0.25 * x + rng.normal(0.0, 1.0, n)
    return pd.DataFrame({
        "noisy_x": x,
        "noisy_y": y,
        "noise_extra": rng.uniform(0.0, 10.0, n),
    })


def _gen_m_null_dataset(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 90
    return pd.DataFrame({
        "rand_1": rng.normal(0.0, 1.0, n),
        "rand_2": rng.normal(10.0, 3.0, n),
        "rand_3": rng.uniform(0.0, 100.0, n),
        "rand_cat": rng.choice(["C1", "C2", "C3", "C4"], size=n),
    })


def _gen_n_wide_dataset(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 100
    data: Dict[str, object] = {}
    for i in range(42):
        data[f"noise_col_{i:02d}"] = rng.normal(i, 1.0, n)
    for j in range(10):
        data[f"cat_col_{j:02d}"] = rng.choice(["A", "B", "C"], size=n)
    # Plant strong signal cleanly at columns 43-44 inside a 55+ column wide table
    sig_x = np.linspace(10.0, 100.0, n)
    sig_y = 3.2 * sig_x + rng.normal(0.0, 2.0, n)
    data["late_signal_x"] = sig_x
    data["late_signal_y"] = sig_y
    data["late_date"] = pd.date_range("2024-01-01", periods=n, freq="D").astype(str)
    data["late_cat"] = (["HighSeg"] * 50) + (["LowSeg"] * 50)
    return pd.DataFrame(data)


def _gen_o_small_dataset(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 10
    return pd.DataFrame({
        "small_a": np.linspace(1.0, 10.0, n),
        "small_b": np.linspace(2.0, 20.0, n) + rng.normal(0.0, 0.5, n),
        "small_cat": ["G1"] * 5 + ["G2"] * 5,
    })


def _gen_p_identifier_leakage(seed: int) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n = 80
    return pd.DataFrame({
        "record_id": np.arange(1, n + 1),
        "user_uuid": [f"usr_{i:04d}" for i in range(n)],
        "metric_alpha": rng.normal(50.0, 8.0, n),
        "metric_beta": rng.normal(20.0, 4.0, n),
    })


BENCHMARK_SCENARIOS_P21: List[BenchmarkScenarioSpec] = [
    BenchmarkScenarioSpec("A", "linear_signal", "Strong linear correlation amid noise", _gen_a_linear, {"relationship"}, {"signal_x", "target_y"}),
    BenchmarkScenarioSpec("B", "nonlinear_signal", "U-shaped quadratic pattern missed by Pearson", _gen_b_nonlinear, {"relationship", "pattern"}, {"curved_input", "curved_output"}),
    BenchmarkScenarioSpec("C", "periodic_signal", "60-month periodic seasonal pattern", _gen_c_periodic, {"trend"}, {"obs_month", "seasonal_metric"}),
    BenchmarkScenarioSpec("D", "group_difference", "Strong cohort divergence", _gen_d_group_diff, {"segment_difference"}, {"cohort", "outcome_val"}),
    BenchmarkScenarioSpec("E", "confounded_relationship", "Simpson's Paradox sign reversal", _gen_e_confounded, {"caveat"}, {"driver", "outcome", "stratum"}, expected_caveat_types={"simpsons_paradox"}),
    BenchmarkScenarioSpec("F", "multivariate_anomalies", "Off-plane multivariate outliers", _gen_f_multivariate_anomalies, {"anomaly"}, {"dim_a", "dim_b"}),
    BenchmarkScenarioSpec("G", "temporal_trend", "Directional trend behind noisy lead column", _gen_g_temporal_trend, {"trend", "structural_change"}, {"recorded_at", "trending_metric"}),
    BenchmarkScenarioSpec("H", "temporal_structural_change", "Non-midpoint regime break at 70% index", _gen_h_temporal_non_midpoint_change, {"structural_change", "trend"}, {"week_date", "regime_metric"}),
    BenchmarkScenarioSpec("I", "variance_change", "Heteroscedastic volatility regime shift", _gen_i_variance_change, {"structural_change"}, {"period_at", "volatility_metric"}),
    BenchmarkScenarioSpec("J", "missingness_bias", "Group-concentrated missing values", _gen_j_missingness_bias, {"caveat"}, {"cohort_grp", "lab_measure"}, expected_caveat_types={"missing_data_bias"}),
    BenchmarkScenarioSpec("K", "dominant_category", "85% dominant category concentration", _gen_k_dominant_category, {"pattern"}, {"category_mode"}),
    BenchmarkScenarioSpec("L", "weak_signal", "High-noise weak signal must stay non-strong", _gen_l_weak_signal, require_no_strong_relationships=True),
    BenchmarkScenarioSpec("M", "null_dataset", "Random noise must emit no strong or temporal discoveries", _gen_m_null_dataset, forbid_categories={"trend"}, require_no_strong_findings=True),
    BenchmarkScenarioSpec("N", "wide_dataset", "56-column wide dataset with signals at columns 43-46", _gen_n_wide_dataset, {"relationship", "trend", "structural_change"}, {"late_signal_x", "late_signal_y", "late_date"}),
    BenchmarkScenarioSpec("O", "small_dataset", "Tiny n=10 dataset emits small_sample_size caveat & cautious tier", _gen_o_small_dataset, expected_caveat_types={"small_sample_size"}, require_no_strong_findings=True),
    BenchmarkScenarioSpec("P", "identifier_and_leakage", "Identifiers and UUID strings never produce relationship discoveries", _gen_p_identifier_leakage, forbid_columns_in_findings={"record_id", "user_uuid"}),
]
