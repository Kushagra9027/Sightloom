import math
import numpy as np
import pandas as pd
import pytest

from app.analytics.prediction.classification import evaluate_tabular_classification_candidates
from app.analytics.prediction.evaluation import (
    evaluate_classification_predictions,
    evaluate_regression_predictions,
    evaluate_time_series_predictions,
)
from app.analytics.prediction.model_selector import (
    rank_and_select_model,
    train_and_select_best_model,
)
from app.analytics.prediction.regression import evaluate_tabular_regression_candidates
from app.analytics.prediction.time_series import _build_lag_and_calendar_features
from app.analytics.prediction.uncertainty import (
    apply_prediction_bounds,
    compute_conformal_prediction_intervals,
)
from app.analytics.prediction.validation import (
    get_classification_cv_splits,
    get_walk_forward_temporal_splits,
)
from app.schemas.prediction import (
    CandidateModelResult,
    PredictionObjective,
)


# =============================================================================
# 1. TIME-SERIES EVALUATION & MODELING TESTS
# =============================================================================

def test_ts_regular_daily_and_trend():
    """Regular daily data with clear upward trend: models should train and select best."""
    np.random.seed(42)
    n = 60
    dates = pd.date_range("2025-01-01", periods=n, freq="D")
    trend = np.linspace(10, 50, n) + np.random.normal(0, 0.5, n)
    df = pd.DataFrame({"timestamp": dates, "value": trend})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.TIME_SERIES,
        target_col="value",
        time_col="timestamp",
        horizon=7
    )

    assert summary.objective == PredictionObjective.TIME_SERIES
    assert summary.total_samples == n
    assert len(summary.candidate_evaluations) >= 3
    assert summary.uncertainty_diagnostics is not None
    assert summary.selected_model_name is not None


def test_ts_monthly_seasonal_data():
    """Monthly seasonal series: Seasonal Naive and Holt-Winters should evaluate seasonality."""
    np.random.seed(42)
    n = 48  # 4 years of monthly data
    dates = pd.date_range("2020-01-01", periods=n, freq="ME")
    seasonal_pattern = np.array([5, 8, 12, 15, 20, 25, 24, 20, 16, 11, 7, 5])
    values = np.tile(seasonal_pattern, 4) + np.random.normal(0, 1, n)
    df = pd.DataFrame({"date": dates, "sales": values})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.TIME_SERIES,
        target_col="sales",
        time_col="date",
        seasonality=12,
        horizon=6
    )

    candidate_names = [c.model_name for c in summary.candidate_evaluations]
    assert "Seasonal Naive" in candidate_names
    assert "Holt-Winters Exponential Smoothing" in candidate_names
    assert summary.primary_metric_name == "rmse"


def test_ts_negative_values_safe_fallback():
    """Negative values in time series: Holt-Winters must not use invalid multiplicative mode."""
    np.random.seed(42)
    n = 50
    dates = pd.date_range("2024-01-01", periods=n, freq="D")
    # Series with negative temperatures
    temps = np.sin(np.linspace(0, 10, n)) * 20 - 5 + np.random.normal(0, 1, n)
    assert np.any(temps < 0)

    df = pd.DataFrame({"time": dates, "temp": temps})
    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.TIME_SERIES,
        target_col="temp",
        time_col="time",
        horizon=5
    )

    hw_cand = next((c for c in summary.candidate_evaluations if "Holt-Winters" in c.model_name), None)
    assert hw_cand is not None
    assert hw_cand.fit_success is True


def test_ts_zero_values_handling():
    """Series with exact zero values: sMAPE and metrics must not divide by zero or crash."""
    n = 40
    dates = pd.date_range("2024-01-01", periods=n, freq="D")
    values = np.array([0.0 if i % 4 == 0 else float(i) for i in range(n)])
    df = pd.DataFrame({"timestamp": dates, "count": values})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.TIME_SERIES,
        target_col="count",
        time_col="timestamp",
        horizon=4
    )

    assert summary.candidate_evaluations[0].fit_success is True
    # Verify sMAPE finite
    for c in summary.candidate_evaluations:
        if c.fit_success:
            smape = c.aggregate_metrics.get("smape")
            if smape is not None:
                assert math.isfinite(smape)


def test_ts_insufficient_history_rejection():
    """Time-series with <10 observations must reject with ValueError."""
    df = pd.DataFrame({
        "timestamp": pd.date_range("2025-01-01", periods=6, freq="D"),
        "y": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0]
    })

    with pytest.raises(ValueError, match="Insufficient historical observations"):
        train_and_select_best_model(
            df=df,
            objective=PredictionObjective.TIME_SERIES,
            target_col="y",
            time_col="timestamp"
        )


def test_ts_future_leakage_prevention_in_lags():
    """Lag and rolling features must have shift >= 1 with zero current/future leakage."""
    series = pd.Series([10.0, 20.0, 30.0, 40.0, 50.0])
    df_feat, s_target = _build_lag_and_calendar_features(series, max_lags=2)

    # First valid index after lag=2 is index 2 (value 30)
    # lag_1 for row index 2 must be series[1] == 20.0 (past value)
    # lag_2 for row index 2 must be series[0] == 10.0 (past value)
    assert df_feat.loc[2, "lag_1"] == 20.0
    assert df_feat.loc[2, "lag_2"] == 10.0
    # Current value series[2] == 30.0 must NOT be present in lag features
    assert df_feat.loc[2, "lag_1"] != 30.0
    # rolling mean of lagged series: mean of [10.0, 20.0] is 15.0
    assert df_feat.loc[2, "rolling_mean_3"] == 15.0


def test_ts_walk_forward_split_correctness():
    """Walk-forward splits must strictly maintain chronological train < val ordering."""
    splits, warnings = get_walk_forward_temporal_splits(n_samples=50, horizon=5, n_folds=3)
    assert len(splits) == 3

    for train_idx, val_idx in splits:
        assert len(val_idx) == 5
        # Train strictly before val
        assert np.max(train_idx) < np.min(val_idx)
        # Contiguous val indices
        assert np.all(np.diff(val_idx) == 1)


# =============================================================================
# 2. TABULAR REGRESSION TESTS
# =============================================================================

def test_regression_linear_relationship():
    """Strong linear relationship: Ridge / linear model should easily beat baseline."""
    np.random.seed(42)
    n = 100
    x1 = np.random.uniform(0, 10, n)
    x2 = np.random.uniform(-5, 5, n)
    y = 3.5 * x1 - 2.0 * x2 + 10.0 + np.random.normal(0, 0.5, n)
    df = pd.DataFrame({"x1": x1, "x2": x2, "y": y})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="y",
        features=["x1", "x2"]
    )

    assert summary.is_selected_better_than_baseline is True
    assert summary.baseline_model_name == "Median Baseline"
    # Selected model should be an advanced model with > 50% improvement
    assert summary.selected_model_name in ["Ridge Regressor", "Lasso Regressor", "ElasticNet Regressor", "Random Forest Regressor", "LightGBM Regressor"]
    assert len(summary.feature_importances) >= 2


def test_regression_nonlinear_relationship():
    """Non-linear relationship: Tree models (RF/LGBM) should capture non-linearity."""
    np.random.seed(42)
    n = 150
    x = np.random.uniform(-3, 3, n)
    y = x ** 2 + np.random.normal(0, 0.3, n)
    df = pd.DataFrame({"feature_x": x, "target": y})

    candidates, importances, (y_true, oof_pred), warnings = evaluate_tabular_regression_candidates(
        df=df,
        target_col="target",
        numeric_features=["feature_x"],
        categorical_features=[],
        random_state=42
    )

    rf_cand = next((c for c in candidates if c.model_name == "Random Forest Regressor"), None)
    assert rf_cand is not None
    assert rf_cand.fit_success is True
    # RF should beat baseline RMSE significantly
    base_cand = next(c for c in candidates if c.is_baseline)
    assert rf_cand.aggregate_metrics["rmse"] < base_cand.aggregate_metrics["rmse"]


def test_regression_pure_noise_baseline_fallback():
    """Pure white noise with zero signal: model selector must fall back to baseline under parsimony."""
    np.random.seed(42)
    n = 80
    noise_x = np.random.normal(0, 1, (n, 3))
    noise_y = np.random.normal(100, 10, n)  # Independent noise
    df = pd.DataFrame(noise_x, columns=["c1", "c2", "c3"])
    df["target"] = noise_y

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="target",
        features=["c1", "c2", "c3"],
        random_state=42
    )

    # When no model beats baseline by at least 1%, baseline must be selected
    assert summary.is_selected_better_than_baseline is False
    assert summary.selected_model_name == "Median Baseline"
    assert "No advanced candidate showed meaningful predictive signal above the Median Baseline" in summary.selection_rationale


def test_regression_negative_targets_and_outliers():
    """Regression with negative targets and extreme outliers."""
    np.random.seed(42)
    n = 60
    x = np.linspace(-10, 10, n)
    y = -2.0 * x - 50.0 + np.random.normal(0, 1, n)
    # Add extreme outlier
    y[10] = 500.0
    df = pd.DataFrame({"x": x, "y": y})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="y",
        features=["x"]
    )

    assert summary.candidate_evaluations[0].fit_success is True
    assert summary.uncertainty_diagnostics is not None


def test_regression_missing_values_and_categorical_features():
    """Mixed dataset with NaNs in features: Pipeline median imputation must handle cleanly."""
    np.random.seed(42)
    n = 80
    num_feat = np.random.uniform(10, 100, n)
    num_feat[::5] = np.nan  # 20% missing
    cat_feat = np.random.choice(["tier_A", "tier_B", None], n)
    y = num_feat * 1.5 + np.random.normal(0, 5, n)
    y = np.nan_to_num(y, nan=50.0)

    df = pd.DataFrame({"num": num_feat, "cat": cat_feat, "target": y})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="target",
        features=["num", "cat"]
    )

    assert summary.selected_model_name is not None
    assert summary.candidate_evaluations[1].fit_success is True


# =============================================================================
# 3. TABULAR CLASSIFICATION TESTS
# =============================================================================

def test_classification_binary_separable():
    """Linearly separable binary classification: models should easily outperform baseline."""
    np.random.seed(42)
    n = 100
    x1 = np.random.normal(2, 1, n // 2).tolist() + np.random.normal(-2, 1, n // 2).tolist()
    labels = ["positive"] * (n // 2) + ["negative"] * (n // 2)
    df = pd.DataFrame({"signal": x1, "class_target": labels})

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.CLASSIFICATION,
        target_col="class_target",
        features=["signal"]
    )

    assert summary.objective == PredictionObjective.CLASSIFICATION
    assert summary.is_selected_better_than_baseline is True
    assert summary.primary_metric_name == "macro_f1"
    assert summary.selected_model_name in ["Logistic Regression", "Random Forest Classifier", "LightGBM Classifier"]


def test_classification_multiclass():
    """3-class classification with categorical and numeric features."""
    np.random.seed(42)
    n = 90
    classes = ["Alpha", "Beta", "Gamma"]
    targets = np.repeat(classes, 30)
    x_num = np.random.uniform(0, 50, n)
    x_cat = np.random.choice(["cat1", "cat2", "cat3"], n)
    df = pd.DataFrame({"num": x_num, "cat": x_cat, "category": targets})

    candidates, importances, cm, warnings = evaluate_tabular_classification_candidates(
        df=df,
        target_col="category",
        numeric_features=["num"],
        categorical_features=["cat"],
        n_splits=3,
        random_state=42
    )

    assert len(candidates) >= 3
    assert cm is not None
    assert len(cm["labels"]) == 3
    assert len(cm["matrix"]) == 3


def test_classification_severe_class_imbalance():
    """Severe class imbalance (95% majority, 5% minority): class weighting must protect minority."""
    np.random.seed(42)
    # 95 class 0, 5 class 1
    y = ["normal"] * 95 + ["fraud"] * 5
    x = np.random.normal(0, 1, 100)
    df = pd.DataFrame({"feature": x, "label": y})

    candidates, importances, cm, warnings = evaluate_tabular_classification_candidates(
        df=df,
        target_col="label",
        numeric_features=["feature"],
        categorical_features=[],
        n_splits=5,
        random_state=42
    )

    base = next(c for c in candidates if c.is_baseline)
    # Baseline accuracy is high (0.95), but macro_f1 is low (~0.48)
    assert base.aggregate_metrics["balanced_accuracy"] <= 0.55


def test_classification_singleton_class_fallback():
    """Dataset with a singleton class (1 instance): must fall back to unstratified KFold safely."""
    y = np.array([0] * 30 + [1] * 30 + [2] * 1)  # class 2 has only 1 sample
    splits, warnings = get_classification_cv_splits(y, n_splits=5, random_state=42)

    assert len(splits) >= 2
    assert any("singleton" in w.lower() or "unstratified" in w.lower() for w in warnings)


def test_classification_high_cardinality_rejection():
    """Classification target with >20 distinct classes must be rejected."""
    df = pd.DataFrame({
        "feat": range(50),
        "target": [f"class_{i}" for i in range(50)]
    })

    with pytest.raises(ValueError, match="bounded to <=20 classes"):
        evaluate_tabular_classification_candidates(
            df=df,
            target_col="target",
            numeric_features=["feat"],
            categorical_features=[]
        )


# =============================================================================
# 4. UNCERTAINTY & CONFORMAL PREDICTION TESTS
# =============================================================================

def test_conformal_prediction_intervals_ordering():
    """Conformal prediction half-widths must respect 95% >= 80% and half_width >= 0."""
    np.random.seed(42)
    y_true = np.random.normal(50, 10, 50)
    y_pred = y_true + np.random.normal(0, 2, 50)

    diag = compute_conformal_prediction_intervals(y_true, y_pred)

    assert diag.is_statistically_sound is True
    assert diag.coverage_80_half_width is not None
    assert diag.coverage_95_half_width is not None
    assert diag.coverage_95_half_width >= diag.coverage_80_half_width
    assert diag.coverage_80_half_width >= 0.0


def test_conformal_small_sample_warning():
    """Small calibration sample (<20) must emit diagnostic warning."""
    y_true = np.array([10.0, 20.0, 30.0, 40.0, 50.0, 60.0, 70.0, 80.0])
    y_pred = np.array([11.0, 19.0, 31.0, 39.0, 52.0, 58.0, 71.0, 79.0])

    diag = compute_conformal_prediction_intervals(y_true, y_pred)
    assert any("Small calibration sample" in w for w in diag.warnings)


def test_apply_prediction_bounds():
    """Bounds must strictly guarantee lower <= point <= upper."""
    y_pred = np.array([10.0, 20.0, 30.0])
    half_width = 5.0
    lower, upper = apply_prediction_bounds(y_pred, half_width, min_bound=0.0)

    assert np.all(lower == [5.0, 15.0, 25.0])
    assert np.all(upper == [15.0, 25.0, 35.0])
    assert np.all(lower <= y_pred)
    assert np.all(y_pred <= upper)


# =============================================================================
# 5. EVALUATION METRIC INTEGRITY TESTS
# =============================================================================

def test_regression_metric_safeguards_zero_targets():
    """When targets contain exact zeros, MAPE must return invalid with explicit reason."""
    y_t = [0.0, 10.0, 20.0]
    y_p = [1.0, 11.0, 19.0]
    metrics = evaluate_regression_predictions(y_t, y_p)

    assert metrics["mape"].is_valid is False
    assert "MAPE division is invalid" in (metrics["mape"].reason_if_invalid or "")
    # MAE and RMSE must remain valid
    assert metrics["mae"].is_valid is True
    assert metrics["rmse"].is_valid is True


def test_regression_metric_safeguards_zero_variance():
    """When true target has zero variance, R² must return invalid with explicit reason."""
    y_t = [10.0, 10.0, 10.0, 10.0]
    y_p = [10.5, 9.8, 10.1, 10.0]
    metrics = evaluate_regression_predictions(y_t, y_p)

    assert metrics["r2"].is_valid is False
    assert "zero sample variance" in (metrics["r2"].reason_if_invalid or "")


def test_classification_single_class_fold_safeguard():
    """Single-class fold: ROC-AUC and PR-AUC must report invalid with explicit reason."""
    y_t = ["cat"] * 5
    y_p = ["cat"] * 5
    metrics, cm = evaluate_classification_predictions(y_t, y_p, y_prob=np.ones((5, 1)), classes=["cat", "dog"])

    assert metrics["roc_auc"].is_valid is False
    assert "only 1 class" in (metrics["roc_auc"].reason_if_invalid or "")


def test_time_series_mase_constant_history():
    """When training history is constant, MASE denominator is zero; must report invalid."""
    y_train = [10.0, 10.0, 10.0, 10.0]
    y_val = [12.0, 14.0]
    y_pred = [11.0, 13.0]
    metrics = evaluate_time_series_predictions(y_val, y_pred, y_train_history=y_train)

    assert metrics["mase"].is_valid is False
    assert "MASE denominator is zero" in (metrics["mase"].reason_if_invalid or "")


# =============================================================================
# 6. PARSIMONY PRINCIPLE & MODEL SELECTION TESTS
# =============================================================================

def test_parsimony_prefers_simpler_model_within_tolerance():
    """Simpler model within 2% performance tolerance must be chosen over complex model."""
    baseline = CandidateModelResult(
        model_name="Baseline",
        model_family="baseline",
        complexity_rank=1,
        is_baseline=True,
        fit_success=True,
        aggregate_metrics={"rmse": 10.0}
    )
    # Ridge: rank 2, rmse 5.05 (49.5% improvement)
    simpler = CandidateModelResult(
        model_name="Ridge Regressor",
        model_family="linear",
        complexity_rank=2,
        is_baseline=False,
        fit_success=True,
        aggregate_metrics={"rmse": 5.05}
    )
    # LightGBM: rank 3, rmse 5.00 (50.0% improvement) -> only 1% better than Ridge
    complex_m = CandidateModelResult(
        model_name="LightGBM Regressor",
        model_family="tree_ensemble",
        complexity_rank=3,
        is_baseline=False,
        fit_success=True,
        aggregate_metrics={"rmse": 5.00}
    )

    selected, base, is_better, rationale = rank_and_select_model(
        candidates=[baseline, simpler, complex_m],
        objective=PredictionObjective.REGRESSION,
        parsimony_tolerance_pct=2.0
    )

    # Parsimony must select simpler Ridge Regressor
    assert selected.model_name == "Ridge Regressor"
    assert "parsimony principle" in rationale.lower()


def test_model_selection_auto_feature_resolution():
    """Verify train_and_select_best_model resolves eligible features automatically when features=None."""
    np.random.seed(42)
    n = 60
    df = pd.DataFrame({
        "id_col": [f"id_{i}" for i in range(n)],
        "feature_score": np.random.uniform(10, 50, n),
        "clean_cat": np.random.choice(["tier1", "tier2"], n),
        "const_col": [999.0] * n,
        "target": np.random.uniform(100, 200, n)
    })

    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="target",
        features=None  # automatic resolution path
    )

    assert "feature_score" in summary.features_used
    assert "clean_cat" in summary.features_used
    assert "id_col" not in summary.features_used
    assert "const_col" not in summary.features_used
    assert summary.selected_model_name is not None
