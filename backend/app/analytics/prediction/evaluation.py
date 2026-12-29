import logging
from typing import Any, Dict, List, Optional, Tuple, Union
import numpy as np
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.preprocessing import label_binarize

from app.analytics.prediction.training_utils import format_confusion_matrix, safe_float
from app.schemas.prediction import MetricScore

logger = logging.getLogger(__name__)


# =========================================================================
# REGRESSION EVALUATION
# =========================================================================

def evaluate_regression_predictions(
    y_true: Union[np.ndarray, List[float]],
    y_pred: Union[np.ndarray, List[float]]
) -> Dict[str, MetricScore]:
    """
    Computes out-of-sample regression metrics with strict mathematical integrity.
    Never replaces undefined or mathematically invalid metrics with fabricated zeros.
    """
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)

    # Filter out NaNs/infs in pair
    valid_mask = np.isfinite(y_t) & np.isfinite(y_p)
    y_t = y_t[valid_mask]
    y_p = y_p[valid_mask]

    metrics: Dict[str, MetricScore] = {}

    if len(y_t) == 0:
        for m in ["mae", "rmse", "r2", "mape", "wape"]:
            metrics[m] = MetricScore(
                name=m,
                value=None,
                is_valid=False,
                reason_if_invalid="No valid finite observations for evaluation."
            )
        return metrics

    # 1. MAE
    mae_val = float(mean_absolute_error(y_t, y_p))
    metrics["mae"] = MetricScore(name="mae", value=safe_float(mae_val), is_valid=True)

    # 2. RMSE
    rmse_val = float(np.sqrt(np.mean((y_t - y_p) ** 2)))
    metrics["rmse"] = MetricScore(name="rmse", value=safe_float(rmse_val), is_valid=True)

    # 3. R-squared
    var_true = float(np.var(y_t, ddof=1)) if len(y_t) > 1 else 0.0
    if var_true <= 1e-12:
        metrics["r2"] = MetricScore(
            name="r2",
            value=None,
            is_valid=False,
            reason_if_invalid="Target has zero sample variance in evaluation fold; R² is mathematically undefined."
        )
    else:
        ss_res = np.sum((y_t - y_p) ** 2)
        ss_tot = np.sum((y_t - np.mean(y_t)) ** 2)
        r2_val = 1.0 - (ss_res / ss_tot) if ss_tot > 0 else 0.0
        # Bound extreme negative R^2 to prevent unparseable values
        metrics["r2"] = MetricScore(name="r2", value=safe_float(r2_val), is_valid=True)

    # 4. MAPE (valid only when strictly all |y| > 1e-9)
    if np.any(np.abs(y_t) <= 1e-9):
        metrics["mape"] = MetricScore(
            name="mape",
            value=None,
            is_valid=False,
            reason_if_invalid="Target contains exact or near-zero values; MAPE division is invalid."
        )
    else:
        mape_val = float(np.mean(np.abs((y_t - y_p) / y_t))) * 100.0
        metrics["mape"] = MetricScore(name="mape", value=safe_float(mape_val), is_valid=True)

    # 5. WAPE (valid only when sum(|y|) > 1e-9)
    sum_abs_y = float(np.sum(np.abs(y_t)))
    if sum_abs_y <= 1e-9:
        metrics["wape"] = MetricScore(
            name="wape",
            value=None,
            is_valid=False,
            reason_if_invalid="Sum of absolute target values is zero; WAPE denominator is invalid."
        )
    else:
        wape_val = (float(np.sum(np.abs(y_t - y_p))) / sum_abs_y) * 100.0
        metrics["wape"] = MetricScore(name="wape", value=safe_float(wape_val), is_valid=True)

    return metrics


# =========================================================================
# CLASSIFICATION EVALUATION
# =========================================================================

def evaluate_classification_predictions(
    y_true: Union[np.ndarray, List[Any]],
    y_pred: Union[np.ndarray, List[Any]],
    y_prob: Optional[np.ndarray] = None,
    classes: Optional[List[Any]] = None
) -> Tuple[Dict[str, MetricScore], Optional[Dict[str, Any]]]:
    """
    Computes out-of-sample classification metrics.
    Handles single-class validation folds, class imbalance, and probabilities safely.
    Returns (metrics_dict, confusion_matrix_info).
    """
    y_t = np.asarray(y_true)
    y_p = np.asarray(y_pred)

    metrics: Dict[str, MetricScore] = {}

    if len(y_t) == 0:
        for m in ["balanced_accuracy", "accuracy", "macro_f1", "weighted_f1", "macro_precision", "macro_recall", "roc_auc", "pr_auc"]:
            metrics[m] = MetricScore(
                name=m,
                value=None,
                is_valid=False,
                reason_if_invalid="No evaluation observations."
            )
        return metrics, None

    unique_true = np.unique(y_t)
    single_class_fold = len(unique_true) < 2

    # Standard discrete metrics
    acc = float(accuracy_score(y_t, y_p))
    metrics["accuracy"] = MetricScore(name="accuracy", value=safe_float(acc), is_valid=True)

    bal_acc = float(balanced_accuracy_score(y_t, y_p))
    metrics["balanced_accuracy"] = MetricScore(name="balanced_accuracy", value=safe_float(bal_acc), is_valid=True)

    macro_f1 = float(f1_score(y_t, y_p, average="macro", zero_division=0))
    metrics["macro_f1"] = MetricScore(name="macro_f1", value=safe_float(macro_f1), is_valid=True)

    weighted_f1 = float(f1_score(y_t, y_p, average="weighted", zero_division=0))
    metrics["weighted_f1"] = MetricScore(name="weighted_f1", value=safe_float(weighted_f1), is_valid=True)

    prec = float(precision_score(y_t, y_p, average="macro", zero_division=0))
    metrics["macro_precision"] = MetricScore(name="macro_precision", value=safe_float(prec), is_valid=True)

    rec = float(recall_score(y_t, y_p, average="macro", zero_division=0))
    metrics["macro_recall"] = MetricScore(name="macro_recall", value=safe_float(rec), is_valid=True)

    # ROC-AUC & PR-AUC
    if y_prob is None:
        metrics["roc_auc"] = MetricScore(
            name="roc_auc",
            value=None,
            is_valid=False,
            reason_if_invalid="Model does not provide predicted probabilities."
        )
        metrics["pr_auc"] = MetricScore(
            name="pr_auc",
            value=None,
            is_valid=False,
            reason_if_invalid="Model does not provide predicted probabilities."
        )
    elif single_class_fold:
        metrics["roc_auc"] = MetricScore(
            name="roc_auc",
            value=None,
            is_valid=False,
            reason_if_invalid="Evaluation split contains only 1 class; ROC-AUC is mathematically undefined."
        )
        metrics["pr_auc"] = MetricScore(
            name="pr_auc",
            value=None,
            is_valid=False,
            reason_if_invalid="Evaluation split contains only 1 class; PR-AUC is mathematically undefined."
        )
    else:
        # Check binary vs multiclass
        all_classes = list(classes if classes is not None else np.unique(np.concatenate([y_t, y_p])))
        try:
            if len(all_classes) == 2:
                # Binary ROC-AUC
                # Determine probability column for positive class
                pos_col = 1 if y_prob.ndim == 2 and y_prob.shape[1] >= 2 else 0
                prob_vals = y_prob[:, pos_col] if y_prob.ndim == 2 else y_prob
                # Map y_t to 0/1
                pos_label = all_classes[1]
                y_bin = (y_t == pos_label).astype(int)
                roc_val = float(roc_auc_score(y_bin, prob_vals))
                pr_val = float(average_precision_score(y_bin, prob_vals))
                metrics["roc_auc"] = MetricScore(name="roc_auc", value=safe_float(roc_val), is_valid=True)
                metrics["pr_auc"] = MetricScore(name="pr_auc", value=safe_float(pr_val), is_valid=True)
            else:
                # Multiclass ROC-AUC (one-vs-rest)
                # Check if all classes are present in y_t
                if len(unique_true) < len(all_classes):
                    metrics["roc_auc"] = MetricScore(
                        name="roc_auc",
                        value=None,
                        is_valid=False,
                        reason_if_invalid=f"Evaluation split contains only {len(unique_true)} of {len(all_classes)} classes."
                    )
                    metrics["pr_auc"] = MetricScore(
                        name="pr_auc",
                        value=None,
                        is_valid=False,
                        reason_if_invalid=f"Evaluation split contains only {len(unique_true)} of {len(all_classes)} classes."
                    )
                else:
                    y_bin_multi = label_binarize(y_t, classes=all_classes)
                    roc_val = float(roc_auc_score(y_bin_multi, y_prob, multi_class="ovr", average="macro"))
                    pr_val = float(average_precision_score(y_bin_multi, y_prob, average="macro"))
                    metrics["roc_auc"] = MetricScore(name="roc_auc", value=safe_float(roc_val), is_valid=True)
                    metrics["pr_auc"] = MetricScore(name="pr_auc", value=safe_float(pr_val), is_valid=True)
        except Exception as e:
            metrics["roc_auc"] = MetricScore(name="roc_auc", value=None, is_valid=False, reason_if_invalid=str(e))
            metrics["pr_auc"] = MetricScore(name="pr_auc", value=None, is_valid=False, reason_if_invalid=str(e))

    # Confusion matrix
    eval_labels = classes if classes is not None else sorted(list(unique_true))
    try:
        cm = confusion_matrix(y_t, y_p, labels=eval_labels)
        cm_dict = format_confusion_matrix(cm, eval_labels)
    except Exception:
        cm_dict = None

    return metrics, cm_dict


# =========================================================================
# TIME-SERIES EVALUATION
# =========================================================================

def evaluate_time_series_predictions(
    y_true: Union[np.ndarray, List[float]],
    y_pred: Union[np.ndarray, List[float]],
    y_train_history: Optional[Union[np.ndarray, List[float]]] = None,
    seasonality: int = 1
) -> Dict[str, MetricScore]:
    """
    Computes held-out time series evaluation metrics:
    - MAE
    - RMSE
    - MASE (Mean Absolute Scaled Error relative to naive in-sample diff)
    - sMAPE (Symmetric Mean Absolute Percentage Error with safe epsilon)
    """
    y_t = np.asarray(y_true, dtype=float)
    y_p = np.asarray(y_pred, dtype=float)

    valid_mask = np.isfinite(y_t) & np.isfinite(y_p)
    y_t = y_t[valid_mask]
    y_p = y_p[valid_mask]

    metrics: Dict[str, MetricScore] = {}

    if len(y_t) == 0:
        for m in ["mae", "rmse", "mase", "smape"]:
            metrics[m] = MetricScore(
                name=m,
                value=None,
                is_valid=False,
                reason_if_invalid="No valid finite observations for time-series evaluation."
            )
        return metrics

    # 1. MAE
    mae_val = float(mean_absolute_error(y_t, y_p))
    metrics["mae"] = MetricScore(name="mae", value=safe_float(mae_val), is_valid=True)

    # 2. RMSE
    rmse_val = float(np.sqrt(np.mean((y_t - y_p) ** 2)))
    metrics["rmse"] = MetricScore(name="rmse", value=safe_float(rmse_val), is_valid=True)

    # 3. sMAPE: 100/n * sum( 2 * |y_t - y_p| / (|y_t| + |y_p| + eps) )
    denom = np.abs(y_t) + np.abs(y_p)
    zero_mask = denom < 1e-9
    smape_terms = np.zeros_like(denom)
    smape_terms[~zero_mask] = (2.0 * np.abs(y_t[~zero_mask] - y_p[~zero_mask])) / denom[~zero_mask]
    smape_val = float(np.mean(smape_terms)) * 100.0
    metrics["smape"] = MetricScore(name="smape", value=safe_float(smape_val), is_valid=True)

    # 4. MASE: MAE / (in-sample naive 1-step MAE)
    if y_train_history is None or len(y_train_history) < 2:
        metrics["mase"] = MetricScore(
            name="mase",
            value=None,
            is_valid=False,
            reason_if_invalid="Training history not provided or too short for MASE scaling denominator."
        )
    else:
        y_hist = np.asarray(y_train_history, dtype=float)
        y_hist = y_hist[np.isfinite(y_hist)]
        if len(y_hist) < 2:
            metrics["mase"] = MetricScore(
                name="mase",
                value=None,
                is_valid=False,
                reason_if_invalid="Insufficient finite historical observations for MASE."
            )
        else:
            # Step size: seasonality if valid and history long enough, else 1
            step = seasonality if (seasonality > 1 and len(y_hist) > seasonality + 1) else 1
            naive_diffs = np.abs(y_hist[step:] - y_hist[:-step])
            mae_naive = float(np.mean(naive_diffs))
            if mae_naive <= 1e-12:
                metrics["mase"] = MetricScore(
                    name="mase",
                    value=None,
                    is_valid=False,
                    reason_if_invalid="Historical series is constant; MASE denominator is zero."
                )
            else:
                mase_val = mae_val / mae_naive
                metrics["mase"] = MetricScore(name="mase", value=safe_float(mase_val), is_valid=True)

    return metrics

