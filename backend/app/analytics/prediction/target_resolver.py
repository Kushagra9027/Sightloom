from typing import Any, Dict, List, Optional, Tuple
import pandas as pd

from app.analytics.prediction.prediction_utils import (
    calculate_numeric_variance,
    get_non_null_series,
    is_constant_series,
    is_identifier_column,
)
from app.analytics.profiling import classify_column_semantics
from app.schemas.prediction import CandidateTarget, PredictionObjective


def evaluate_target_for_regression(
    series: pd.Series,
    semantics: Dict[str, Any],
    is_id: bool
) -> Tuple[bool, float, str, List[str]]:
    """
    Evaluates whether a column is suitable as a continuous regression target.
    Returns: (is_eligible, suitability_score, primary_reason, warnings)
    """
    warnings: List[str] = []
    if is_id:
        return False, 0.0, "Column is an entity identifier or index.", ["Identifiers cannot be used as predictive targets."]

    non_null = get_non_null_series(series)
    if len(non_null) < 10:
        return False, 0.0, "Insufficient observations for regression.", ["Target requires at least 10 non-null values."]

    if not pd.api.types.is_numeric_dtype(non_null):
        return False, 0.0, "Non-numeric data type is unsuitable for continuous regression.", []

    unique_cnt = int(non_null.nunique())
    if unique_cnt <= 2:
        return False, 0.0, "Binary values are better suited for classification than regression.", []

    if unique_cnt < 8:
        warnings.append(f"Low distinct target cardinality ({unique_cnt} unique values). Consider classification instead.")

    variance = calculate_numeric_variance(non_null)
    if variance is None or variance == 0.0:
        return False, 0.0, "Zero variance (constant column).", ["Target has no discriminative variation to predict."]

    # Score calculation
    missing_pct = float(series.isna().mean() * 100.0)
    completeness_score = max(0.0, 1.0 - (missing_pct / 100.0))
    cardinality_score = min(1.0, unique_cnt / 50.0)
    sem_conf = float(semantics.get("confidence", 0.9))

    suitability_score = round(0.4 * completeness_score + 0.3 * cardinality_score + 0.3 * sem_conf, 4)
    reason = f"Continuous quantitative numeric metric with {unique_cnt:,} distinct values and high completeness."

    return True, suitability_score, reason, warnings


def evaluate_target_for_classification(
    series: pd.Series,
    semantics: Dict[str, Any],
    is_id: bool
) -> Tuple[bool, float, str, List[str], Optional[Dict[str, int]], Optional[float]]:
    """
    Evaluates whether a column is suitable as a discrete classification target.
    Returns: (is_eligible, suitability_score, primary_reason, warnings, class_dist, imbalance_ratio)
    """
    warnings: List[str] = []
    if is_id:
        return False, 0.0, "Column is an entity identifier or index.", ["Identifiers cannot be used as classification targets."], None, None

    non_null = get_non_null_series(series)
    total_non_null = len(non_null)
    if total_non_null < 10:
        return False, 0.0, "Insufficient observations for classification.", ["Target requires at least 10 non-null values."], None, None

    unique_cnt = int(non_null.nunique())
    if unique_cnt <= 1:
        return False, 0.0, "Single-class column (zero variance).", ["All observations belong to the same class."], None, None

    if unique_cnt > 20:
        return (
            False,
            0.0,
            f"Excessive target cardinality ({unique_cnt} distinct classes).",
            ["Classification targets should ideally possess between 2 and 20 distinct classes to ensure generalization."],
            None,
            None
        )

    # Class distribution and imbalance
    val_counts = non_null.astype(str).value_counts()
    class_dist = {str(k): int(v) for k, v in val_counts.items()}
    min_count = int(val_counts.min())
    max_count = int(val_counts.max())
    imbalance_ratio = round(min_count / max_count, 4) if max_count > 0 else 0.0

    if min_count < 5:
        warnings.append(
            f"Minority class has only {min_count} instances. Minimum 5 instances per class recommended for 5-fold cross-validation."
        )

    if imbalance_ratio < 0.05:
        warnings.append(f"Severe class imbalance detected (imbalance ratio: {imbalance_ratio:.3f}).")

    missing_pct = float(series.isna().mean() * 100.0)
    completeness_score = max(0.0, 1.0 - (missing_pct / 100.0))
    balance_score = min(1.0, imbalance_ratio * 2.0)
    sem_conf = float(semantics.get("confidence", 0.9))

    suitability_score = round(0.4 * completeness_score + 0.3 * balance_score + 0.3 * sem_conf, 4)
    reason = f"Discrete categorical target with {unique_cnt} classes and {min_count} minimum minority class support."

    return True, suitability_score, reason, warnings, class_dist, imbalance_ratio


def resolve_candidate_targets(
    df: pd.DataFrame,
    schema_info: Optional[Dict[str, Any]] = None,
    explicit_target: Optional[str] = None
) -> Tuple[List[CandidateTarget], Optional[str], List[str]]:
    """
    Ranks candidate predictive targets across regression, classification, and time-series.
    Handles explicit user selection with validation.
    Returns:
        (candidate_targets_list, recommended_primary_target, general_selection_notes)
    """
    candidates: List[CandidateTarget] = []
    notes: List[str] = []

    if explicit_target:
        if explicit_target not in df.columns:
            notes.append(f"Explicitly requested target column '{explicit_target}' does not exist in dataset.")
            return [], None, notes

    for col in df.columns:
        if explicit_target and col != explicit_target:
            continue

        series = df[col]
        non_null = get_non_null_series(series)
        unique_cnt = int(non_null.nunique()) if len(non_null) > 0 else 0
        missing_pct = round(float(series.isna().mean() * 100.0), 2)
        variance = calculate_numeric_variance(series)

        semantics = classify_column_semantics(series)
        sem_type = semantics.get("semantic_type", "unknown")
        is_id, id_reason = is_identifier_column(series, schema_info)

        # Datetime and temporal columns are temporal axes, not predictive targets
        if sem_type in ("datetime", "temporal") or pd.api.types.is_datetime64_any_dtype(series):
            if explicit_target and col == explicit_target:
                notes.append(f"Target '{col}' is a datetime/temporal column. Datetime columns serve as chronological axes, not predictive targets.")
            continue

        # Evaluate Regression
        is_reg, reg_score, reg_reason, reg_warnings = evaluate_target_for_regression(series, semantics, is_id)

        # Evaluate Classification
        is_clf, clf_score, clf_reason, clf_warnings, class_dist, imb_ratio = evaluate_target_for_classification(
            series, semantics, is_id
        )

        supported_objs: List[PredictionObjective] = []
        if is_reg:
            supported_objs.append(PredictionObjective.REGRESSION)
            supported_objs.append(PredictionObjective.TIME_SERIES)
        if is_clf:
            supported_objs.append(PredictionObjective.CLASSIFICATION)

        if not supported_objs:
            if explicit_target:
                rejection_reason = id_reason or (
                    "Constant target (zero variance)" if is_constant_series(series) else "Unsupported target data type"
                )
                notes.append(f"Target '{col}' is unsuitable: {rejection_reason}")
            continue

        # Determine recommended objective
        if is_reg and is_clf:
            if reg_score >= clf_score:
                rec_obj = PredictionObjective.REGRESSION
                primary_score = reg_score
                primary_reason = reg_reason
                combined_warnings = reg_warnings
            else:
                rec_obj = PredictionObjective.CLASSIFICATION
                primary_score = clf_score
                primary_reason = clf_reason
                combined_warnings = clf_warnings
        elif is_reg:
            rec_obj = PredictionObjective.REGRESSION
            primary_score = reg_score
            primary_reason = reg_reason
            combined_warnings = reg_warnings
        else:
            rec_obj = PredictionObjective.CLASSIFICATION
            primary_score = clf_score
            primary_reason = clf_reason
            combined_warnings = clf_warnings

        candidates.append(CandidateTarget(
            column_name=col,
            semantic_type=sem_type,
            supported_objectives=supported_objs,
            recommended_objective=rec_obj,
            suitability_score=primary_score,
            suitability_reason=primary_reason,
            distinct_values_count=unique_cnt,
            missing_percentage=missing_pct,
            variance=variance,
            class_count=len(class_dist) if class_dist else None,
            class_distribution=class_dist,
            imbalance_ratio=imb_ratio,
            is_identifier_risk=is_id,
            warnings=combined_warnings
        ))

    # Sort candidates by suitability score descending
    candidates.sort(key=lambda c: c.suitability_score, reverse=True)

    recommended_target = candidates[0].column_name if candidates else None

    # Clarification note when top candidates are similarly scored
    if len(candidates) >= 2:
        top_diff = abs(candidates[0].suitability_score - candidates[1].suitability_score)
        if top_diff < 0.05:
            notes.append(
                f"Columns '{candidates[0].column_name}' (score: {candidates[0].suitability_score}) and "
                f"'{candidates[1].column_name}' (score: {candidates[1].suitability_score}) are similarly suitable. "
                "Explicit target confirmation recommended."
            )

    return candidates, recommended_target, notes
