"""Phase 5 Data loading tests: messy CSV, Indian grouping, accounting negatives, leading zeros, wide & empty files."""
from __future__ import annotations

from pathlib import Path
import pandas as pd
import pytest

from app.analytics.profiling import load_dataset_safe

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def test_messy_csv_parses_headers_currency_negatives_and_sums_to_109680():
    df, warnings = load_dataset_safe(FIXTURES / "sightloom_messy.csv", ".csv")
    # Blank and duplicate headers must be renamed uniquely without collisions
    assert len(df.columns) == len(set(df.columns))
    assert all(str(c).strip() != "" for c in df.columns)
    assert "amount" in df.columns

    # Exact sum of amount: 1200 + 2500 + 100000 + (-450) + NA + 6430 = 109,680
    amount_num = pd.to_numeric(df["amount"], errors="coerce")
    total = float(amount_num.sum())
    assert total == pytest.approx(109680.0, abs=0.01), (
        f"Expected amount sum 109680.0, got {total}. Values: {df['amount'].tolist()}"
    )
    # Leading zeros in item_id must be preserved
    assert str(df["item_id"].iloc[0]).startswith("000"), f"Lost leading zeros: {df['item_id'].tolist()}"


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
