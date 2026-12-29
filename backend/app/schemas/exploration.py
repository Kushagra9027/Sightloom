from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, model_validator


class ExploreQueryRequest(BaseModel):
    query_type: str = Field("scatter", description="Query operation: 'scatter', 'trend', 'group_comparison', 'cross_tab', or 'distribution'")
    column: Optional[str] = Field(None, description="Target column for single-feature distribution, profiling, or univariate analysis")
    x_column: Optional[str] = Field(None, description="Primary X axis column for scatter or trend")
    y_column: Optional[str] = Field(None, description="Primary Y axis column for scatter")
    category_column: Optional[str] = Field(None, description="Categorical dimension for grouping or cross-tab")
    metric_column: Optional[str] = Field(None, description="Numeric metric column for trend or group comparison")
    aggregation: Optional[str] = Field("mean", description="Aggregation function: 'mean', 'sum', 'median', 'count', 'min', 'max'")
    time_granularity: Optional[str] = Field("month", description="Time granularity: 'day', 'week', 'month', 'quarter', 'year'")
    max_points: Optional[int] = Field(500, ge=10, le=2000, description="Maximum data points to return for scatter plots")
    include_missing: Optional[bool] = Field(None, description="Whether to include missing values as 'Missing' group")
    weight_column: Optional[str] = Field(None, description="Optional weight column for weighted_mean")
    top_n: Optional[int] = Field(None, ge=1, le=500, description="Maximum groups to return")
    sort_by: Optional[str] = Field(None, description="Sort field ('value' or 'group')")
    sort_dir: Optional[str] = Field("desc", description="Sort direction ('asc' or 'desc')")
    cleaning_steps: Optional[List[Dict[str, Any]]] = Field(default_factory=list, description="Non-destructive cleaning steps")
    compare_mode: Optional[str] = Field(None, description="Trend comparison mode: 'prev_period' or 'prev_year'")
    moving_average: Optional[int] = Field(None, ge=2, le=30, description="Moving average window")
    split_by: Optional[str] = Field(None, description="Optional dimension to split trend or distribution")
    corr_method: Optional[str] = Field("pearson", description="Correlation method: 'pearson' or 'spearman'")
    segment_a: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Segment A filter criteria")
    segment_b: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Segment B filter criteria")
    filters: Optional[Dict[str, Any]] = Field(default_factory=dict, description="Active categorical, numerical, or date filter criteria")

    @model_validator(mode="before")
    @classmethod
    def resolve_aliases(cls, data: Any) -> Any:
        if isinstance(data, dict):
            data = dict(data)
            if "query_type" not in data and "operation" in data:
                data["query_type"] = data["operation"]
            if "column" in data:
                col_val = data["column"]
                if "x_column" not in data or not data["x_column"]:
                    data["x_column"] = col_val
                if "category_column" not in data or not data["category_column"]:
                    data["category_column"] = col_val
                if "metric_column" not in data or not data["metric_column"]:
                    data["metric_column"] = col_val
            if "category_column" not in data and "group_by" in data:
                data["category_column"] = data["group_by"]
            if "category_column" not in data and "group_column" in data:
                data["category_column"] = data["group_column"]
            if "category_column" not in data and "col_column" in data:
                data["category_column"] = data["col_column"]
            if "x_column" not in data and "date_column" in data:
                data["x_column"] = data["date_column"]
            if "x_column" not in data and "row_column" in data:
                data["x_column"] = data["row_column"]
            if "time_granularity" not in data and "granularity" in data:
                data["time_granularity"] = data["granularity"]
        return data


class ExploreQueryResponse(BaseModel):
    query_type: str
    columns_used: List[str]
    data_points: List[Dict[str, Any]]
    summary: Dict[str, Any] = Field(default_factory=dict)
    execution_time_ms: float

    def __contains__(self, item: str) -> bool:
        if item in ("points", "data_points", "groups", "summary", "metadata"):
            return True
        if hasattr(self, item):
            return True
        if isinstance(self.summary, dict) and item in self.summary:
            return True
        return False

    def __getitem__(self, item: str) -> Any:
        if item in ("points", "data_points", "groups"):
            return self.data_points
        if item in ("summary", "metadata"):
            return self.summary
        if hasattr(self, item):
            return getattr(self, item)
        if isinstance(self.summary, dict) and item in self.summary:
            return self.summary[item]
        raise KeyError(item)

    def get(self, item: str, default: Any = None) -> Any:
        try:
            return self[item]
        except KeyError:
            return default
