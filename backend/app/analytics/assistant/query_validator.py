import logging
from typing import List, Optional, Tuple
import numpy as np
import pandas as pd

from app.analytics.assistant.assistant_utils import infer_semantic_type, resolve_column_name
from app.schemas.chat import (
    AggregationFunction,
    AnalyticalOperation,
    FilterOperator,
    QueryFilter,
    StructuredQueryPlan,
)

logger = logging.getLogger(__name__)

NUMERIC_OPERATIONS = {
    AnalyticalOperation.SUM,
    AnalyticalOperation.MEAN,
    AnalyticalOperation.MEDIAN,
    AnalyticalOperation.MIN,
    AnalyticalOperation.MAX,
    AnalyticalOperation.STD,
    AnalyticalOperation.VAR,
    AnalyticalOperation.QUANTILES,
    AnalyticalOperation.DISTRIBUTION_SUMMARY,
    AnalyticalOperation.OUTLIER_SUMMARY,
    AnalyticalOperation.CORRELATION,
    AnalyticalOperation.TOP_N_OBSERVATIONS,
    AnalyticalOperation.BOTTOM_N_OBSERVATIONS,
    AnalyticalOperation.THRESHOLD_COUNT,
}

TIME_SERIES_OPERATIONS = {
    AnalyticalOperation.TIME_AGGREGATION,
    AnalyticalOperation.TREND_SUMMARY,
    AnalyticalOperation.PERIOD_OVER_PERIOD,
}


def validate_query_plan(
    plan: StructuredQueryPlan, df: pd.DataFrame
) -> Tuple[bool, Optional[str], StructuredQueryPlan]:
    """
    Validates a StructuredQueryPlan against the actual pandas DataFrame.
    Resolves column names (case-insensitively), checks type compatibility,
    sanitizes filters, and enforces resource caps.

    Returns:
        (is_valid: bool, error_reason: Optional[str], resolved_plan: StructuredQueryPlan)
    """
    if plan.operation in (AnalyticalOperation.CLARIFICATION_NEEDED, AnalyticalOperation.UNSUPPORTED):
        return True, None, plan

    if df.empty or len(df) == 0:
        return False, "The dataset contains no records to analyze.", plan

    valid_cols = list(df.columns)
    valid_cols_str = [str(c) for c in valid_cols]

    # Copy plan to avoid mutating caller's instance unexpectedly
    resolved_plan = plan.model_copy(deep=True)

    # 1. Enforce row limit bounds (1 to 50)
    if resolved_plan.limit is None or resolved_plan.limit <= 0:
        resolved_plan.limit = 10
    elif resolved_plan.limit > 50:
        resolved_plan.limit = 50

    # 2. Resolve target_column
    if resolved_plan.target_column:
        matched_col = resolve_column_name(resolved_plan.target_column, valid_cols_str)
        if not matched_col:
            return (
                False,
                f"Column '{resolved_plan.target_column}' was not found in the dataset.",
                resolved_plan
            )
        resolved_plan.target_column = matched_col

    # 3. Resolve group_by dimensions (max 2)
    if resolved_plan.group_by:
        resolved_groups = []
        for g_col in resolved_plan.group_by[:2]:  # Enforce at most 2 dimensions
            matched_g = resolve_column_name(g_col, valid_cols_str)
            if not matched_g:
                return (
                    False,
                    f"Grouping column '{g_col}' was not found in the dataset.",
                    resolved_plan
                )
            resolved_groups.append(matched_g)
        resolved_plan.group_by = resolved_groups

    # 4. Resolve time_column
    if resolved_plan.time_column:
        matched_time = resolve_column_name(resolved_plan.time_column, valid_cols_str)
        if not matched_time:
            return (
                False,
                f"Time column '{resolved_plan.time_column}' was not found in the dataset.",
                resolved_plan
            )
        resolved_plan.time_column = matched_time

    # 5. Resolve comparison_columns
    if resolved_plan.comparison_columns:
        resolved_comparisons = []
        for c_col in resolved_plan.comparison_columns:
            matched_c = resolve_column_name(c_col, valid_cols_str)
            if matched_c:
                resolved_comparisons.append(matched_c)
        resolved_plan.comparison_columns = resolved_comparisons

    # 6. Validate operation vs column semantic types
    if resolved_plan.operation in NUMERIC_OPERATIONS:
        if not resolved_plan.target_column:
            # Pick first eligible quantitative numeric column if unspecified
            from app.analytics.assistant.assistant_utils import is_eligible_analytical_metric
            eligible_candidates = [c for c in valid_cols if is_eligible_analytical_metric(df[c])]
            if eligible_candidates:
                resolved_plan.target_column = str(eligible_candidates[0])
            else:
                num_candidates = [c for c in valid_cols if pd.api.types.is_numeric_dtype(df[c])]
                if num_candidates:
                    resolved_plan.target_column = str(num_candidates[0])
                else:
                    return (
                        False,
                        f"Operation '{resolved_plan.operation.value}' requires a numerical column, but none was found.",
                        resolved_plan
                    )
        else:
            col_series = df[resolved_plan.target_column]
            has_null_filter = any(
                f.operator in (FilterOperator.IS_NULL, FilterOperator.NOT_NULL, "is_null", "not_null")
                for f in (resolved_plan.filters or [])
            )
            if not pd.api.types.is_numeric_dtype(col_series) and not (
                resolved_plan.operation == AnalyticalOperation.THRESHOLD_COUNT and has_null_filter
            ):
                # Try soft numeric coercion check
                non_null = col_series.dropna()
                if len(non_null) > 0:
                    coerced = pd.to_numeric(non_null.head(50), errors="coerce")
                    if coerced.notna().mean() < 0.7:
                        return (
                            False,
                            f"Column '{resolved_plan.target_column}' is not numeric and cannot be used for '{resolved_plan.operation.value}'.",
                            resolved_plan
                        )

        # For correlation discovery: if comparison columns unspecified, populate only with eligible metrics
        if resolved_plan.operation == AnalyticalOperation.CORRELATION:
            if not resolved_plan.comparison_columns:
                from app.analytics.assistant.assistant_utils import is_eligible_analytical_metric
                eligible_comps = [
                    str(c) for c in valid_cols
                    if is_eligible_analytical_metric(df[c]) and str(c) != resolved_plan.target_column
                ]
                resolved_plan.comparison_columns = eligible_comps

    # 7. Validate Time Series operations
    if resolved_plan.operation in TIME_SERIES_OPERATIONS:
        if not resolved_plan.time_column:
            # Search for datetime column
            for col in valid_cols:
                if pd.api.types.is_datetime64_any_dtype(df[col]):
                    resolved_plan.time_column = str(col)
                    break
            if not resolved_plan.time_column:
                # Try finding a parsable column
                for col in valid_cols:
                    if infer_semantic_type(df[col]) == "datetime":
                        resolved_plan.time_column = str(col)
                        break

            if not resolved_plan.time_column:
                return (
                    False,
                    "Time series analysis requires a date or time column, but none was identified in the dataset.",
                    resolved_plan
                )

        if not resolved_plan.target_column:
            # Find first numeric metric for aggregation
            num_cols = [c for c in valid_cols if pd.api.types.is_numeric_dtype(df[c])]
            if num_cols:
                resolved_plan.target_column = str(num_cols[0])

    # 8. Validate and sanitize filters
    if resolved_plan.filters:
        sanitized_filters = []
        for f in resolved_plan.filters:
            f_col = resolve_column_name(f.column, valid_cols_str)
            if not f_col:
                logger.warning(f"Filter column '{f.column}' not found; discarding filter condition.")
                continue

            # Ensure operator is valid
            if f.operator not in FilterOperator.__members__.values() and f.operator not in [
                op.value for op in FilterOperator
            ]:
                logger.warning(f"Unsupported filter operator '{f.operator}'; discarding filter.")
                continue

            sanitized_filters.append(QueryFilter(
                column=f_col,
                operator=f.operator,
                value=None if f.operator in (FilterOperator.IS_NULL, FilterOperator.NOT_NULL, "is_null", "not_null") else f.value
            ))
        resolved_plan.filters = sanitized_filters

    # 9. Validate optional date_range
    if getattr(resolved_plan, "date_range", None):
        dr = dict(resolved_plan.date_range or {})
        dr_col = dr.get("column")
        resolved_dr_col = resolve_column_name(dr_col, valid_cols_str) if dr_col else None
        if not resolved_dr_col:
            for col in valid_cols:
                if pd.api.types.is_datetime64_any_dtype(df[col]) or infer_semantic_type(df[col]) == "datetime":
                    resolved_dr_col = str(col)
                    break
        if resolved_dr_col:
            dr["column"] = resolved_dr_col
            resolved_plan.date_range = dr
        else:
            resolved_plan.date_range = None

    return True, None, resolved_plan
