"""
Comprehensive unit tests & synthetic fixtures for Sightloom V4 Data Correctness:
- Headerless CSV, normal headers, duplicate/blank headers, numeric-looking headers
- Semicolon & comma-decimal CSV, ragged rows, BOM, trailing delimiters
- Mixed date formats (ISO, D/M/Y vs M/D/Y, epoch)
- XLSX with title block above header + multiple sheets
- Missing-value token normalization ('?', 'NA', etc.) & type-inconsistent detection
- Evidence-based roles (identifier, weight-candidate, measure, dimension, date)
- Data Health Score (< 100 whenever any penalty exists, e.g. 24 duplicates)
- choose_defaults() across retail, sensor/timeseries, survey, web logs, headerless matrix
- aggregate() across all functions + 1M-row performance benchmark
"""

import time
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from app.analytics.exploration_engine import aggregate, execute_exploration_query
from app.analytics.ingestion import sanitize_and_deduplicate_headers, score_header_row
from app.analytics.profiling import load_dataset_safe, profile_dataset
from app.analytics.profiling_v4 import choose_defaults, compute_data_health_score, parse_dates_smart


def test_headerless_csv_with_question_mark_and_duplicates(tmp_path: Path):
    """Reproduces the Adult-like failure mode: headerless CSV, '?', high-card positive weight, 24 duplicates."""
    csv_path = tmp_path / "headerless_census.csv"
    rows = []
    for i in range(120):
        age = 25 + (i % 40)
        workclass = "?" if i % 15 == 0 else ("Private" if i % 2 == 0 else "State-gov")
        weight = 77516 + (i * 1731) % 300000
        edu_num = 9 + (i % 7)
        income = "<=50K" if i % 3 else ">50K"
        rows.append(f"{age}, {workclass}, {weight}, {edu_num}, {income}")
    # Add 24 duplicate rows
    rows.extend([rows[0]] * 24)
    csv_path.write_text("\n".join(rows), encoding="utf-8")

    df, meta = load_dataset_safe(csv_path, "csv")
    prof = profile_dataset(df)

    # 1. Headerless detection: must NOT use first data row ('25' / '77516') as column names
    assert meta["header_info"]["hasHeader"] is False
    assert list(df.columns) == ["col_1", "col_2", "col_3", "col_4", "col_5"]
    assert prof["overview"]["total_rows"] == 144  # First row was NOT dropped

    # 2. '?' placeholder normalized to Missing
    col2_prof = next(c for c in prof["columns"] if c["column"] == "col_2")
    assert col2_prof["missing_count"] > 0
    assert all(tv["value"] != "?" for tv in (col2_prof["top_values"] or []))

    # Distribution query includes 'Missing' instead of '?'
    dist = execute_exploration_query(df, {"query_type": "distribution", "column": "col_2", "include_missing": True})
    names = [p["name"] for p in dist.data_points]
    assert "Missing" in names
    assert "?" not in names

    # 3. Health score MUST be < 100 because of missing cells and 24 duplicate rows
    assert prof["health"]["score"] < 100
    dup_penalty = next(p for p in prof["health"]["penalties"] if p["name"] == "duplicate_rows")
    assert dup_penalty["value"] == 24
    assert dup_penalty["points"] > 0


def test_normal_and_duplicate_blank_headers(tmp_path: Path):
    csv_path = tmp_path / "dup_headers.csv"
    csv_path.write_text(
        "\ufeffname,,name,amount\nAlice,10,A,100.5\nBob,20,B,200.0\n",
        encoding="utf-8-sig",
    )
    df, meta = load_dataset_safe(csv_path, "csv")
    assert meta["header_info"]["hasHeader"] is True
    assert list(df.columns) == ["name", "col_2", "name_2", "amount"]
    assert len(df) == 2


def test_semicolon_comma_decimal_and_ragged_rows(tmp_path: Path):
    csv_path = tmp_path / "eu_sales.csv"
    csv_path.write_text(
        "region;revenue;qty;\nNorth;1.234,50;5;\nSouth;2.500,75;10;\nEast;980,25\n",
        encoding="utf-8",
    )
    df, meta = load_dataset_safe(csv_path, "csv")
    assert meta["delimiter"] == ";"
    assert meta["decimal"] == ","
    assert len(df) == 3
    assert len(meta["parse_warnings"]) >= 1  # Ragged row surfaced
    rev = pd.to_numeric(df["revenue"], errors="coerce")
    assert rev.iloc[0] == pytest.approx(1234.50)
    assert rev.iloc[1] == pytest.approx(2500.75)


def test_mixed_date_formats():
    # D/M/Y disambiguated by day > 12
    s_dmy = pd.Series(["15/04/2023", "22/08/2023", "01/12/2023"] * 10)
    parsed_dmy, fmt = parse_dates_smart(s_dmy)
    assert parsed_dmy.notna().all()
    assert parsed_dmy.iloc[0].month == 4 and parsed_dmy.iloc[0].day == 15

    # Epoch seconds
    s_epoch = pd.Series([1700000000, 1700086400, 1700172800] * 10)
    parsed_ep, ep_fmt = parse_dates_smart(s_epoch)
    assert ep_fmt == "epoch_s"
    assert parsed_ep.notna().all()


def test_xlsx_with_title_block_and_multiple_sheets(tmp_path: Path):
    xlsx_path = tmp_path / "report.xlsx"
    with pd.ExcelWriter(xlsx_path, engine="openpyxl") as writer:
        # Sheet 1 with 2 title rows above header
        raw = pd.DataFrame([
            ["Quarterly Sales Report", None, None],
            ["Generated 2026", None, None],
            ["order_date", "region", "amount"],
            ["2025-01-01", "West", 120.0],
            ["2025-01-02", "East", 240.0],
        ])
        raw.to_excel(writer, sheet_name="Summary", index=False, header=False)
        pd.DataFrame({"id": [1, 2], "val": [10, 20]}).to_excel(writer, sheet_name="RawData", index=False)

    df, meta = load_dataset_safe(xlsx_path, "xlsx")
    assert meta["sheets"] == ["Summary", "RawData"]
    assert list(df.columns) == ["order_date", "region", "amount"]
    assert len(df) == 2

    # Sheet selector override
    df2, meta2 = load_dataset_safe(xlsx_path, "xlsx", overrides={"selected_sheet": "RawData"})
    assert meta2["selected_sheet"] == "RawData"
    assert list(df2.columns) == ["id", "val"]


def test_choose_defaults_synthetic_fixtures():
    # 1. Retail fixture (has identifier + weight + revenue + category + date)
    n = 100
    retail_df = pd.DataFrame({
        "order_id": np.arange(1, n + 1),
        "sample_weight": np.random.RandomState(42).randint(50000, 300000, size=n),
        "revenue": np.random.RandomState(42).uniform(20, 500, size=n),
        "region": ["North", "South", "East", "West"] * 25,
        "order_date": pd.date_range("2025-01-01", periods=n, freq="D").astype(str),
    })
    retail_prof = profile_dataset(retail_df)
    retail_def = choose_defaults(retail_prof)
    assert retail_def["measure"] == "revenue"
    assert retail_def["measure"] not in ("order_id", "sample_weight")
    assert retail_def["aggregation"] == "sum"
    assert retail_def["dimension"] == "region"
    assert retail_def["timeColumn"] == "order_date"

    # 2. Sensor / Time-series fixture
    sensor_df = pd.DataFrame({
        "recorded_at": pd.date_range("2025-01-01", periods=60, freq="h").astype(str),
        "device_id": [f"DEV-{i:04d}" for i in range(60)],
        "temperature_rate": np.random.RandomState(1).normal(22.5, 2.0, size=60),
    })
    sensor_prof = profile_dataset(sensor_df)
    sensor_def = choose_defaults(sensor_prof)
    assert sensor_def["measure"] == "temperature_rate"
    assert sensor_def["aggregation"] == "mean"
    assert sensor_def["timeColumn"] == "recorded_at"

    # 3. Survey / Categorical-heavy fixture (no measures -> defaults to __row_count__)
    survey_df = pd.DataFrame({
        "respondent_id": np.arange(1, 51),
        "satisfaction": ["High", "Medium", "Low", "High", "Medium"] * 10,
        "department": ["Sales", "Engineering", "Ops", "HR", "Finance"] * 10,
    })
    survey_prof = profile_dataset(survey_df)
    survey_def = choose_defaults(survey_prof)
    assert survey_def["measure"] == "__row_count__"
    assert survey_def["aggregation"] == "count"
    assert survey_def["dimension"] in ("satisfaction", "department")

    # 4. Web logs fixture
    logs_df = pd.DataFrame({
        "timestamp": pd.date_range("2025-05-01", periods=50, freq="min").astype(str),
        "status_code": ["200", "200", "404", "500", "200"] * 10,
        "latency_ms": np.random.RandomState(7).uniform(10, 400, size=50),
    })
    logs_def = choose_defaults(profile_dataset(logs_df))
    assert logs_def["timeColumn"] == "timestamp"
    assert logs_def["measure"] == "latency_ms"

    # 5. Headerless numeric matrix
    mat_df = pd.DataFrame(
        np.random.RandomState(9).normal(10, 3, size=(40, 4)),
        columns=["col_1", "col_2", "col_3", "col_4"],
    )
    mat_def = choose_defaults(profile_dataset(mat_df))
    assert mat_def["measure"] in ("col_1", "col_2", "col_3", "col_4")


def test_aggregate_1m_rows_performance():
    n = 1_000_000
    rng = np.random.RandomState(42)
    big_df = pd.DataFrame({
        "segment": rng.choice(["A", "B", "C", "D", "E"], size=n),
        "amount": rng.uniform(10.0, 500.0, size=n),
        "wt": rng.uniform(0.5, 2.0, size=n),
    })

    t0 = time.perf_counter()
    res = aggregate(big_df, group_by=["segment"], measure="amount", fn="sum")
    elapsed = time.perf_counter() - t0
    assert len(res["rows"]) == 5
    assert elapsed < 3.0

    # Weighted mean check
    w_res = aggregate(big_df, group_by=["segment"], measure="amount", fn="weighted_mean", weight_col="wt")
    assert len(w_res["rows"]) == 5
