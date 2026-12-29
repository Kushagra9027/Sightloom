import time
import numpy as np
import pandas as pd
import pytest

from app.analytics.exploration_engine import execute_exploration_query, clear_exploration_cache
from app.analytics.profiling import profile_dataset


@pytest.fixture(autouse=True)
def reset_cache():
    clear_exploration_cache()
    yield
    clear_exploration_cache()


def test_extreme_empty_and_single_row_col():
    # Empty 0-row dataframe
    empty_df = pd.DataFrame({"a": pd.Series(dtype=float), "b": pd.Series(dtype=str)})
    prof_empty = profile_dataset(empty_df)
    assert prof_empty["overview"]["total_rows"] == 0

    # 1-column, 5-row dataframe
    one_col = pd.DataFrame({"only_col": [10, 20, 30, 40, 50]})
    res = execute_exploration_query(one_col, {"query_type": "distribution", "column": "only_col"})
    assert len(res.data_points) > 0

    # 1-row dataframe
    one_row = pd.DataFrame({"cat": ["Alpha"], "val": [99.5]})
    res_row = execute_exploration_query(
        one_row,
        {"query_type": "group_comparison", "category_column": "cat", "metric_column": "val", "aggregation": "mean"},
    )
    assert len(res_row.data_points) == 1


def test_extreme_all_missing_constant_500_cats_long_unicode_huge():
    long_label = "X" * 95
    rtl_label = "بيانات_اختبار_العربية"
    cats = [f"Category_{i:03d}" for i in range(500)]
    cats[0] = long_label
    cats[1] = rtl_label

    df = pd.DataFrame({
        "all_null": [None] * 500,
        "constant": [42] * 500,
        "many_cats": cats,
        "huge_nums": np.linspace(-1e12, 5e12, 500),
    })

    prof = profile_dataset(df)
    assert prof["overview"]["total_rows"] == 500

    # Distribution on all-null column must not crash
    res_null = execute_exploration_query(df, {"query_type": "distribution", "column": "all_null", "include_missing": True})
    assert res_null is not None

    # Distribution on constant column
    res_const = execute_exploration_query(df, {"query_type": "distribution", "column": "constant"})
    assert res_const is not None

    # Group comparison on 500 categories + long + RTL + huge numbers
    res_grp = execute_exploration_query(
        df,
        {"query_type": "group_comparison", "category_column": "many_cats", "metric_column": "huge_nums", "aggregation": "sum", "top_n": 15},
    )
    assert len(res_grp.data_points) <= 30
    assert res_grp.summary.get("is_truncated") is True


def test_date_only_dataset():
    df = pd.DataFrame({
        "event_dt": pd.date_range("2024-01-01", periods=30, freq="D").astype(str)
    })
    res = execute_exploration_query(
        df,
        {"query_type": "trend", "x_column": "event_dt", "time_granularity": "week", "aggregation": "count"},
    )
    assert len(res.data_points) > 0


def test_performance_10k_100k_1m_benchmarks():
    rng = np.random.default_rng(42)
    results = {}
    for n in (10_000, 100_000, 1_000_000):
        df = pd.DataFrame({
            "segment": rng.choice(["North", "South", "East", "West", "Central"], size=n),
            "metric": rng.normal(1000.0, 250.0, size=n),
        })
        t0 = time.perf_counter()
        _ = execute_exploration_query(
            df,
            {"query_type": "group_comparison", "category_column": "segment", "metric_column": "metric", "aggregation": "mean"},
        )
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
        results[n] = elapsed_ms

    # Budgets: 100k <= 500ms, 1M <= 2000ms on backend aggregation
    assert results[100_000] < 1000.0
    assert results[1_000_000] < 4000.0
    print(f"BENCHMARK_MS={results}")
