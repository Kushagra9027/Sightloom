import json
import math
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from app.analytics.advanced_eda import (
    analyze_distributions,
    detect_outliers,
    generate_advanced_eda,
    generate_correlation,
    generate_recommendations,
)
from app.analytics.profiling import (
    clean_dataset,
    detect_column_type,
    load_dataset,
    profile_dataset,
    sanitize_for_json,
)


def assert_valid_json_serialization(obj: dict):
    """Guarantees RFC 8259 compliant JSON: no NaN, Infinity or -Infinity."""
    json_str = json.dumps(obj)
    assert "NaN" not in json_str, "Found unescaped NaN in JSON payload"
    assert "Infinity" not in json_str, "Found unescaped Infinity in JSON payload"


# =========================================================================
# Scenario 1: E-commerce Sales Dataset
# =========================================================================
def test_scenario_01_ecommerce_sales():
    df = pd.DataFrame({
        "order_id": [f"ORD-{i:05d}" for i in range(1, 101)],
        "customer_id": [f"CUST-{i % 20:03d}" for i in range(1, 101)],
        "order_date": pd.date_range("2024-01-01", periods=100, freq="D").astype(str),
        "product_category": ["Electronics", "Apparel", "Home", "Books"] * 25,
        "quantity": np.random.randint(1, 10, size=100),
        "unit_price": np.random.uniform(10.0, 500.0, size=100).round(2),
        "discount_pct": [0.0, 0.05, 0.1, 0.15, 0.2] * 20,
        "is_returned": [0, 1] * 50
    })
    profile = profile_dataset(df)
    assert_valid_json_serialization(profile)
    assert profile["overview"]["total_rows"] == 100

    col_types = {c["column"]: c["semantic_type"] for c in profile["columns"]}
    assert col_types["order_id"] == "identifier"
    assert col_types["product_category"] == "categorical"
    assert col_types["quantity"] in ("numeric", "integer")
    assert col_types["is_returned"] == "binary"

    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    assert len(eda["distributions"]) >= 2
    assert len(eda["recommendations"]) > 0


# =========================================================================
# Scenario 2: Student Performance Dataset
# =========================================================================
def test_scenario_02_student_performance():
    df = pd.DataFrame({
        "student_id": [1000 + i for i in range(50)],
        "gender": ["F", "M"] * 25,
        "math_score": [50 + i % 50 for i in range(50)],
        "reading_score": [55 + (i * 2) % 45 for i in range(50)],
        "writing_score": [60 + (i * 3) % 40 for i in range(50)],
        "passed": [True, False] * 25
    })
    profile = profile_dataset(df)
    assert_valid_json_serialization(profile)
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    assert len(eda["correlation"]["columns"]) >= 3


# =========================================================================
# Scenario 3: HR Employee Dataset
# =========================================================================
def test_scenario_03_hr_employee_data():
    df = pd.DataFrame({
        "employee_id": [f"EMP{i:04d}" for i in range(1, 61)],
        "department": ["Engineering", "Sales", "Marketing", "HR"] * 15,
        "salary": [60000 + i * 1500 for i in range(60)],
        "years_at_company": [i % 12 for i in range(60)],
        "performance_rating": [1, 2, 3, 4, 5] * 12
    })
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    outliers = eda["outliers"]
    assert any(o["column"] == "salary" for o in outliers)


# =========================================================================
# Scenario 4: Marketing Campaign Analytics
# =========================================================================
def test_scenario_04_marketing_campaigns():
    df = pd.DataFrame({
        "campaign_id": [f"CMP-{i}" for i in range(40)],
        "impressions": [10000 + i * 500 for i in range(40)],
        "clicks": [500 + i * 20 for i in range(40)],
        "conversions": [20 + i for i in range(40)],
        "spend_usd": [250.0 + i * 15.5 for i in range(40)]
    })
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    corr = eda["correlation"]
    assert len(corr["columns"]) >= 3


# =========================================================================
# Scenario 5: Financial Transactions Dataset
# =========================================================================
def test_scenario_05_financial_transactions():
    df = pd.DataFrame({
        "txn_id": [f"TXN-{i:06d}" for i in range(80)],
        "amount": [10.5, 45.0, 120.0, 999.0, 50.0] * 16,
        "account_no": [f"ACC-{i % 10:04d}" for i in range(80)],
        "is_fraud": [0] * 78 + [1, 1]
    })
    profile = profile_dataset(df)
    assert_valid_json_serialization(profile)
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)


# =========================================================================
# Scenario 6: Numeric-Only Dataset
# =========================================================================
def test_scenario_06_numeric_only():
    df = pd.DataFrame({
        "feat_a": np.linspace(1, 100, 50),
        "feat_b": np.linspace(100, 200, 50),
        "feat_c": np.random.normal(50, 5, 50)
    })
    profile = profile_dataset(df)
    assert all(c["semantic_type"] == "numeric" for c in profile["columns"])
    eda = generate_advanced_eda(df)
    assert len(eda["correlation"]["columns"]) == 3


# =========================================================================
# Scenario 7: Categorical-Only Dataset
# =========================================================================
def test_scenario_07_categorical_only():
    df = pd.DataFrame({
        "color": ["Red", "Blue", "Green"] * 20,
        "size": ["S", "M", "L", "XL"] * 15,
        "region": ["North", "South", "East", "West"] * 15
    })
    profile = profile_dataset(df)
    assert all(c["semantic_type"] == "categorical" for c in profile["columns"])
    eda = generate_advanced_eda(df)
    # No numeric columns, should handle gracefully with empty correlation
    assert eda["correlation"]["columns"] == []
    assert len(eda["recommendations"]) >= 3


# =========================================================================
# Scenario 8: Mixed-Type Dataset
# =========================================================================
def test_scenario_08_mixed_type_dataset():
    df = pd.DataFrame({
        "item_id": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        "notes": ["Standard", "N/A", "100.5", "Pending", "200", "Review", "None", "300", "OK", "Active"],
        "status": ["active", "inactive"] * 5
    })
    cleaned = clean_dataset(df)
    # The notes column must NOT be converted to numeric
    assert pd.api.types.is_string_dtype(cleaned["notes"]) or cleaned["notes"].dtype == "object"
    assert not pd.api.types.is_numeric_dtype(cleaned["notes"])
    profile = profile_dataset(cleaned)
    assert_valid_json_serialization(profile)


# =========================================================================
# Scenario 9: Dataset with Missing Values
# =========================================================================
def test_scenario_09_missing_values():
    df = pd.DataFrame({
        "val1": [1.0, np.nan, 3.0, np.nan, 5.0, 6.0, np.nan, 8.0, 9.0, 10.0],
        "val2": [np.nan] * 5 + [10.0, 20.0, 30.0, 40.0, 50.0],
        "all_null": [np.nan] * 10
    })
    cleaned = clean_dataset(df)
    # All null column dropped
    assert "all_null" not in cleaned.columns
    profile = profile_dataset(cleaned)
    assert profile["overview"]["missing_values"] == 4
    assert_valid_json_serialization(profile)


# =========================================================================
# Scenario 10: Dataset with Duplicate Rows
# =========================================================================
def test_scenario_10_duplicate_rows():
    row = {"col_a": "X", "col_b": 42}
    df = pd.DataFrame([row] * 20 + [{"col_a": "Y", "col_b": 99}])
    profile = profile_dataset(df)
    assert profile["overview"]["duplicate_rows"] == 19
    assert profile["overview"]["duplicate_percentage"] > 80.0
    assert any("duplicate" in w.lower() for w in profile["overview"]["warnings"])


# =========================================================================
# Scenario 11: High-Cardinality Columns
# =========================================================================
def test_scenario_11_high_cardinality_columns():
    df = pd.DataFrame({
        "uuid_col": [f"uuid-{i:06d}" for i in range(100)],
        "sentence": [f"This is a long descriptive sentence explaining record number {i} in great detail." for i in range(100)],
        "metric": list(range(100))
    })
    profile = profile_dataset(df)
    col_types = {c["column"]: c["semantic_type"] for c in profile["columns"]}
    assert col_types["uuid_col"] == "identifier"
    assert col_types["sentence"] == "text"
    assert col_types["metric"] == "numeric"


# =========================================================================
# Scenario 12: Dataset with Identifier Columns
# =========================================================================
def test_scenario_12_identifier_columns():
    df = pd.DataFrame({
        "cust_id": [f"CUST-{i:04d}" for i in range(50)],
        "transaction_id": [f"TX-{i:06d}" for i in range(50)],
        "amount": [float(i * 10) for i in range(50)]
    })
    profile = profile_dataset(df)
    col_types = {c["column"]: c["semantic_type"] for c in profile["columns"]}
    assert col_types["cust_id"] == "identifier"
    assert col_types["transaction_id"] == "identifier"
    eda = generate_advanced_eda(df)
    # Identifiers must NOT appear in numeric distributions or correlation matrix
    dist_cols = [d["column"] for d in eda["distributions"]]
    assert "cust_id" not in dist_cols
    assert "transaction_id" not in dist_cols


# =========================================================================
# Scenario 13: Dataset with Dates and Timestamps
# =========================================================================
def test_scenario_13_dates_and_timestamps():
    df = pd.DataFrame({
        "created_at": pd.date_range("2023-01-01", periods=30, freq="D").astype(str),
        "sales": [100 + i * 5 for i in range(30)],
        "candidate": ["John Doe", "Jane Smith"] * 15  # Contains 'date' in 'candidate' but is NOT date!
    })
    profile = profile_dataset(df)
    col_types = {c["column"]: c["semantic_type"] for c in profile["columns"]}
    assert col_types["created_at"] in ("datetime", "temporal")
    # 'candidate' must NOT be classified as datetime or temporal
    assert col_types["candidate"] != "temporal"
    assert col_types["candidate"] != "datetime"


# =========================================================================
# Scenario 14: Negative and Zero Values (Symlog verification)
# =========================================================================
def test_scenario_14_negative_and_zero_values():
    df = pd.DataFrame({
        "net_profit": [-130.0, -50.0, 0.0] + [float(x) for x in range(1, 98)]
    })
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    dist = eda["distributions"][0]
    assert dist["has_negative_values"] is True
    assert dist["log_scale_type"] == "symlog"
    assert len(dist["symlog_histogram"]) > 0
    # symlog bounds map back to negative origin values
    assert dist["symlog_histogram"][0]["orig_start"] < 0


# =========================================================================
# Scenario 15: Extreme Outliers (Tukey 1.5x vs 3.0x & MAD)
# =========================================================================
def test_scenario_15_extreme_outliers():
    # Normal cluster with extreme outlier (3,000,000)
    normal_cluster = [float(x) for x in range(10, 110)]
    df = pd.DataFrame({
        "tail_col": normal_cluster + [3000000.0]
    })
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    outlier = eda["outliers"][0]
    assert outlier["iqr"]["extreme_outlier_count"] >= 1
    assert "mad_zscore" in outlier
    assert outlier["mad_zscore"]["outlier_count"] >= 1


# =========================================================================
# Scenario 16: Empty and Malformed Files
# =========================================================================
def test_scenario_16_empty_and_malformed():
    with tempfile.NamedTemporaryFile("w", suffix=".csv", delete=False) as f:
        f.write("")
        temp_path = f.name

    try:
        with pytest.raises(ValueError, match="empty|no readable"):
            load_dataset(temp_path, "csv")
    finally:
        Path(temp_path).unlink(missing_ok=True)


# =========================================================================
# Scenario 17: Duplicate Column Names Disambiguation
# =========================================================================
def test_scenario_17_duplicate_column_names():
    # Create raw dataframe with identical column headers
    raw_df = pd.DataFrame([[1, 2, 3]], columns=["Price", "Price", "Price"])
    cleaned = clean_dataset(raw_df)
    assert list(cleaned.columns) == ["Price", "Price_1", "Price_2"]


# =========================================================================
# Scenario 18: Numeric-Looking Categorical Values (Postal Codes)
# =========================================================================
def test_scenario_18_postal_codes_preservation():
    df = pd.DataFrame({
        "zip_code": ["01234", "07001", "00501", "08817", "02138"],
        "account_num": ["001", "002", "003", "004", "005"]
    })
    cleaned = clean_dataset(df)
    # Leading zeros MUST be preserved, must NOT be cast to int 1234
    assert cleaned["zip_code"].iloc[0] == "01234"
    assert cleaned["account_num"].iloc[0] == "001"
    assert not pd.api.types.is_numeric_dtype(cleaned["zip_code"])


# =========================================================================
# Scenario 19: Constant Columns (Zero Variance)
# =========================================================================
def test_scenario_19_constant_columns():
    df = pd.DataFrame({
        "constant_val": [42] * 50,
        "metric": list(range(50))
    })
    profile = profile_dataset(df)
    assert profile["columns"][0]["is_constant"] is True
    assert "constant" in profile["columns"][0]["warnings"][0].lower()

    eda = generate_advanced_eda(df)
    # Constant column should not be included in correlation matrix
    assert "constant_val" not in eda["correlation"]["columns"]


# =========================================================================
# Scenario 20: Large Files / Boundary Scenarios
# =========================================================================
def test_scenario_20_large_boundaries():
    # 1,000 rows with 10 numeric features
    data = {f"metric_{i}": np.random.uniform(0, 100, size=1000) for i in range(10)}
    df = pd.DataFrame(data)
    profile = profile_dataset(df)
    assert profile["overview"]["total_rows"] == 1000
    assert_valid_json_serialization(profile)
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    assert len(eda["distributions"]) == 10


# =========================================================================
# Scenario 21: Zero-IQR & Zero-MAD Distributions
# =========================================================================
def test_scenario_21_zero_iqr_and_zero_mad():
    # 98 values are exactly 0.0, 2 values are 50,000.0 -> Q1=0, Median=0, Q3=0 -> IQR=0, MAD=0
    df = pd.DataFrame({
        "spike_metric": [0.0] * 98 + [50000.0] * 2
    })
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)
    outlier = eda["outliers"][0]
    # Gaussian Z-score and Modified Z-Score catch spikes despite IQR=0 and MAD=0
    assert outlier["zscore"]["outlier_count"] >= 1
    assert outlier["mad_zscore"]["outlier_count"] >= 1


# =========================================================================
# Scenario 22: Infinite and Non-Finite Values (np.inf, -np.inf)
# =========================================================================
def test_scenario_22_infinite_values():
    df = pd.DataFrame({
        "inf_col": [1.0, 2.0, np.inf, 4.0, -np.inf, 6.0, 7.0, 8.0, 9.0, 10.0],
        "regular_col": list(range(10))
    })
    profile = profile_dataset(df)
    assert_valid_json_serialization(profile)
    # Verify statistics did not break and are finite
    stats = profile["columns"][0]["statistics"]
    assert stats is not None
    assert math.isfinite(stats["mean"])
    assert math.isfinite(stats["min"])

    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)


# =========================================================================
# Scenario 23: Small Datasets (Single-Row and 2-Row Datasets)
# =========================================================================
def test_scenario_23_single_row_dataset():
    df = pd.DataFrame({
        "single_metric": [42.0],
        "category": ["Alpha"]
    })
    profile = profile_dataset(df)
    assert profile["overview"]["total_rows"] == 1
    assert_valid_json_serialization(profile)
    stats = profile["columns"][0]["statistics"]
    assert stats["std"] == 0.0  # Cannot compute sample std with N=1, safe default 0.0

    # EDA should handle small dataset gracefully without throwing exceptions
    eda = generate_advanced_eda(df)
    assert_valid_json_serialization(eda)


# =========================================================================
# Scenario 24: Ambiguous Date-Like Column Names (candidate_name, update_times)
# =========================================================================
def test_scenario_24_ambiguous_names():
    df = pd.DataFrame({
        "candidate_name": ["Alice Smith", "Bob Jones", "Charlie Brown"] * 10,
        "runtime_seconds": [12.5, 34.2, 56.1] * 10
    })
    profile = profile_dataset(df)
    col_types = {c["column"]: c["semantic_type"] for c in profile["columns"]}
    # 'candidate_name' contains 'date' but is categorical text
    assert col_types["candidate_name"] in ("categorical", "text")
    assert col_types["candidate_name"] not in ("datetime", "temporal")
    # 'runtime_seconds' contains 'time' but is continuous numeric
    assert col_types["runtime_seconds"] == "numeric"

