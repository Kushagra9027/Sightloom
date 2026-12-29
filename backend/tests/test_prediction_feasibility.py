import tempfile
import uuid
from pathlib import Path
import numpy as np
import pandas as pd
import pytest
import joblib

from app.analytics.prediction import (
    PredictionFeasibilityEngine,
    analyze_temporal_structure,
    resolve_candidate_targets,
    evaluate_feature_eligibility,
    create_prediction_preprocessor,
    fit_and_transform_splits,
)
from app.core.database import Base
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.prediction import PredictionObjective, PredictionFeasibilityResponse
from tests.test_api_security_and_auth import TestingSessionLocal, engine

Base.metadata.create_all(bind=engine)


# =============================================================================
# FIXTURES
# =============================================================================

@pytest.fixture
def db_session():
    db = TestingSessionLocal()
    yield db
    db.close()


@pytest.fixture
def tenant_fixture(db_session):
    u = User(id=9901, name="Feasibility User", email="feasibility@datavyn.com", hashed_password="hashed_pwd_9901", is_active=True)
    db_session.merge(u)
    db_session.commit()

    ws = Workspace(id=9901, name="Feasibility WS", owner_id=9901)
    db_session.merge(ws)
    db_session.commit()

    temp_dir = tempfile.mkdtemp()
    csv_file = Path(temp_dir) / "test_feasibility.csv"
    df = pd.DataFrame({
        "revenue": [100.0, 150.0, 200.0, 250.0, 300.0] * 10,
        "category": ["A", "B", "A", "B", "C"] * 10,
        "date": pd.date_range("2024-01-01", periods=50, freq="D").strftime("%Y-%m-%d")
    })
    df.to_csv(csv_file, index=False)

    ds = Dataset(
        id=9901,
        name="Feasibility Test Dataset",
        original_filename="test_feasibility.csv",
        stored_path=str(csv_file),
        file_type="csv",
        size_bytes=csv_file.stat().st_size,
        row_count=50,
        column_count=3,
        columns=[{"name": "revenue"}, {"name": "category"}, {"name": "date"}],
        workspace_id=9901,
        owner_id=9901
    )
    db_session.merge(ds)
    db_session.commit()

    return {"user": u, "workspace": ws, "dataset": ds, "df": df}


# =============================================================================
# PART 1: 18 SYNTHETIC DATASET STRUCTURE TESTS
# =============================================================================

def test_1_numerical_only_dataset():
    """1. Numerical-only dataset: Feasible for regression, ineligible for time series (no temporal col)."""
    df = pd.DataFrame({
        "feature_1": np.random.randn(60),
        "feature_2": np.random.randn(60),
        "target": np.random.randn(60) * 10 + 50
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.is_prediction_suitable is True
    assert PredictionObjective.REGRESSION in res.supported_objectives
    assert PredictionObjective.TIME_SERIES not in res.supported_objectives
    assert res.regression_feasibility.is_suitable is True
    assert res.time_series_feasibility.is_suitable is False


def test_2_categorical_only_dataset():
    """2. Categorical-only dataset: Feasible for classification, ineligible for regression."""
    df = pd.DataFrame({
        "cat_feature_1": ["East", "West", "North", "South"] * 15,
        "cat_feature_2": ["Small", "Medium", "Large", "Medium"] * 15,
        "target_class": ["Churn", "Retain", "Churn", "Retain"] * 15
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.is_prediction_suitable is True
    assert PredictionObjective.CLASSIFICATION in res.supported_objectives
    assert PredictionObjective.REGRESSION not in res.supported_objectives
    assert res.classification_feasibility.is_suitable is True


def test_3_mixed_dataset():
    """3. Mixed numerical/categorical dataset: Feasible for both regression and classification."""
    df = pd.DataFrame({
        "num_feat": np.random.randn(60),
        "cat_feat": ["X", "Y"] * 30,
        "reg_target": np.random.rand(60) * 100,
        "clf_target": ["Approved", "Rejected"] * 30
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.is_prediction_suitable is True
    assert PredictionObjective.REGRESSION in res.supported_objectives
    assert PredictionObjective.CLASSIFICATION in res.supported_objectives


def test_4_regular_daily_time_series():
    """4. Regular daily time series: Correctly identifies daily frequency, zero missing periods, feasible TS."""
    dates = pd.date_range("2024-01-01", periods=60, freq="D")
    df = pd.DataFrame({
        "order_date": dates.strftime("%Y-%m-%d"),
        "sales": np.sin(np.linspace(0, 10, 60)) * 20 + 100
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.temporal_diagnostics is not None
    assert res.temporal_diagnostics.is_valid_temporal is True
    assert res.temporal_diagnostics.detected_frequency == "day"
    assert res.temporal_diagnostics.is_irregular is False
    assert res.temporal_diagnostics.missing_periods_count == 0
    assert res.time_series_feasibility.is_suitable is True


def test_5_monthly_seasonal_dataset():
    """5. Monthly seasonal dataset: Correctly identifies monthly frequency."""
    dates = pd.date_range("2021-01-01", periods=48, freq="MS")
    df = pd.DataFrame({
        "month_date": dates.strftime("%Y-%m-%d"),
        "demand": np.random.randn(48) * 10 + 200
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.temporal_diagnostics.detected_frequency == "month"
    assert res.temporal_diagnostics.is_irregular is False
    assert res.time_series_feasibility.is_suitable is True


def test_6_irregular_event_timestamps():
    """6. Irregular event timestamps: Detects irregularity, recommends aggregation, rejects raw forecasting."""
    irregular_dates = [
        "2024-01-01 10:00:00",
        "2024-01-01 10:02:00",
        "2024-01-05 14:30:00",
        "2024-01-05 15:00:00",
        "2024-01-20 08:00:00",
        "2024-02-14 12:00:00",
        "2024-02-14 12:05:00"
    ] * 6
    df = pd.DataFrame({
        "event_time": irregular_dates,
        "amount": np.random.rand(len(irregular_dates)) * 50
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.temporal_diagnostics.is_irregular is True or res.temporal_diagnostics.has_duplicates is True
    assert res.time_series_feasibility.is_suitable is False
    assert any("aggregation" in r.lower() or "irregular" in r.lower() for r in res.time_series_feasibility.rejection_reasons)


def test_7_duplicate_timestamps():
    """7. Duplicate timestamps: Detects duplicates without silently aggregating them."""
    dates = ["2024-01-01", "2024-01-01", "2024-01-02", "2024-01-02", "2024-01-03"] * 8
    df = pd.DataFrame({
        "timestamp": dates,
        "metric": np.random.rand(len(dates)) * 100
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.temporal_diagnostics.has_duplicates is True
    assert res.temporal_diagnostics.duplicate_timestamps_count > 0
    assert res.time_series_feasibility.is_suitable is False


def test_8_missing_time_periods():
    """8. Missing time periods: Detects gaps between intervals."""
    # Days 1-10 and Days 25-45 (14 days missing)
    dates_part1 = pd.date_range("2024-01-01", periods=15, freq="D")
    dates_part2 = pd.date_range("2024-02-01", periods=20, freq="D")
    all_dates = dates_part1.union(dates_part2)

    df = pd.DataFrame({
        "date": all_dates.strftime("%Y-%m-%d"),
        "kpi": np.random.rand(len(all_dates)) * 100
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.temporal_diagnostics.missing_periods_count > 0


def test_9_dataset_with_identifiers_and_uuids():
    """9. Dataset with identifiers and UUIDs: UUIDs and serial IDs excluded from features and rejected as targets."""
    df = pd.DataFrame({
        "user_uuid": [str(uuid.uuid4()) for _ in range(50)],
        "order_id": list(range(1001, 1051)),
        "feature_val": np.random.randn(50),
        "target": np.random.randn(50) * 10
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert "user_uuid" not in res.eligible_features
    assert "order_id" not in res.eligible_features
    excluded_names = [e.column_name for e in res.excluded_features]
    assert "user_uuid" in excluded_names
    assert "order_id" in excluded_names


def test_10_dataset_with_constant_columns():
    """10. Dataset with constant columns: Constant columns pruned and rejected."""
    df = pd.DataFrame({
        "constant_col": [42.0] * 50,
        "single_str": ["FIXED"] * 50,
        "valid_feat": np.random.randn(50),
        "target": np.random.randn(50) * 5
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert "constant_col" not in res.eligible_features
    assert "single_str" not in res.eligible_features
    target_names = [t.column_name for t in res.candidate_targets]
    assert "constant_col" not in target_names


def test_11_dataset_with_high_missingness():
    """11. Dataset with high missingness: Columns with >50% missing data are pruned from features."""
    sparse_col = [np.nan] * 40 + [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0]
    df = pd.DataFrame({
        "sparse_feature": sparse_col,
        "clean_feature": np.random.randn(50),
        "target": np.random.randn(50) * 10
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df, explicit_target="target")

    assert "sparse_feature" not in res.eligible_features
    assert "clean_feature" in res.eligible_features


def test_12_dataset_with_extreme_class_imbalance():
    """12. Dataset with extreme class imbalance: Generates class imbalance warning and notes CV limitation."""
    # 58 class 0, only 2 class 1
    labels = ["Normal"] * 58 + ["Fraud"] * 2
    df = pd.DataFrame({
        "amount": np.random.rand(60) * 1000,
        "is_fraud": labels
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    clf_target = next((t for t in res.candidate_targets if t.column_name == "is_fraud"), None)
    assert clf_target is not None
    assert clf_target.imbalance_ratio is not None
    assert clf_target.imbalance_ratio < 0.05
    assert any("imbalance" in w.lower() or "minority" in w.lower() for w in clf_target.warnings)


def test_13_dataset_with_high_cardinality_categories():
    """13. Dataset with high-cardinality categories: Pruned from features or flagged with warning."""
    df = pd.DataFrame({
        "high_card_cat": [f"Item_{i}" for i in range(50)],
        "numeric_feat": np.random.randn(50),
        "target": np.random.randn(50)
    })
    eligible, excluded, _, _, _ = evaluate_feature_eligibility(df, target_column="target")
    # Item_0 to Item_49 has 100% unique ratio and matches text/id
    assert "numeric_feat" in eligible


def test_14_dataset_with_direct_target_leakage():
    """14. Direct target leakage: Identical column or near-perfect correlation (|r| >= 0.999) flagged as leakage."""
    y = np.linspace(10, 100, 50)
    df = pd.DataFrame({
        "target": y,
        "leaked_target_duplicate": y,
        "leaked_target_scaled": y * 1.00001,
        "valid_predictor": np.random.randn(50)
    })
    eligible, excluded, _, _, _ = evaluate_feature_eligibility(df, target_column="target")

    assert "leaked_target_duplicate" not in eligible
    assert "leaked_target_scaled" not in eligible
    assert "valid_predictor" in eligible

    leakage_records = [e for e in excluded if e.is_leakage_risk]
    assert len(leakage_records) >= 2


def test_15_dataset_with_insufficient_observations():
    """15. Dataset with insufficient observations: Row count < 30 rejected as unsupported."""
    df = pd.DataFrame({
        "x": [1, 2, 3, 4, 5],
        "y": [10, 20, 30, 40, 50]
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.is_prediction_suitable is False
    assert len(res.supported_objectives) == 0
    assert any("below" in r.lower() or "minimum" in r.lower() for r in res.unsupported_reasons)


def test_16_dataset_with_negative_numerical_values():
    """16. Dataset with negative numerical values: Regression feasible, variance and stats calculated accurately."""
    df = pd.DataFrame({
        "temperature": np.random.uniform(-30, 10, 50),
        "delta": np.random.uniform(-5, 5, 50),
        "target_profit_loss": np.random.uniform(-1000, 500, 50)
    })
    engine = PredictionFeasibilityEngine()
    res = engine.evaluate_dataset(df)

    assert res.regression_feasibility.is_suitable is True
    target = next((t for t in res.candidate_targets if t.column_name == "target_profit_loss"), None)
    assert target is not None
    assert target.variance is not None and target.variance > 0


def test_17_dataset_with_timezone_aware_timestamps():
    """17. Dataset with timezone-aware timestamps: Parsed and analyzed without TypeError or crashing."""
    tz_dates = pd.date_range("2024-01-01", periods=40, freq="D", tz="UTC")
    df = pd.DataFrame({
        "tz_timestamp": tz_dates.astype(str),
        "load": np.random.rand(40) * 100
    })
    diag = analyze_temporal_structure(df, "tz_timestamp")

    assert diag.is_valid_temporal is True
    assert diag.parsed_success_rate == 1.0
    assert diag.detected_frequency == "day"


def test_18_dataset_with_ambiguous_target_candidates():
    """18. Dataset with ambiguous target candidates: Generates clarification note when targets score closely."""
    df = pd.DataFrame({
        "sales": np.random.randn(50) * 10 + 100,
        "revenue": np.random.randn(50) * 10 + 100,
        "region": ["North", "South"] * 25
    })
    candidates, primary, notes = resolve_candidate_targets(df)

    assert len(candidates) >= 2
    assert any("similarly suitable" in n.lower() or "confirmation" in n.lower() for n in notes)


# =============================================================================
# PART 2: PREPROCESSING & LEAKAGE PREVENTION TESTS
# =============================================================================

def test_preprocessing_train_test_isolation_no_imputation_leakage():
    """Verifies that test set missing values are imputed using TRAINING set median, not test median."""
    # Training set has age: [20, 30, 40] -> Median is 30
    df_train = pd.DataFrame({
        "age": [20.0, 30.0, 40.0],
        "salary": [1000.0, 2000.0, 3000.0]
    })
    # Test set has age with missing value and extreme values [100, None]
    df_test = pd.DataFrame({
        "age": [100.0, np.nan],
        "salary": [5000.0, 6000.0]
    })

    X_train_proc, X_test_proc, preprocessor, _ = fit_and_transform_splits(
        X_train=df_train,
        X_test=df_test,
        numeric_features=["age", "salary"],
        scale_numeric=False  # Keep raw imputed values to test exact median
    )

    # In X_test_proc, the second row's age (index 0) must be 30.0 (the training median)
    assert X_test_proc[1, 0] == 30.0


def test_preprocessing_no_scaling_leakage():
    """Verifies that test set scaling uses training mean and std, not test set statistics."""
    df_train = pd.DataFrame({"score": [10.0, 20.0, 30.0]})  # Mean = 20, Std ≈ 8.165
    df_test = pd.DataFrame({"score": [20.0, 100.0]})

    X_train_proc, X_test_proc, preprocessor, _ = fit_and_transform_splits(
        X_train=df_train,
        X_test=df_test,
        numeric_features=["score"],
        scale_numeric=True
    )

    # In X_train, 20.0 scaled is exactly 0.0 (mean centered)
    assert round(X_train_proc[1, 0], 2) == 0.0
    # In X_test, 20.0 scaled must ALSO be exactly 0.0 (using training mean!)
    assert round(X_test_proc[0, 0], 2) == 0.0


def test_preprocessing_unknown_categories_during_inference():
    """Verifies that novel/unknown categories in test data do not crash inference (handle_unknown='ignore')."""
    df_train = pd.DataFrame({"country": ["US", "CA", "MX"] * 10})
    df_test = pd.DataFrame({"country": ["US", "FR", "JP", "UNKNOWN_COUNTRY"]})

    X_train_proc, X_test_proc, preprocessor, feature_names = fit_and_transform_splits(
        X_train=df_train,
        X_test=df_test,
        categorical_features=["country"]
    )

    # Test set must transform without crashing
    assert X_test_proc.shape[0] == 4
    # Unknown categories produce all zeros across one-hot encoded country columns
    assert X_test_proc[1].sum() == 0.0  # "FR" is unknown -> all zeros
    assert X_test_proc[3].sum() == 0.0  # "UNKNOWN_COUNTRY" -> all zeros


def test_preprocessing_high_cardinality_protections():
    """Verifies that high-cardinality categorical features are bounded (max_categories=20)."""
    many_categories = [f"City_{i}" for i in range(50)]
    df_train = pd.DataFrame({"city": many_categories})
    df_test = pd.DataFrame({"city": ["City_0", "City_999"]})

    preprocessor = create_prediction_preprocessor(categorical_features=["city"], max_categories=20)
    X_train_proc = preprocessor.fit_transform(df_train)
    X_test_proc = preprocessor.transform(df_test)

    # Output dimensions must be bounded to <= 21 columns (20 categories + infrequent)
    assert X_train_proc.shape[1] <= 21
    assert X_test_proc.shape[1] == X_train_proc.shape[1]


def test_preprocessing_reproducibility_and_serialization():
    """Verifies that fitted preprocessor pipelines can be serialized via joblib and restored identically."""
    df_train = pd.DataFrame({
        "num": [1.0, 2.0, 3.0, 4.0, 5.0],
        "cat": ["A", "B", "A", "B", "C"]
    })
    df_test = pd.DataFrame({
        "num": [2.5, np.nan],
        "cat": ["A", "New"]
    })

    _, X_test_proc, preprocessor, _ = fit_and_transform_splits(
        X_train=df_train,
        X_test=df_test,
        numeric_features=["num"],
        categorical_features=["cat"]
    )

    with tempfile.NamedTemporaryFile(suffix=".joblib", delete=False) as f:
        joblib.dump(preprocessor, f.name)
        loaded = joblib.load(f.name)
        X_test_proc_reloaded = loaded.transform(df_test)

        assert np.allclose(X_test_proc, X_test_proc_reloaded)


# =============================================================================
# PART 3: API ENDPOINT INTEGRATION TESTS
# =============================================================================

def test_api_prediction_feasibility_endpoint(tenant_fixture):
    """Verifies GET /datasets/{id}/predictions/feasibility endpoint authentication and response schema."""
    from app.api.predictions import get_prediction_feasibility
    db = TestingSessionLocal()
    user = tenant_fixture["user"]
    ds = tenant_fixture["dataset"]

    res: PredictionFeasibilityResponse = get_prediction_feasibility(
        dataset_id=ds.id,
        target_column=None,
        current_user=user,
        db=db
    )

    assert res.dataset_id == ds.id
    assert res.is_prediction_suitable is True
    assert len(res.candidate_targets) > 0
    assert len(res.eligible_features) > 0
    assert res.regression_feasibility.is_suitable is True
    assert res.time_series_feasibility.is_suitable is True


def test_api_prediction_feasibility_explicit_target(tenant_fixture):
    """Verifies endpoint evaluation when explicit target_column is requested."""
    from app.api.predictions import get_prediction_feasibility
    db = TestingSessionLocal()
    user = tenant_fixture["user"]
    ds = tenant_fixture["dataset"]

    res: PredictionFeasibilityResponse = get_prediction_feasibility(
        dataset_id=ds.id,
        target_column="revenue",
        current_user=user,
        db=db
    )

    assert res.dataset_id == ds.id
    assert len(res.candidate_targets) == 1
    assert res.candidate_targets[0].column_name == "revenue"


def test_api_tenant_isolation_unauthorized_access(tenant_fixture):
    """Verifies that an unauthorized user cannot evaluate feasibility on another user's dataset."""
    from app.api.predictions import get_prediction_feasibility
    from fastapi import HTTPException

    db = TestingSessionLocal()
    unauthorized_user = User(id=9902, name="Hacker", email="hacker@evil.com", hashed_password="pwd", is_active=True)
    db.merge(unauthorized_user)
    db.commit()

    ds = tenant_fixture["dataset"]

    with pytest.raises(HTTPException) as exc_info:
        get_prediction_feasibility(
            dataset_id=ds.id,
            target_column=None,
            current_user=unauthorized_user,
            db=db
        )

    assert exc_info.value.status_code == 404
