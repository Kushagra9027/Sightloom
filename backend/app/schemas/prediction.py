from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field


class PredictionObjective(str, Enum):
    TIME_SERIES = "time_series"
    REGRESSION = "regression"
    CLASSIFICATION = "classification"


class TemporalDiagnostics(BaseModel):
    time_column: str
    is_valid_temporal: bool
    total_observations: int
    parsed_success_rate: float
    duplicate_timestamps_count: int
    has_duplicates: bool
    detected_frequency: Optional[str] = None
    regularity_score: float
    is_irregular: bool
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    span_days: Optional[float] = None
    expected_periods_count: Optional[int] = None
    missing_periods_count: int = 0
    is_event_series: bool = False
    recommended_aggregation: Optional[str] = None
    suitability_warnings: List[str] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class CandidateTarget(BaseModel):
    column_name: str
    semantic_type: str
    supported_objectives: List[PredictionObjective]
    recommended_objective: PredictionObjective
    suitability_score: float
    suitability_reason: str
    distinct_values_count: int
    missing_percentage: float
    variance: Optional[float] = None
    class_count: Optional[int] = None
    class_distribution: Optional[Dict[str, int]] = None
    imbalance_ratio: Optional[float] = None
    is_identifier_risk: bool = False
    warnings: List[str] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class FeatureEligibilityInfo(BaseModel):
    column_name: str
    semantic_type: str
    is_eligible: bool
    rejection_reason: Optional[str] = None
    missing_percentage: float
    unique_count: int
    is_leakage_risk: bool = False
    leakage_reason: Optional[str] = None

    model_config = ConfigDict(extra="ignore")


class TrackFeasibility(BaseModel):
    objective: PredictionObjective
    is_suitable: bool
    suitability_score: float
    primary_target_candidate: Optional[str] = None
    candidate_targets_count: int
    eligible_features_count: int
    sample_size: int
    assumptions_and_limitations: List[str] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    rejection_reasons: List[str] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class PredictionFeasibilityResponse(BaseModel):
    dataset_id: int
    dataset_name: str
    total_rows: int
    total_columns: int
    is_prediction_suitable: bool
    supported_objectives: List[PredictionObjective] = Field(default_factory=list)

    time_series_feasibility: Optional[TrackFeasibility] = None
    regression_feasibility: Optional[TrackFeasibility] = None
    classification_feasibility: Optional[TrackFeasibility] = None

    temporal_diagnostics: Optional[TemporalDiagnostics] = None
    candidate_targets: List[CandidateTarget] = Field(default_factory=list)
    eligible_features: List[str] = Field(default_factory=list)
    excluded_features: List[FeatureEligibilityInfo] = Field(default_factory=list)

    unsupported_reasons: List[str] = Field(default_factory=list)
    general_recommendations: List[str] = Field(default_factory=list)
    derived_columns: List[Dict[str, Any]] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class MetricScore(BaseModel):
    name: str
    value: Optional[float] = None
    is_valid: bool = True
    reason_if_invalid: Optional[str] = None

    model_config = ConfigDict(extra="ignore")


class FoldEvaluationResult(BaseModel):
    fold_index: int
    train_size: int
    val_size: int
    metrics: Dict[str, Optional[float]] = Field(default_factory=dict)
    warnings: List[str] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class CandidateModelResult(BaseModel):
    model_name: str
    model_family: str
    is_baseline: bool = False
    complexity_rank: int = 1
    fit_success: bool = True
    error_message: Optional[str] = None
    training_time_seconds: float = 0.0

    aggregate_metrics: Dict[str, Optional[float]] = Field(default_factory=dict)
    metric_std_devs: Dict[str, Optional[float]] = Field(default_factory=dict)
    metric_details: Dict[str, MetricScore] = Field(default_factory=dict)
    fold_results: List[FoldEvaluationResult] = Field(default_factory=list)

    outperforms_baseline: bool = False
    relative_improvement_pct: Optional[float] = None

    model_config = ConfigDict(extra="ignore")


class FeatureImportanceItem(BaseModel):
    feature_name: str
    importance_score: float
    std_dev: Optional[float] = None
    method: str = "permutation_on_val"

    model_config = ConfigDict(extra="ignore")


class PredictionIntervalDiagnostics(BaseModel):
    method: str
    coverage_80_half_width: Optional[float] = None
    coverage_95_half_width: Optional[float] = None
    calibration_sample_size: int = 0
    is_statistically_sound: bool = True
    warnings: List[str] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class ModelSelectionSummary(BaseModel):
    objective: PredictionObjective
    target_column: str
    time_column: Optional[str] = None
    total_samples: int
    features_used: List[str] = Field(default_factory=list)
    validation_strategy: str
    num_folds: int

    primary_metric_name: str
    baseline_model_name: str
    baseline_primary_metric_value: Optional[float] = None

    selected_model_name: str
    selected_model_family: str
    is_selected_better_than_baseline: bool = False
    selection_rationale: str

    candidate_evaluations: List[CandidateModelResult] = Field(default_factory=list)
    feature_importances: List[FeatureImportanceItem] = Field(default_factory=list)
    uncertainty_diagnostics: Optional[PredictionIntervalDiagnostics] = None

    warnings: List[str] = Field(default_factory=list)
    execution_duration_seconds: float = 0.0

    model_config = ConfigDict(extra="ignore")


class PredictionJobStatus(str, Enum):
    QUEUED = "QUEUED"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"


class CreatePredictionJobRequest(BaseModel):
    objective: PredictionObjective
    target_column: str
    features: Optional[List[str]] = None
    time_column: Optional[str] = None
    horizon: Optional[int] = None
    seasonality: Optional[int] = 1
    n_splits: Optional[int] = 5

    model_config = ConfigDict(extra="ignore")


class PredictionJobResponse(BaseModel):
    id: str
    dataset_id: int
    workspace_id: int
    objective: PredictionObjective
    target_column: str
    time_column: Optional[str] = None
    features: List[str] = Field(default_factory=list)
    status: str
    progress_stage: str
    progress_pct: int
    error_message: Optional[str] = None
    created_at: str
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    execution_duration_seconds: Optional[float] = None

    model_config = ConfigDict(extra="ignore")


class PredictionJobResultsResponse(BaseModel):
    job_id: str
    dataset_id: int
    status: str
    objective: PredictionObjective
    target_column: str
    selected_model_name: Optional[str] = None
    selected_model_family: Optional[str] = None
    is_selected_better_than_baseline: Optional[bool] = None
    primary_metric_name: Optional[str] = None
    baseline_model_name: Optional[str] = None
    baseline_primary_metric_value: Optional[float] = None
    selection_rationale: Optional[str] = None

    validation_summary: Optional[ModelSelectionSummary] = None
    feature_importances: List[FeatureImportanceItem] = Field(default_factory=list)
    uncertainty_diagnostics: Optional[PredictionIntervalDiagnostics] = None
    execution_duration_seconds: Optional[float] = None
    created_at: str
    completed_at: Optional[str] = None

    model_config = ConfigDict(extra="ignore")


class PredictionIntervalsResponse(BaseModel):
    confidence_80_lower: List[Optional[float]] = Field(default_factory=list)
    confidence_80_upper: List[Optional[float]] = Field(default_factory=list)
    confidence_95_lower: List[Optional[float]] = Field(default_factory=list)
    confidence_95_upper: List[Optional[float]] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class PredictionInferenceRequest(BaseModel):
    inputs: Optional[List[Dict[str, Any]]] = None
    horizon: Optional[int] = None

    model_config = ConfigDict(extra="ignore")


class PredictionInferenceResponse(BaseModel):
    job_id: str
    model_id: str
    model_name: str
    model_version: str
    objective: PredictionObjective
    predictions: List[Any]
    probabilities: Optional[List[Dict[str, float]]] = None
    prediction_intervals: Optional[PredictionIntervalsResponse] = None
    total_predictions: int
    warnings: List[str] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")



