import io
import json
import math
from datetime import datetime, timedelta
import numpy as np
import pandas as pd
import pytest

from app.analytics.insights.engine import generate_statistical_insights
from app.analytics.insights.scoring import calculate_importance_score, score_to_severity
from app.api.auth import get_current_user
from app.core.database import Base, get_db
from app.main import app
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace
from app.services.storage import get_storage_service
from tests.test_api_security_and_auth import TestingSessionLocal, client


# ===========================================================================
# 24 Deterministic Test Scenarios for Statistical Insights Engine
# ===========================================================================

def test_scenario_01_high_missing_values():
    """Scenario 1: Detects columns with severe (>50%) and high (>20%) missing rates."""
    np.random.seed(42)
    n = 100
    df = pd.DataFrame({
        "complete_col": np.random.normal(50, 10, n),
        "severe_missing": [np.nan if i < 60 else 10.0 for i in range(n)],
        "moderate_missing": [np.nan if i < 25 else 5.0 for i in range(n)]
    })

    res = generate_statistical_insights(df, dataset_name="MissingTest")
    missing_insights = [ins for ins in res.insights if ins.detector == "data_quality" and "Missing" in ins.title]

    assert len(missing_insights) >= 2
    # Verify severe missing has critical severity
    severe_ins = next((ins for ins in missing_insights if "severe_missing" in ins.affected_columns), None)
    assert severe_ins is not None
    assert severe_ins.severity == "critical"
    assert severe_ins.evidence["missing_percentage"] == 60.0
    assert severe_ins.importance_score >= 80.0


def test_scenario_02_duplicate_rows():
    """Scenario 2: Detects exact duplicate records."""
    base_data = pd.DataFrame({
        "id": [1, 2, 3, 4, 5],
        "metric": [10.0, 20.0, 30.0, 40.0, 50.0],
        "category": ["A", "B", "A", "B", "C"]
    })
    # Duplicate base rows 5 times
    df = pd.concat([base_data] * 5, ignore_index=True)

    res = generate_statistical_insights(df, dataset_name="DupTest")
    dup_ins = next((ins for ins in res.insights if ins.id == "quality-duplicate-records"), None)

    assert dup_ins is not None
    assert dup_ins.evidence["duplicate_count"] == 20
    assert dup_ins.evidence["duplicate_percentage"] == 80.0


def test_scenario_03_constant_column():
    """Scenario 3: Flags zero-variance constant columns."""
    df = pd.DataFrame({
        "feature_a": np.random.normal(10, 2, 50),
        "const_col": ["FixedValue"] * 50
    })

    res = generate_statistical_insights(df, dataset_name="ConstTest")
    const_ins = next((ins for ins in res.insights if ins.id == "quality-constant-const_col"), None)

    assert const_ins is not None
    assert "Constant" in const_ins.title
    assert const_ins.evidence["unique_values"] == 1


def test_scenario_04_near_constant_column():
    """Scenario 4: Flags near-constant columns with >95% single-value dominance."""
    vals = ["Majority"] * 96 + ["Minority1", "Minority2", "Minority3", "Minority4"]
    df = pd.DataFrame({
        "near_const": vals,
        "metric": np.random.normal(100, 15, len(vals))
    })

    res = generate_statistical_insights(df, dataset_name="NearConstTest")
    near_ins = next((ins for ins in res.insights if ins.id == "quality-near-constant-near_const"), None)

    assert near_ins is not None
    assert "Near-Constant" in near_ins.title


def test_scenario_05_uncast_numeric_strings():
    """Scenario 5: Identifies text columns where majority of entries are parseable numbers."""
    entries = ["120.5", "300.0", "45.2", "999", "54.1", "12.0", "98.4", "Unknown", "N/A", "78.2"] * 5
    df = pd.DataFrame({
        "text_numbers": entries,
        "valid_num": np.random.normal(0, 1, len(entries))
    })

    res = generate_statistical_insights(df, dataset_name="UncastTest")
    uncast_ins = next((ins for ins in res.insights if "quality-uncast-numeric-text_numbers" in ins.id), None)

    assert uncast_ins is not None
    assert "Numeric Data Stored as Text" in uncast_ins.title


def test_scenario_06_extreme_positive_skewness():
    """Scenario 6: Detects heavy right (positive) skewness."""
    np.random.seed(101)
    # Generate log-normal distribution with long right tail
    x = np.random.lognormal(mean=2.0, sigma=1.5, size=200)
    df = pd.DataFrame({"revenue": x})

    res = generate_statistical_insights(df, dataset_name="SkewPosTest")
    skew_ins = next((ins for ins in res.insights if ins.id == "dist-skew-revenue"), None)

    assert skew_ins is not None
    assert skew_ins.evidence["skewness"] > 1.0
    assert "right (positive)" in skew_ins.description


def test_scenario_07_extreme_negative_skewness():
    """Scenario 7: Detects left (negative) skewness."""
    np.random.seed(102)
    # Invert log-normal to create heavy left tail
    x = 1000 - np.random.lognormal(mean=2.0, sigma=1.2, size=200)
    df = pd.DataFrame({"score": x})

    res = generate_statistical_insights(df, dataset_name="SkewNegTest")
    skew_ins = next((ins for ins in res.insights if ins.id == "dist-skew-score"), None)

    assert skew_ins is not None
    assert skew_ins.evidence["skewness"] < -1.0
    assert "left (negative)" in skew_ins.description


def test_scenario_08_leptokurtic_heavy_tail():
    """Scenario 8: Identifies heavy-tailed (leptokurtic) distributions with kurtosis > 2.5."""
    np.random.seed(103)
    # Student's t-distribution with 3 degrees of freedom exhibits heavy tails
    x = np.random.standard_t(df=3, size=250) * 10
    df = pd.DataFrame({"returns": x})

    res = generate_statistical_insights(df, dataset_name="KurtTest")
    kurt_ins = next((ins for ins in res.insights if ins.id == "dist-kurtosis-returns"), None)

    assert kurt_ins is not None
    assert kurt_ins.evidence["excess_kurtosis"] > 2.5
    assert "Heavy-Tailed" in kurt_ins.title


def test_scenario_09_extreme_outliers():
    """Scenario 9: Identifies extreme outliers exceeding Tukey fences and |Z| > 5."""
    np.random.seed(104)
    x = list(np.random.normal(50, 5, 100))
    # Inject extreme anomalies
    x.extend([500.0, 750.0, 900.0])
    df = pd.DataFrame({"transaction_amount": x})

    res = generate_statistical_insights(df, dataset_name="OutlierTest")
    anomaly_ins = next((ins for ins in res.insights if "anomaly-outliers-transaction_amount" in ins.id), None)

    assert anomaly_ins is not None
    assert anomaly_ins.category == "Anomaly"
    assert anomaly_ins.evidence["extreme_outlier_count"] >= 3
    assert anomaly_ins.evidence["max_z_score"] >= 5.0


def test_scenario_10_strong_positive_correlation():
    """Scenario 10: Detects strong positive Pearson and Spearman correlation."""
    np.random.seed(105)
    x = np.linspace(10, 100, 80)
    y = 2.5 * x + np.random.normal(0, 5, 80)
    df = pd.DataFrame({"ad_spend": x, "sales": y})

    res = generate_statistical_insights(df, dataset_name="PosCorrTest")
    corr_ins = next((ins for ins in res.insights if ins.category == "Correlation"), None)

    assert corr_ins is not None
    assert corr_ins.evidence["pearson_r"] >= 0.85
    assert "Positive" in corr_ins.title
    assert "Correlation measures statistical co-movement" in corr_ins.limitations[0]


def test_scenario_11_strong_inverse_correlation():
    """Scenario 11: Detects strong negative/inverse correlation."""
    np.random.seed(106)
    x = np.linspace(10, 100, 80)
    y = -1.8 * x + np.random.normal(0, 4, 80)
    df = pd.DataFrame({"discount": x, "margin": y})

    res = generate_statistical_insights(df, dataset_name="NegCorrTest")
    corr_ins = next((ins for ins in res.insights if ins.category == "Correlation"), None)

    assert corr_ins is not None
    assert corr_ins.evidence["pearson_r"] <= -0.85
    assert "Inverse" in corr_ins.title


def test_scenario_12_weak_correlation_suppression():
    """Scenario 12: Suppresses weak correlations (|r| < 0.35) from generating insights."""
    np.random.seed(107)
    x = np.random.uniform(10, 50, 100)
    y = np.random.uniform(100, 500, 100)  # independent uniform randoms
    df = pd.DataFrame({"var1": x, "var2": y})

    res = generate_statistical_insights(df, dataset_name="WeakCorrTest")
    corr_insights = [ins for ins in res.insights if ins.category == "Correlation"]

    assert len(corr_insights) == 0


def test_scenario_13_identifier_exclusion_from_correlation():
    """Scenario 13: Excludes primary key / identifier columns from bivariate correlation."""
    np.random.seed(108)
    n = 60
    ids = [f"ID_{1000 + i}" for i in range(n)]
    val_a = np.linspace(1, 100, n)
    val_b = val_a * 2.0

    df = pd.DataFrame({"customer_id": ids, "metric_a": val_a, "metric_b": val_b})
    res = generate_statistical_insights(df, dataset_name="IdExclusionTest")

    for ins in res.insights:
        if ins.category == "Correlation":
            assert "customer_id" not in ins.affected_columns


def test_scenario_14_dominant_category_concentration():
    """Scenario 14: Flags categorical columns dominated (>75%) by a single category."""
    cats = ["North America"] * 82 + ["Europe"] * 10 + ["Asia"] * 8
    df = pd.DataFrame({
        "region": cats,
        "order_val": np.random.normal(50, 5, len(cats))
    })

    res = generate_statistical_insights(df, dataset_name="DominantCatTest")
    cat_ins = next((ins for ins in res.insights if ins.id == "cat-dominant-region"), None)

    assert cat_ins is not None
    assert cat_ins.evidence["dominant_percentage"] == 82.0
    assert cat_ins.evidence["dominant_value"] == "North America"


def test_scenario_15_normalized_entropy_category_imbalance():
    """Scenario 15: Flags severe category imbalance via normalized Shannon entropy (<0.40)."""
    # 4 categories with extreme skew
    cats = ["Tier1"] * 90 + ["Tier2"] * 4 + ["Tier3"] * 3 + ["Tier4"] * 3
    df = pd.DataFrame({
        "customer_tier": cats,
        "spend": np.random.normal(20, 2, len(cats))
    })

    res = generate_statistical_insights(df, dataset_name="EntropyTest")
    entropy_ins = next((ins for ins in res.insights if ins.id == "cat-imbalance-customer_tier"), None)

    assert entropy_ins is not None
    assert entropy_ins.evidence["normalized_entropy"] < 0.40


def test_scenario_16_rare_categories_handling():
    """Scenario 16: Evaluates dataset with rare subcategories without errors."""
    cats = ["CommonA"] * 60 + ["CommonB"] * 38 + ["RareX"] * 1 + ["RareY"] * 1
    df = pd.DataFrame({
        "channel": cats,
        "conversions": np.random.poisson(5, len(cats))
    })

    res = generate_statistical_insights(df, dataset_name="RareCatTest")
    assert res.insights_count >= 0
    # Insights should be generated safely without unhandled exception
    assert isinstance(res.categories_summary, dict)


def test_scenario_17_temporal_upward_linear_trend():
    """Scenario 17: Identifies statistically significant upward chronological trend."""
    start_date = datetime(2025, 1, 1)
    dates = [start_date + timedelta(days=i) for i in range(60)]
    values = [10.0 + (0.5 * i) + np.random.normal(0, 0.5) for i in range(60)]
    df = pd.DataFrame({"record_date": dates, "daily_active_users": values})

    res = generate_statistical_insights(df, dataset_name="TrendUpTest")
    trend_ins = next((ins for ins in res.insights if ins.category == "Temporal"), None)

    assert trend_ins is not None
    assert "Upward" in trend_ins.title
    assert trend_ins.evidence["r_squared"] >= 0.50
    assert trend_ins.evidence["slope"] > 0


def test_scenario_18_temporal_downward_linear_trend():
    """Scenario 18: Identifies statistically significant downward chronological trend."""
    start_date = datetime(2025, 1, 1)
    dates = [start_date + timedelta(days=i) for i in range(60)]
    values = [100.0 - (0.8 * i) + np.random.normal(0, 0.4) for i in range(60)]
    df = pd.DataFrame({"timestamp": dates, "latency_ms": values})

    res = generate_statistical_insights(df, dataset_name="TrendDownTest")
    trend_ins = next((ins for ins in res.insights if ins.category == "Temporal"), None)

    assert trend_ins is not None
    assert "Downward" in trend_ins.title
    assert trend_ins.evidence["slope"] < 0


def test_scenario_19_categorical_segment_disparity():
    """Scenario 19: Identifies ANOVA group disparity across categorical segments."""
    np.random.seed(110)
    group_a = np.random.normal(100, 10, 40)
    group_b = np.random.normal(250, 12, 40)
    group_c = np.random.normal(400, 15, 40)

    segments = ["Small"] * 40 + ["Medium"] * 40 + ["Enterprise"] * 40
    arr = list(group_a) + list(group_b) + list(group_c)

    df = pd.DataFrame({"segment": segments, "contract_value": arr})

    res = generate_statistical_insights(df, dataset_name="AnovaTest")
    rel_ins = next((ins for ins in res.insights if ins.category == "Relationship"), None)

    assert rel_ins is not None
    assert rel_ins.evidence["eta_squared"] > 0.50
    assert rel_ins.evidence["p_value"] < 0.001
    assert "Significant Metric Disparity" in rel_ins.title


def test_scenario_20_small_sample_size_confidence():
    """Scenario 20: Applies confidence penalty for small sample sizes (N < 30)."""
    np.random.seed(111)
    # Small sample N = 12
    x = np.random.lognormal(2, 1, 12)
    df = pd.DataFrame({"small_metric": x})

    res = generate_statistical_insights(df, dataset_name="SmallSampleTest")
    for ins in res.insights:
        # Confidence score must be penalised due to small sample
        assert ins.confidence in ("medium", "low")
        assert ins.confidence_score <= 0.70


def test_scenario_21_empty_dataset_handling():
    """Scenario 21: Returns structured empty response without exceptions on 0-row dataset."""
    df_empty = pd.DataFrame()
    res = generate_statistical_insights(df_empty, dataset_name="EmptyDataset")

    assert res.row_count == 0
    assert res.insights_count == 0
    assert len(res.insights) == 0
    assert res.max_importance_score == 0.0


def test_scenario_22_rfc8259_json_compliance():
    """Scenario 22: Asserts 100% RFC 8259 compliance with no unquoted NaN or Inf."""
    df = pd.DataFrame({
        "num_with_nan": [1.0, np.nan, 3.5, np.inf, -np.inf, 10.0],
        "cat": ["A", "B", "A", None, "B", "A"]
    })

    res = generate_statistical_insights(df, dataset_name="JsonCheck")
    raw_json = res.model_dump_json()

    # Must be valid standard JSON
    parsed = json.loads(raw_json)
    assert isinstance(parsed, dict)
    assert "NaN" not in raw_json
    assert "Infinity" not in raw_json


def test_scenario_23_api_get_insights_endpoint(tmp_path):
    """Scenario 23: Verifies GET /datasets/{id}/insights returns valid HTTP 200 response."""
    db = TestingSessionLocal()
    db.query(Dataset).delete()
    db.query(Workspace).delete()
    db.query(User).delete()
    db.commit()

    user = User(id=10, name="Insight Tester", email="tester@datavyn.com", hashed_password="pw", is_active=True)
    db.add(user)
    db.commit()

    ws = Workspace(id=10, name="Insights WS", owner_id=10)
    db.add(ws)
    db.commit()
    db.close()

    app.dependency_overrides[get_current_user] = lambda: User(id=10, name="Insight Tester", email="tester@datavyn.com", hashed_password="pw", is_active=True)

    csv_content = b"sales,margin,dept\n100,20,Retail\n150,30,Retail\n200,40,Wholesale\n300,60,Wholesale\n"
    files = {"file": ("retail_test.csv", io.BytesIO(csv_content), "text/csv")}
    upload_res = client.post("/datasets/upload/10", files=files)
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["id"]

    response = client.get(f"/datasets/{dataset_id}/insights")
    assert response.status_code == 200

    data = response.json()
    assert data["dataset_id"] == dataset_id
    assert "insights" in data
    assert "execution_time_ms" in data
    assert "categories_summary" in data


def test_scenario_24_api_cross_user_isolation(tmp_path):
    """Scenario 24: Verifies cross-user tenant boundary returns 404 when unauthorized user requests insights."""
    db = TestingSessionLocal()
    db.query(Dataset).delete()
    db.query(Workspace).delete()
    db.query(User).delete()
    db.commit()

    # Create user 1 (Owner) and user 2 (Attacker)
    u1 = User(id=21, name="Owner User", email="owner@datavyn.com", hashed_password="pw", is_active=True)
    u2 = User(id=22, name="Attacker User", email="attacker@datavyn.com", hashed_password="pw", is_active=True)
    db.add(u1)
    db.add(u2)
    db.commit()

    ws1 = Workspace(id=21, name="Owner WS", owner_id=21)
    db.add(ws1)
    db.commit()
    db.close()

    # Upload as Owner (User 1)
    app.dependency_overrides[get_current_user] = lambda: User(id=21, name="Owner User", email="owner@datavyn.com", hashed_password="pw", is_active=True)
    csv_bytes = b"col1,col2\n10,20\n30,40\n"
    files = {"file": ("confidential.csv", io.BytesIO(csv_bytes), "text/csv")}
    upload_res = client.post("/datasets/upload/21", files=files)
    assert upload_res.status_code == 201
    dataset_id = upload_res.json()["id"]

    # Request as User 2 (Attacker)
    app.dependency_overrides[get_current_user] = lambda: User(id=22, name="Attacker User", email="attacker@datavyn.com", hashed_password="pw", is_active=True)

    response = client.get(f"/datasets/{dataset_id}/insights")
    # Cross-tenant access must be denied with 404
    assert response.status_code == 404
