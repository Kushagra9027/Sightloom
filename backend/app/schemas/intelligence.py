from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator


EpistemicStatus = Literal["observed_fact", "strong_inference", "weak_inference", "unknown"]
ConfidenceLevel = Literal["high", "medium", "low", "unknown"]
PriorityLevel = Literal["high", "medium", "low"]
QualityTier = Literal["strong", "moderate", "exploratory", "low_confidence"]


class ColumnUnderstanding(BaseModel):
    column: str
    semantic_type: str = "unknown"
    inferred_role: str = "attribute"
    description: str = ""
    importance_score: float = Field(0.5, ge=0.0, le=1.0)
    epistemic_status: EpistemicStatus = "observed_fact"
    confidence: ConfidenceLevel = "medium"
    cardinality: int = 0
    missing_pct: float = 0.0
    limitations: List[str] = Field(default_factory=list)
    model_config = ConfigDict(extra="ignore")


class StructuralUnderstanding(BaseModel):
    row_count: int = 0
    column_count: int = 0
    duplicate_rows: int = 0
    duplicate_pct: float = 0.0
    missing_cells_pct: float = 0.0
    data_health_score: float = 100.0
    health_grade: str = "Excellent"
    constant_columns: List[str] = Field(default_factory=list)
    high_cardinality_columns: List[str] = Field(default_factory=list)
    identifier_columns: List[str] = Field(default_factory=list)
    date_columns: List[str] = Field(default_factory=list)
    numeric_columns: List[str] = Field(default_factory=list)
    categorical_columns: List[str] = Field(default_factory=list)
    boolean_columns: List[str] = Field(default_factory=list)
    text_columns: List[str] = Field(default_factory=list)
    relationships_summary: str = ""
    model_config = ConfigDict(extra="ignore")


class SemanticUnderstanding(BaseModel):
    likely_representation: str = "General tabular observations"
    likely_subject: str = "Tabular dataset"
    analytical_purpose: str = "Exploratory quantitative and categorical analysis"
    potential_use_cases: List[str] = Field(default_factory=list)
    domain_label: str = "General Tabular"
    domain_confidence: ConfidenceLevel = "low"
    domain_confidence_score: float = Field(0.0, ge=0.0, le=1.0)
    epistemic_status: EpistemicStatus = "weak_inference"
    metadata_sufficiency: Literal["sufficient", "partial", "insufficient"] = "partial"
    key_columns: List[str] = Field(default_factory=list)
    potential_dimensions: List[str] = Field(default_factory=list)
    potential_measures: List[str] = Field(default_factory=list)
    potential_time_dimensions: List[str] = Field(default_factory=list)
    potential_identifiers: List[str] = Field(default_factory=list)
    potential_targets: List[str] = Field(default_factory=list)
    potential_groupings: List[str] = Field(default_factory=list)
    potential_relationships: List[str] = Field(default_factory=list)
    analytical_limitations: List[str] = Field(default_factory=list)
    source: Literal["ai_hybrid", "deterministic"] = "deterministic"
    model_config = ConfigDict(extra="ignore")


class DatasetUnderstandingResult(BaseModel):
    structural: StructuralUnderstanding
    semantic: SemanticUnderstanding
    columns: List[ColumnUnderstanding] = Field(default_factory=list)
    capabilities: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(extra="ignore")


class ExecutionBudget(BaseModel):
    total_rows: int = 0
    total_columns: int = 0
    complexity_tier: Literal["minimal", "lightweight", "standard", "heavy"] = "standard"
    max_analyses: int = 8
    max_kpis: int = 5
    max_charts: int = 5
    sampling_applied: bool = False
    sample_size: Optional[int] = None
    sampling_reason: Optional[str] = None
    allow_multivariate_advanced: bool = True
    max_scatter_points: int = 500
    max_matrix_columns: int = 20
    timeout_seconds: float = 15.0
    model_config = ConfigDict(extra="ignore")


class AnalyticalOperationSpec(BaseModel):
    id: str
    operation: str
    reason: str
    priority: PriorityLevel = "medium"
    confidence: ConfidenceLevel = "medium"
    required_columns: List[str] = Field(default_factory=list)
    expected_analytical_value: str = ""
    chart_type: Optional[str] = None
    aggregation: Optional[str] = None
    group_by: Optional[str] = None
    metric_column: Optional[str] = None
    time_column: Optional[str] = None
    time_granularity: Optional[str] = "month"
    top_n: Optional[int] = 10
    parameters: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(extra="ignore")


class PlannedKPISpec(BaseModel):
    id: str
    label: str
    metric_type: str = "average"
    column: Optional[str] = None
    aggregation: str = "mean"
    reason: str = ""
    priority: PriorityLevel = "medium"
    confidence: ConfidenceLevel = "high"
    expected_analytical_value: str = ""
    model_config = ConfigDict(extra="ignore")


class PlannedChartSpec(BaseModel):
    id: str
    title: str
    chart_type: str
    role: Literal["hero", "supporting", "deep_dive"] = "supporting"
    columns: List[str] = Field(default_factory=list)
    operation: str
    aggregation: Optional[str] = None
    group_by: Optional[str] = None
    metric_column: Optional[str] = None
    time_column: Optional[str] = None
    time_granularity: Optional[str] = "month"
    reason: str = ""
    priority: PriorityLevel = "medium"
    confidence: ConfidenceLevel = "medium"
    expected_analytical_value: str = ""
    model_config = ConfigDict(extra="ignore")


class AnalyticalPlan(BaseModel):
    dataset_understanding_summary: str = ""
    domain_inference: str = "General Tabular"
    domain_confidence: ConfidenceLevel = "low"
    dataset_purpose: str = ""
    key_columns: List[str] = Field(default_factory=list)
    important_dimensions: List[str] = Field(default_factory=list)
    important_measures: List[str] = Field(default_factory=list)
    important_time_dimensions: List[str] = Field(default_factory=list)
    analytical_limitations: List[str] = Field(default_factory=list)
    data_quality_concerns: List[str] = Field(default_factory=list)
    recommended_analyses: List[AnalyticalOperationSpec] = Field(default_factory=list)
    recommended_visualizations: List[PlannedChartSpec] = Field(default_factory=list)
    recommended_kpis: List[PlannedKPISpec] = Field(default_factory=list)
    important_relationships: List[str] = Field(default_factory=list)
    potential_discoveries: List[str] = Field(default_factory=list)
    suggested_next_questions: List[str] = Field(default_factory=list)
    recommended_deep_dives: List[str] = Field(default_factory=list)
    prioritized_sections: List[str] = Field(default_factory=list)
    plan_source: Literal["ai_planned", "deterministic"] = "deterministic"
    model_config = ConfigDict(extra="ignore")


class PlanValidationRejection(BaseModel):
    item_id: str
    item_kind: Literal["analysis", "kpi", "visualization"]
    reason: str
    model_config = ConfigDict(extra="ignore")


class PlanValidationReport(BaseModel):
    accepted_analyses: int = 0
    accepted_kpis: int = 0
    accepted_visualizations: int = 0
    rejected_count: int = 0
    rejections: List[PlanValidationRejection] = Field(default_factory=list)
    model_config = ConfigDict(extra="ignore")


class EvidenceItem(BaseModel):
    evidence_id: str
    operation: str
    columns_used: List[str] = Field(default_factory=list)
    metrics: Dict[str, Any] = Field(default_factory=dict)
    summary_text: str = ""
    chart_data: List[Dict[str, Any]] = Field(default_factory=list)
    sample_size: int = 0
    total_rows: int = 0
    sampling_applied: bool = False
    sampling_note: Optional[str] = None
    limitations: List[str] = Field(default_factory=list)
    execution_time_ms: float = 0.0
    source_module: str = "exploration_engine"
    model_config = ConfigDict(extra="ignore")


class EvidenceRegistry(BaseModel):
    items: List[EvidenceItem] = Field(default_factory=list)
    valid_ids: List[str] = Field(default_factory=list)
    total_rows_analyzed: int = 0
    sampling_applied: bool = False
    sample_size: Optional[int] = None
    model_config = ConfigDict(extra="ignore")


class FindingRankingFactors(BaseModel):
    magnitude: float = 0.0
    statistical_evidence: float = 0.0
    confidence_weight: float = 0.0
    novelty: float = 0.0
    data_quality_impact: float = 0.0
    analytical_usefulness: float = 0.0
    sample_adequacy: float = 0.0
    reliability: float = 0.0
    interpretability: float = 0.0
    model_config = ConfigDict(extra="ignore")


class CaveatItem(BaseModel):
    id: str
    caveat_type: str
    severity: Literal["high", "medium", "low"] = "medium"
    title: str
    description: str
    affected_columns: List[str] = Field(default_factory=list)
    evidence_reference: Optional[str] = None
    verified_metrics: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(extra="ignore")


class InvestigationStep(BaseModel):
    step_number: int
    action: str
    question: str
    outcome_summary: str
    columns_examined: List[str] = Field(default_factory=list)
    supports_finding: Optional[bool] = None
    evidence_reference: Optional[str] = None
    verified_metrics: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(extra="ignore")


class InvestigationSummary(BaseModel):
    investigation_id: str
    target_finding_id: str
    finding_title: str
    status: Literal["confirmed", "partially_supported", "weakened_by_caveat", "inconclusive"] = "partially_supported"
    robustness_verdict: str = ""
    steps: List[InvestigationStep] = Field(default_factory=list)
    alternative_explanations: List[str] = Field(default_factory=list)
    limitations: List[str] = Field(default_factory=list)
    recommended_follow_up: str = ""
    follow_up_question: str = ""
    steps_executed: int = 0
    budget_limit: int = 5
    model_config = ConfigDict(extra="ignore")


class SynthesizedFinding(BaseModel):
    finding_id: str
    title: str
    explanation: str
    category: Literal[
        "discovery",
        "trend",
        "anomaly",
        "relationship",
        "distribution",
        "data_quality",
        "segment_difference",
        "statistical_finding",
        "pattern",
        "structural_change",
        "caveat",
    ] = "statistical_finding"
    importance_score: float = Field(0.0, ge=0.0, le=100.0)
    quality_tier: QualityTier = "moderate"
    ranking_factors: FindingRankingFactors = Field(default_factory=FindingRankingFactors)
    confidence: ConfidenceLevel = "medium"
    epistemic_status: EpistemicStatus = "observed_fact"
    relevant_columns: List[str] = Field(default_factory=list)
    evidence_references: List[str] = Field(default_factory=list)
    verified_metrics: Dict[str, Any] = Field(default_factory=dict)
    suggested_follow_up: Optional[str] = None
    limitations: List[str] = Field(default_factory=list)
    # Structured rich Phase 4 explanation fields (additive & backwards-compatible)
    what_happened: str = ""
    why_interesting: str = ""
    reliability_summary: str = ""
    potential_explanation: str = ""
    recommended_investigation: str = ""
    recommended_visualization: str = ""
    explorations_tab: str = "overview"
    follow_up_question: str = ""
    caveats: List[str] = Field(default_factory=list)
    effect_size: Optional[float] = None
    model_config = ConfigDict(extra="ignore")

    @field_validator("category", mode="before")
    @classmethod
    def _normalize_category(cls, v: Any) -> str:
        s = str(v or "").strip().lower().replace("-", "_").replace(" ", "_")
        mapping = {
            "anomaly": "anomaly",
            "anomaly_detection": "anomaly",
            "outliers": "anomaly",
            "distribution": "distribution",
            "numeric_distribution": "distribution",
            "categorical_distribution": "distribution",
            "trend": "trend",
            "temporal": "trend",
            "temporal_trend": "trend",
            "relationship": "relationship",
            "correlation": "relationship",
            "correlation_association": "relationship",
            "data_quality": "data_quality",
            "quality": "data_quality",
            "segment_difference": "segment_difference",
            "segment": "segment_difference",
            "group_comparison": "segment_difference",
            "pattern": "pattern",
            "structural_change": "structural_change",
            "drift": "structural_change",
            "caveat": "caveat",
            "misleading": "caveat",
            "discovery": "discovery",
            "statistical_finding": "statistical_finding",
        }
        return mapping.get(s, "statistical_finding")

    @field_validator("confidence", mode="before")
    @classmethod
    def _normalize_confidence(cls, v: Any) -> str:
        s = str(v or "").strip().lower()
        return s if s in ("high", "medium", "low", "unknown") else "medium"

    @field_validator("quality_tier", mode="before")
    @classmethod
    def _normalize_quality_tier(cls, v: Any) -> str:
        s = str(v or "").strip().lower().replace(" ", "_")
        return s if s in ("strong", "moderate", "exploratory", "low_confidence") else "moderate"


class AnalyticalNarrative(BaseModel):
    dataset_overview: str = ""
    important_observations: List[str] = Field(default_factory=list)
    key_patterns: List[str] = Field(default_factory=list)
    potential_limitations: List[str] = Field(default_factory=list)
    opportunities: List[str] = Field(default_factory=list)
    recommended_next_investigations: List[str] = Field(default_factory=list)
    narrative_source: Literal["ai_synthesized", "deterministic"] = "deterministic"
    grounding_verified: bool = True
    model_config = ConfigDict(extra="ignore")


class KPISparklinePoint(BaseModel):
    label: str
    value: float
    model_config = ConfigDict(extra="ignore")


class AdaptiveKPI(BaseModel):
    id: str
    label: str
    formatted_value: str
    raw_value: Optional[Any] = None
    unit: str = ""
    column: Optional[str] = None
    metric_type: str = "average"
    calculation_method: str = ""
    explanation: str = ""
    comparison_text: Optional[str] = None
    comparison_delta: Optional[float] = None
    confidence: ConfidenceLevel = "high"
    evidence_reference: str
    sparkline_data: List[KPISparklinePoint] = Field(default_factory=list)
    sparkline_type: Optional[Literal["area", "bar", "line"]] = None
    sparkline_source: str = ""
    importance_score: float = Field(0.0, ge=0.0, le=100.0)
    quality_tier: Optional[QualityTier] = None
    why_important: str = ""
    drilldown_tab: str = "overview"
    related_columns: List[str] = Field(default_factory=list)
    badge: Optional[str] = None
    finding_id: Optional[str] = None
    caveats: List[str] = Field(default_factory=list)
    follow_up_question: str = ""
    detail_specification: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(extra="ignore")


class AdaptiveChart(BaseModel):
    id: str
    title: str
    subtitle: str = ""
    chart_type: str
    role: Literal["hero", "supporting", "deep_dive"] = "supporting"
    columns: List[str] = Field(default_factory=list)
    data_points: List[Dict[str, Any]] = Field(default_factory=list)
    summary: Dict[str, Any] = Field(default_factory=dict)
    explanation: str = ""
    evidence_reference: str
    x_key: Optional[str] = None
    y_key: Optional[str] = None
    sampling_note: Optional[str] = None
    importance_score: float = Field(0.0, ge=0.0, le=100.0)
    quality_tier: Optional[QualityTier] = None
    finding_id: Optional[str] = None
    why_selected: str = ""
    explorations_tab: str = "overview"
    follow_up_question: str = ""
    caveats: List[str] = Field(default_factory=list)
    drilldown_summary: Dict[str, Any] = Field(default_factory=dict)
    model_config = ConfigDict(extra="ignore")


class AdaptiveOverviewConfig(BaseModel):
    kpis: List[AdaptiveKPI] = Field(default_factory=list)
    charts: List[AdaptiveChart] = Field(default_factory=list)
    prioritized_sections: List[str] = Field(default_factory=list)
    layout_rationale: str = ""
    hero_finding_summary: Optional[str] = None
    priority_metrics: List[str] = Field(default_factory=list)
    selection_strategy: str = "finding_and_importance_ranked"
    model_config = ConfigDict(extra="ignore")


class UniversalIntelligencePackage(BaseModel):
    dataset_id: int
    dataset_name: str
    workspace_id: int
    status: Literal["success", "partial", "fallback", "rate_limited", "empty"] = "success"
    model_used: str = "deterministic"
    provider_used: str = "deterministic_engine"
    fallback_used: bool = False
    is_cached: bool = False
    content_fingerprint: str = ""
    prompt_version: str = "u_v1"
    execution_time_ms: float = 0.0
    understanding: DatasetUnderstandingResult
    budget: ExecutionBudget
    plan: AnalyticalPlan
    validation_report: PlanValidationReport
    evidence: EvidenceRegistry
    overview: AdaptiveOverviewConfig
    findings: List[SynthesizedFinding] = Field(default_factory=list)
    narrative: AnalyticalNarrative
    recommendations: List[Dict[str, Any]] = Field(default_factory=list)
    suggested_next_questions: List[str] = Field(default_factory=list)
    investigations: List[InvestigationSummary] = Field(default_factory=list)
    caveats: List[CaveatItem] = Field(default_factory=list)
    discovery_summary: Dict[str, Any] = Field(default_factory=dict)
    fallback_message: Optional[str] = None
    model_config = ConfigDict(extra="ignore")


class IntelligenceOverviewResponse(BaseModel):
    dataset_id: int
    dataset_name: str
    status: str
    is_cached: bool = False
    content_fingerprint: str = ""
    understanding: DatasetUnderstandingResult
    overview: AdaptiveOverviewConfig
    budget: ExecutionBudget
    execution_time_ms: float = 0.0
    model_config = ConfigDict(extra="ignore")


class IntelligenceFindingsResponse(BaseModel):
    dataset_id: int
    dataset_name: str
    status: str
    is_cached: bool = False
    findings_count: int = 0
    findings: List[SynthesizedFinding] = Field(default_factory=list)
    narrative: AnalyticalNarrative
    model_config = ConfigDict(extra="ignore")


class IntelligenceRecommendationsResponse(BaseModel):
    dataset_id: int
    dataset_name: str
    status: str
    is_cached: bool = False
    recommendations: List[Dict[str, Any]] = Field(default_factory=list)
    suggested_next_questions: List[str] = Field(default_factory=list)
    recommended_deep_dives: List[str] = Field(default_factory=list)
    model_config = ConfigDict(extra="ignore")
