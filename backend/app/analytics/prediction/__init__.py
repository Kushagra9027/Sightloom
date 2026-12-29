"""
DATAVYN Predictive Analytics Engine (D5)
Universal, dataset-agnostic feasibility evaluation, target resolution,
feature selection, temporal analysis, and leakage-safe preprocessing pipelines.
"""

from app.analytics.prediction.classification import evaluate_tabular_classification_candidates
from app.analytics.prediction.evaluation import (
    evaluate_classification_predictions,
    evaluate_regression_predictions,
    evaluate_time_series_predictions,
)
from app.analytics.prediction.feasibility import PredictionFeasibilityEngine
from app.analytics.prediction.feature_selector import evaluate_feature_eligibility
from app.analytics.prediction.model_selector import (
    rank_and_select_model,
    train_and_select_best_model,
)
from app.analytics.prediction.preprocessing import (
    build_categorical_pipeline,
    build_numeric_pipeline,
    create_prediction_preprocessor,
    fit_and_transform_splits,
)
from app.analytics.prediction.regression import evaluate_tabular_regression_candidates
from app.analytics.prediction.target_resolver import resolve_candidate_targets
from app.analytics.prediction.temporal_analyzer import analyze_temporal_structure
from app.analytics.prediction.time_series import evaluate_time_series_candidates
from app.analytics.prediction.uncertainty import (
    compute_conformal_prediction_intervals,
    compute_time_series_uncertainty_diagnostics,
)
from app.analytics.prediction.validation import (
    get_classification_cv_splits,
    get_regression_cv_splits,
    get_walk_forward_temporal_splits,
)

__all__ = [
    "PredictionFeasibilityEngine",
    "analyze_temporal_structure",
    "resolve_candidate_targets",
    "evaluate_feature_eligibility",
    "create_prediction_preprocessor",
    "fit_and_transform_splits",
    "build_numeric_pipeline",
    "build_categorical_pipeline",
    "train_and_select_best_model",
    "rank_and_select_model",
    "evaluate_tabular_regression_candidates",
    "evaluate_tabular_classification_candidates",
    "evaluate_time_series_candidates",
    "compute_conformal_prediction_intervals",
    "compute_time_series_uncertainty_diagnostics",
    "evaluate_regression_predictions",
    "evaluate_classification_predictions",
    "evaluate_time_series_predictions",
    "get_regression_cv_splits",
    "get_classification_cv_splits",
    "get_walk_forward_temporal_splits",
]

