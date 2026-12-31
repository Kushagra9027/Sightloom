"""Phase 1 Ask Sightloom master accuracy test suite (60+ questions).

Independently verifies expected values with pandas across multiple datasets:
- backend/tests/fixtures/sightloom_test.csv (6,000 orders, 24 months)
- backend/tests/fixtures/sightloom_nodates.csv (no dates, no money)
Tests BOTH the deterministic fallback engine and the mocked AI explanation path.
"""
from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import pandas as pd
import pytest

from app.analytics.assistant.assistant_utils import extract_compact_dataset_schema
from app.analytics.assistant.query_executor import execute_query_plan
from app.analytics.assistant.query_planner import generate_heuristic_plan
from app.analytics.assistant.result_formatter import (
    build_evidence_payload,
    explain_execution_result,
    verify_chat_explanation_grounding,
)
from app.schemas.chat import AnalyticalOperation

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture(scope="module")
def orders_df() -> pd.DataFrame:
    return pd.read_csv(FIXTURES / "sightloom_test.csv")


@pytest.fixture(scope="module")
def orders_schema(orders_df: pd.DataFrame) -> dict:
    return extract_compact_dataset_schema(orders_df)


@pytest.fixture(scope="module")
def nodates_df() -> pd.DataFrame:
    return pd.read_csv(FIXTURES / "sightloom_nodates.csv")


@pytest.fixture(scope="module")
def nodates_schema(nodates_df: pd.DataFrame) -> dict:
    return extract_compact_dataset_schema(nodates_df)


def _run(question: str, df: pd.DataFrame, schema: dict, recent_messages=None):
    plan = generate_heuristic_plan(question, schema, recent_messages=recent_messages)
    result = execute_query_plan(df, plan) if plan.operation not in (
        AnalyticalOperation.CLARIFICATION_NEEDED,
        AnalyticalOperation.UNSUPPORTED,
    ) else None
    return plan, result


# ---------------------------------------------------------------------------
# Core Phase 1 table regressions
# ---------------------------------------------------------------------------
def test_category_returned_most_uses_return_rate(orders_df, orders_schema):
    plan, res = _run("Which category is returned most?", orders_df, orders_schema)
    assert plan.operation == AnalyticalOperation.HIGHEST_LOWEST_GROUPS
    assert plan.target_column == "returned"
    assert res is not None and not res.is_empty
    expected = (
        orders_df.assign(_r=orders_df["returned"].str.lower() == "yes")
        .groupby("category")["_r"].mean()
        .mul(100)
        .round(1)
        .sort_values(ascending=False)
    )
    assert res.data_points[0]["category"] == expected.index[0]
    assert res.data_points[0]["value"] == pytest.approx(float(expected.iloc[0]), abs=0.1)


def test_revenue_for_north_region_exact(orders_df, orders_schema):
    plan, res = _run("Revenue for the north region", orders_df, orders_schema)
    assert res is not None and not res.is_empty
    expected = round(float(orders_df[orders_df["region"] == "North"]["revenue"].sum()), 2)
    assert res.summary_metric == pytest.approx(expected, abs=0.05)
    assert any(f.column == "region" and str(f.value).lower() == "north" for f in plan.filters)


def test_typo_revenu_of_nrth_regon_and_yeah_followup(orders_df, orders_schema):
    expected = round(float(orders_df[orders_df["region"] == "North"]["revenue"].sum()), 2)
    plan1, res1 = _run("revenu of nrth regon", orders_df, orders_schema)
    assert res1 is not None and not res1.is_empty
    assert res1.summary_metric == pytest.approx(expected, abs=0.05)

    history = [
        {"role": "user", "content": "revenu of nrth regon"},
        {"role": "assistant", "content": "Would you like me to calculate that?"},
    ]
    plan2, res2 = _run("yeah", orders_df, orders_schema, recent_messages=history)
    assert res2 is not None and not res2.is_empty
    assert res2.summary_metric == pytest.approx(expected, abs=0.05)

    plan3, res3 = _run("ok do it", orders_df, orders_schema, recent_messages=history)
    assert res3 is not None and not res3.is_empty
    assert res3.summary_metric == pytest.approx(expected, abs=0.05)


def test_followup_and_for_south(orders_df, orders_schema):
    expected_south = round(float(orders_df[orders_df["region"] == "South"]["revenue"].sum()), 2)
    history = [
        {"role": "user", "content": "Revenue for the north region"},
        {"role": "assistant", "content": "North revenue is shown."},
    ]
    _, res = _run("and for the South?", orders_df, orders_schema, recent_messages=history)
    assert res is not None and not res.is_empty
    assert res.summary_metric == pytest.approx(expected_south, abs=0.05)


def test_average_order_value_typo_picks_revenue_not_quantity(orders_df, orders_schema):
    plan, res = _run("average order vlaue", orders_df, orders_schema)
    assert plan.target_column == "revenue"
    expected = round(float(orders_df["revenue"].mean()), 2)
    assert res is not None and res.summary_metric == pytest.approx(expected, abs=0.05)


def test_worst_and_best_month_keeps_all_24_months_and_highlights_winner(orders_df, orders_schema):
    monthly = (
        orders_df.assign(_m=pd.to_datetime(orders_df["order_date"]).dt.to_period("M"))
        .groupby("_m")["revenue"]
        .sum()
    )
    expected_best_period = monthly.idxmax().strftime("%Y-%m-01")
    expected_worst_period = monthly.idxmin().strftime("%Y-%m-01")

    plan_best, res_best = _run("Which month had the highest revenue?", orders_df, orders_schema)
    assert plan_best.target_column == "revenue"
    assert res_best is not None and len(res_best.data_points) == 24
    highlighted_best = [dp for dp in res_best.data_points if dp.get("highlighted")]
    assert len(highlighted_best) == 1
    assert highlighted_best[0]["period"] == expected_best_period
    assert res_best.summary_metric == pytest.approx(float(monthly.max()), abs=0.5)

    plan_worst, res_worst = _run("Which month was the worst?", orders_df, orders_schema)
    assert plan_worst.target_column == "revenue"
    assert res_worst is not None and len(res_worst.data_points) == 24
    highlighted_worst = [dp for dp in res_worst.data_points if dp.get("highlighted")]
    assert len(highlighted_worst) == 1
    assert highlighted_worst[0]["period"] == expected_worst_period
    assert res_worst.summary_metric == pytest.approx(float(monthly.min()), abs=0.5)


def test_profit_without_cost_refuses_clearly(orders_df, orders_schema):
    plan, _ = _run("What is my total profit margin?", orders_df, orders_schema)
    assert plan.operation == AnalyticalOperation.UNSUPPORTED
    assert "cost" in (plan.clarification_message or "").lower() or "profit" in (plan.clarification_message or "").lower()


def test_build_evidence_payload_includes_filters_and_grouping(orders_df, orders_schema):
    plan, res = _run("Revenue for the north region", orders_df, orders_schema)
    payload = build_evidence_payload("Revenue for the north region", plan, res)
    assert payload["applied_filters"], "build_evidence_payload must include applied filters!"
    assert "region" in " ".join(payload["applied_filters"]).lower()
    assert "TIME_AGGREGATION" not in str(payload)
    assert "analysis_type" in payload


def test_grounding_rejects_contradiction_upload_and_invented_currency(orders_df, orders_schema):
    plan, res = _run("Revenue for the north region", orders_df, orders_schema)
    # Contradicting a computed North figure must be rejected
    bad_contradiction = f"The total is {res.summary_metric:,.2f}, though a North figure isn't available."
    assert not verify_chat_explanation_grounding(bad_contradiction, res, plan=plan, question="Revenue for the north region")
    # Asking to upload a file must be rejected
    bad_upload = "Please upload a dataset first so I can calculate North revenue."
    assert not verify_chat_explanation_grounding(bad_upload, res, plan=plan, question="Revenue for the north region")
    # Inventing a currency symbol not present in data must be rejected
    bad_currency = f"North revenue is ${res.summary_metric:,.2f}."
    assert not verify_chat_explanation_grounding(bad_currency, res, plan=plan, question="Revenue for the north region")

    # Mocked AI path returning contradictory text must fall back to deterministic output
    fake_router = SimpleNamespace(
        is_globally_enabled=lambda: True,
        generate_chat_completion=lambda **kwargs: SimpleNamespace(
            status="success",
            text_content=bad_contradiction,
        ),
    )
    with patch("app.analytics.assistant.result_formatter.get_provider_router", return_value=fake_router):
        final_text = explain_execution_result("Revenue for the north region", plan, res)
    assert "isn't available" not in final_text.lower()
    assert "filters applied" in final_text.lower()


# ---------------------------------------------------------------------------
# 60+ question parametrized sweep (fallback engine must never crash or lie)
# ---------------------------------------------------------------------------
SWEEP_QUESTIONS = [
    "What is total revenue?",
    "Total revenue for North",
    "Total revenue for South",
    "Total revenue for East",
    "Total revenue for West",
    "Average revenue",
    "Average order value",
    "average order vlaue",
    "Mean revenue for Clothing",
    "Mean revenue for Furniture",
    "Mean revenue for Electronics",
    "Mean revenue for Grocery",
    "Total quantity",
    "Average delivery_days",
    "Average rating",
    "Average discount_pct",
    "Median revenue",
    "Min revenue",
    "Max revenue",
    "Which category is returned most?",
    "Which region has the highest return rate?",
    "Which category has the lowest return rate?",
    "Which month had the highest revenue?",
    "Which month had the lowest revenue?",
    "Which month was the worst?",
    "Which month was the best?",
    "Top 5 categories by revenue",
    "Top 3 regions by revenue",
    "Bottom 3 categories by revenue",
    "How many rows are in the dataset?",
    "How many duplicate rows?",
    "Missing values count",
    "Revenue by region",
    "Revenue by category",
    "Average rating by region",
    "Average rating by category",
    "Average discount_pct by category",
    "Total quantity by region",
    "Total quantity by category",
    "Correlation with revenue",
    "Correlation with rating",
    "Correlation with delivery_days",
    "Correlation with discount_pct",
    "Outliers in revenue",
    "Outliers in delivery_days",
    "Monthly revenue trend",
    "Quarterly revenue trend",
    "Yearly revenue trend",
    "How is my business doing?",
    "Give me an overview",
    "Summarize the data",
    "revenu of nrth regon",
    "totl revnue for south",
    "avg ratng",
    "What is my profit?",
    "What is my net margin?",
    "Forecast revenue for 2030",
    "Predict next year stock price",
    "Export to PDF",
    "Compare revenue across regions",
    "Compare rating across regions",
    "Value counts for region",
    "Value counts for category",
    "Value counts for returned",
    "Top 5 orders by revenue",
]


@pytest.mark.parametrize("q", SWEEP_QUESTIONS)
def test_65_question_sweep_never_crashes_or_asks_upload(q, orders_df, orders_schema):
    plan, res = _run(q, orders_df, orders_schema)
    assert plan is not None
    if plan.clarification_message:
        assert "upload a dataset" not in plan.clarification_message.lower()
    if res is not None:
        text = explain_execution_result(q, plan, res)
        assert text and text.strip()
        assert "TIME_AGGREGATION" not in text
        assert "GROUP_BY_AGGREGATION" not in text


def test_nodates_dataset_works_without_dates_or_money(nodates_df, nodates_schema):
    plan, res = _run("Which material has the highest passed_qa rate?", nodates_df, nodates_schema)
    assert plan.target_column == "passed_qa"
    assert res is not None and not res.is_empty
    expected = (
        nodates_df.assign(_p=nodates_df["passed_qa"].str.lower() == "yes")
        .groupby("material")["_p"].mean()
        .mul(100).round(1).sort_values(ascending=False)
    )
    assert res.data_points[0]["material"] == expected.index[0]
