import logging
import time
from typing import Any, Dict, List, Optional, Tuple
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.dummy import DummyRegressor
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import ElasticNet, Lasso, Ridge

from app.analytics.prediction.evaluation import evaluate_regression_predictions
from app.analytics.prediction.preprocessing import create_prediction_preprocessor
from app.analytics.prediction.training_utils import (
    DEFAULT_MAX_DEPTH,
    DEFAULT_N_ESTIMATORS,
    DEFAULT_RANDOM_STATE,
    safe_float,
)
from app.analytics.prediction.validation import get_regression_cv_splits
from app.schemas.prediction import (
    CandidateModelResult,
    FeatureImportanceItem,
    FoldEvaluationResult,
    MetricScore,
)

logger = logging.getLogger(__name__)


def _create_regression_model_instances(random_state: int = DEFAULT_RANDOM_STATE) -> List[Tuple[str, str, int, Any]]:
    """
    Returns list of candidate model specifications:
    (model_name, model_family, complexity_rank, estimator_instance)
    Ordered from simplest baseline to most complex tree ensemble.
    """
    candidates = [
        ("Median Baseline", "baseline", 1, DummyRegressor(strategy="median")),
        ("Ridge Regressor", "linear", 2, Ridge(alpha=1.0, random_state=random_state)),
        ("Lasso Regressor", "linear", 2, Lasso(alpha=0.1, random_state=random_state)),
        ("ElasticNet Regressor", "linear", 2, ElasticNet(alpha=0.1, l1_ratio=0.5, random_state=random_state)),
        (
            "Random Forest Regressor",
            "tree_ensemble",
            3,
            RandomForestRegressor(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                n_jobs=1
            )
        )
    ]

    # Add LightGBM Regressor safely
    try:
        lgb_model = lgb.LGBMRegressor(
            n_estimators=DEFAULT_N_ESTIMATORS,
            max_depth=DEFAULT_MAX_DEPTH,
            random_state=random_state,
            verbose=-1,
            n_jobs=1
        )
        candidates.append(("LightGBM Regressor", "tree_ensemble", 3, lgb_model))
    except Exception as e:
        logger.warning(f"LightGBM Regressor could not be initialized: {e}")

    return candidates


def evaluate_tabular_regression_candidates(
    df: pd.DataFrame,
    target_col: str,
    numeric_features: List[str],
    categorical_features: List[str],
    random_state: int = DEFAULT_RANDOM_STATE,
    n_splits: int = 5
) -> Tuple[List[CandidateModelResult], List[FeatureImportanceItem], Tuple[np.ndarray, np.ndarray], List[str]]:
    """
    Evaluates regression candidates with strict out-of-sample cross-validation.
    
    LEAKAGE PREVENTION:
    - Preprocessing (imputation, scaling, one-hot encoding) is fitted inside each fold on X_train.
    - Evaluation metrics are computed strictly on X_val.
    
    Returns:
        (candidate_results, feature_importances, (oof_y_true, oof_y_pred_best), warnings)
    """
    warnings: List[str] = []
    features = list(numeric_features) + list(categorical_features)

    # 1. Clean dataset for target validity
    clean_df = df.dropna(subset=[target_col]).copy()
    y_raw = pd.to_numeric(clean_df[target_col], errors="coerce").values
    valid_y_mask = np.isfinite(y_raw)
    clean_df = clean_df.iloc[valid_y_mask].copy()
    y_clean = y_raw[valid_y_mask]

    n_samples = len(clean_df)
    if n_samples < 5:
        raise ValueError(f"Insufficient valid observations ({n_samples}) for regression modeling.")

    # 2. Cross-validation partition
    cv_splits, split_warnings = get_regression_cv_splits(
        n_samples=n_samples,
        n_splits=n_splits,
        random_state=random_state
    )
    warnings.extend(split_warnings)

    model_specs = _create_regression_model_instances(random_state=random_state)
    candidate_results: List[CandidateModelResult] = []

    # Store out-of-fold predictions for calibration
    oof_predictions_by_model: Dict[str, np.ndarray] = {
        name: np.full(n_samples, np.nan, dtype=float) for name, _, _, _ in model_specs
    }

    # 3. Evaluate each candidate across CV folds
    for model_name, model_family, complexity, estimator in model_specs:
        t0 = time.perf_counter()
        fold_results: List[FoldEvaluationResult] = []
        model_failed = False
        fail_reason = None

        for fold_idx, (train_idx, val_idx) in enumerate(cv_splits):
            X_train = clean_df.iloc[train_idx][features]
            y_train = y_clean[train_idx]
            X_val = clean_df.iloc[val_idx][features]
            y_val = y_clean[val_idx]

            try:
                # Preprocessing fitted strictly on train partition
                preprocessor = create_prediction_preprocessor(
                    numeric_features=numeric_features,
                    categorical_features=categorical_features,
                    scale_numeric=True
                )
                X_train_proc = preprocessor.fit_transform(X_train)
                X_val_proc = preprocessor.transform(X_val)

                # Clone / fit estimator
                from sklearn.base import clone
                model_fold = clone(estimator)
                model_fold.fit(X_train_proc, y_train)

                # Predict on held-out validation
                y_pred_val = model_fold.predict(X_val_proc)
                oof_predictions_by_model[model_name][val_idx] = y_pred_val

                # Evaluate metrics on validation fold
                fold_metrics = evaluate_regression_predictions(y_val, y_pred_val)
                fold_results.append(FoldEvaluationResult(
                    fold_index=fold_idx,
                    train_size=len(train_idx),
                    val_size=len(val_idx),
                    metrics={m_name: m_obj.value for m_name, m_obj in fold_metrics.items()},
                    warnings=[]
                ))
            except Exception as e:
                model_failed = True
                fail_reason = str(e)
                logger.warning(f"Regression model {model_name} failed on fold {fold_idx}: {e}")
                break

        elapsed = round(time.perf_counter() - t0, 4)

        if model_failed or not fold_results:
            candidate_results.append(CandidateModelResult(
                model_name=model_name,
                model_family=model_family,
                is_baseline=(model_family == "baseline"),
                complexity_rank=complexity,
                fit_success=False,
                error_message=fail_reason or "Fold evaluation failed.",
                training_time_seconds=elapsed,
                aggregate_metrics={},
                metric_std_devs={},
                metric_details={},
                fold_results=[]
            ))
            continue

        # Compute aggregate metrics (mean across folds)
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

        candidate_results.append(CandidateModelResult(
            model_name=model_name,
            model_family=model_family,
            is_baseline=(model_family == "baseline"),
            complexity_rank=complexity,
            fit_success=True,
            training_time_seconds=elapsed,
            aggregate_metrics=agg_metrics,
            metric_std_devs=metric_stds,
            metric_details=metric_details,
            fold_results=fold_results
        ))

    # 4. Feature importance extraction using the best non-baseline candidate or Random Forest
    feature_importances: List[FeatureImportanceItem] = []
    # Identify a viable tree or linear model for feature importance
    fitted_candidates = [c for c in candidate_results if c.fit_success and not c.is_baseline]
    if fitted_candidates and len(features) > 0:
        # Determine best candidate by RMSE
        best_c = min(
            fitted_candidates,
            key=lambda c: c.aggregate_metrics.get("rmse") or float("inf")
        )
        # Find corresponding estimator instance
        best_est_tuple = next((item for item in model_specs if item[0] == best_c.model_name), None)
        if best_est_tuple:
            _, _, _, best_estimator = best_est_tuple
            try:
                # Fit preprocessor and estimator on full clean_df for feature importance
                preprocessor_full = create_prediction_preprocessor(
                    numeric_features=numeric_features,
                    categorical_features=categorical_features,
                    scale_numeric=True
                )
                X_full_proc = preprocessor_full.fit_transform(clean_df[features])
                from sklearn.base import clone
                full_model = clone(best_estimator)
                full_model.fit(X_full_proc, y_clean)

                feature_names = list(preprocessor_full.get_feature_names_out())

                if hasattr(full_model, "feature_importances_"):
                    # Tree-based importances
                    importances = full_model.feature_importances_
                    # Map to parent features or one-hot features
                    for feat_name, imp in zip(feature_names, importances):
                        feature_importances.append(FeatureImportanceItem(
                            feature_name=feat_name,
                            importance_score=safe_float(float(imp)) or 0.0,
                            method="tree_importance"
                        ))
                elif hasattr(full_model, "coef_"):
                    # Linear model coefficient magnitudes
                    coefs = np.abs(full_model.coef_)
                    sum_c = np.sum(coefs) if np.sum(coefs) > 0 else 1.0
                    norm_imp = coefs / sum_c
                    for feat_name, imp in zip(feature_names, norm_imp):
                        feature_importances.append(FeatureImportanceItem(
                            feature_name=feat_name,
                            importance_score=safe_float(float(imp)) or 0.0,
                            method="normalized_linear_coefficient"
                        ))

                # Sort by importance descending
                feature_importances.sort(key=lambda item: item.importance_score, reverse=True)
            except Exception as e:
                logger.warning(f"Feature importance extraction failed: {e}")

    # Determine best OOF predictions for calibration
    successful_candidates = [c for c in candidate_results if c.fit_success]
    if successful_candidates:
        best_model_name = min(
            successful_candidates,
            key=lambda c: c.aggregate_metrics.get("rmse") or float("inf")
        ).model_name
        best_oof = oof_predictions_by_model[best_model_name]
    else:
        best_oof = np.zeros(n_samples)

    return candidate_results, feature_importances, (y_clean, best_oof), warnings

