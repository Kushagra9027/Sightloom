import logging
import time
from typing import Any, Dict, List, Optional, Tuple
import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import LabelEncoder

from app.analytics.prediction.evaluation import evaluate_classification_predictions
from app.analytics.prediction.preprocessing import create_prediction_preprocessor
from app.analytics.prediction.training_utils import (
    DEFAULT_MAX_DEPTH,
    DEFAULT_N_ESTIMATORS,
    DEFAULT_RANDOM_STATE,
    safe_float,
)
from app.analytics.prediction.validation import get_classification_cv_splits
from app.schemas.prediction import (
    CandidateModelResult,
    FeatureImportanceItem,
    FoldEvaluationResult,
    MetricScore,
)

logger = logging.getLogger(__name__)


def _create_classification_model_instances(random_state: int = DEFAULT_RANDOM_STATE) -> List[Tuple[str, str, int, Any]]:
    """
    Returns list of candidate classification model specifications:
    (model_name, model_family, complexity_rank, estimator_instance)
    """
    candidates = [
        ("Most Frequent Baseline", "baseline", 1, DummyClassifier(strategy="most_frequent", random_state=random_state)),
        (
            "Logistic Regression",
            "linear",
            2,
            LogisticRegression(max_iter=1000, random_state=random_state, class_weight="balanced")
        ),
        (
            "Random Forest Classifier",
            "tree_ensemble",
            3,
            RandomForestClassifier(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                class_weight="balanced",
                n_jobs=1
            )
        )
    ]

    # Add LightGBM Classifier safely
    try:
        lgb_model = lgb.LGBMClassifier(
            n_estimators=DEFAULT_N_ESTIMATORS,
            max_depth=DEFAULT_MAX_DEPTH,
            random_state=random_state,
            class_weight="balanced",
            verbose=-1,
            n_jobs=1
        )
        candidates.append(("LightGBM Classifier", "tree_ensemble", 3, lgb_model))
    except Exception as e:
        logger.warning(f"LightGBM Classifier could not be initialized: {e}")

    return candidates


def evaluate_tabular_classification_candidates(
    df: pd.DataFrame,
    target_col: str,
    numeric_features: List[str],
    categorical_features: List[str],
    random_state: int = DEFAULT_RANDOM_STATE,
    n_splits: int = 5
) -> Tuple[List[CandidateModelResult], List[FeatureImportanceItem], Optional[Dict[str, Any]], List[str]]:
    """
    Evaluates classification candidates with strict out-of-sample cross-validation.
    Preserves original class labels, applies class balancing, and protects against
    single-class fold anomalies.
    
    Returns:
        (candidate_results, feature_importances, aggregate_confusion_matrix, warnings)
    """
    warnings: List[str] = []
    features = list(numeric_features) + list(categorical_features)

    # 1. Clean dataset for target validity
    clean_df = df.dropna(subset=[target_col]).copy()
    y_raw = clean_df[target_col].astype(str).values

    # Check distinct class count
    unique_classes, counts = np.unique(y_raw, return_counts=True)
    if len(unique_classes) < 2:
        raise ValueError("Target column must contain at least 2 distinct classes for classification.")
    if len(unique_classes) > 20:
        raise ValueError(f"Target column contains {len(unique_classes)} distinct classes; tabular classification is bounded to <=20 classes.")

    # Encode target labels
    label_encoder = LabelEncoder()
    y_encoded = label_encoder.fit_transform(y_raw)
    class_labels = list(label_encoder.classes_)

    n_samples = len(clean_df)
    if n_samples < 5:
        raise ValueError(f"Insufficient valid observations ({n_samples}) for classification modeling.")

    # 2. Stratified / Adaptive cross-validation partition
    cv_splits, split_warnings = get_classification_cv_splits(
        y=y_encoded,
        n_splits=n_splits,
        random_state=random_state
    )
    warnings.extend(split_warnings)

    model_specs = _create_classification_model_instances(random_state=random_state)
    candidate_results: List[CandidateModelResult] = []

    best_confusion_matrix: Optional[Dict[str, Any]] = None

    # 3. Evaluate each candidate across CV folds
    for model_name, model_family, complexity, estimator in model_specs:
        t0 = time.perf_counter()
        fold_results: List[FoldEvaluationResult] = []
        model_failed = False
        fail_reason = None

        all_y_val_list = []
        all_y_pred_list = []
        all_y_prob_list = []

        for fold_idx, (train_idx, val_idx) in enumerate(cv_splits):
            X_train = clean_df.iloc[train_idx][features]
            y_train = y_encoded[train_idx]
            X_val = clean_df.iloc[val_idx][features]
            y_val = y_encoded[val_idx]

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

                # Predict classes
                y_pred_val = model_fold.predict(X_val_proc)
                all_y_val_list.extend(y_val.tolist())
                all_y_pred_list.extend(y_pred_val.tolist())

                # Predict probabilities if supported
                y_prob_val = None
                if hasattr(model_fold, "predict_proba"):
                    try:
                        y_prob_val = model_fold.predict_proba(X_val_proc)
                        all_y_prob_list.append(y_prob_val)
                    except Exception:
                        y_prob_val = None

                # Evaluate metrics on validation fold
                fold_metrics, _ = evaluate_classification_predictions(
                    y_true=y_val,
                    y_pred=y_pred_val,
                    y_prob=y_prob_val,
                    classes=list(range(len(class_labels)))
                )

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
                logger.warning(f"Classification model {model_name} failed on fold {fold_idx}: {e}")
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

        # Overall confusion matrix for top model
        if len(all_y_val_list) == n_samples and (best_confusion_matrix is None or model_name == "Random Forest Classifier"):
            try:
                from sklearn.metrics import confusion_matrix
                from app.analytics.prediction.training_utils import format_confusion_matrix
                cm_arr = confusion_matrix(all_y_val_list, all_y_pred_list, labels=list(range(len(class_labels))))
                best_confusion_matrix = format_confusion_matrix(cm_arr, class_labels)
            except Exception:
                pass

    # 4. Feature importance extraction using the best non-baseline candidate
    feature_importances: List[FeatureImportanceItem] = []
    fitted_candidates = [c for c in candidate_results if c.fit_success and not c.is_baseline]
    if fitted_candidates and len(features) > 0:
        best_c = max(
            fitted_candidates,
            key=lambda c: c.aggregate_metrics.get("macro_f1") or -1.0
        )
        best_est_tuple = next((item for item in model_specs if item[0] == best_c.model_name), None)
        if best_est_tuple:
            _, _, _, best_estimator = best_est_tuple
            try:
                preprocessor_full = create_prediction_preprocessor(
                    numeric_features=numeric_features,
                    categorical_features=categorical_features,
                    scale_numeric=True
                )
                X_full_proc = preprocessor_full.fit_transform(clean_df[features])
                from sklearn.base import clone
                full_model = clone(best_estimator)
                full_model.fit(X_full_proc, y_encoded)

                feature_names = list(preprocessor_full.get_feature_names_out())

                if hasattr(full_model, "feature_importances_"):
                    importances = full_model.feature_importances_
                    for feat_name, imp in zip(feature_names, importances):
                        feature_importances.append(FeatureImportanceItem(
                            feature_name=feat_name,
                            importance_score=safe_float(float(imp)) or 0.0,
                            method="tree_importance"
                        ))
                elif hasattr(full_model, "coef_"):
                    coefs = np.mean(np.abs(full_model.coef_), axis=0) if full_model.coef_.ndim == 2 else np.abs(full_model.coef_)
                    sum_c = np.sum(coefs) if np.sum(coefs) > 0 else 1.0
                    norm_imp = coefs / sum_c
                    for feat_name, imp in zip(feature_names, norm_imp):
                        feature_importances.append(FeatureImportanceItem(
                            feature_name=feat_name,
                            importance_score=safe_float(float(imp)) or 0.0,
                            method="normalized_linear_coefficient"
                        ))

                feature_importances.sort(key=lambda item: item.importance_score, reverse=True)
            except Exception as e:
                logger.warning(f"Classification feature importance failed: {e}")

    return candidate_results, feature_importances, best_confusion_matrix, warnings

