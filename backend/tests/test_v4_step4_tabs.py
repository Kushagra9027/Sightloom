import numpy as np
import pandas as pd
import pytest

from app.analytics.exploration_engine import execute_exploration_query, clear_exploration_cache


@pytest.fixture(autouse=True)
def reset_cache():
    clear_exploration_cache()
    yield
    clear_exploration_cache()


def _categorical_heavy_df():
    return pd.DataFrame({
        "segment": ["Alpha", "Beta", "Alpha", "Gamma", "Beta", "Alpha", "Gamma", "Alpha"],
        "region": ["North", "South", "North", "East", "South", "North", "East", "West"],
        "score": [10.0, 22.0, 12.0, 30.0, 24.0, 11.0, 28.0, 13.0],
    })


def _time_series_df():
    # Intentionally skip February (2024-02) to test gap detection
    return pd.DataFrame({
        "event_date": [
            "2024-01-05", "2024-01-20",
            "2024-03-10", "2024-03-22",
            "2024-04-04", "2024-04-18",
        ],
        "channel": ["Web", "Mobile", "Web", "Mobile", "Web", "Mobile"],
        "metric": [100.0, 120.0, 150.0, 170.0, 190.0, 210.0],
    })


def _wide_numeric_df():
    rng = np.random.default_rng(7)
    data = {f"f_{i}": rng.normal(loc=i * 10, scale=2.0, size=60) for i in range(12)}
    data["f_correlated"] = data["f_0"] * 2.5 + 1.0
    # Add 2 duplicate rows and 1 extreme outlier
    df = pd.DataFrame(data)
    df.loc[0, "f_0"] = 9999.0
    df = pd.concat([df, df.iloc[[0, 1]]], ignore_index=True)
    return df


def test_categorical_heavy_association_and_segment_compare():
    df = _categorical_heavy_df()

    assoc = execute_exploration_query(df, {"query_type": "association", "corr_method": "pearson"})
    assert assoc.query_type == "association"
    assert len(assoc.summary["columns"]) == 3
    assert len(assoc.summary["top_relationships"]) >= 1

    cmp_res = execute_exploration_query(
        df,
        {
            "query_type": "segment_compare",
            "metric_column": "score",
            "segment_a": {"segment": ["Alpha"]},
            "segment_b": {"segment": ["Gamma"]},
        },
    )
    assert cmp_res.summary["segment_a"]["n"] == 4
    assert cmp_res.summary["segment_b"]["n"] == 2
    assert cmp_res.summary["abs_diff"] is not None
    assert cmp_res.summary["pct_diff"] is not None


def test_time_series_gaps_moving_average_and_split():
    df = _time_series_df()
    res = execute_exploration_query(
        df,
        {
            "query_type": "trend",
            "x_column": "event_date",
            "metric_column": "metric",
            "time_granularity": "month",
            "aggregation": "mean",
            "moving_average": 2,
            "compare_mode": "prev_period",
            "split_by": "channel",
        },
    )
    assert res.summary["gap_count"] == 1
    assert any(pt.get("is_gap") for pt in res.data_points)
    assert "Web" in res.summary["series_keys"]
    assert any(pt.get("ma") is not None for pt in res.data_points)


def test_wide_numeric_scatter_r2_and_cleaning_steps():
    df = _wide_numeric_df()

    # Without deduplicate -> 62 rows
    raw_scatter = execute_exploration_query(
        df,
        {
            "query_type": "scatter",
            "x_column": "f_0",
            "y_column": "f_correlated",
        },
    )
    assert raw_scatter.summary["sample_size"] == 62
    assert raw_scatter.summary["r_squared"] is not None

    # With deduplicate + clip_outliers cleaning steps -> 60 rows
    cleaned_scatter = execute_exploration_query(
        df,
        {
            "query_type": "scatter",
            "x_column": "f_0",
            "y_column": "f_correlated",
            "cleaning_steps": [
                {"id": "1", "type": "deduplicate", "enabled": True},
                {"id": "2", "type": "clip_outliers", "column": "f_0", "enabled": True},
            ],
        },
    )
    assert cleaned_scatter.summary["sample_size"] == 60
    assert cleaned_scatter.summary["x_max"] < 9999.0
