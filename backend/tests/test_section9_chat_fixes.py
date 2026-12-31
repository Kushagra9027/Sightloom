"""Independent pandas ground-truth tests for Section 9 Ask Sightloom fixes."""
import pandas as pd

from app.analytics.assistant.assistant_utils import extract_compact_dataset_schema
from app.analytics.assistant.query_executor import execute_query_plan
from app.analytics.assistant.query_planner import generate_heuristic_plan
from app.schemas.chat import AnalyticalOperation


def _sales_df() -> pd.DataFrame:
    return pd.DataFrame({
        "order_date": [
            "2025-01-05", "2025-01-12", "2025-01-20",
            "2025-06-05", "2025-06-15",
            "2025-12-01", "2025-12-10",
        ],
        "product_id": [
            "P000001", "P000001", "P000002",
            "P000003", "P000002",
            "P000001", "P000004",
        ],
        "region": ["North", "North", "South", "South", "East", "North", "South"],
        "item_price": [50.0, 84.52, 120.0, 300.0, 200.0, 67.26, 250.0],
        "item_total": [25360.0, 30000.0, 20000.0, 35000.0, 25000.0, 20250.0, 30000.0],
    })


def _wine_df() -> pd.DataFrame:
    return pd.DataFrame({
        "fixed acidity": [7.4, 7.8, 11.2, 8.1, 7.5, 9.0],
        "alcohol": [9.4, 9.8, 10.5, 11.2, 10.9, 11.06],
        "quality": [5, 5, 6, 7, 7, 7],
    })


def test_month_with_highest_revenue_sorts_by_aggregate_not_last_month():
    df = _sales_df()
    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("Which month had the highest item_total?", schema)
    assert plan.operation == AnalyticalOperation.TIME_AGGREGATION
    assert plan.sort_order == "desc"
    assert plan.limit == 1

    res = execute_query_plan(df, plan)
    expected = df.assign(m=pd.to_datetime(df["order_date"]).dt.to_period("M")).groupby("m")["item_total"].sum().max()
    assert res.summary_metric == expected
    assert "January 2025" in res.formatted_insights[0]


def test_average_price_for_id_code_filter():
    df = _sales_df()
    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("Average item_price for product P000001", schema)
    assert plan.operation == AnalyticalOperation.MEAN
    assert any(str(f.value).upper() == "P000001" for f in plan.filters)

    res = execute_query_plan(df, plan)
    expected = round(float(df[df["product_id"] == "P000001"]["item_price"].mean()), 4)
    assert abs(res.summary_metric - expected) < 0.01


def test_numeric_equality_filter_quality_7():
    df = _wine_df()
    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("Average alcohol for quality 7", schema)
    assert plan.operation == AnalyticalOperation.MEAN
    assert any(f.column == "quality" and float(f.value) == 7.0 for f in plan.filters)

    res = execute_query_plan(df, plan)
    expected = round(float(df[df["quality"] == 7]["alcohol"].mean()), 4)
    assert abs(res.summary_metric - expected) < 0.01


def test_top_products_by_item_total_groups_by_product_id():
    df = _sales_df()
    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("Top 5 products by item_total", schema)
    assert plan.operation == AnalyticalOperation.HIGHEST_LOWEST_GROUPS
    assert plan.group_by == ["product_id"]

    res = execute_query_plan(df, plan)
    expected_top = df.groupby("product_id")["item_total"].sum().sort_values(ascending=False)
    assert res.data_points[0]["product_id"] == expected_top.index[0]
    assert abs(res.data_points[0]["value"] - float(expected_top.iloc[0])) < 0.01


def test_how_is_my_business_doing_returns_summary_not_clarification():
    df = _sales_df()
    schema = extract_compact_dataset_schema(df)
    plan = generate_heuristic_plan("How is my business doing?", schema)
    assert plan.operation != AnalyticalOperation.CLARIFICATION_NEEDED
    res = execute_query_plan(df, plan)
    assert not res.is_empty
