import pandas as pd
from app.analytics.advanced_eda import generate_advanced_eda


def test_advanced_eda_synthetic():
    df = pd.DataFrame({
        "num1": [1, 2, 3, 4, 5, 6, 7, 8, 9, 100],
        "num2": [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
        "cat": ["a", "b", "a", "b", "a", "b", "a", "b", "a", "b"],
    })

    result = generate_advanced_eda(df)
    assert "correlation" in result
    assert "outliers" in result
    assert "distributions" in result
    assert "recommendations" in result
    assert len(result["distributions"]) >= 2
    assert len(result["outliers"]) >= 1

    # Check outlier detection additions
    outlier_item = result["outliers"][0]
    assert "severity" in outlier_item
    assert "severity_rule" in outlier_item
    assert "classification" in outlier_item
    assert "suspected_errors" in outlier_item
    assert "iqr" in outlier_item
    assert "zscore" in outlier_item
    assert "sample_outliers" in outlier_item

    # Check distribution analysis additions
    dist_item = result["distributions"][0]
    assert "skewness" in dist_item
    assert "kurtosis" in dist_item
    assert "box_plot" in dist_item
    assert "q1" in dist_item["box_plot"]
    assert "median" in dist_item["box_plot"]
    assert "q3" in dist_item["box_plot"]
    assert "zoomed_range" in dist_item["box_plot"]
    assert "full_range" in dist_item["box_plot"]
    assert "symlog_histogram" in dist_item
    assert "log_scale_info" in dist_item
    assert "log_count" in dist_item["histogram"][0]


def test_skewed_negative_dataset():
    # Simulates dataset with negative values and extreme right tail
    df = pd.DataFrame({
        "skewed_val": [-130.0, -10.0, 0.0] + [float(x) for x in range(1, 100)] + [14195.0, 3068548.0]
    })
    result = generate_advanced_eda(df)
    dist = result["distributions"][0]
    assert dist["min"] == -130.0
    assert dist["log_scale_info"]["has_negatives"] is True
    assert dist["log_scale_info"]["scale_type"] == "symlog"
    assert len(dist["symlog_histogram"]) > 0
    assert "orig_start" in dist["symlog_histogram"][0]

    outlier = result["outliers"][0]
    assert outlier["classification"] in [
        "Valid Extreme Observations (Heavy-Tailed Distribution)",
        "Suspected Data Errors / Inconsistencies",
        "Standard In-Range Observations"
    ]
    assert "Tukey" in outlier["severity_rule"] or "Z-score" in outlier["severity_rule"]
