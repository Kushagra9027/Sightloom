import logging
import time
from typing import Dict, List, Optional, Tuple
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from statsmodels.tsa.holtwinters import ExponentialSmoothing, SimpleExpSmoothing

from app.analytics.prediction.evaluation import evaluate_time_series_predictions
from app.analytics.prediction.training_utils import (
    DEFAULT_MAX_DEPTH,
    DEFAULT_N_ESTIMATORS,
    DEFAULT_RANDOM_STATE,
    safe_float,
)
from app.analytics.prediction.validation import get_walk_forward_temporal_splits
from app.schemas.prediction import (
    CandidateModelResult,
    FeatureImportanceItem,
    FoldEvaluationResult,
    MetricScore,
)

logger = logging.getLogger(__name__)


def _build_lag_and_calendar_features(
    series: pd.Series,
    dt_series: Optional[pd.Series] = None,
    max_lags: int = 7
) -> Tuple[pd.DataFrame, pd.Series]:
    """
    Constructs leakage-safe lag, rolling, and calendar features for time-series forecasting.
    
    CRITICAL LEAKAGE REQUIREMENT:
    All lags and rolling statistics MUST be strictly lagged (shift >= 1).
    Zero current or future information is permitted in feature rows.
    """
    df_feat = pd.DataFrame(index=series.index)

    # 1. Historical lags (strictly shift >= 1)
    for lag in range(1, max_lags + 1):
        df_feat[f"lag_{lag}"] = series.shift(lag)

    # 2. Rolling statistics (strictly lagged with shift(1))
    lagged_series = series.shift(1)
    df_feat["rolling_mean_3"] = lagged_series.rolling(window=3, min_periods=1).mean()
    if max_lags >= 7:
        df_feat["rolling_mean_7"] = lagged_series.rolling(window=7, min_periods=1).mean()
        df_feat["rolling_std_7"] = lagged_series.rolling(window=7, min_periods=2).std().fillna(0.0)

    # 3. Calendar features
    if dt_series is not None:
        try:
            dt_col = pd.to_datetime(dt_series, errors="coerce")
            try:
                df_feat["dayofweek"] = dt_col.dt.day_of_week.fillna(0).astype(int)
            except (AttributeError, Exception):
                df_feat["dayofweek"] = dt_col.dt.dayofweek.fillna(0).astype(int)
            df_feat["month"] = dt_col.dt.month.fillna(1).astype(int)
            df_feat["day"] = dt_col.dt.day.fillna(1).astype(int)
        except Exception:
            pass

    # Drop initial rows with NaNs from lags
    valid_rows = ~df_feat.isna().any(axis=1)
    return df_feat[valid_rows], series[valid_rows]


def evaluate_time_series_candidates(
    df: pd.DataFrame,
    target_col: str,
    time_col: Optional[str] = None,
    horizon: Optional[int] = None,
    seasonality: int = 1,
    random_state: int = DEFAULT_RANDOM_STATE,
    n_folds: int = 3
) -> Tuple[List[CandidateModelResult], List[FeatureImportanceItem], List[np.ndarray], List[str]]:
    """
    Evaluates time-series forecasting models using chronological walk-forward backtesting.
    Random shuffling is strictly prohibited.
    
    Candidates:
    1. Naive Last-Value Baseline
    2. Seasonal Naive Baseline (if seasonality >= 2)
    3. Holt-Winters Exponential Smoothing (additive/multiplicative with safe fallbacks)
    4. Lag-based Regression (LightGBM / Random Forest)
    
    Returns:
        (candidate_results, feature_importances, fold_residuals_for_uncertainty, warnings)
    """
    warnings: List[str] = []

    # 1. Clean and order chronologically
    work_df = df.copy()
    if time_col and time_col in work_df.columns:
        try:
            work_df["__parsed_time__"] = pd.to_datetime(work_df[time_col], errors="coerce", utc=True)
            work_df = work_df.sort_values(by="__parsed_time__").reset_index(drop=True)
        except Exception:
            warnings.append("Time column parsing failed; preserving original DataFrame order.")
    
    # Clean target
    clean_target = pd.to_numeric(work_df[target_col], errors="coerce")
    valid_mask = clean_target.notna() & np.isfinite(clean_target)
    work_df = work_df[valid_mask].reset_index(drop=True)
    y_clean = pd.to_numeric(work_df[target_col]).values
    n_samples = len(y_clean)

    if n_samples < 10:
        raise ValueError(f"Insufficient historical observations ({n_samples}) for time-series modeling.")

    # Determine forecast horizon
    h = horizon if (horizon is not None and horizon >= 1) else max(1, min(14, n_samples // 10))

    # 2. Chronological walk-forward splits
    cv_splits, split_warnings = get_walk_forward_temporal_splits(
        n_samples=n_samples,
        horizon=h,
        n_folds=n_folds
    )
    warnings.extend(split_warnings)

    candidate_results: List[CandidateModelResult] = []
    residuals_by_model: Dict[str, List[np.ndarray]] = {}

    # Define candidate model runners
    model_names = ["Naive Last-Value"]
    if seasonality >= 2:
        model_names.append("Seasonal Naive")
    model_names.append("Holt-Winters Exponential Smoothing")
    model_names.append("Lag-based LightGBM")

    for m in model_names:
        residuals_by_model[m] = []

    # -------------------------------------------------------------------------
    # Candidate 1: Naive Last-Value Baseline
    # -------------------------------------------------------------------------
    t0 = time.perf_counter()
    naive_folds: List[FoldEvaluationResult] = []
    for f_idx, (train_idx, val_idx) in enumerate(cv_splits):
        y_train = y_clean[train_idx]
        y_val = y_clean[val_idx]

        # Predict the last observed value across the entire horizon
        last_val = y_train[-1]
        y_pred = np.full(len(val_idx), last_val, dtype=float)

        res = y_val - y_pred
        residuals_by_model["Naive Last-Value"].append(res)

        f_metrics = evaluate_time_series_predictions(
            y_true=y_val,
            y_pred=y_pred,
            y_train_history=y_train,
            seasonality=seasonality
        )
        naive_folds.append(FoldEvaluationResult(
            fold_index=f_idx,
            train_size=len(train_idx),
            val_size=len(val_idx),
            metrics={k: v.value for k, v in f_metrics.items()}
        ))

    elapsed_naive = round(time.perf_counter() - t0, 4)
    candidate_results.append(_aggregate_ts_fold_results(
        model_name="Naive Last-Value",
        model_family="baseline",
        complexity=1,
        is_baseline=True,
        fold_results=naive_folds,
        elapsed=elapsed_naive
    ))

    # -------------------------------------------------------------------------
    # Candidate 2: Seasonal Naive Baseline (if seasonality >= 2)
    # -------------------------------------------------------------------------
    if seasonality >= 2:
        t0 = time.perf_counter()
        snaive_folds: List[FoldEvaluationResult] = []
        for f_idx, (train_idx, val_idx) in enumerate(cv_splits):
            y_train = y_clean[train_idx]
            y_val = y_clean[val_idx]

            # Seasonal forecast repeating last seasonal cycle
            y_pred = np.zeros(len(val_idx), dtype=float)
            for step in range(len(val_idx)):
                # Cycle backwards by seasonality
                back_idx = -(seasonality - (step % seasonality))
                y_pred[step] = y_train[back_idx] if len(y_train) >= abs(back_idx) else y_train[-1]

            res = y_val - y_pred
            residuals_by_model["Seasonal Naive"].append(res)

            f_metrics = evaluate_time_series_predictions(
                y_true=y_val,
                y_pred=y_pred,
                y_train_history=y_train,
                seasonality=seasonality
            )
            snaive_folds.append(FoldEvaluationResult(
                fold_index=f_idx,
                train_size=len(train_idx),
                val_size=len(val_idx),
                metrics={k: v.value for k, v in f_metrics.items()}
            ))

        elapsed_snaive = round(time.perf_counter() - t0, 4)
        candidate_results.append(_aggregate_ts_fold_results(
            model_name="Seasonal Naive",
            model_family="baseline",
            complexity=1,
            is_baseline=True,
            fold_results=snaive_folds,
            elapsed=elapsed_snaive
        ))

    # -------------------------------------------------------------------------
    # Candidate 3: Holt-Winters Exponential Smoothing
    # -------------------------------------------------------------------------
    t0 = time.perf_counter()
    hw_folds: List[FoldEvaluationResult] = []
    hw_failed = False
    hw_err = None

    for f_idx, (train_idx, val_idx) in enumerate(cv_splits):
        y_train = y_clean[train_idx]
        y_val = y_clean[val_idx]

        try:
            # Check if seasonal fitting is mathematically supported
            use_season = (seasonality >= 2 and len(y_train) >= 2 * seasonality)
            # Safe trend/seasonality configuration (additive protects negative values)
            trend_type = "add"
            season_type = "add" if use_season else None

            if use_season:
                hw_model = ExponentialSmoothing(
                    y_train,
                    trend=trend_type,
                    seasonal=season_type,
                    seasonal_periods=seasonality,
                    initialization_method="estimated"
                ).fit(optimized=True)
            else:
                hw_model = ExponentialSmoothing(
                    y_train,
                    trend=trend_type,
                    initialization_method="estimated"
                ).fit(optimized=True)

            y_pred = hw_model.forecast(len(val_idx))
            # Fallback if forecast contains NaNs
            if np.isnan(y_pred).any():
                y_pred = np.full(len(val_idx), y_train[-1])

            res = y_val - y_pred
            residuals_by_model["Holt-Winters Exponential Smoothing"].append(res)

            f_metrics = evaluate_time_series_predictions(
                y_true=y_val,
                y_pred=y_pred,
                y_train_history=y_train,
                seasonality=seasonality
            )
            hw_folds.append(FoldEvaluationResult(
                fold_index=f_idx,
                train_size=len(train_idx),
                val_size=len(val_idx),
                metrics={k: v.value for k, v in f_metrics.items()}
            ))
        except Exception:
            # Fallback to Simple Exponential Smoothing
            try:
                ses_model = SimpleExpSmoothing(y_train, initialization_method="estimated").fit(optimized=True)
                y_pred = ses_model.forecast(len(val_idx))
                res = y_val - y_pred
                residuals_by_model["Holt-Winters Exponential Smoothing"].append(res)
                f_metrics = evaluate_time_series_predictions(y_val, y_pred, y_train, seasonality)
                hw_folds.append(FoldEvaluationResult(
                    fold_index=f_idx,
                    train_size=len(train_idx),
                    val_size=len(val_idx),
                    metrics={k: v.value for k, v in f_metrics.items()},
                    warnings=["Fell back to Simple Exponential Smoothing due to convergence constraint."]
                ))
            except Exception as e_inner:
                hw_failed = True
                hw_err = str(e_inner)
                logger.warning(f"Exponential smoothing failed on fold {f_idx}: {e_inner}")
                break

    elapsed_hw = round(time.perf_counter() - t0, 4)
    if hw_failed or not hw_folds:
        candidate_results.append(CandidateModelResult(
            model_name="Holt-Winters Exponential Smoothing",
            model_family="statistical_time_series",
            complexity_rank=2,
            fit_success=False,
            error_message=hw_err or "Exponential Smoothing convergence error.",
            training_time_seconds=elapsed_hw
        ))
    else:
        candidate_results.append(_aggregate_ts_fold_results(
            model_name="Holt-Winters Exponential Smoothing",
            model_family="statistical_time_series",
            complexity=2,
            is_baseline=False,
            fold_results=hw_folds,
            elapsed=elapsed_hw
        ))

    # -------------------------------------------------------------------------
    # Candidate 4: Lag-based Regression (LightGBM / Random Forest)
    # -------------------------------------------------------------------------
    t0 = time.perf_counter()
    lgb_folds: List[FoldEvaluationResult] = []
    lgb_failed = False
    lgb_err = None
    feature_importances: List[FeatureImportanceItem] = []

    # Determine max lags
    max_lags = min(14, max(3, seasonality if seasonality >= 2 else 7))
    dt_series = work_df["__parsed_time__"] if "__parsed_time__" in work_df.columns else None

    # Pre-build lag features across the whole series
    df_features, s_targets = _build_lag_and_calendar_features(
        series=pd.Series(y_clean),
        dt_series=dt_series,
        max_lags=max_lags
    )

    feature_col_names = list(df_features.columns)

    for f_idx, (train_idx, val_idx) in enumerate(cv_splits):
        try:
            # Map original indices to feature matrix indices
            train_feat_mask = df_features.index.isin(train_idx)
            val_feat_mask = df_features.index.isin(val_idx)

            if not np.any(train_feat_mask) or not np.any(val_feat_mask):
                continue

            X_tr = df_features.loc[train_feat_mask]
            y_tr = s_targets.loc[train_feat_mask].values
            X_v = df_features.loc[val_feat_mask]
            y_v = s_targets.loc[val_feat_mask].values

            # Initialize regressor (LightGBM or Random Forest fallback)
            try:
                reg = lgb.LGBMRegressor(
                    n_estimators=DEFAULT_N_ESTIMATORS,
                    max_depth=DEFAULT_MAX_DEPTH,
                    random_state=random_state,
                    verbose=-1,
                    n_jobs=1
                )
                reg.fit(X_tr, y_tr)
            except Exception:
                reg = RandomForestRegressor(
                    n_estimators=DEFAULT_N_ESTIMATORS,
                    max_depth=DEFAULT_MAX_DEPTH,
                    random_state=random_state,
                    n_jobs=1
                )
                reg.fit(X_tr, y_tr)

            # Direct prediction on held-out validation features
            y_pred = np.asarray(reg.predict(X_v), dtype=float)

            res = y_v - y_pred
            residuals_by_model["Lag-based LightGBM"].append(res)

            f_metrics = evaluate_time_series_predictions(
                y_true=y_v,
                y_pred=y_pred,
                y_train_history=y_tr,
                seasonality=seasonality
            )
            lgb_folds.append(FoldEvaluationResult(
                fold_index=f_idx,
                train_size=len(X_tr),
                val_size=len(X_v),
                metrics={k: v.value for k, v in f_metrics.items()}
            ))
        except Exception as e:
            lgb_failed = True
            lgb_err = str(e)
            logger.warning(f"Lag-based model failed on fold {f_idx}: {e}")
            break

    elapsed_lgb = round(time.perf_counter() - t0, 4)
    if lgb_failed or not lgb_folds:
        candidate_results.append(CandidateModelResult(
            model_name="Lag-based LightGBM",
            model_family="lagged_ml",
            complexity_rank=3,
            fit_success=False,
            error_message=lgb_err or "Lag-based regression failed.",
            training_time_seconds=elapsed_lgb
        ))
    else:
        candidate_results.append(_aggregate_ts_fold_results(
            model_name="Lag-based LightGBM",
            model_family="lagged_ml",
            complexity=3,
            is_baseline=False,
            fold_results=lgb_folds,
            elapsed=elapsed_lgb
        ))

        # Extract feature importances on full series fit
        try:
            full_reg = lgb.LGBMRegressor(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                verbose=-1,
                n_jobs=1
            )
            full_reg.fit(df_features, s_targets.values)
            importances = full_reg.feature_importances_
            sum_imp = float(np.sum(importances)) if np.sum(importances) > 0 else 1.0
            for name, imp in zip(feature_col_names, importances):
                feature_importances.append(FeatureImportanceItem(
                    feature_name=name,
                    importance_score=safe_float(float(imp) / sum_imp) or 0.0,
                    method="tree_importance"
                ))
            feature_importances.sort(key=lambda item: item.importance_score, reverse=True)
        except Exception as e:
            logger.warning(f"Lag feature importance extraction failed: {e}")

    # Determine top model residuals for uncertainty estimation
    top_model_name = "Naive Last-Value"
    valid_ts = [c for c in candidate_results if c.fit_success]
    if valid_ts:
        top_model_name = min(
            valid_ts,
            key=lambda c: c.aggregate_metrics.get("rmse") or float("inf")
        ).model_name

    top_residuals = residuals_by_model.get(top_model_name, [])

    return candidate_results, feature_importances, top_residuals, warnings


def _aggregate_ts_fold_results(
    model_name: str,
    model_family: str,
    complexity: int,
    is_baseline: bool,
    fold_results: List[FoldEvaluationResult],
    elapsed: float
) -> CandidateModelResult:
    """Helper aggregating fold results into a candidate model result."""
    all_metric_keys = fold_results[0].metrics.keys()
    agg_metrics: Dict[str, Optional[float]] = {}
    metric_stds: Dict[str, Optional[float]] = {}
    metric_details: Dict[str, MetricScore] = {}

    for k in all_metric_keys:
        vals: List[float] = [float(v) for f in fold_results if (v := f.metrics.get(k)) is not None]
        if vals:
            agg_metrics[k] = safe_float(float(np.mean(vals)))
            metric_stds[k] = safe_float(float(np.std(vals)))
            metric_details[k] = MetricScore(name=k, value=agg_metrics[k], is_valid=True)
        else:
            agg_metrics[k] = None
            metric_stds[k] = None
            metric_details[k] = MetricScore(
                name=k,
                value=None,
                is_valid=False,
                reason_if_invalid="Metric was invalid across all validation folds."
            )

    return CandidateModelResult(
        model_name=model_name,
        model_family=model_family,
        is_baseline=is_baseline,
        complexity_rank=complexity,
        fit_success=True,
        training_time_seconds=elapsed,
        aggregate_metrics=agg_metrics,
        metric_std_devs=metric_stds,
        metric_details=metric_details,
        fold_results=fold_results
    )
