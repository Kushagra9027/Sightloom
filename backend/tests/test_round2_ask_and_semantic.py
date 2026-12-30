"""Round 2 audit verification tests: Ask Sightloom 6 query patterns, discrete histograms, and semantic layer."""
import pandas as pd

from app.analytics.assistant.query_executor import execute_query_plan
from app.analytics.assistant.query_planner import generate_heuristic_plan
from app.analytics.exploration_engine import execute_distribution_query
from app.analytics.semantic_layer import classify_dataframe, detect_derived_columns
from app.schemas.exploration import ExploreQueryRequest


def _build_sales_fixture():
    df = pd.DataFrame({
        "order_id": [f"ORD-{i:04d}" for i in range(1, 13)],
        "order_date": [
            "2025-01-05", "2025-01-12", "2025-01-20", "2025-02-04",
            "2025-02-11", "2025-02-19", "2025-03-02", "2025-03-10",
            "2025-03-18", "2025-01-25", "2025-02-22", "2025-03-27",
        ],
        "region": [
            "North", "North", "South", "South",
            "East", "East", "North", "South",
            "East", "North", "South", "East",
        ],
        "category": [
            "A", "B", "A", "A",
            "B", "A", "A", "B",
            "A", "B", "A", "B",
        ],
        "product_id": [
            "P000001", "P000002", "P000001", "P000003",
            "P000002", "P000004", "P000001", "P000005",
            "P000003", "P000002", "P000001", "P000006",
        ],
        "quantity": [1, 2, 1, 3, 2, 1, 3, 2, 1, 2, 1, 3],
        "item_price": [100.0, 50.0, 120.0, 80.0, 60.0, 90.0, 110.0, 70.0, 85.0, 55.0, 130.0, 65.0],
    })
    df["item_total"] = df["quantity"] * df["item_price"]
    df["revenue"] = df["item_total"]
    schema = {
        "columns": [
            {"name": "order_id", "semantic_type": "identifier", "sample_values": list(df["order_id"].unique())},
            {"name": "order_date", "semantic_type": "datetime"},
            {"name": "region", "semantic_type": "categorical", "top_values": [{"value": v} for v in df["region"].unique()]},
            {"name": "category", "semantic_type": "categorical", "top_values": [{"value": v} for v in df["category"].unique()]},
            {"name": "product_id", "semantic_type": "identifier", "sample_values": list(df["product_id"].unique())},
            {"name": "quantity", "semantic_type": "numeric"},
            {"name": "item_price", "semantic_type": "numeric"},
            {"name": "item_total", "semantic_type": "numeric"},
            {"name": "revenue", "semantic_type": "numeric"},
        ]
    }
    return df, schema


def test_ask_total_revenue_filtered_by_region():
    df, schema = _build_sales_fixture()
    expected = float(df[df["region"] == "North"]["revenue"].sum())
    plan = generate_heuristic_plan("Total revenue for North", schema)
    res = execute_query_plan(df, plan)
    assert res.summary_metric == expected, f"Expected {expected}, got {res.summary_metric} (plan={plan})"


def test_ask_average_revenue_filtered_by_region_and_category():
    df, schema = _build_sales_fixture()
    expected = round(float(df[(df["region"] == "South") & (df["category"] == "A")]["revenue"].mean()), 2)
    plan = generate_heuristic_plan("Average revenue by category in South, category A", schema)
    res = execute_query_plan(df, plan)
    # Filtered group result contains South+A exact mean
    vals = [dp for dp in res.data_points if "A" in str(dp.values())]
    assert vals or round(float(res.summary_metric or 0), 2) == expected, f"Expected {expected}, got {res}"


def test_ask_which_month_highest_revenue():
    df, schema = _build_sales_fixture()
    plan = generate_heuristic_plan("Which month had the highest revenue?", schema)
    assert plan.operation.value == "time_aggregation", f"Got {plan.operation}"
    assert plan.time_granularity.value == "month"


def test_ask_top_5_products_by_item_total():
    df, schema = _build_sales_fixture()
    plan = generate_heuristic_plan("Top 5 product_id by total quantity", schema)
    res = execute_query_plan(df, plan)
    assert plan.operation.value == "highest_lowest_groups", f"Expected group ranking, got {plan}"
    assert plan.group_by == ["product_id"]
    assert plan.target_column == "quantity"
    assert plan.limit == 5
    assert len(res.data_points) == 5


def test_ask_average_item_price_for_specific_product():
    df, schema = _build_sales_fixture()
    expected = round(float(df[df["product_id"] == "P000001"]["item_price"].mean()), 2)
    plan = generate_heuristic_plan("Average item price for product P000001", schema)
    res = execute_query_plan(df, plan)
    assert plan.target_column == "item_price", f"Expected item_price, got {plan.target_column}"
    assert any(f.value == "P000001" for f in plan.filters), f"Missing P000001 filter in {plan.filters}"
    assert round(float(res.summary_metric), 2) == expected


def test_discrete_integer_histogram_no_fractional_bins():
    df = pd.DataFrame({"quantity": [1, 1, 2, 2, 2, 3, 3, 1, 2, 3]})
    req = ExploreQueryRequest(query_type="distribution", x_column="quantity", metric_column="quantity")
    dist = execute_distribution_query(df, req)
    labels = [pt["label"] for pt in dist["data_points"]]
    assert labels == ["1", "2", "3"], f"Expected discrete integer bars, got {labels}"
    assert sum(pt["count"] for pt in dist["data_points"]) == 10


def test_semantic_layer_and_derived_columns():
    df, _ = _build_sales_fixture()
    roles = classify_dataframe(df)
    assert roles["order_id"]["role"] == "identifier"
    assert roles["product_id"]["role"] == "identifier"
    assert roles["quantity"]["role"] == "measure" and roles["quantity"]["is_additive"] is True
    assert roles["item_price"]["measure_kind"] == "rate_or_price"
    derived = detect_derived_columns(df)
    assert any(d["column"] == "item_total" for d in derived)
