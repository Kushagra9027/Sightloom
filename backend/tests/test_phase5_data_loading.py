"""Phase 5 Data loading tests against the real sightloom_messy.csv (M1-M6) and supplementary fixtures."""
from __future__ import annotations

from pathlib import Path
import pandas as pd
import pytest

from app.analytics.date_parser import parse_dates_smart
from app.analytics.profiling import classify_column_semantics, load_dataset_safe

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def test_real_messy_csv_m1_to_m6():
    df, _ = load_dataset_safe(FIXTURES / "sightloom_messy.csv", ".csv")
    # M1: blank header gets generated name
    assert "col_2" in df.columns
    # M2: duplicate "amount" columns kept apart
    assert "amount" in df.columns and "amount_2" in df.columns
    # M3: exact sum of amount = 109,680 (with (450) as -450, NA and blank missing)
    total = float(pd.to_numeric(df["amount"], errors="coerce").sum())
    assert total == pytest.approx(109680.0, abs=0.01)
    # M4: zip keeps leading zeros
    assert df["zip"].iloc[0] == "00123"
    assert df["zip"].iloc[5] == "00007"
    # M5: joined parsed as day/month/year (5 January to 12 September 2026)
    dt, fmt = parse_dates_smart(df["joined"])
    assert fmt == "%d/%m/%Y"
    assert dt.min().strftime("%Y-%m-%d") == "2026-01-05"
    assert dt.max().strftime("%Y-%m-%d") == "2026-09-12"
    # M6: active treated as boolean even with mixed tokens (Y/N/Yes/No/y/n/TRUE/FALSE/1/0)
    assert classify_column_semantics(df["active"])["semantic_type"] == "boolean"


def test_wide_csv_loads_all_65_columns():
    df, _ = load_dataset_safe(FIXTURES / "sightloom_wide.csv", ".csv")
    assert len(df) == 120
    assert len(df.columns) == 65


def test_empty_csv_raises_clear_value_error():
    with pytest.raises(ValueError, match="empty"):
        load_dataset_safe(FIXTURES / "sightloom_empty.csv", ".csv")


def test_nodates_csv_loads_cleanly():
    df, _ = load_dataset_safe(FIXTURES / "sightloom_nodates.csv", ".csv")
    assert len(df) == 400
    assert "hardness_score" in df.columns
