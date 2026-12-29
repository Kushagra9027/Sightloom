from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, ConfigDict


class ExecutiveSummary(BaseModel):
    overall_condition: str = Field(
        ...,
        description="High-level health and integrity state of the dataset (e.g. 'Strong integrity with isolated tail skewness')"
    )
    headline: str = Field(
        ...,
        description="Concise, non-sensationalized business executive headline"
    )
    key_findings: List[str] = Field(
        default_factory=list,
        description="Bullet points of the most prominent, statistically grounded analytical observations"
    )
    data_quality_assessment: str = Field(
        ...,
        description="Factual assessment of completeness, missing values, duplicates, and type consistency"
    )
    operational_risks: List[str] = Field(
        default_factory=list,
        description="Potential operational or observational vulnerabilities identified strictly from the data"
    )
    methodological_limitations: List[str] = Field(
        default_factory=list,
        description="Observational boundaries, sampling constraints, and non-causal caveats"
    )
    suggested_next_steps: List[str] = Field(
        default_factory=list,
        description="Concrete, practical data exploration or validation steps"
    )

    model_config = ConfigDict(extra="ignore")


class InsightExplanation(BaseModel):
    insight_id: str = Field(
        ...,
        description="ID of the underlying D1 statistical insight being explained (e.g., 'corr-sales-ad_spend')"
    )
    business_interpretation: str = Field(
        ...,
        description="Plain-language interpretation of what the statistical metric indicates"
    )
    why_it_matters: str = Field(
        ...,
        description="Analytical and operational significance of the observed pattern"
    )
    investigation_guidance: str = Field(
        ...,
        description="What business stakeholders or analysts should verify in source workflows"
    )
    limitations: List[str] = Field(
        default_factory=list,
        description="Methodological caveats, sample restrictions, or non-causality notices"
    )

    model_config = ConfigDict(extra="ignore")


class AnomalyExplanation(BaseModel):
    insight_id: str = Field(
        ...,
        description="ID of the underlying D1 anomaly/outlier insight"
    )
    nature_of_divergence: str = Field(
        ...,
        description="Classification: 'Statistical Outlier', 'Potential Data Quality Issue', 'Legitimate High-Value Observation', or 'Indeterminate'"
    )
    explanation: str = Field(
        ...,
        description="Contextual explanation of why the observation deviates from the distribution"
    )
    investigation_steps: List[str] = Field(
        default_factory=list,
        description="Specific diagnostic actions to verify validity without making accusatory assumptions"
    )

    model_config = ConfigDict(extra="ignore")


class ActionableRecommendation(BaseModel):
    title: str = Field(
        ...,
        description="Concise headline for the recommended action"
    )
    supporting_insight_ids: List[str] = Field(
        default_factory=list,
        description="List of D1 insight IDs that justify and substantiate this recommendation"
    )
    suggested_action: str = Field(
        ...,
        description="Specific exploratory, validation, or modeling action to undertake"
    )
    expected_benefit: str = Field(
        ...,
        description="Realistic analytical improvement (e.g. 'Prevents collinear variance inflation')"
    )
    priority: str = Field(
        ...,
        description="Priority level: 'high', 'medium', or 'low'"
    )
    confidence: str = Field(
        ...,
        description="Statistical confidence: 'high', 'medium', or 'low'"
    )
    limitations: List[str] = Field(
        default_factory=list,
        description="Boundaries, assumptions, and risks of taking this action"
    )

    model_config = ConfigDict(extra="ignore")


class AIInsightsStructuredPayload(BaseModel):
    """
    Strict schema enforced for Gemini JSON generation.
    """
    executive_summary: ExecutiveSummary
    insight_explanations: List[InsightExplanation] = Field(default_factory=list)
    anomaly_explanations: List[AnomalyExplanation] = Field(default_factory=list)
    actionable_recommendations: List[ActionableRecommendation] = Field(default_factory=list)

    model_config = ConfigDict(extra="ignore")


class AIIntelligenceResponse(BaseModel):
    """
    Public API response schema for DATAVYN AI Intelligence.
    """
    dataset_id: int
    dataset_name: str
    status: str = Field(
        ...,
        description="Operational status: 'success', 'fallback', 'unavailable', 'rate_limited'"
    )
    model_used: Optional[str] = None
    provider_used: Optional[str] = None
    fallback_used: bool = False
    is_cached: bool = False
    execution_time_ms: float
    executive_summary: Optional[ExecutiveSummary] = None
    insight_explanations: List[InsightExplanation] = Field(default_factory=list)
    anomaly_explanations: List[AnomalyExplanation] = Field(default_factory=list)
    actionable_recommendations: List[ActionableRecommendation] = Field(default_factory=list)
    usage: Optional[Dict[str, Any]] = None
    fallback_message: Optional[str] = None

    model_config = ConfigDict(extra="ignore")

