"""Phase 2 Intelligence regression tests: outlier math consistency & plain-language formatting."""
from __future__ import annotations

from pathlib import Path
import numpy as np
import pandas as pd

from app.analytics.insights.detectors import detect_distribution_insights
from app.analytics.insights.engine import generate_statistical_insights

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def test_outlier_count_and_percentage_use_same_rule_and_skip_low_cardinality():
    rng = np.random.default_rng(1)
    df = pd.DataFrame({
        "amount": rng.normal(100, 15, size=1000),
        "rating_stars": rng.integers(1, 6, size=1000),  # only 5 distinct values -> skipped!
    })
    advanced_eda = {
        "distributions": [
            {"column": "amount", "sample_size": 1000, "skewness": 0.4, "kurtosis": 1.0, "mean": 100.0, "median": 100.0},
            {"column": "rating_stars", "sample_size": 1000, "skewness": 0.0, "kurtosis": 0.0, "mean": 3.0, "median": 3.0},
        ],
        "outliers": [
            {
                "column": "amount",
                "valid_count": 1000,
                "extreme_count": 8,
                "outlier_count": 55,  # 1.5xIQR mild count (5.5%)
                "outlier_percentage": 5.5,
                "max_z_score": 5.2,
                "iqr": {
                    "extreme_outlier_count": 8,
                    "outlier_count": 55,
                    "outlier_percentage": 5.5,
                },
            },
            {
                "column": "rating_stars",
                "valid_count": 1000,
                "extreme_count": 10,
                "outlier_count": 20,
                "outlier_percentage": 2.0,
                "max_z_score": 5.0,
            },
        ],
    }
    items = detect_distribution_insights(advanced_eda, {}, df)
    amount_outlier = [i for i in items if i.id == "anomaly-outliers-amount"]
    assert len(amount_outlier) == 1
    ev = amount_outlier[0].evidence
    assert ev["extreme_outlier_count"] == 8
    assert ev["extreme_percentage"] == 0.8
    assert "0.80%" in amount_outlier[0].description
    assert "5.5%" not in amount_outlier[0].description

    # Low-cardinality column MUST NOT produce an outlier alert
    rating_outlier = [i for i in items if i.id == "anomaly-outliers-rating_stars"]
    assert len(rating_outlier) == 0


def test_sightloom_test_csv_insights_are_clean_and_meaningful():
    df = pd.read_csv(FIXTURES / "sightloom_test.csv")
    resp = generate_statistical_insights(df, dataset_name="sightloom_test.csv", dataset_id=99)
    all_text = " ".join(f"{i.title} {i.description}" for i in resp.insights)
    assert "by robust." not in all_text.lower()
    assert "p = 0.0)" not in all_text.lower()
    assert (
        df[df["returned"].str.lower() == "yes"]["discount_pct"].mean()
        > df[df["returned"].str.lower() == "no"]["discount_pct"].mean()
    )
    assert df["delivery_days"].corr(df["rating"]) < -0.3
