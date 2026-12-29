import logging
from typing import Any, Dict, List, Optional
import pandas as pd

from app.analytics.prediction.feature_selector import evaluate_feature_eligibility
from app.analytics.prediction.target_resolver import resolve_candidate_targets
from app.analytics.prediction.temporal_analyzer import analyze_temporal_structure
from app.analytics.profiling import classify_column_semantics
from app.schemas.prediction import (
    PredictionFeasibilityResponse,
    PredictionObjective,
    TemporalDiagnostics,
    TrackFeasibility,
)

logger = logging.getLogger(__name__)


class PredictionFeasibilityEngine:
    """
    Universal, dataset-agnostic feasibility evaluation engine.
    Inspects tabular dataset geometry, semantic profiles, temporal regularity,
    target candidates, and feature eligibility to evaluate 3 independent predictive tracks:
    1. Time-Series Forecasting
    2. Tabular Regression
    3. Tabular Classification
    """

    def __init__(
        self,
        min_rows_threshold: int = 30,
        min_time_series_observations: int = 30,
        min_regression_ratio: float = 3.0,
        min_class_instances_for_cv: int = 5
    ):
        self.min_rows = min_rows_threshold
        self.min_ts_obs = min_time_series_observations
        self.min_reg_ratio = min_regression_ratio
        self.min_class_instances = min_class_instances_for_cv

    def evaluate_dataset(
        self,
        df: pd.DataFrame,
        dataset_id: int = 0,
        dataset_name: str = "Dataset",
        schema_info: Optional[Dict[str, Any]] = None,
        explicit_target: Optional[str] = None
    ) -> PredictionFeasibilityResponse:
        """
        Executes exhaustive feasibility screening across arbitrary datasets.
        Guarantees:
        - Never assumes all datasets require time-series forecasting.
        - Never claims stratified cross-validation is feasible when minority classes are underpowered.
        - Identifies and rejects uninformative or degenerate datasets deterministically.
        """
        total_rows = len(df)
        total_columns = len(df.columns)
        unsupported_reasons: List[str] = []
        recommendations: List[str] = []

        # ---------------------------------------------------------------------
        # 1. Foundational Dimension & Viability Gate
        # ---------------------------------------------------------------------
        if total_rows < self.min_rows:
            unsupported_reasons.append(
                f"Dataset contains {total_rows} rows. Minimum {self.min_rows} rows required for statistical machine learning."
            )

        if total_columns < 2:
            unsupported_reasons.append(
                "Dataset contains fewer than 2 columns. At least one target and one feature are required for prediction."
            )

        # ---------------------------------------------------------------------
        # 2. Target Resolution & Feature Eligibility Screening
        # ---------------------------------------------------------------------
        candidate_targets, primary_target, target_notes = resolve_candidate_targets(
            df=df,
            schema_info=schema_info,
            explicit_target=explicit_target
        )
        recommendations.extend(target_notes)

        # Active target for feature screening
        active_target_col = explicit_target or primary_target

        eligible_features, excluded_features, num_features, cat_features, feat_warnings = evaluate_feature_eligibility(
            df=df,
            target_column=active_target_col,
            schema_info=schema_info
        )
        recommendations.extend(feat_warnings)

        # ---------------------------------------------------------------------
        # 3. Temporal Candidate Screening & Diagnostics
        # ---------------------------------------------------------------------
        candidate_time_cols: List[str] = []
        for col in df.columns:
            if col == active_target_col:
                continue
            series = df[col]
            sem = classify_column_semantics(series)
            if sem.get("semantic_type") in ("datetime", "temporal") or pd.api.types.is_datetime64_any_dtype(series):
                candidate_time_cols.append(col)

        temporal_diag: Optional[TemporalDiagnostics] = None
        primary_time_col: Optional[str] = candidate_time_cols[0] if candidate_time_cols else None

        if primary_time_col:
            temporal_diag = analyze_temporal_structure(df, primary_time_col)

        # ---------------------------------------------------------------------
        # 4. Track Evaluation: A. Time-Series Forecasting
        # ---------------------------------------------------------------------
        ts_suitable = False
        ts_score = 0.0
        ts_warnings: List[str] = []
        ts_rejections: List[str] = []
        ts_assumptions: List[str] = []

        ts_targets = [c for c in candidate_targets if PredictionObjective.TIME_SERIES in c.supported_objectives]

        if not primary_time_col or not temporal_diag or not temporal_diag.is_valid_temporal:
            ts_rejections.append("No valid datetime or temporal column found in dataset.")
        elif not ts_targets:
            ts_rejections.append("No non-constant numeric target metrics available for time-series forecasting.")
        elif total_rows < self.min_ts_obs:
            ts_rejections.append(
                f"Historical observations ({total_rows}) below recommended threshold ({self.min_ts_obs}) for time-series modeling."
            )
        else:
            # Check temporal structure
            if temporal_diag.has_duplicates:
                ts_warnings.append(
                    f"Duplicate timestamps detected ({temporal_diag.duplicate_timestamps_count:,} duplicate rows). "
                    "Classical forecasting models require distinct chronological steps."
                )
            if temporal_diag.is_irregular:
                ts_warnings.append(
                    f"Irregular interval spacing detected (regularity score: {temporal_diag.regularity_score*100:.1f}%). "
                    "Observations must be resampled to a uniform frequency for autoregressive or seasonal models."
                )
            if temporal_diag.missing_periods_count > 0:
                ts_warnings.append(
                    f"Historical gaps detected: approximately {temporal_diag.missing_periods_count:,} missing time periods across span."
                )

            # Determine eligibility based on regularity and history
            if temporal_diag.has_duplicates or temporal_diag.is_irregular:
                ts_suitable = False
                ts_rejections.append(
                    "Time series exhibits duplicate timestamps or irregular interval spacing without prior aggregation."
                )
                if temporal_diag.recommended_aggregation:
                    ts_rejections.append(temporal_diag.recommended_aggregation)
            else:
                ts_suitable = True
                ts_score = round(
                    0.5 * temporal_diag.regularity_score +
                    0.3 * min(1.0, total_rows / 100.0) +
                    0.2 * ts_targets[0].suitability_score,
                    4
                )
                ts_assumptions.append(
                    f"Assumes uniform {temporal_diag.detected_frequency or 'periodic'} sampling interval."
                )
                ts_assumptions.append("Assumes stationary or reconcilable trend/seasonality components.")

        time_series_track = TrackFeasibility(
            objective=PredictionObjective.TIME_SERIES,
            is_suitable=ts_suitable,
            suitability_score=ts_score,
            primary_target_candidate=ts_targets[0].column_name if ts_targets else None,
            candidate_targets_count=len(ts_targets),
            eligible_features_count=len(eligible_features),
            sample_size=total_rows,
            assumptions_and_limitations=ts_assumptions,
            warnings=ts_warnings,
            rejection_reasons=ts_rejections
        )

        # ---------------------------------------------------------------------
        # 5. Track Evaluation: B. Tabular Regression
        # ---------------------------------------------------------------------
        reg_suitable = False
        reg_score = 0.0
        reg_warnings: List[str] = []
        reg_rejections: List[str] = []
        reg_assumptions: List[str] = []

        reg_targets = [c for c in candidate_targets if PredictionObjective.REGRESSION in c.supported_objectives]

        if not reg_targets:
            reg_rejections.append("No continuous numeric target columns with variance > 0 identified.")
        elif len(eligible_features) == 0:
            reg_rejections.append("No eligible predictive feature columns available after identifier and leakage pruning.")
        elif total_rows < self.min_rows:
            reg_rejections.append(f"Row count ({total_rows}) is below minimum threshold ({self.min_rows}) for regression.")
        else:
            primary_reg_target = reg_targets[0]
            # Check observations-to-feature ratio
            ratio = total_rows / max(1, len(eligible_features))
            if ratio < self.min_reg_ratio:
                reg_warnings.append(
                    f"Low observations-to-feature ratio ({ratio:.1f} rows per feature). "
                    f"Overfitting risk elevated; regularization (Ridge/Lasso) or dimensionality reduction recommended."
                )

            reg_suitable = True
            reg_score = round(
                0.5 * primary_reg_target.suitability_score +
                0.3 * min(1.0, ratio / 10.0) +
                0.2 * min(1.0, len(eligible_features) / 5.0),
                4
            )
            reg_assumptions.append("Assumes independent observations (IID) unless time series structure is explicitly specified.")
            reg_assumptions.append("Assumes linear or non-linear mapping exists between predictors and continuous target.")

        regression_track = TrackFeasibility(
            objective=PredictionObjective.REGRESSION,
            is_suitable=reg_suitable,
            suitability_score=reg_score,
            primary_target_candidate=reg_targets[0].column_name if reg_targets else None,
            candidate_targets_count=len(reg_targets),
            eligible_features_count=len(eligible_features),
            sample_size=total_rows,
            assumptions_and_limitations=reg_assumptions,
            warnings=reg_warnings,
            rejection_reasons=reg_rejections
        )

        # ---------------------------------------------------------------------
        # 6. Track Evaluation: C. Tabular Classification
        # ---------------------------------------------------------------------
        clf_suitable = False
        clf_score = 0.0
        clf_warnings: List[str] = []
        clf_rejections: List[str] = []
        clf_assumptions: List[str] = []

        clf_targets = [c for c in candidate_targets if PredictionObjective.CLASSIFICATION in c.supported_objectives]

        if not clf_targets:
            clf_rejections.append("No discrete categorical, boolean, or binary target candidates identified.")
        elif len(eligible_features) == 0:
            clf_rejections.append("No eligible predictive feature columns available after identifier and leakage pruning.")
        elif total_rows < self.min_rows:
            clf_rejections.append(f"Row count ({total_rows}) is below minimum threshold ({self.min_rows}) for classification.")
        else:
            primary_clf_target = clf_targets[0]
            class_dist = primary_clf_target.class_distribution or {}
            min_class_instances = min(class_dist.values()) if class_dist else 0

            if min_class_instances < self.min_class_instances:
                clf_warnings.append(
                    f"Smallest minority class contains only {min_class_instances} instances. "
                    f"5-Fold Stratified Cross-Validation requires at least {self.min_class_instances} instances per class."
                )

            if primary_clf_target.imbalance_ratio and primary_clf_target.imbalance_ratio < 0.10:
                clf_warnings.append(
                    f"Substantial class imbalance detected (ratio: {primary_clf_target.imbalance_ratio:.3f}). "
                    "Metrics should emphasize Balanced Accuracy, PR-AUC, and Macro F1 rather than raw accuracy."
                )

            clf_suitable = True
            clf_score = round(
                0.5 * primary_clf_target.suitability_score +
                0.3 * min(1.0, total_rows / 100.0) +
                0.2 * min(1.0, len(eligible_features) / 5.0),
                4
            )
            clf_assumptions.append("Assumes target labels are mutually exclusive discrete categories.")
            clf_assumptions.append("Assumes class distribution in training sample reflects operational inference population.")

        classification_track = TrackFeasibility(
            objective=PredictionObjective.CLASSIFICATION,
            is_suitable=clf_suitable,
            suitability_score=clf_score,
            primary_target_candidate=clf_targets[0].column_name if clf_targets else None,
            candidate_targets_count=len(clf_targets),
            eligible_features_count=len(eligible_features),
            sample_size=total_rows,
            assumptions_and_limitations=clf_assumptions,
            warnings=clf_warnings,
            rejection_reasons=clf_rejections
        )

        # ---------------------------------------------------------------------
        # 7. Aggregate Feasibility Synthesis
        # ---------------------------------------------------------------------
        supported_objectives: List[PredictionObjective] = []
        if ts_suitable:
            supported_objectives.append(PredictionObjective.TIME_SERIES)
        if reg_suitable:
            supported_objectives.append(PredictionObjective.REGRESSION)
        if clf_suitable:
            supported_objectives.append(PredictionObjective.CLASSIFICATION)

        is_overall_suitable = len(supported_objectives) > 0

        if not is_overall_suitable:
            if not unsupported_reasons:
                unsupported_reasons.append(
                    "Dataset does not currently satisfy minimum quality, target, or feature criteria for any predictive track."
                )

        return PredictionFeasibilityResponse(
            dataset_id=dataset_id,
            dataset_name=dataset_name,
            total_rows=total_rows,
            total_columns=total_columns,
            is_prediction_suitable=is_overall_suitable,
            supported_objectives=supported_objectives,
            time_series_feasibility=time_series_track,
            regression_feasibility=regression_track,
            classification_feasibility=classification_track,
            temporal_diagnostics=temporal_diag,
            candidate_targets=candidate_targets,
            eligible_features=eligible_features,
            excluded_features=excluded_features,
            unsupported_reasons=unsupported_reasons,
            general_recommendations=recommendations
        )

