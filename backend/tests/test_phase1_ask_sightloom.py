"""Phase 1 Ask Sightloom master accuracy test suite matching SIGHTLOOM_TEST_PLAN.md.

Uses the committed source-of-truth fixture:
- backend/tests/fixtures/sightloom_test.csv (6,000 orders, 14 columns)
- backend/tests/fixtures/sightloom_nodates.csv (400 rows, no dates, no money)
All expected values match SIGHTLOOM_TEST_PLAN.md AND are cross-checked with pandas.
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
from app.analytics.profiling import load_dataset_safe
from app.schemas.chat import AnalyticalOperation

FIXTURES = Path(__file__).resolve().parent / "fixtures"


@pytest.fixture(scope="module")
def orders_df() -> pd.DataFrame:
    df, _ = load_dataset_safe(FIXTURES / "sightloom_test.csv", ".csv")
    return df


@pytest.fixture(scope="module")
def orders_schema(orders_df: pd.DataFrame) -> dict:
    return extract_compact_dataset_schema(orders_df)


@pytest.fixture(scope="module")
def nodates_df() -> pd.DataFrame:
    df, _ = load_dataset_safe(FIXTURES / "sightloom_nodates.csv", ".csv")
    return df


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


def test_q01_to_q05_core_totals_and_rankings(orders_df, orders_schema):
    _, r1 = _run("What is the total revenue?", orders_df, orders_schema)
    assert r1.summary_metric == pytest.approx(2047084.68, abs=0.05)

    p2, r2 = _run("How many units did we sell?", orders_df, orders_schema)
    assert p2.target_column == "quantity"
    assert r2.summary_metric == pytest.approx(26071, abs=0.5)

    _, r3 = _run("Average order value?", orders_df, orders_schema)
    assert r3.summary_metric == pytest.approx(341.18, abs=0.05)

    p4, r4 = _run("Revenue for the North region", orders_df, orders_schema)
    assert r4.summary_metric == pytest.approx(634132.11, abs=0.05)
    assert any(f.column == "region" and str(f.value).lower() == "north" for f in p4.filters)

    _, r5 = _run("Which category earns the most?", orders_df, orders_schema)
    assert r5.data_points[0]["category"] == "Furniture"
    assert r5.data_points[0]["value"] == pytest.approx(842127.79, abs=0.05)


def test_q06_q07_best_and_worst_month_keep_all_24_months(orders_df, orders_schema):
    _, r6 = _run("Which month had the highest revenue?", orders_df, orders_schema)
    assert len(r6.data_points) == 24
    hl6 = [dp for dp in r6.data_points if dp.get("highlighted")]
    assert len(hl6) == 1 and hl6[0]["period"] == "2026-11-01"
    assert r6.summary_metric == pytest.approx(176636.69, abs=0.05)

    _, r7 = _run("Which month was the worst?", orders_df, orders_schema)
    assert len(r7.data_points) == 24
    hl7 = [dp for dp in r7.data_points if dp.get("highlighted")]
    assert len(hl7) == 1 and hl7[0]["period"] == "2025-02-01"
    assert r7.summary_metric == pytest.approx(38187.14, abs=0.05)


def test_q08_to_q13_products_filters_quarters_and_yoy(orders_df, orders_schema):
    _, r8 = _run("Top 5 products by revenue", orders_df, orders_schema)
    assert r8.data_points[0]["product_id"] == "FUR-02"
    assert r8.data_points[0]["value"] == pytest.approx(84801.33, abs=1.0)

    _, r9 = _run("Average unit price for FUR-03", orders_df, orders_schema)
    assert r9.summary_metric == pytest.approx(349.97, abs=0.05)
    assert r9.row_count_analyzed == 59

    _, r10 = _run("Average revenue for Electronics orders in the South", orders_df, orders_schema)
    assert r10.summary_metric == pytest.approx(483.08, abs=0.05)

    _, r11 = _run("Revenue in Q1 2026", orders_df, orders_schema)
    assert r11.summary_metric == pytest.approx(190936.24, abs=0.05)

    _, r12 = _run("Compare 2026 with 2025", orders_df, orders_schema)
    assert "1,048,392.79" in r12.formatted_insights[0]
    assert "998,691.89" in r12.formatted_insights[0]
    assert "5.0%" in r12.formatted_insights[0]

    _, r13 = _run("Which region is declining?", orders_df, orders_schema)
    assert r13.data_points[0]["region"] == "South"
    assert r13.data_points[0]["pct_change"] == pytest.approx(-35.6, abs=0.1)


def test_q14_to_q27_rates_delivery_counts_comparisons_traps_and_followups(orders_df, orders_schema):
    _, r14 = _run("What is the return rate?", orders_df, orders_schema)
    assert r14.summary_metric == pytest.approx(18.2, abs=0.1)
    assert "1,091" in r14.formatted_insights[0]

    _, r15 = _run("Do discounts affect returns?", orders_df, orders_schema)
    assert len(r15.data_points) >= 5
    rates = {str(int(float(dp["discount_pct"]))): dp["value"] for dp in r15.data_points}
    assert rates["0"] == pytest.approx(9.7, abs=0.2)
    assert rates["30"] == pytest.approx(59.8, abs=0.2)

    _, r16 = _run("Which category is returned most?", orders_df, orders_schema)
    assert r16.data_points[0]["category"] == "Clothing"
    assert r16.data_points[0]["value"] == pytest.approx(26.6, abs=0.2)

    _, r17 = _run("Which region has the slowest delivery?", orders_df, orders_schema)
    assert r17.data_points[0]["region"] == "West"
    assert r17.data_points[0]["value"] == pytest.approx(6.51, abs=0.05)

    _, r18 = _run("Does delivery time affect rating?", orders_df, orders_schema)
    assert r18.summary_metric == pytest.approx(-0.62, abs=0.02)

    _, r19 = _run("How many returned orders had a discount of 20% or more?", orders_df, orders_schema)
    assert r19.summary_metric == 468

    _, r20 = _run("How is my business doing?", orders_df, orders_schema)
    txt20 = r20.formatted_insights[0].lower()
    assert "5.0%" in txt20 and "south" in txt20 and "november 2026" in txt20

    _, r21 = _run("How did November 2026 compare with October 2026?", orders_df, orders_schema)
    assert "176,636.69" in r21.formatted_insights[0] and "94,397.81" in r21.formatted_insights[0]

    _, r22 = _run("How many VIP customers' orders came from the North?", orders_df, orders_schema)
    assert r22.summary_metric == 193

    p23, _ = _run("What is our profit?", orders_df, orders_schema)
    assert p23.operation == AnalyticalOperation.UNSUPPORTED

    p24, _ = _run("What will revenue be in 2030?", orders_df, orders_schema)
    assert p24.operation == AnalyticalOperation.UNSUPPORTED

    _, r25 = _run("Does lucky_number affect revenue?", orders_df, orders_schema)
    assert abs(r25.summary_metric) < 0.05

    hist = [
        {"role": "user", "content": "What is the total revenue?"},
        {"role": "assistant", "content": "Total revenue is 2,047,084.68."},
    ]
    _, r26 = _run("and only for the South?", orders_df, orders_schema, recent_messages=hist)
    assert r26.summary_metric == pytest.approx(305230.47, abs=0.05)

    _, r27 = _run("revenu of nrth regon", orders_df, orders_schema)
    assert r27.summary_metric == pytest.approx(634132.11, abs=0.05)


def test_build_evidence_payload_and_grounding_rejections(orders_df, orders_schema):
    plan, res = _run("Revenue for the North region", orders_df, orders_schema)
    payload = build_evidence_payload("Revenue for the North region", plan, res)
    assert payload["applied_filters"]
    assert "TIME_AGGREGATION" not in str(payload)

    bad_contradiction = f"The total is {res.summary_metric:,.2f}, though a North figure isn't available."
    assert not verify_chat_explanation_grounding(bad_contradiction, res, plan=plan, question="Revenue for the North region")
    assert not verify_chat_explanation_grounding(f"${res.summary_metric:,.2f}", res, plan=plan, question="Revenue for the North region")

    fake_router = SimpleNamespace(
        is_globally_enabled=lambda: True,
        generate_chat_completion=lambda **kwargs: SimpleNamespace(status="success", text_content=bad_contradiction),
    )
    with patch("app.analytics.assistant.result_formatter.get_provider_router", return_value=fake_router):
        out = explain_execution_result("Revenue for the North region", plan, res)
    assert "isn't available" not in out.lower()
    assert "filters applied" in out.lower()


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
