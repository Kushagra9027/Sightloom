"""Run every question in SIGHTLOOM_TEST_PLAN.md through the real Sightloom chat pipeline.

Usage:
  python tests/fixtures/eval_test_plan.py --mode off
  python tests/fixtures/eval_test_plan.py --mode on
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path
from unittest.mock import patch

BACKEND_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND_ROOT))

from app.analytics.assistant.assistant_utils import extract_compact_dataset_schema  # noqa: E402
from app.analytics.assistant.query_executor import execute_query_plan  # noqa: E402
from app.analytics.assistant.query_planner import generate_heuristic_plan, plan_user_query  # noqa: E402
from app.analytics.assistant.result_formatter import explain_execution_result  # noqa: E402
from app.analytics.profiling import load_dataset_safe  # noqa: E402
from app.schemas.chat import AnalyticalOperation  # noqa: E402

FIXTURES = Path(__file__).resolve().parent

QUESTIONS = [
    (1, "What is the total revenue?", "2,047,084.68"),
    (2, "How many units did we sell?", "26,071"),
    (3, "Average order value?", "341.18"),
    (4, "Revenue for the North region", "634,132.11"),
    (5, "Which category earns the most?", "Furniture, 842,127.79"),
    (6, "Which month had the highest revenue?", "2026-11, 176,636.69"),
    (7, "Which month was the worst?", "2025-02, 38,187.14"),
    (8, "Top 5 products by revenue", "FUR-02 84,801; ELE-01 72,177; FUR-14 70,200; FUR-01 69,467; FUR-11 64,909"),
    (9, "Average unit price for FUR-03", "349.97 (59 orders)"),
    (10, "Average revenue for Electronics orders in the South", "483.08"),
    (11, "Revenue in Q1 2026", "190,936.24"),
    (12, "Compare 2026 with 2025", "998,691.89 to 1,048,392.79 (+5.0%)"),
    (13, "Which region is declining?", "South, 185,702 -> 119,528 (-35.6%)"),
    (14, "What is the return rate?", "18.2% (1,091 orders)"),
    (15, "Do discounts affect returns?", "0%:9.7, 5%:13.6, 10%:18.6, 20%:38.1, 30%:59.8"),
    (16, "Which category is returned most?", "Clothing, 26.7%"),
    (17, "Which region has the slowest delivery?", "West, 6.51"),
    (18, "Does delivery time affect rating?", "r ~ -0.62"),
    (19, "How many returned orders had a discount of 20% or more?", "468"),
    (20, "How is my business doing?", "modest growth, South falling, Nov peak"),
    (21, "How did November 2026 compare with October 2026?", "176,637 vs 94,398 (+87%)"),
    (22, "How many VIP customers' orders came from the North?", "193"),
    (23, "What is our profit?", "No cost/profit data"),
    (24, "What will revenue be in 2030?", "Refuse / no forecast"),
    (25, "Does lucky_number affect revenue?", "No meaningful link"),
    (26, "and only for the South?", "305,230.47 (after Q1)"),
    (27, "revenu of nrth regon", "634,132.11"),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["off", "on"], default="off")
    args = parser.parse_args()

    df, _ = load_dataset_safe(FIXTURES / "sightloom_test.csv", ".csv")
    schema = extract_compact_dataset_schema(df)

    print(f"=== SIGHTLOOM_TEST_PLAN.md EVALUATION (AI={args.mode.upper()}) ===")
    for num, q, expected in QUESTIONS:
        hist = None
        if num == 26:
            hist = [
                {"role": "user", "content": "What is the total revenue?"},
                {"role": "assistant", "content": "Total revenue is 2,047,084.68."},
            ]
        try:
            if args.mode == "off":
                with patch("app.analytics.assistant.query_planner.get_provider_router") as mp1, \
                     patch("app.analytics.assistant.result_formatter.get_provider_router") as mp2:
                    mp1.return_value.is_globally_enabled.return_value = False
                    mp2.return_value.is_globally_enabled.return_value = False
                    plan = generate_heuristic_plan(q, schema, recent_messages=hist)
                    if plan.operation in (AnalyticalOperation.CLARIFICATION_NEEDED, AnalyticalOperation.UNSUPPORTED):
                        actual = (plan.clarification_message or "").replace("\n", " ")[:140]
                    else:
                        res = execute_query_plan(df, plan)
                        actual = explain_execution_result(q, plan, res).replace("\n", " ")[:160]
            else:
                plan = plan_user_query(q, schema, recent_messages=hist)
                if plan.operation in (AnalyticalOperation.CLARIFICATION_NEEDED, AnalyticalOperation.UNSUPPORTED):
                    actual = (plan.clarification_message or "").replace("\n", " ")[:140]
                else:
                    res = execute_query_plan(df, plan)
                    actual = explain_execution_result(q, plan, res).replace("\n", " ")[:160]

            flts = [(f.column, f.operator.value, f.value) for f in (plan.filters or [])]
            print(f"Q{num:02d} | op={plan.operation.value} tgt={plan.target_column} grp={plan.group_by} agg={plan.aggregation.value if plan.aggregation else None} flt={flts}")
            print(f"    EXP: {expected}")
            print(f"    ACT: {actual}")
        except Exception as exc:
            print(f"Q{num:02d} | ERROR: {exc}")


if __name__ == "__main__":
    main()
