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


# ---------------------------------------------------------------------------
# Restored broader multi-turn, grounding & 65+ parametrized sweep tests
# ---------------------------------------------------------------------------
def test_typo_revenu_and_affirmative_followups(orders_df, orders_schema):
    expected = round(float(orders_df[orders_df["region"] == "North"]["revenue"].sum()), 2)
    history = [
        {"role": "user", "content": "revenu of nrth regon"},
        {"role": "assistant", "content": "Would you like me to calculate that?"},
    ]
    _, res2 = _run("yeah", orders_df, orders_schema, recent_messages=history)
    assert res2.summary_metric == pytest.approx(expected, abs=0.05)
    _, res3 = _run("ok do it", orders_df, orders_schema, recent_messages=history)
    assert res3.summary_metric == pytest.approx(expected, abs=0.05)


def test_grounding_rejects_upload_and_every_answer_states_metric_filters_rows(orders_df, orders_schema):
    plan, res = _run("Revenue for the North region", orders_df, orders_schema)
    bad_upload = "Please upload a dataset first so I can calculate North revenue."
    assert not verify_chat_explanation_grounding(bad_upload, res, plan=plan, question="Revenue for the North region")

    with patch("app.analytics.assistant.result_formatter.get_provider_router", return_value=SimpleNamespace(is_globally_enabled=lambda: False)):
        text = explain_execution_result("Revenue for the North region", plan, res)
    low = text.lower()
    assert "metric" in low and "revenue" in low
    assert "filters applied" in low and "north" in low
    assert "1,5" in low or "1," in low or "records" in low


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
        offline_router = SimpleNamespace(is_globally_enabled=lambda: False)
        with patch("app.analytics.assistant.result_formatter.get_provider_router", return_value=offline_router):
            text = explain_execution_result(q, plan, res)
        assert text and text.strip()
        assert "TIME_AGGREGATION" not in text
        assert "GROUP_BY_AGGREGATION" not in text


# ---------------------------------------------------------------------------
# Phase 1 Launch Plan Acceptance Criteria (AI off, sightloom_test.csv)
# ---------------------------------------------------------------------------
def test_launch_plan_10_acceptance_queries(orders_df, orders_schema):
    # 1. Fewest units month = 2025-02 (536)
    p1, r1 = _run("Which month sold the fewest units?", orders_df, orders_schema)
    assert p1.target_column == "quantity"
    assert r1.summary_metric == 536
    hl1 = [dp for dp in r1.data_points if dp.get("highlighted")]
    assert len(hl1) == 1 and hl1[0]["period"] == "2025-02-01"

    # 2. delivery_days > 7 = 406
    _, r2 = _run("Orders taking more than 7 days?", orders_df, orders_schema)
    assert r2.summary_metric == 406
    _, r2b = _run("How many orders took more than 7 days?", orders_df, orders_schema)
    assert r2b.summary_metric == 406

    # 3. empty rating = 360
    _, r3 = _run("Orders with no rating?", orders_df, orders_schema)
    assert r3.summary_metric == 360

    # 4. Top 3 regions by units = North 8118, East 7434, West 6551
    p4, r4 = _run("Top 3 regions by units", orders_df, orders_schema)
    assert p4.target_column == "quantity"
    assert [(dp["region"], int(round(dp["value"]))) for dp in r4.data_points] == [
        ("North", 8118),
        ("East", 7434),
        ("West", 6551),
    ]

    # 5. Revenue excluding Furniture = 1,204,956.89
    _, r5 = _run("Revenue excluding Furniture", orders_df, orders_schema)
    assert r5.summary_metric == pytest.approx(1204956.89, abs=0.05)

    # 6. Mean delivery_days where returned = 5.00
    p6, r6 = _run("Delivery days for returned orders", orders_df, orders_schema)
    assert p6.target_column == "delivery_days"
    assert r6.summary_metric == pytest.approx(5.00, abs=0.01)

    # 7. East then "Clothing only?" = 56,134.70
    p7a, _ = _run("East", orders_df, orders_schema)
    _, r7b = _run(
        "Clothing only?",
        orders_df,
        orders_schema,
        recent_messages=[
            {"role": "user", "content": "East"},
            {"role": "assistant", "content": "Total revenue is 567,215.50.", "query_plan": p7a.model_dump()},
        ],
    )
    assert r7b.summary_metric == pytest.approx(56134.70, abs=0.05)

    # 8. 2026 then "and in 2025?" = 998,691.89
    p8a, _ = _run("2026", orders_df, orders_schema)
    _, r8b = _run(
        "and in 2025?",
        orders_df,
        orders_schema,
        recent_messages=[
            {"role": "user", "content": "2026"},
            {"role": "assistant", "content": "Total revenue is 1,048,392.79.", "query_plan": p8a.model_dump()},
        ],
    )
    assert r8b.summary_metric == pytest.approx(998691.89, abs=0.05)

    # 9. Region shrinking most 2025->2026 = South
    _, r9 = _run("Region that shrank most", orders_df, orders_schema)
    assert r9.data_points[0]["region"] == "South"

    # 10. Max unit_price = 441.85
    p10, r10 = _run("Highest unit price", orders_df, orders_schema)
    assert p10.operation == AnalyticalOperation.MAX
    assert p10.target_column == "unit_price"
    assert r10.summary_metric == pytest.approx(441.85, abs=0.01)

    # 11. Missing column states unavailability & names columns that exist
    p11, _ = _run("What is our churn rate?", orders_df, orders_schema)
    assert p11.operation == AnalyticalOperation.CLARIFICATION_NEEDED
    msg11 = (p11.clarification_message or "").lower()
    assert "churn" in msg11 and "revenue" in msg11 and "order_date" in msg11

    # 12. Deterministic answers state metric, filters, and row count
    with patch("app.analytics.assistant.result_formatter.get_provider_router", return_value=SimpleNamespace(is_globally_enabled=lambda: False)):
        exp5 = explain_execution_result("Revenue excluding Furniture", *(_run("Revenue excluding Furniture", orders_df, orders_schema)))
    assert "metric:" in exp5.lower() and "filters applied:" in exp5.lower() and "5,091" in exp5


# ---------------------------------------------------------------------------
# 40 unseen paraphrases verified against Pandas ground truth
# ---------------------------------------------------------------------------
def _paraphrase_truth(df: pd.DataFrame):
    dt = pd.to_datetime(df["order_date"])
    ret = df["returned"].astype(str).str.lower() == "yes"
    return [
        ("Total units shipped in the West", float(df[df["region"] == "West"]["quantity"].sum()), "scalar"),
        ("Sum of quantity in 2025", float(df[dt.dt.year == 2025]["quantity"].sum()), "scalar"),
        ("How many orders had delivery_days <= 2?", float((df["delivery_days"] <= 2).sum()), "scalar"),
        ("Orders with rating below 3", float((df["rating"] < 3).sum()), "scalar"),
        ("Orders with at least 4 units", float((df["quantity"] >= 4).sum()), "scalar"),
        ("How many orders had no rating?", float(df["rating"].isna().sum()), "scalar"),
        ("Sales excluding Clothing", float(df[df["category"] != "Clothing"]["revenue"].sum()), "scalar"),
        ("Total units except Grocery", float(df[df["category"] != "Grocery"]["quantity"].sum()), "scalar"),
        ("Revenue without the South region", float(df[df["region"] != "South"]["revenue"].sum()), "scalar"),
        ("Mean rating for Furniture orders", float(df[df["category"] == "Furniture"]["rating"].mean()), "scalar"),
        ("Average discount_pct in the North", float(df[df["region"] == "North"]["discount_pct"].mean()), "scalar"),
        ("Median revenue for Electronics", float(df[df["category"] == "Electronics"]["revenue"].median()), "scalar"),
        ("Minimum delivery_days across all orders", float(df["delivery_days"].min()), "scalar"),
        ("Maximum discount_pct observed", float(df["discount_pct"].max()), "scalar"),
        ("Highest rating in Grocery", float(df[df["category"] == "Grocery"]["rating"].max()), "scalar"),
        ("Bottom 2 regions by units", float(df.groupby("region")["quantity"].sum().sort_values(ascending=True).iloc[0]), "scalar"),
        ("Top 4 products by units", str(df.groupby("product_id")["quantity"].sum().sort_values(ascending=False).index[0]), "top_group:product_id"),
        ("Which category has the highest average unit_price?", str(df.groupby("category")["unit_price"].mean().sort_values(ascending=False).index[0]), "top_group:category"),
        ("Which quarter in 2025 had the lowest revenue?", float(df[dt.dt.year == 2025].assign(_q=dt[dt.dt.year == 2025].dt.to_period("Q")).groupby("_q")["revenue"].sum().min()), "scalar"),
        ("Which month earned the highest revenue in Electronics?", float(df[df["category"] == "Electronics"].assign(_m=dt[df["category"] == "Electronics"].dt.to_period("M")).groupby("_m")["revenue"].sum().max()), "scalar"),
        ("Mean quantity per order in Q2 2026", float(df[(dt >= "2026-04-01") & (dt <= "2026-06-30")]["quantity"].mean()), "scalar"),
        ("Total revenue for VIP customers in West", float(df[(df["customer_type"] == "VIP") & (df["region"] == "West")]["revenue"].sum()), "scalar"),
        ("Average delivery_days for Electronics in East", float(df[(df["category"] == "Electronics") & (df["region"] == "East")]["delivery_days"].mean()), "scalar"),
        ("What percentage of total revenue comes from Furniture?", round(float(df[df["category"] == "Furniture"]["revenue"].sum() / df["revenue"].sum() * 100.0), 2), "scalar"),
        ("Revenue share by region", round(float(df.groupby("region")["revenue"].sum().max() / df["revenue"].sum() * 100.0), 2), "scalar"),
        ("How did December 2026 compare with November 2026?", float(df[dt.dt.strftime("%Y-%m") == "2026-12"]["revenue"].sum()), "scalar"),
        ("Which category grew fastest?", str(df.assign(_y=dt.dt.year).pivot_table(index="category", columns="_y", values="revenue", aggfunc="sum").pipe(lambda p: ((p[2026] - p[2025]) / p[2025]).idxmax())), "top_group:category"),
        ("What is the return rate in the West?", round(float(ret[df["region"] == "West"].mean() * 100.0), 1), "scalar"),
        ("Which region has the highest return rate?", str(df.assign(_r=ret).groupby("region")["_r"].mean().idxmax()), "top_group:region"),
        ("Average unit_price excluding Grocery", float(df[df["category"] != "Grocery"]["unit_price"].mean()), "scalar"),
        ("Total revenue between 2026-06-01 and 2026-06-30", float(df[(dt >= "2026-06-01") & (dt <= "2026-06-30")]["revenue"].sum()), "scalar"),
        ("Median quantity for VIP orders", float(df[df["customer_type"] == "VIP"]["quantity"].median()), "scalar"),
        ("Orders where unit_price > 400", float((df["unit_price"] > 400).sum()), "scalar"),
        ("Records with quantity < 2", float((df["quantity"] < 2).sum()), "scalar"),
        ("How many returned orders came from Clothing?", float((ret & (df["category"] == "Clothing")).sum()), "scalar"),
        ("Average rating for returned orders", float(df[ret]["rating"].mean()), "scalar"),
        ("Total units in Q1 2025", float(df[(dt >= "2025-01-01") & (dt <= "2025-03-31")]["quantity"].sum()), "scalar"),
        ("What percentage of orders took more than 7 days?", round(float((df["delivery_days"] > 7).sum() / len(df) * 100.0), 2), "scalar"),
    ]


def test_40_unseen_paraphrases_against_pandas(orders_df, orders_schema):
    cases = _paraphrase_truth(orders_df)
    passed = 0
    failures = []
    for q, expected, mode in cases:
        _, res = _run(q, orders_df, orders_schema)
        if res is None or res.is_empty:
            failures.append((q, expected, None))
            continue
        if mode == "scalar":
            if res.summary_metric is not None and abs(float(res.summary_metric) - float(expected)) <= 0.15:
                passed += 1
            else:
                failures.append((q, expected, res.summary_metric))
        elif mode.startswith("top_group:"):
            col = mode.split(":", 1)[1]
            got = res.data_points[0].get(col) if res.data_points else None
            if got == expected:
                passed += 1
            else:
                failures.append((q, expected, got))

    # Paraphrase #39 & #40: multi-turn exclusion follow-up & missing salary column
    p_furn, _ = _run("Furniture in 2026", orders_df, orders_schema)
    _, r39 = _run(
        "excluding East?",
        orders_df,
        orders_schema,
        recent_messages=[{"role": "user", "content": "Furniture in 2026"}, {"role": "assistant", "content": "ok", "query_plan": p_furn.model_dump()}],
    )
    dt = pd.to_datetime(orders_df["order_date"])
    exp39 = float(orders_df[(orders_df["category"] == "Furniture") & (dt.dt.year == 2026) & (orders_df["region"] != "East")]["revenue"].sum())
    if r39 and abs(float(r39.summary_metric) - exp39) <= 0.15:
        passed += 1
    else:
        failures.append(("Furniture in 2026 -> excluding East?", exp39, getattr(r39, "summary_metric", None)))

    p40, _ = _run("What is the average salary?", orders_df, orders_schema)
    if p40.operation == AnalyticalOperation.CLARIFICATION_NEEDED and "salary" in (p40.clarification_message or "").lower() and "revenue" in (p40.clarification_message or "").lower():
        passed += 1
    else:
        failures.append(("What is the average salary?", "clarification naming revenue", p40.clarification_message))

    assert not failures, f"Scored {passed}/40. Failures: {failures}"
    assert passed == 40

