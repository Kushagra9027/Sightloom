import logging
import time
from typing import List, Optional, Tuple
import pandas as pd

from app.analytics.prediction.classification import evaluate_tabular_classification_candidates
from app.analytics.prediction.feature_selector import evaluate_feature_eligibility
from app.analytics.prediction.regression import evaluate_tabular_regression_candidates
from app.analytics.prediction.time_series import evaluate_time_series_candidates
from app.analytics.prediction.training_utils import (
    DEFAULT_RANDOM_STATE,
    MAX_TRAIN_ROWS,
    bound_dataset_rows,
    safe_float,
)
from app.analytics.prediction.uncertainty import (
    compute_conformal_prediction_intervals,
    compute_time_series_uncertainty_diagnostics,
)
from app.schemas.prediction import (
    CandidateModelResult,
    FeatureImportanceItem,
    ModelSelectionSummary,
    PredictionIntervalDiagnostics,
    PredictionObjective,
)

logger = logging.getLogger(__name__)


def rank_and_select_model(
    candidates: List[CandidateModelResult],
    objective: PredictionObjective,
    parsimony_tolerance_pct: float = 2.0
) -> Tuple[CandidateModelResult, CandidateModelResult, bool, str]:
    """
    Applies baseline-first comparison and the parsimony principle to select the winning model.
    
    CRITICAL SELECTION RULES:
    1. Identify baseline model and its performance.
    2. A candidate that fails to outperform baseline MUST NOT be presented as an improvement.
    3. If no candidate beats baseline by at least 1.0%, select the baseline model.
    4. If a simpler model (lower complexity rank) is within parsimony_tolerance_pct (2.0%)
       of a more complex model, prefer the simpler model.
       
    Returns:
        (selected_model, baseline_model, is_better_than_baseline, selection_rationale)
    """
    valid_candidates = [c for c in candidates if c.fit_success]
    if not valid_candidates:
        raise ValueError("No models fitted successfully.")

    # 1. Identify baseline
    baseline = next((c for c in valid_candidates if c.is_baseline), valid_candidates[0])

    # Determine primary metric and direction (lower_is_better)
    if objective == PredictionObjective.CLASSIFICATION:
        primary_metric = "macro_f1"
        lower_is_better = False
    else:  # Regression or Time-series
        primary_metric = "rmse"
        lower_is_better = True

    base_metric_val = baseline.aggregate_metrics.get(primary_metric)

    # 2. Score and calculate relative improvement for all candidates
    for c in valid_candidates:
        c_val = c.aggregate_metrics.get(primary_metric)
        if c_val is None or base_metric_val is None:
            c.outperforms_baseline = False
            c.relative_improvement_pct = 0.0
            continue

        if lower_is_better:
            # For error metrics: lower is better
            # Improvement % = (base - candidate) / base * 100
            diff = base_metric_val - c_val
            pct = (diff / (abs(base_metric_val) + 1e-9)) * 100.0
            c.outperforms_baseline = (diff > 1e-6)
            c.relative_improvement_pct = safe_float(pct) if c.outperforms_baseline else 0.0
        else:
            # For score metrics: higher is better
            # Improvement % = (candidate - base) / base * 100
            diff = c_val - base_metric_val
            pct = (diff / (abs(base_metric_val) + 1e-9)) * 100.0
            c.outperforms_baseline = (diff > 1e-6)
            c.relative_improvement_pct = safe_float(pct) if c.outperforms_baseline else 0.0

    # 3. Find candidates that genuinely outperform baseline.
    # For regression, also require positive explanatory power (R² > 0.01) so a constant-mean
    # model never falsely "beats" a median baseline on a skewed target using pure noise.
    improving_candidates = [
        c for c in valid_candidates
        if not c.is_baseline
        and c.outperforms_baseline
        and (c.relative_improvement_pct or 0.0) >= 1.0
        and (
            objective != PredictionObjective.REGRESSION
            or c.aggregate_metrics.get("r2") is None
            or float(c.aggregate_metrics.get("r2")) > 0.01
        )
    ]

    if not improving_candidates:
        rationale = (
            f"No advanced candidate showed meaningful predictive signal above the {baseline.model_name} "
            f"on held-out validation data (requires >= 1.0% improvement"
            + (" and R² > 0.01)." if objective == PredictionObjective.REGRESSION else ").")
            + f" Preserved {baseline.model_name} as the most reliable predictor."
        )
        return baseline, baseline, False, rationale

    # 4. Sort improving candidates by primary metric performance
    if lower_is_better:
        best_candidate = min(improving_candidates, key=lambda c: c.aggregate_metrics.get(primary_metric) or float("inf"))
    else:
        best_candidate = max(improving_candidates, key=lambda c: c.aggregate_metrics.get(primary_metric) or -float("inf"))

    # 5. Apply Parsimony Principle: prefer simpler model within tolerance
    best_metric = best_candidate.aggregate_metrics.get(primary_metric) or 0.0
    selected_model = best_candidate

    for simpler in improving_candidates:
        if simpler.complexity_rank < best_candidate.complexity_rank:
            simp_metric = simpler.aggregate_metrics.get(primary_metric) or 0.0
            if lower_is_better:
                # Simpler is slightly worse if simp_metric > best_metric
                degradation_pct = ((simp_metric - best_metric) / (abs(best_metric) + 1e-9)) * 100.0
                if degradation_pct <= parsimony_tolerance_pct:
                    selected_model = simpler
                    break
            else:
                # Simpler is slightly worse if simp_metric < best_metric
                degradation_pct = ((best_metric - simp_metric) / (abs(best_metric) + 1e-9)) * 100.0
                if degradation_pct <= parsimony_tolerance_pct:
                    selected_model = simpler
                    break

    if selected_model.model_name == best_candidate.model_name:
        rationale = (
            f"Selected {selected_model.model_name} ({selected_model.model_family}) "
            f"demonstrating {selected_model.relative_improvement_pct}% out-of-sample improvement "
            f"over {baseline.model_name} on primary metric ({primary_metric})."
        )
    else:
        rationale = (
            f"Selected simpler model {selected_model.model_name} (rank {selected_model.complexity_rank}) "
            f"over {best_candidate.model_name} under the parsimony principle, as performance was within "
            f"{parsimony_tolerance_pct}% ({selected_model.relative_improvement_pct}% improvement vs baseline)."
        )

    return selected_model, baseline, True, rationale


def _normalize_feature_importances(items: List[FeatureImportanceItem]) -> List[FeatureImportanceItem]:
    """Normalises feature importance scores to percentages summing to 100.0 (sorted descending)."""
    if not items:
        return []
    mags = [abs(float(i.importance_score or 0.0)) for i in items]
    total = sum(mags)
    if total <= 0.0:
        equal = round(100.0 / len(items), 2)
        return [
            FeatureImportanceItem(
                feature_name=item.feature_name,
                importance_score=equal,
                method=item.method,
            )
            for item in items
        ]
    normalized = [
        FeatureImportanceItem(
            feature_name=item.feature_name,
            importance_score=round((mag / total) * 100.0, 2),
            method=item.method,
        )
        for item, mag in zip(items, mags)
    ]
    normalized.sort(key=lambda x: x.importance_score, reverse=True)
    # Fix any rounding drift on the top driver so the sum is exactly 100.0
    drift = round(100.0 - sum(x.importance_score for x in normalized), 2)
    if normalized and abs(drift) <= 0.5:
        normalized[0] = FeatureImportanceItem(
            feature_name=normalized[0].feature_name,
            importance_score=round(max(0.0, normalized[0].importance_score + drift), 2),
            method=normalized[0].method,
        )
    return normalized


def train_and_select_best_model(
    df: pd.DataFrame,
    objective: PredictionObjective,
    target_col: str,
    time_col: Optional[str] = None,
    features: Optional[List[str]] = None,
    horizon: Optional[int] = None,
    seasonality: int = 1,
    random_state: int = DEFAULT_RANDOM_STATE
) -> ModelSelectionSummary:
    """
    Universal Model Selection & Validation Core:
    Evaluates baseline and competitive candidate models on leakage-safe held-out splits,
    applies baseline-first parsimony ranking, extracts feature importances, and
    computes prediction intervals where statistically sound.
    """
    start_time = time.perf_counter()
    warnings: List[str] = []

    # 1. Enforce row bounds
    is_ts = (objective == PredictionObjective.TIME_SERIES)
    bounded_df, was_truncated = bound_dataset_rows(
        df=df,
        max_rows=MAX_TRAIN_ROWS,
        random_state=random_state,
        is_time_series=is_ts
    )
    if was_truncated:
        warnings.append(f"Dataset exceeded maximum row limit ({MAX_TRAIN_ROWS}); bounded safely for evaluation.")

    # 2. Determine eligible features if not explicitly provided
    if features is None and not is_ts:
        (
            auto_features,
            excluded_info,
            _,
            _,
            feat_warnings
        ) = evaluate_feature_eligibility(
            df=bounded_df,
            target_column=target_col
        )
        if time_col and time_col in auto_features:
            auto_features = [f for f in auto_features if f != time_col]

        features = auto_features
        warnings.extend(feat_warnings)

        leakage_cols = [item.column_name for item in excluded_info if item.is_leakage_risk]
        if leakage_cols:
            warnings.append(f"Pruned potential leakage features: {', '.join(leakage_cols)}")

    features = features or []
    # Segregate numeric and categorical features
    numeric_features = [
        col for col in features
        if col in bounded_df.columns and pd.api.types.is_numeric_dtype(bounded_df[col])
    ]
    categorical_features = [
        col for col in features
        if col in bounded_df.columns and col not in numeric_features
    ]

    # 3. Route to specific evaluation track
    uncertainty_diag: Optional[PredictionIntervalDiagnostics] = None
    feature_importances: List[FeatureImportanceItem] = []
    candidates: List[CandidateModelResult] = []

    if objective == PredictionObjective.REGRESSION:
        primary_metric_name = "rmse"
        validation_strategy = "5-Fold Cross-Validation"
        num_folds = 5

        candidates, feature_importances, (y_true_oof, y_pred_oof), reg_warnings = (
            evaluate_tabular_regression_candidates(
                df=bounded_df,
                target_col=target_col,
                numeric_features=numeric_features,
                categorical_features=categorical_features,
                random_state=random_state,
                n_splits=5
            )
        )
        warnings.extend(reg_warnings)

        # Compute split-conformal prediction intervals using OOF residuals
        uncertainty_diag = compute_conformal_prediction_intervals(
            y_true_calibration=y_true_oof,
            y_pred_calibration=y_pred_oof
        )

    elif objective == PredictionObjective.CLASSIFICATION:
        primary_metric_name = "macro_f1"
        validation_strategy = "5-Fold Stratified Cross-Validation"
        num_folds = 5

        candidates, feature_importances, cm_info, clf_warnings = (
            evaluate_tabular_classification_candidates(
                df=bounded_df,
                target_col=target_col,
                numeric_features=numeric_features,
                categorical_features=categorical_features,
                random_state=random_state,
                n_splits=5
            )
        )
        warnings.extend(clf_warnings)

    elif objective == PredictionObjective.TIME_SERIES:
        primary_metric_name = "rmse"
        validation_strategy = "3-Fold Walk-Forward Temporal Backtesting"
        num_folds = 3

        candidates, feature_importances, top_residuals, ts_warnings = (
            evaluate_time_series_candidates(
                df=bounded_df,
                target_col=target_col,
                time_col=time_col,
                horizon=horizon,
                seasonality=seasonality,
                random_state=random_state,
                n_folds=3
            )
        )
        warnings.extend(ts_warnings)

        # Compute empirical walk-forward prediction intervals
        uncertainty_diag = compute_time_series_uncertainty_diagnostics(
            residuals_by_fold=top_residuals
        )
    else:
        raise ValueError(f"Unsupported prediction objective: {objective}")

    # 4. Rank and select winning model strictly by primary displayed metric (tie-break within 0.01%)
    selected_model, baseline_model, is_better, rationale = rank_and_select_model(
        candidates=candidates,
        objective=objective,
        parsimony_tolerance_pct=0.01
    )

    # 5. Normalise feature importances to percentages summing to 100.0
    feature_importances = _normalize_feature_importances(feature_importances)

    elapsed_total = round(time.perf_counter() - start_time, 4)

    return ModelSelectionSummary(
        objective=objective,
        target_column=target_col,
        time_column=time_col,
        total_samples=len(bounded_df),
        features_used=features,
        validation_strategy=validation_strategy,
        num_folds=num_folds,
        primary_metric_name=primary_metric_name,
        baseline_model_name=baseline_model.model_name,
        baseline_primary_metric_value=baseline_model.aggregate_metrics.get(primary_metric_name),
        selected_model_name=selected_model.model_name,
        selected_model_family=selected_model.model_family,
        is_selected_better_than_baseline=is_better,
        selection_rationale=rationale,
        candidate_evaluations=candidates,
        feature_importances=feature_importances,
        uncertainty_diagnostics=uncertainty_diag,
        warnings=warnings,
        execution_duration_seconds=elapsed_total
    )

