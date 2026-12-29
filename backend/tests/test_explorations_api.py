import io
import json
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.analytics.exploration_engine import execute_exploration_query
from app.api.auth import get_current_user
from app.core.database import Base, get_db
from app.main import app
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace

# -----------------------------------------------------------------------------
# Unit Tests for Exploration Engine
# -----------------------------------------------------------------------------

def test_exploration_scatter_query():
    df = pd.DataFrame({
        "sales": [10.0, 20.0, 30.0, 40.0, 50.0],
        "profit": [2.0, 4.0, 6.0, 8.0, 10.0],
        "category": ["A", "A", "B", "B", "A"]
    })

    res = execute_exploration_query(
        df,
        operation="scatter",
        x_column="sales",
        y_column="profit",
        group_by="category"
    )

    assert "points" in res
    assert len(res["points"]) == 5
    assert res["metadata"]["pearson_r"] == 1.0
    assert res["metadata"]["slope"] == 0.2
    assert res["metadata"]["sample_size"] == 5
    assert res["points"][0]["group"] == "A"


def test_exploration_scatter_downsampling():
    # 2000 rows - should be downsampled to <= 1000
    n = 2000
    df = pd.DataFrame({
        "x": np.linspace(1, 100, n),
        "y": np.linspace(10, 1000, n)
    })

    res = execute_exploration_query(
        df,
        operation="scatter",
        x_column="x",
        y_column="y"
    )

    assert len(res["points"]) <= 1000
    assert res["metadata"]["sample_size"] == n


def test_exploration_trend_query():
    dates = pd.date_range("2024-01-01", periods=10, freq="D").astype(str)
    df = pd.DataFrame({
        "timestamp": dates,
        "revenue": [100, 120, 140, 160, 180, 200, 220, 240, 260, 280]
    })

    res = execute_exploration_query(
        df,
        operation="trend",
        date_column="timestamp",
        metric_column="revenue",
        granularity="day",
        aggregation="mean"
    )

    assert "points" in res
    assert len(res["points"]) == 10
    assert res["metadata"]["direction"] == "upward"
    assert res["metadata"]["slope"] > 0


def test_exploration_group_comparison_query():
    df = pd.DataFrame({
        "region": ["North", "North", "South", "South", "East"],
        "metric": [10.0, 20.0, 5.0, 15.0, 30.0]
    })

    res = execute_exploration_query(
        df,
        operation="group_comparison",
        group_column="region",
        metric_column="metric",
        aggregation="mean"
    )

    assert "groups" in res
    assert len(res["groups"]) == 3
    # East has mean 30, North has mean 15, South has mean 10
    categories = [g["category"] for g in res["groups"]]
    assert categories[0] == "East"
    assert res["groups"][0]["value"] == 30.0


def test_exploration_composition_and_share_pct():
    df = pd.DataFrame({
        "channel": ["Direct", "Direct", "Organic", "Paid"],
        "revenue": [100.0, 100.0, 150.0, 50.0]
    })

    res = execute_exploration_query(
        df,
        operation="composition",
        group_column="channel",
        metric_column="revenue",
        aggregation="sum"
    )

    assert "groups" in res
    assert len(res["groups"]) == 3
    # Total revenue = 400. Direct = 200 (50%), Organic = 150 (37.5%), Paid = 50 (12.5%)
    assert res["groups"][0]["group"] == "Direct"
    assert res["groups"][0]["share_pct"] == 50.0
    assert res["groups"][1]["group"] == "Organic"
    assert res["groups"][1]["share_pct"] == 37.5


def test_exploration_multi_dimensional_filtering():
    df = pd.DataFrame({
        "category": ["A", "A", "B", "B", "C"],
        "price": [10.0, 50.0, 100.0, 200.0, 500.0]
    })

    # Filter category in ['A', 'B'] AND price between 20 and 150
    res = execute_exploration_query(
        df,
        operation="group_comparison",
        group_column="category",
        metric_column="price",
        aggregation="mean",
        filters={
            "category": ["A", "B"],
            "price": {"min": 20, "max": 150}
        }
    )

    # Eligible rows: (A, 50) and (B, 100)
    groups = {g["group"]: g["value"] for g in res["groups"]}
    assert "A" in groups and groups["A"] == 50.0
    assert "B" in groups and groups["B"] == 100.0
    assert "C" not in groups


def test_exploration_cross_tab_query():
    df = pd.DataFrame({
        "dept": ["IT", "IT", "HR", "HR", "IT"],
        "status": ["Active", "Pending", "Active", "Active", "Active"]
    })

    res = execute_exploration_query(
        df,
        operation="cross_tab",
        row_column="dept",
        col_column="status"
    )

    assert "rows" in res
    assert "cols" in res
    assert "matrix" in res
    assert res["grand_total"] == 5


def test_exploration_invalid_column_validation():
    df = pd.DataFrame({"a": [1, 2, 3]})
    with pytest.raises(ValueError, match="Requested columns not found in dataset"):
        execute_exploration_query(
            df,
            operation="scatter",
            x_column="non_existent",
            y_column="a"
        )


# -----------------------------------------------------------------------------
# API Route & Tenant Isolation Integration Tests
# -----------------------------------------------------------------------------

from tests.test_api_security_and_auth import TestingSessionLocal, client


@pytest.fixture
def api_test_data(tmp_path):
    db = TestingSessionLocal()
    db.query(Dataset).delete()
    db.query(Workspace).delete()
    db.query(User).delete()
    db.commit()

    # User 1 (Alice)
    alice = User(id=101, name="Alice User", email="alice@datavyn.com", hashed_password="pw1", is_active=True)
    # User 2 (Bob)
    bob = User(id=102, name="Bob User", email="bob@datavyn.com", hashed_password="pw2", is_active=True)
    db.add(alice)
    db.add(bob)
    db.commit()

    # Workspaces
    ws1 = Workspace(id=201, name="Alice Workspace", owner_id=alice.id)
    ws2 = Workspace(id=202, name="Bob Workspace", owner_id=bob.id)
    db.add(ws1)
    db.add(ws2)
    db.commit()

    # Create CSV file for Alice
    df = pd.DataFrame({
        "feature_x": [1.0, 2.0, 3.0, 4.0, 5.0],
        "feature_y": [10.0, 20.0, 30.0, 40.0, 50.0],
        "category": ["C1", "C2", "C1", "C2", "C1"]
    })
    csv_path = tmp_path / "alice_data.csv"
    df.to_csv(csv_path, index=False)

    ds1 = Dataset(
        id=301,
        name="alice_dataset",
        original_filename="alice_data.csv",
        stored_path=str(csv_path),
        file_type="csv",
        size_bytes=1000,
        row_count=5,
        column_count=3,
        workspace_id=ws1.id,
        owner_id=alice.id
    )
    db.add(ds1)
    db.commit()
    ds_id = int(ds1.id)
    alice_id = int(alice.id)
    bob_id = int(bob.id)
    db.close()

    yield {"alice_id": alice_id, "bob_id": bob_id, "dataset_id": ds_id}


def test_api_explore_query_success(api_test_data):
    alice_id = api_test_data["alice_id"]
    ds_id = api_test_data["dataset_id"]

    app.dependency_overrides[get_current_user] = lambda: User(
        id=alice_id, name="Alice User", email="alice@datavyn.com", hashed_password="pw1", is_active=True
    )

    res = client.post(
        f"/datasets/{ds_id}/explore/query",
        json={
            "operation": "scatter",
            "x_column": "feature_x",
            "y_column": "feature_y",
            "group_by": "category"
        }
    )

    assert res.status_code == 200
    data = res.json()
    assert data["query_type"] == "scatter"
    assert len(data["data_points"]) == 5
    assert data["summary"]["pearson_r"] == 1.0


def test_api_explore_query_tenant_isolation(api_test_data):
    bob_id = api_test_data["bob_id"]
    ds_id = api_test_data["dataset_id"]

    app.dependency_overrides[get_current_user] = lambda: User(
        id=bob_id, name="Bob User", email="bob@datavyn.com", hashed_password="pw2", is_active=True
    )

    res = client.post(
        f"/datasets/{ds_id}/explore/query",
        json={
            "operation": "scatter",
            "x_column": "feature_x",
            "y_column": "feature_y"
        }
    )

    assert res.status_code in (403, 404)


def test_exploration_query_lru_cache():
    from app.analytics.exploration_engine import clear_exploration_cache
    clear_exploration_cache()

    df = pd.DataFrame({
        "sales": [10.0, 20.0, 30.0, 40.0, 50.0],
        "profit": [2.0, 4.0, 6.0, 8.0, 10.0]
    })

    # First call: computes and populates cache
    res1 = execute_exploration_query(
        df,
        operation="scatter",
        x_column="sales",
        y_column="profit"
    )
    assert len(res1["points"]) == 5

    # Second call with identical params: hits LRU cache with accurately measured sub-millisecond retrieval
    res2 = execute_exploration_query(
        df,
        operation="scatter",
        x_column="sales",
        y_column="profit"
    )
    assert len(res2["points"]) == 5
    assert res2.execution_time_ms >= 0.0
    assert res2.execution_time_ms < 5.0


def test_exploration_unequal_categorical_frequencies():
    """
    Verifies that for unequal frequencies:
    - sum(category_counts) strictly equals total eligible observations.
    - percentages accurately reflect exact mathematical proportions.
    - never fabricates counts or falls back to identical dummy values.
    """
    categories = ["Alpha"] * 50 + ["Beta"] * 30 + ["Gamma"] * 15 + ["Delta"] * 5
    df = pd.DataFrame({"segment": categories})

    res = execute_exploration_query(
        df,
        query_type="group_comparison",
        category_column="segment"
    )

    data_points = res["data_points"]
    summary = res["summary"]

    assert len(data_points) == 4
    total_eligible = summary["total_eligible_observations"]
    assert total_eligible == 100

    sum_counts = sum(p["count"] for p in data_points)
    assert sum_counts == total_eligible

    # Check descending order and exact percentages
    counts_map = {p["category"]: p["count"] for p in data_points}
    shares_map = {p["category"]: p["share_pct"] for p in data_points}

    assert counts_map["Alpha"] == 50
    assert counts_map["Beta"] == 30
    assert counts_map["Gamma"] == 15
    assert counts_map["Delta"] == 5

    assert shares_map["Alpha"] == 50.0
    assert shares_map["Beta"] == 30.0
    assert shares_map["Gamma"] == 15.0
    assert shares_map["Delta"] == 5.0
    assert sum(shares_map.values()) == 100.0


def test_exploration_equal_categorical_frequencies():
    """
    Verifies datasets with intentionally equal frequencies (like NZ Enterprise Survey Dataset 3)
    are accurately processed without calculation artifacts.
    """
    categories = ["A"] * 25 + ["B"] * 25 + ["C"] * 25 + ["D"] * 25
    df = pd.DataFrame({"code": categories})

    res = execute_exploration_query(
        df,
        query_type="composition",
        category_column="code"
    )

    data_points = res["data_points"]
    assert len(data_points) == 4
    for pt in data_points:
        assert pt["count"] == 25
        assert pt["share_pct"] == 25.0

    assert sum(p["count"] for p in data_points) == 100


def test_exploration_categorical_with_nulls():
    """
    Verifies missing/null category observations are excluded from grouping
    and total eligible observation count accurately reflects valid rows.
    """
    categories = ["North", "South", None, "North", np.nan, "East"]
    df = pd.DataFrame({"region": categories})

    res = execute_exploration_query(
        df,
        query_type="group_comparison",
        category_column="region"
    )

    data_points = res["data_points"]
    summary = res["summary"]

    assert len(data_points) == 3  # North, South, East
    assert summary["total_eligible_observations"] == 4  # 6 total - 2 nulls
    assert sum(p["count"] for p in data_points) == 4


def test_exploration_high_cardinality_truncation():
    """
    Verifies that when cardinality exceeds 25 categories:
    - Top 25 are returned with individual metrics.
    - Categories beyond 25 are grouped into 'Other'.
    - Sum of displayed + other strictly equals total eligible observations.
    - No NameError (e.g. val_map_rem bug) occurs.
    """
    categories = [f"Category_{i:02d}" for i in range(35) for _ in range(2)]
    df = pd.DataFrame({
        "category": categories,
        "amount": [10.0] * len(categories)
    })

    res = execute_exploration_query(
        df,
        query_type="composition",
        category_column="category",
        metric_column="amount",
        aggregation="sum"
    )

    data_points = res["data_points"]
    summary = res["summary"]

    # Top 25 + 1 Other = 26 points
    assert len(data_points) == 26
    other_entry = [p for p in data_points if p.get("is_aggregated_other") or p["category"].startswith("Other")][0]
    # 10 remaining categories * 2 rows = 20 rows, sum = 200.0
    assert other_entry["count"] == 20
    assert other_entry["value"] == 200.0

    total_counts = sum(p["count"] for p in data_points)
    assert total_counts == 70
    assert summary["total_eligible_observations"] == 70


def test_exploration_cache_invalidation_per_dataset():
    """
    Verifies that invalidate_dataset_exploration_cache clears cache for the specific dataset.
    """
    from app.analytics.exploration_engine import invalidate_dataset_exploration_cache, _EXPLORATION_CACHE

    df = pd.DataFrame({"x": [1, 2, 3], "y": [4, 5, 6]})
    res1 = execute_exploration_query(df, operation="scatter", x_column="x", y_column="y", dataset_id=999)
    assert res1 is not None

    # Check key exists for dataset 999 (prefix: ds_999_)
    keys_999 = [k for k in _EXPLORATION_CACHE if k.startswith("ds_999_")]
    assert len(keys_999) > 0

    # Invalidate dataset 999
    invalidate_dataset_exploration_cache(999)
    keys_after = [k for k in _EXPLORATION_CACHE if k.startswith("ds_999_")]
    assert len(keys_after) == 0


def test_exploration_numeric_distribution_query():
    df = pd.DataFrame({
        "revenue": [10.0, 15.0, 20.0, 25.0, 30.0, 35.0, 40.0, 45.0, 50.0, 500.0]
    })
    res = execute_exploration_query(df, query_type="distribution", column="revenue")
    assert res.query_type == "distribution"
    assert len(res.data_points) >= 5
    summary = res.summary
    assert summary["semantic_type"] == "numeric"
    assert summary["sample_size"] == 10
    assert summary["statistics"]["min"] == 10.0
    assert summary["statistics"]["max"] == 500.0
    assert "median" in summary["statistics"]
    assert "outliers_detected" in summary["statistics"]
    assert summary["box_plot"]["q1"] is not None


def test_exploration_categorical_distribution_query():
    df = pd.DataFrame({
        "department": ["IT", "HR", "Sales", "IT", "Sales", "Sales", "Marketing"]
    })
    res = execute_exploration_query(df, query_type="distribution", column="department")
    assert res.query_type == "distribution"
    assert len(res.data_points) == 4
    # Sales should be highest frequency (3/7)
    top = res.data_points[0]
    assert top["name"] == "Sales"
    assert top["count"] == 3
    assert top["share_pct"] == 42.86
    assert "cum_pct" in top
    assert res.summary["semantic_type"] == "categorical"
    assert res.summary["unique_count"] == 4


def test_exploration_temporal_distribution_query():
    df = pd.DataFrame({
        "order_date": pd.date_range("2024-01-01", periods=10, freq="D")
    })
    res = execute_exploration_query(df, query_type="distribution", column="order_date")
    assert res.query_type == "distribution"
    assert len(res.data_points) == 10
    summary = res.summary
    assert summary["semantic_type"] == "temporal"
    assert "temporal_summary" in summary
    assert "seasonality_day_of_week" in summary["temporal_summary"]


def test_exploration_boolean_distribution_query():
    df = pd.DataFrame({
        "is_active": [True, False, True, True, False]
    })
    res = execute_exploration_query(df, query_type="distribution", column="is_active")
    assert res.query_type == "distribution"
    assert len(res.data_points) == 2
    summary = res.summary
    assert summary["semantic_type"] in ("boolean", "categorical")
    assert summary["class_balance"] is not None
    assert summary["class_balance"]["True"] == 3
    assert summary["class_balance"]["False"] == 2
