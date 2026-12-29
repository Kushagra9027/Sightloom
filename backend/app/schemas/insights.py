from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, ConfigDict


class InsightItem(BaseModel):
    id: str = Field(..., description="Unique deterministic identifier for the insight")
    category: str = Field(..., description="Statistical category of the finding (Data Quality, Distribution, Correlation, Temporal, Categorical, Anomaly, Relationship)")
    title: str = Field(..., description="Concise, non-sensationalized headline of the statistical finding")
    description: str = Field(..., description="Factual, evidence-grounded explanation of the observed pattern")
    severity: str = Field(..., description="Diagnostic severity: info, low, medium, high, critical")
    importance_score: float = Field(..., ge=0.0, le=100.0, description="Ranked business/analytical importance (0.0 to 100.0)")
    confidence: str = Field(..., description="Statistical reliability: low, medium, high")
    confidence_score: float = Field(..., ge=0.0, le=1.0, description="Numeric confidence level (0.0 to 1.0)")
    evidence: Dict[str, Any] = Field(default_factory=dict, description="Underlying numerical metrics, statistical values, and thresholds")
    affected_columns: List[str] = Field(default_factory=list, description="Column names involved in this finding")
    sample_size: int = Field(..., ge=0, description="Number of valid observations used in computation")
    limitations: List[str] = Field(default_factory=list, description="Methodological boundaries, sample constraints, and observational caveats")
    recommended_action: str = Field(..., description="Exploratory next step or investigation guidance")
    detector: str = Field(..., description="Name of the detector module that identified this finding")

    model_config = ConfigDict(extra="ignore")


class DatasetInsightsResponse(BaseModel):
    dataset_id: int
    dataset_name: str
    row_count: int
    column_count: int
    execution_time_ms: float
    insights_count: int
    insights: List[InsightItem]
    categories_summary: Dict[str, int]
    max_importance_score: float

    model_config = ConfigDict(extra="ignore")

