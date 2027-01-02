import math
import time
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

from app.schemas.chat import (
    AggregationFunction,
    AnalyticalOperation,
    ExecutionResult,
    FilterOperator,
    StructuredQueryPlan,
)


def _series_to_binary_flag(series: pd.Series) -> Optional[pd.Series]:
    """Converts a boolean / Yes-No / True-False / 0-1 series to a 0.0/1.0 numeric series if binary."""
    if pd.api.types.is_bool_dtype(series):
        return series.astype(float)
    non_null = series.dropna()
    if len(non_null) == 0:
        return None
    if pd.api.types.is_numeric_dtype(non_null):
        uniq = set(non_null.unique().tolist())
        if uniq.issubset({0, 1, 0.0, 1.0}):
            return pd.to_numeric(series, errors="coerce")
        return None
    norm = non_null.astype(str).str.strip().str.lower()
    uniq_str = set(norm.unique().tolist())
    true_vals = {"yes", "y", "true", "t", "1", "returned"}
    false_vals = {"no", "n", "false", "f", "0", "kept", "not returned"}
    if len(uniq_str) >= 1 and uniq_str.issubset(true_vals | false_vals):
        full_norm = series.astype(str).str.strip().str.lower()
        out = pd.Series(np.nan, index=series.index, dtype=float)
        out[series.notna() & full_norm.isin(true_vals)] = 1.0
        out[series.notna() & full_norm.isin(false_vals)] = 0.0
        return out
    return None


def apply_safe_filters(df: pd.DataFrame, plan: StructuredQueryPlan) -> pd.DataFrame:
    """
    Applies declarative filter conditions using safe boolean masking.
    No code execution (no eval, no exec, no SQL string construction).
    """
    filtered_df = df

    # Apply explicit date_range if provided
    dr = getattr(plan, "date_range", None)
    if isinstance(dr, dict) and dr.get("column") and dr["column"] in filtered_df.columns:
        from app.analytics.date_parser import parse_dates_smart
        dt_series, _fmt = parse_dates_smart(filtered_df[dr["column"]])
        if dr.get("start"):
            filtered_df = filtered_df[dt_series >= pd.Timestamp(str(dr["start"]))]
            dt_series = dt_series.loc[filtered_df.index]
        if dr.get("end"):
            end_str = str(dr["end"])
            end_dt = pd.Timestamp(end_str)
            if len(end_str) == 10:
                end_dt = end_dt + pd.Timedelta(days=1) - pd.Timedelta(microseconds=1)
            filtered_df = filtered_df[dt_series <= end_dt]

    if not plan.filters:
        return filtered_df

    for flt in plan.filters:
        col = flt.column
        if col not in filtered_df.columns:
            continue

        op = flt.operator
        val = flt.value
        series = filtered_df[col]

        try:
            # Date-string comparison using shared column-level date parser
            if (
                isinstance(val, str)
                and len(val) >= 10
                and val[4:5] == "-"
                and val[7:8] == "-"
                and op in (FilterOperator.GTE, ">=", FilterOperator.LTE, "<=", FilterOperator.GT, ">", FilterOperator.LT, "<", FilterOperator.EQ, "==")
            ):
                from app.analytics.date_parser import parse_dates_smart
                dt_series, _fmt = parse_dates_smart(series)
                target_dt = pd.Timestamp(val)
                if op in (FilterOperator.GTE, ">="):
                    filtered_df = filtered_df[dt_series >= target_dt]
                elif op in (FilterOperator.LTE, "<="):
                    # Include full end day if no time component was supplied
                    end_dt = target_dt + pd.Timedelta(days=1) - pd.Timedelta(microseconds=1) if len(val) == 10 else target_dt
                    filtered_df = filtered_df[dt_series <= end_dt]
                elif op in (FilterOperator.GT, ">"):
                    filtered_df = filtered_df[dt_series > target_dt]
                elif op in (FilterOperator.LT, "<"):
                    filtered_df = filtered_df[dt_series < target_dt]
                elif op in (FilterOperator.EQ, "=="):
                    filtered_df = filtered_df[dt_series.dt.date == target_dt.date()]
                continue

            if op in (FilterOperator.IS_NULL, "is_null"):
                if pd.api.types.is_object_dtype(series) or pd.api.types.is_string_dtype(series):
                    null_mask = series.isna() | (series.astype(str).str.strip().str.lower().isin({"", "nan", "none", "null", "na"}))
                else:
                    null_mask = series.isna()
                filtered_df = filtered_df[null_mask]
                continue

            if op in (FilterOperator.NOT_NULL, "not_null"):
                if pd.api.types.is_object_dtype(series) or pd.api.types.is_string_dtype(series):
                    null_mask = series.isna() | (series.astype(str).str.strip().str.lower().isin({"", "nan", "none", "null", "na"}))
                else:
                    null_mask = series.isna()
                filtered_df = filtered_df[~null_mask]
                continue

            if op in (FilterOperator.EQ, "=="):
                # Try numeric comparison if series is numeric
                if pd.api.types.is_numeric_dtype(series):
                    num_val = float(val) if not isinstance(val, (int, float)) else val
                    filtered_df = filtered_df[series == num_val]
                else:
                    filtered_df = filtered_df[series.astype(str).str.lower() == str(val).lower()]

            elif op in (FilterOperator.NEQ, "!="):
                if pd.api.types.is_numeric_dtype(series):
                    num_val = float(val) if not isinstance(val, (int, float)) else val
                    filtered_df = filtered_df[series != num_val]
                else:
                    filtered_df = filtered_df[series.fillna("").astype(str).str.lower() != str(val).lower()]

            elif op in (FilterOperator.GT, ">"):
                num_val = float(val)
                filtered_df = filtered_df[pd.to_numeric(series, errors="coerce") > num_val]

            elif op in (FilterOperator.GTE, ">="):
                num_val = float(val)
                filtered_df = filtered_df[pd.to_numeric(series, errors="coerce") >= num_val]

            elif op in (FilterOperator.LT, "<"):
                num_val = float(val)
                filtered_df = filtered_df[pd.to_numeric(series, errors="coerce") < num_val]

            elif op in (FilterOperator.LTE, "<="):
                num_val = float(val)
                filtered_df = filtered_df[pd.to_numeric(series, errors="coerce") <= num_val]

            elif op in (FilterOperator.IN, "in"):
                if isinstance(val, (list, tuple, set)):
                    str_vals = [str(v).lower() for v in val]
                    filtered_df = filtered_df[series.astype(str).str.lower().isin(str_vals)]

            elif op in (FilterOperator.NOT_IN, "not_in"):
                if isinstance(val, (list, tuple, set)):
                    str_vals = [str(v).lower() for v in val]
                    filtered_df = filtered_df[~series.fillna("").astype(str).str.lower().isin(str_vals)]

            elif op in (FilterOperator.CONTAINS, "contains"):
                filtered_df = filtered_df[
                    series.astype(str).str.contains(str(val), case=False, na=False, regex=False)
                ]
        except Exception:
            # If any individual filter evaluation fails, continue with current filtered subset
            continue

    return filtered_df


def execute_query_plan(df: pd.DataFrame, plan: StructuredQueryPlan) -> ExecutionResult:
    """
    Executes a validated StructuredQueryPlan strictly using deterministic Pandas / NumPy operations.
    Returns structured numerical results and verifiable facts.
    """
    start_time = time.perf_counter()

    if plan.operation in (AnalyticalOperation.CLARIFICATION_NEEDED, AnalyticalOperation.UNSUPPORTED):
        return ExecutionResult(
            operation=plan.operation.value,
            columns_used=[],
            summary_metric=None,
            metric_name=None,
            data_points=[],
            row_count_analyzed=0,
            is_empty=True,
            execution_time_ms=0.1,
            formatted_insights=[]
        )

    # 1. Apply declarative filters
    working_df = apply_safe_filters(df, plan)
    row_count = len(working_df)
    limit = plan.limit or 10

    if row_count == 0:
        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        return ExecutionResult(
            operation=plan.operation.value,
            columns_used=[plan.target_column] if plan.target_column else [],
            summary_metric=0,
            metric_name="record_count",
            data_points=[],
            row_count_analyzed=0,
            is_empty=True,
            execution_time_ms=elapsed_ms,
            formatted_insights=["No records match the requested criteria or filter conditions."]
        )

    op = plan.operation
    target_col = plan.target_column
    columns_used: List[str] = [target_col] if target_col else []
    summary_metric: Optional[Any] = None
    metric_name: Optional[str] = None
    data_points: List[Dict[str, Any]] = []
    formatted_insights: List[str] = []

    # 2. Basic Statistics Operations
    if op == AnalyticalOperation.COUNT:
        if target_col and target_col in working_df.columns:
            cnt = int(working_df[target_col].notna().sum())
            summary_metric = cnt
            metric_name = f"non_null_count_{target_col}"
            formatted_insights.append(f"There are {cnt:,} non-null records in '{target_col}'.")
        else:
            if getattr(plan, "show_shares", False) and len(df) > 0 and (plan.filters or getattr(plan, "date_range", None)):
                share_pct = round((row_count / len(df)) * 100.0, 2)
                summary_metric = share_pct
                metric_name = "filtered_share_pct"
                data_points = [
                    {"label": "Matching subset", "count": row_count, "share_pct": share_pct, "value": share_pct},
                    {"label": "Other records", "count": len(df) - row_count, "share_pct": round(100.0 - share_pct, 2), "value": round(100.0 - share_pct, 2)},
                ]
                formatted_insights.append(
                    f"Matching records account for {share_pct:.2f}% ({row_count:,} of {len(df):,} total records)."
                )
            else:
                summary_metric = row_count
                metric_name = "total_records"
                formatted_insights.append(f"There are {row_count:,} total records matching the criteria.")

    elif op in (
        AnalyticalOperation.SUM,
        AnalyticalOperation.MEAN,
        AnalyticalOperation.MEDIAN,
        AnalyticalOperation.MIN,
        AnalyticalOperation.MAX,
        AnalyticalOperation.STD,
        AnalyticalOperation.VAR,
    ):
        series = pd.to_numeric(working_df[target_col], errors="coerce").dropna()
        series = series[~np.isinf(series)]

        # Overall boolean / Yes-No rate (e.g. "What is the return rate?")
        bool_overall = _series_to_binary_flag(working_df[target_col]) if (len(series) == 0 and target_col in working_df.columns) else None
        if op == AnalyticalOperation.MEAN and bool_overall is not None and bool_overall.notna().sum() > 0:
            yes_cnt = int(bool_overall.sum())
            tot_cnt = int(bool_overall.notna().sum())
            rate_pct = round((yes_cnt / tot_cnt) * 100.0, 1)
            summary_metric = rate_pct
            metric_name = f"{target_col}_rate_pct"
            data_points = [
                {"status": "Yes", "count": yes_cnt, "share_pct": rate_pct, "value": rate_pct},
                {"status": "No", "count": tot_cnt - yes_cnt, "share_pct": round(100.0 - rate_pct, 1), "value": round(100.0 - rate_pct, 1)},
            ]
            formatted_insights.append(
                f"The overall '{target_col}' rate is {rate_pct:.1f}% ({yes_cnt:,} of {tot_cnt:,} records)."
            )
        elif len(series) == 0:
            summary_metric = None
            metric_name = f"{op.value}_{target_col}"
            formatted_insights.append(f"No valid numerical values found in '{target_col}'.")
        else:
            val = None
            if op == AnalyticalOperation.SUM:
                val = float(series.sum())
                if getattr(plan, "show_shares", False) and (plan.filters or getattr(plan, "date_range", None)):
                    full_series = pd.to_numeric(df[target_col], errors="coerce").dropna()
                    full_series = full_series[~np.isinf(full_series)]
                    full_tot = float(full_series.sum()) if len(full_series) else 0.0
                    share_pct = round((val / full_tot) * 100.0, 2) if full_tot != 0 else 0.0
                    val = share_pct
                    data_points = [
                        {"label": "Selected subset", "total": round(float(series.sum()), 2), "share_pct": share_pct, "value": share_pct},
                        {"label": "Remainder", "total": round(full_tot - float(series.sum()), 2), "share_pct": round(100.0 - share_pct, 2), "value": round(100.0 - share_pct, 2)},
                    ]
                    formatted_insights.append(
                        f"Selected '{target_col}' ({float(series.sum()):,.2f}) accounts for {share_pct:.2f}% of total '{target_col}' ({full_tot:,.2f})."
                    )
                else:
                    formatted_insights.append(f"The total sum of '{target_col}' is {val:,.2f}.")
            elif op == AnalyticalOperation.MEAN:
                val = float(series.mean())
                formatted_insights.append(f"The average (mean) of '{target_col}' is {val:,.2f}.")
            elif op == AnalyticalOperation.MEDIAN:
                val = float(series.median())
                formatted_insights.append(f"The median value of '{target_col}' is {val:,.2f}.")
            elif op == AnalyticalOperation.MIN:
                val = float(series.min())
                formatted_insights.append(f"The minimum value of '{target_col}' is {val:,.2f}.")
            elif op == AnalyticalOperation.MAX:
                val = float(series.max())
                formatted_insights.append(f"The maximum value of '{target_col}' is {val:,.2f}.")
            elif op == AnalyticalOperation.STD:
                val = float(series.std(ddof=1)) if len(series) > 1 else 0.0
                formatted_insights.append(f"The standard deviation of '{target_col}' is {val:,.2f}.")
            elif op == AnalyticalOperation.VAR:
                val = float(series.var(ddof=1)) if len(series) > 1 else 0.0
                formatted_insights.append(f"The variance of '{target_col}' is {val:,.2f}.")

            summary_metric = round(val, 4) if val is not None and not math.isnan(val) else None
            metric_name = f"{op.value}_{target_col}"

            # Permitted explicit analysis on identifier columns with appropriate warning
            from app.analytics.profiling import classify_column_semantics
            if target_col in working_df.columns:
                sem_info = classify_column_semantics(working_df[target_col])
                if sem_info["semantic_type"] == "identifier":
                    formatted_insights.append(
                        f"[Notice] '{target_col}' is semantically identified as an identifier/key. "
                        f"Statistical aggregates on identifier codes may not represent a meaningful business measurement."
                    )

    # 3. Data Quality Operations
    elif op in (AnalyticalOperation.MISSING_COUNT, AnalyticalOperation.MISSING_PERCENTAGE):
        if target_col and target_col in working_df.columns:
            missing_count = int(working_df[target_col].isna().sum())
            missing_pct = round((missing_count / row_count) * 100.0, 2)
            summary_metric = missing_pct if op == AnalyticalOperation.MISSING_PERCENTAGE else missing_count
            metric_name = f"missing_{target_col}"
            formatted_insights.append(
                f"'{target_col}' has {missing_count:,} missing values ({missing_pct}% of total records)."
            )
        else:
            missing_summary = working_df.isna().sum()
            data_points = [
                {"column": str(c), "missing_count": int(cnt), "missing_percentage": round((cnt / row_count) * 100.0, 2)}
                for c, cnt in missing_summary.items() if cnt > 0
            ]
            total_missing = int(missing_summary.sum())
            summary_metric = total_missing
            metric_name = "total_missing_cells"
            if data_points:
                formatted_insights.append(f"Found {len(data_points)} columns with missing values (total {total_missing:,} missing cells).")
            else:
                formatted_insights.append("Zero missing values detected across all columns.")

    elif op == AnalyticalOperation.DUPLICATE_COUNT:
        dup_count = int(working_df.duplicated().sum())
        summary_metric = dup_count
        metric_name = "duplicate_row_count"
        formatted_insights.append(f"The dataset contains {dup_count:,} duplicate rows.")

    # 3b. Threshold Counts and Filtered Observations
    elif op in (AnalyticalOperation.THRESHOLD_COUNT, AnalyticalOperation.FILTER_OBSERVATIONS):
        threshold_count = len(working_df)
        total_rows = len(df)
        pct = round((threshold_count / total_rows) * 100.0, 2) if total_rows > 0 else 0.0

        summary_metric = pct if getattr(plan, "show_shares", False) else threshold_count
        metric_name = f"threshold_{'share_pct' if getattr(plan, 'show_shares', False) else 'count'}_{target_col or 'records'}"

        data_points = []
        for idx, row in working_df.head(limit).iterrows():
            val = row[target_col] if target_col and target_col in working_df.columns else None
            if pd.isna(val):
                val = None
            elif isinstance(val, (int, float, np.number)):
                val = None if (math.isnan(float(val)) or math.isinf(float(val))) else round(float(val), 4)
            data_points.append({
                "observation": f"Record #{idx + 1}",
                target_col or "record": val,
                "value": val if isinstance(val, (int, float)) else (1 if val is None else val)
            })

        filter_desc = " "
        if plan.filters:
            f_parts = []
            for f in plan.filters:
                f_op = f.operator.value if hasattr(f.operator, "value") else str(f.operator)
                if f_op == "is_null":
                    f_parts.append(f"'{f.column}' is empty")
                elif f_op == "not_null":
                    f_parts.append(f"'{f.column}' is not empty")
                else:
                    f_parts.append(f"'{f.column}' {f_op} {f.value}")
            filter_desc = f" where {', '.join(f_parts)} "

        formatted_insights.append(
            f"Found {threshold_count:,} records ({pct}% of dataset){filter_desc}matching the criteria."
        )

    elif op in (AnalyticalOperation.UNIQUE_COUNT, AnalyticalOperation.DISTINCT_SUMMARY):
        if target_col and target_col in working_df.columns:
            u_count = int(working_df[target_col].nunique(dropna=True))
            summary_metric = u_count
            metric_name = f"unique_count_{target_col}"
            formatted_insights.append(f"'{target_col}' contains {u_count:,} unique values.")
        else:
            data_points = [
                {"column": str(c), "unique_count": int(working_df[c].nunique(dropna=True))}
                for c in working_df.columns[:limit]
            ]
            metric_name = "column_distinct_summary"
            formatted_insights.append(f"Calculated distinct counts for {len(data_points)} columns.")

    # 4. Categorical and Frequency Distributions
    elif op in (
        AnalyticalOperation.VALUE_COUNTS,
        AnalyticalOperation.TOP_N_CATEGORIES,
        AnalyticalOperation.CATEGORY_PROPORTIONS,
    ):
        if not target_col or target_col not in working_df.columns:
            # Pick first categorical/text column
            cat_cols = [c for c in working_df.columns if not pd.api.types.is_numeric_dtype(working_df[c])]
            target_col = str(cat_cols[0]) if cat_cols else str(working_df.columns[0])
            columns_used = [target_col]

        counts = working_df[target_col].value_counts(dropna=False).head(limit)
        total_valid = len(working_df)

        for cat_val, cnt in counts.items():
            prop = round((cnt / total_valid) * 100.0, 2)
            data_points.append({
                "category": str(cat_val),
                "count": int(cnt),
                "percentage": prop
            })

        metric_name = f"top_categories_{target_col}"
        if data_points:
            top_item = data_points[0]
            formatted_insights.append(
                f"The top category in '{target_col}' is '{top_item['category']}' with {top_item['count']:,} occurrences ({top_item['percentage']}%)."
            )

    # 4b. Observation-Level Top-N and Bottom-N Ranking
    elif op in (AnalyticalOperation.TOP_N_OBSERVATIONS, AnalyticalOperation.BOTTOM_N_OBSERVATIONS):
        series = pd.to_numeric(working_df[target_col], errors="coerce")
        valid_mask = series.notna() & (~np.isinf(series))
        sorted_df = working_df[valid_mask].copy()
        sorted_df["_sort_val"] = series[valid_mask]
        ascending = (op == AnalyticalOperation.BOTTOM_N_OBSERVATIONS)
        sorted_df = sorted_df.sort_values(by="_sort_val", ascending=ascending).head(limit)

        label_col = None
        for col in working_df.columns:
            if col != target_col and (col.lower().endswith("name") or col.lower().endswith("title") or col.lower().endswith("id")):
                label_col = col
                break

        data_points = []
        rank = 1
        for row_idx, row in sorted_df.iterrows():
            val = float(row["_sort_val"])
            label_val = str(row[label_col]) if label_col else f"Record #{row_idx + 1}"
            dp = {
                "rank": rank,
                "observation": label_val,
                target_col: round(val, 4),
                "value": round(val, 4)
            }
            data_points.append(dp)
            rank += 1

        summary_metric = data_points[0]["value"] if data_points else None
        order_word = "lowest" if ascending else "highest"
        metric_name = f"{order_word}_observations_{target_col}"
        if data_points:
            top_dp = data_points[0]
            formatted_insights.append(
                f"The {order_word} observation in '{target_col}' is {top_dp['observation']} with a value of {top_dp['value']:,}."
            )

    # 5. Group-by and Category Comparisons
    elif op in (
        AnalyticalOperation.GROUP_BY_AGGREGATION,
        AnalyticalOperation.COMPARE_GROUPS,
        AnalyticalOperation.COMPARE_CATEGORIES,
        AnalyticalOperation.HIGHEST_LOWEST_GROUPS,
    ):
        group_cols = plan.group_by or []
        if not group_cols:
            # Pick first non-numeric column
            cat_cols = [c for c in working_df.columns if not pd.api.types.is_numeric_dtype(working_df[c])]
            group_cols = [str(cat_cols[0])] if cat_cols else [str(working_df.columns[0])]

        columns_used = list(set(group_cols + ([target_col] if target_col else [])))

        # Determine metric column and aggregation
        agg_func_str = plan.aggregation.value if plan.aggregation else "sum"
        if not target_col or target_col not in working_df.columns:
            num_cols = [c for c in working_df.columns if pd.api.types.is_numeric_dtype(working_df[c])]
            if num_cols:
                target_col = str(num_cols[0])
            else:
                agg_func_str = "count"
                target_col = group_cols[0]

        # Check whether target_col is a boolean / Yes-No flag (compute rate % instead of crashing/summing)
        bool_flag = _series_to_binary_flag(working_df[target_col]) if (target_col and target_col in working_df.columns and not pd.api.types.is_numeric_dtype(working_df[target_col])) else None
        is_rate_mode = bool(
            bool_flag is not None
            and agg_func_str in ("mean", "sum", "rate")
        )

        if is_rate_mode and bool_flag is not None:
            rate_df = working_df.copy()
            rate_df["_flag_val"] = bool_flag
            grouped_r = rate_df.groupby(group_cols, as_index=False, dropna=False)
            agg_df = grouped_r["_flag_val"].agg(yes_count="sum", total_rows="count", rate="mean")
            agg_df["rate_pct"] = (agg_df["rate"] * 100.0).round(1)
            metric_col_name = f"{target_col}_rate_pct"
            agg_df = agg_df.rename(columns={"rate_pct": metric_col_name})
            # If grouping by a numeric tier column (e.g. discount_pct), sort by tier ascending so progression is clear
            if len(group_cols) == 1 and pd.api.types.is_numeric_dtype(working_df[group_cols[0]]):
                agg_df = agg_df.sort_values(by=group_cols[0], ascending=True)
                ascending = True
                is_numeric_tier_rate = True
            else:
                ascending = (plan.sort_order == "asc")
                agg_df = agg_df.sort_values(by=metric_col_name, ascending=ascending)
                is_numeric_tier_rate = False
            top_slice = agg_df.head(limit)

            for _, row in top_slice.iterrows():
                dp = {g: str(row[g]) for g in group_cols}
                dp[metric_col_name] = round(float(row[metric_col_name]), 1)
                dp["value"] = dp[metric_col_name]
                dp["matched_rows"] = int(row["yes_count"])
                dp["total_rows"] = int(row["total_rows"])
                data_points.append(dp)

            metric_name = metric_col_name
            if data_points:
                if is_numeric_tier_rate and len(data_points) >= 2:
                    pairs = [f"{dp[group_cols[0]]}: {dp[metric_col_name]:.1f}%" for dp in data_points]
                    lo_dp, hi_dp = min(data_points, key=lambda d: d[metric_col_name]), max(data_points, key=lambda d: d[metric_col_name])
                    summary_metric = hi_dp[metric_col_name]
                    formatted_insights.append(
                        f"'{target_col}' rate varies sharply across '{group_cols[0]}': {', '.join(pairs)} "
                        f"(from {lo_dp[metric_col_name]:.1f}% at {lo_dp[group_cols[0]]} to {hi_dp[metric_col_name]:.1f}% at {hi_dp[group_cols[0]]})."
                    )
                else:
                    top = data_points[0]
                    summary_metric = top[metric_col_name]
                    top_group_str = " / ".join([f"{g}={top[g]}" for g in group_cols])
                    order_label = "lowest" if ascending else "highest"
                    formatted_insights.append(
                        f"{top_group_str} has the {order_label} '{target_col}' rate at {top[metric_col_name]:.1f}% "
                        f"({top['matched_rows']:,} of {top['total_rows']:,} rows)."
                    )
        else:
            grouped = working_df.groupby(group_cols, as_index=False, dropna=False)

            if agg_func_str == "count":
                agg_df = grouped.size().rename(columns={"size": "count"})
                metric_col_name = "count"
            else:
                valid_agg = agg_func_str if agg_func_str in ("sum", "mean", "median", "min", "max", "std") else "sum"
                agg_df = grouped[target_col].agg(valid_agg)
                metric_col_name = f"{valid_agg}_{target_col}"
                agg_df = agg_df.rename(columns={target_col: metric_col_name})

            # Sort
            ascending = (plan.sort_order == "asc")
            agg_df = agg_df.sort_values(by=metric_col_name, ascending=ascending)
            total_sum = float(agg_df[metric_col_name].sum()) if agg_func_str in ("sum", "count") else 0.0
            top_slice = agg_df.head(limit)

            for _, row in top_slice.iterrows():
                dp = {}
                for g in group_cols:
                    dp[g] = str(row[g])
                val = row[metric_col_name]
                num_v = round(float(val), 2) if isinstance(val, (int, float)) and not math.isnan(val) else val
                dp[metric_col_name] = num_v
                dp["value"] = num_v
                if total_sum > 0 and isinstance(num_v, (int, float)) and (getattr(plan, "show_shares", False) or agg_func_str in ("sum", "count")):
                    dp["share_pct"] = round((float(val) / total_sum) * 100.0, 2)
                data_points.append(dp)

            metric_name = metric_col_name
            if data_points:
                top = data_points[0]
                if getattr(plan, "show_shares", False) and "share_pct" in top:
                    summary_metric = top["share_pct"]
                    top_group_str = " / ".join([f"{g}={top[g]}" for g in group_cols])
                    formatted_insights.append(
                        f"{top_group_str} accounts for the largest share at {top['share_pct']:.2f}% ({top[metric_col_name]:,})."
                    )
                else:
                    summary_metric = top[metric_col_name]
                    top_group_str = " / ".join([f"{g}={top[g]}" for g in group_cols])
                    order_label = "lowest" if ascending else "highest"
                    formatted_insights.append(
                        f"The {order_label} group is {top_group_str} with {top[metric_col_name]:,}."
                    )

    # 6. Correlation Analysis (Universal Schema-Agnostic Engine)
    elif op == AnalyticalOperation.CORRELATION:
        from app.analytics.assistant.assistant_utils import is_eligible_analytical_metric
        from app.analytics.profiling import classify_column_semantics

        all_cols = list(working_df.columns)
        num_cols = [c for c in all_cols if pd.api.types.is_numeric_dtype(working_df[c])]
        eligible_cols = [c for c in all_cols if is_eligible_analytical_metric(working_df[c])]

        # Resolve primary column
        if target_col and target_col in all_cols:
            primary_col = target_col
        elif eligible_cols:
            primary_col = eligible_cols[0]
        elif num_cols:
            primary_col = num_cols[0]
        else:
            primary_col = None

        if not primary_col:
            formatted_insights.append("At least two numerical columns are required for correlation analysis.")
        else:
            primary_sem = classify_column_semantics(working_df[primary_col])["semantic_type"]
            is_primary_id = (primary_sem == "identifier")

            # Determine comparison columns:
            # If user explicitly requested comparison_columns, use EXACTLY those columns!
            if plan.comparison_columns and len(plan.comparison_columns) > 0:
                comp_cols = [c for c in plan.comparison_columns if c in all_cols and c != primary_col]
            else:
                # Default discovery: Strictly exclude identifiers from default correlation discovery!
                comp_cols = [c for c in eligible_cols if c != primary_col]

            if not comp_cols:
                formatted_insights.append(
                    f"At least two eligible numerical metrics are required for correlation analysis. "
                    f"No other non-constant analytical features were available to compare with '{primary_col}'."
                )
            else:
                columns_used = [primary_col] + comp_cols
                corr_results = []
                constant_cols_found = []
                insufficient_obs_found = []
                identifier_pair_found = []

                for other_col in comp_cols:
                    other_sem = classify_column_semantics(working_df[other_col])["semantic_type"]
                    is_other_id = (other_sem == "identifier")
                    if is_primary_id or is_other_id:
                        identifier_pair_found.append(other_col if is_other_id else primary_col)

                    # Handle null values and non-finite results
                    valid_pair = working_df[[primary_col, other_col]].apply(pd.to_numeric, errors="coerce").dropna()
                    valid_pair = valid_pair[~np.isinf(valid_pair).any(axis=1)]
                    n = len(valid_pair)

                    if n < 3:
                        insufficient_obs_found.append(f"'{other_col}' (n = {n})")
                        continue

                    # Handle constant columns (zero variance)
                    std_a = float(valid_pair[primary_col].std(ddof=1))
                    std_b = float(valid_pair[other_col].std(ddof=1))

                    if std_a == 0.0:
                        if primary_col not in constant_cols_found:
                            constant_cols_found.append(primary_col)
                        continue
                    if std_b == 0.0:
                        if other_col not in constant_cols_found:
                            constant_cols_found.append(other_col)
                        continue

                    corr_val = float(valid_pair[primary_col].corr(valid_pair[other_col]))
                    if not math.isnan(corr_val) and not math.isinf(corr_val):
                        corr_results.append({
                            "target_column": primary_col,
                            "compared_column": other_col,
                            "correlation_coefficient": round(corr_val, 4),
                            "sample_size": n
                        })

                # Sort rankings strictly by absolute correlation strength
                corr_results.sort(key=lambda x: abs(x["correlation_coefficient"]), reverse=True)
                data_points = corr_results[:limit]
                metric_name = f"correlations_with_{primary_col}"

                # Warnings for constant or insufficient data
                if constant_cols_found:
                    formatted_insights.append(
                        f"Zero variance detected in column(s) {', '.join(constant_cols_found[:3])}; correlation is mathematically undefined for constant features."
                    )
                if insufficient_obs_found and not data_points:
                    formatted_insights.append(
                        f"Insufficient overlapping non-null observations for {', '.join(insufficient_obs_found[:3])} to compute Pearson correlation."
                    )

                # Warning if user explicitly requested an identifier column
                if identifier_pair_found:
                    unique_id_names = sorted(list(set(identifier_pair_found)))
                    formatted_insights.append(
                        f"[Notice] '{', '.join(unique_id_names)}' is semantically identified as an identifier/key. "
                        f"Correlation involving identifier codes measures numerical sequence or ordering, not a genuine business relationship."
                    )

                if data_points:
                    strongest = data_points[0]
                    r_val = strongest["correlation_coefficient"]
                    n_val = strongest["sample_size"]
                    other = strongest["compared_column"]

                    if abs(r_val) >= 0.7:
                        qual = "Strong"
                    elif abs(r_val) >= 0.4:
                        qual = "Moderate"
                    elif abs(r_val) >= 0.2:
                        qual = "Weak"
                    else:
                        qual = "Very weak (no meaningful link)"

                    summary_metric = round(r_val, 3)
                    dir_str = "positive" if r_val > 0 else ("negative" if r_val < 0 else "neutral")
                    if abs(r_val) < 0.1:
                        formatted_insights.append(
                            f"No meaningful link between '{primary_col}' and '{other}' (r = {r_val}, sample size: {n_val:,} observations)."
                        )
                    else:
                        formatted_insights.append(
                            f"{qual} {dir_str} statistical association between '{primary_col}' and '{other}' "
                            f"(r = {r_val}, sample size: {n_val:,} observations)."
                        )
                    formatted_insights.append(
                        "Statistical correlation indicates mathematical association and does not imply causation."
                    )

    # 7. Distribution Summary and Quantiles
    elif op in (AnalyticalOperation.QUANTILES, AnalyticalOperation.DISTRIBUTION_SUMMARY):
        series = pd.to_numeric(working_df[target_col], errors="coerce").dropna()
        series = series[~np.isinf(series)]
        if len(series) > 0:
            q25 = float(series.quantile(0.25))
            q50 = float(series.quantile(0.50))
            q75 = float(series.quantile(0.75))
            iqr = q75 - q25
            c_min = float(series.min())
            c_max = float(series.max())
            c_mean = float(series.mean())
            c_std = float(series.std(ddof=1)) if len(series) > 1 else 0.0

            summary_metric = round(q50, 2)
            metric_name = f"median_{target_col}"
            data_points = [
                {"metric": "min", "value": round(c_min, 2)},
                {"metric": "q25 (25th percentile)", "value": round(q25, 2)},
                {"metric": "q50 (median)", "value": round(q50, 2)},
                {"metric": "q75 (75th percentile)", "value": round(q75, 2)},
                {"metric": "max", "value": round(c_max, 2)},
                {"metric": "mean", "value": round(c_mean, 2)},
                {"metric": "std_dev", "value": round(c_std, 2)},
                {"metric": "iqr", "value": round(iqr, 2)},
            ]
            formatted_insights.append(
                f"'{target_col}' distribution: median={q50:,.2f}, 25th percentile={q25:,.2f}, 75th percentile={q75:,.2f}, IQR={iqr:,.2f}."
            )

    # 8. Outliers / Anomalies (with separate upper/lower counts and bounded actual retrieval)
    elif op == AnalyticalOperation.OUTLIER_SUMMARY:
        series = pd.to_numeric(working_df[target_col], errors="coerce").dropna()
        series = series[~np.isinf(series)]
        if len(series) > 0:
            q25 = float(series.quantile(0.25))
            q75 = float(series.quantile(0.75))
            iqr = q75 - q25
            lower_bound = q25 - 1.5 * iqr
            upper_bound = q75 + 1.5 * iqr

            lower_outliers = series[series < lower_bound]
            upper_outliers = series[series > upper_bound]
            outlier_cnt = len(lower_outliers) + len(upper_outliers)
            outlier_pct = round((outlier_cnt / len(series)) * 100.0, 2)

            summary_metric = outlier_cnt
            metric_name = f"outliers_{target_col}"
            data_points = [
                {"metric": "outlier_count", "value": outlier_cnt},
                {"metric": "outlier_percentage", "value": outlier_pct},
                {"metric": "lower_outlier_count", "value": len(lower_outliers)},
                {"metric": "upper_outlier_count", "value": len(upper_outliers)},
                {"metric": "lower_bound (Q1 - 1.5*IQR)", "value": round(lower_bound, 4)},
                {"metric": "upper_bound (Q3 + 1.5*IQR)", "value": round(upper_bound, 4)},
            ]

            # Bounded actual extreme observation retrieval
            label_col = None
            for c in working_df.columns:
                if c != target_col and (c.lower().endswith("name") or c.lower().endswith("title") or c.lower().endswith("id")):
                    label_col = c
                    break

            for idx, val in upper_outliers.sort_values(ascending=False).head(5).items():
                lbl = str(working_df.loc[idx, label_col]) if (label_col and idx in working_df.index) else f"Row {idx}"
                data_points.append({
                    "observation": f"{lbl} (Upper Outlier)",
                    "value": round(float(val), 4),
                    "boundary": "upper",
                    "observation_type": "upper_outlier"
                })
            for idx, val in lower_outliers.sort_values(ascending=True).head(5).items():
                lbl = str(working_df.loc[idx, label_col]) if (label_col and idx in working_df.index) else f"Row {idx}"
                data_points.append({
                    "observation": f"{lbl} (Lower Outlier)",
                    "value": round(float(val), 4),
                    "boundary": "lower",
                    "observation_type": "lower_outlier"
                })

            formatted_insights.append(
                f"Detected {outlier_cnt:,} outliers ({outlier_pct}% of valid values) in '{target_col}' outside range [{lower_bound:,.2f}, {upper_bound:,.2f}]: "
                f"{len(upper_outliers):,} upper outliers (> {upper_bound:,.2f}) and {len(lower_outliers):,} lower outliers (< {lower_bound:,.2f})."
            )

    # 9. Time Series Aggregations, Period Comparisons, Declining Segments & Executive Summary
    elif op in (
        AnalyticalOperation.TIME_AGGREGATION,
        AnalyticalOperation.TREND_SUMMARY,
        AnalyticalOperation.PERIOD_OVER_PERIOD,
    ):
        from app.analytics.date_parser import parse_dates_smart

        time_col = plan.time_column
        columns_used = list(set([time_col] + ([target_col] if target_col else []) + list(plan.group_by or [])))
        dt_series, _fmt = parse_dates_smart(working_df[time_col])
        valid_mask = dt_series.notna()

        time_df = working_df[valid_mask].copy()
        time_df["_dt_index"] = dt_series[valid_mask]
        agg_func_str = plan.aggregation.value if plan.aggregation else "sum"

        # 9a. Explicit two-period comparison ("Compare 2026 with 2025" or "Nov 2026 vs Oct 2026")
        if op == AnalyticalOperation.PERIOD_OVER_PERIOD and plan.comparison_columns and len(plan.comparison_columns) >= 2 and target_col:
            p_a, p_b = str(plan.comparison_columns[0]), str(plan.comparison_columns[1])
            gran = plan.time_granularity.value if plan.time_granularity else "year"
            keys = time_df["_dt_index"].dt.strftime("%Y" if gran == "year" else "%Y-%m")
            vals_a = pd.to_numeric(time_df.loc[keys == p_a, target_col], errors="coerce").dropna()
            vals_b = pd.to_numeric(time_df.loc[keys == p_b, target_col], errors="coerce").dropna()
            sum_a = round(float(vals_a.agg(agg_func_str)), 2) if len(vals_a) else 0.0
            sum_b = round(float(vals_b.agg(agg_func_str)), 2) if len(vals_b) else 0.0
            pct = round(((sum_a - sum_b) / abs(sum_b)) * 100.0, 1) if sum_b != 0 else 0.0
            direction = "up" if pct >= 0 else "down"
            summary_metric = sum_a
            metric_name = f"{target_col}_comparison"
            data_points = [
                {"period": p_b, "label": p_b, "value": sum_b},
                {"period": p_a, "label": p_a, "value": sum_a, "highlighted": True},
            ]
            formatted_insights.append(
                f"{p_a} ({sum_a:,.2f}) compared with {p_b} ({sum_b:,.2f}): {direction} {abs(pct):.1f}%."
            )

        # 9b. Segment-over-year decline/growth ranking ("Which region is declining?")
        elif op == AnalyticalOperation.PERIOD_OVER_PERIOD and plan.group_by and target_col:
            seg_col = plan.group_by[0]
            time_df["_yr"] = time_df["_dt_index"].dt.year
            yrs = sorted(time_df["_yr"].dropna().unique().tolist())
            if len(yrs) >= 2:
                prev_y, curr_y = int(yrs[-2]), int(yrs[-1])
                sub = time_df[time_df["_yr"].isin([prev_y, curr_y])]
                piv = sub.pivot_table(index=seg_col, columns="_yr", values=target_col, aggfunc="sum", fill_value=0.0)
                rows_seg = []
                for seg_name, rdata in piv.iterrows():
                    v_prev = round(float(rdata.get(prev_y, 0.0)), 2)
                    v_curr = round(float(rdata.get(curr_y, 0.0)), 2)
                    pct = round(((v_curr - v_prev) / abs(v_prev)) * 100.0, 1) if v_prev != 0 else 0.0
                    rows_seg.append({
                        seg_col: str(seg_name),
                        f"{prev_y}": v_prev,
                        f"{curr_y}": v_curr,
                        "pct_change": pct,
                        "value": pct,
                    })
                rows_seg.sort(key=lambda x: x["pct_change"], reverse=(plan.sort_order == "desc"))
                data_points = rows_seg
                if rows_seg:
                    worst = rows_seg[0]
                    summary_metric = worst["pct_change"]
                    metric_name = f"{seg_col}_yoy_change_pct"
                    dir_w = "down" if worst["pct_change"] < 0 else "up"
                    formatted_insights.append(
                        f"{worst[seg_col]} changed most ({prev_y}: {worst[str(prev_y)]:,.2f} → {curr_y}: {worst[str(curr_y)]:,.2f}, "
                        f"{dir_w} {abs(worst['pct_change']):.1f}%)."
                    )

        # 9c. Executive business health summary ("How is my business doing?")
        elif op == AnalyticalOperation.TREND_SUMMARY and target_col:
            time_df["_yr"] = time_df["_dt_index"].dt.year
            yrs = sorted(time_df["_yr"].dropna().unique().tolist())
            monthly = time_df.set_index("_dt_index")[target_col].resample("MS").sum().dropna()
            summary_parts = [f"Total '{target_col}': {float(time_df[target_col].sum()):,.2f} across {len(time_df):,} records."]
            if len(yrs) >= 2:
                py, cy = int(yrs[-2]), int(yrs[-1])
                vp = float(time_df[time_df["_yr"] == py][target_col].sum())
                vc = float(time_df[time_df["_yr"] == cy][target_col].sum())
                yoy = round(((vc - vp) / abs(vp)) * 100.0, 1) if vp else 0.0
                dir_w = "up" if yoy >= 0 else "down"
                summary_parts.append(f"{cy} vs {py}: {dir_w} {abs(yoy):.1f}% ({vp:,.2f} → {vc:,.2f}).")
            if plan.group_by and len(yrs) >= 2:
                seg_col = plan.group_by[0]
                py, cy = int(yrs[-2]), int(yrs[-1])
                piv = time_df[time_df["_yr"].isin([py, cy])].pivot_table(index=seg_col, columns="_yr", values=target_col, aggfunc="sum", fill_value=0.0)
                deltas = []
                for sn, rd in piv.iterrows():
                    vp_s, vc_s = float(rd.get(py, 0.0)), float(rd.get(cy, 0.0))
                    if vp_s > 0:
                        deltas.append((str(sn), vp_s, vc_s, ((vc_s - vp_s) / vp_s) * 100.0))
                if deltas:
                    worst_s = min(deltas, key=lambda x: x[3])
                    if worst_s[3] < -5.0:
                        summary_parts.append(f"Watch {worst_s[0]}: down {abs(worst_s[3]):.1f}% ({worst_s[1]:,.2f} → {worst_s[2]:,.2f}).")
            if len(monthly) > 0:
                pk_idx = monthly.idxmax()
                pk_val = float(monthly.max())
                summary_parts.append(f"Peak month: {pk_idx.strftime('%B %Y')} ({pk_val:,.2f}).")
                data_points = [
                    {
                        "period": dt.strftime("%Y-%m-%d"),
                        "label": dt.strftime("%B %Y"),
                        "value": round(float(v), 2),
                        **({"highlighted": True} if dt == pk_idx else {}),
                    }
                    for dt, v in monthly.items()
                ]
            summary_metric = round(float(time_df[target_col].sum()), 2)
            metric_name = f"business_summary_{target_col}"
            formatted_insights.append(" ".join(summary_parts))

        # 9d. Standard time series aggregation (keeps ALL chronological periods & highlights winner!)
        else:
            granularity_map = {
                "day": "D",
                "week": "W-MON",
                "month": "MS",
                "quarter": "QS",
                "year": "YS"
            }
            gran_name = plan.time_granularity.value if plan.time_granularity else "month"
            freq = granularity_map.get(gran_name, "MS")

            time_df = time_df.set_index("_dt_index")

            if target_col and pd.api.types.is_numeric_dtype(time_df[target_col]):
                resampled = time_df[target_col].resample(freq).agg(agg_func_str)
            else:
                resampled = time_df.resample(freq).size()
                agg_func_str = "count"

            resampled = resampled.dropna()
            is_ranked_period = bool(
                plan.sort_order in ("asc", "desc")
                and limit is not None
                and limit < len(resampled)
            )

            winner_ts = None
            if is_ranked_period and len(resampled) > 0:
                winner_ts = resampled.idxmin() if plan.sort_order == "asc" else resampled.idxmax()
            series_for_chart = resampled.sort_index()
            if not is_ranked_period and limit is not None and limit > 1:
                series_for_chart = series_for_chart.tail(limit)

            data_points = []
            winner_dp = None
            for dt_idx, val in series_for_chart.items():
                formatted_date = dt_idx.strftime("%Y-%m-%d")
                period_label = (
                    dt_idx.strftime("%B %Y") if gran_name == "month"
                    else f"Q{((dt_idx.month - 1) // 3) + 1} {dt_idx.year}" if gran_name == "quarter"
                    else dt_idx.strftime("%Y") if gran_name == "year"
                    else formatted_date
                )
                num_val = round(float(val), 2)
                if float(num_val).is_integer():
                    num_val = int(num_val)
                point = {
                    "period": formatted_date,
                    "label": period_label,
                    "value": num_val,
                }
                if winner_ts is not None and dt_idx == winner_ts:
                    point["highlighted"] = True
                    winner_dp = point
                data_points.append(point)

            metric_name = f"{target_col or 'records'}_{gran_name}ly_{agg_func_str}"
            if is_ranked_period and winner_dp:
                summary_metric = winner_dp["value"]
                direction_word = "lowest" if plan.sort_order == "asc" else "highest"
                val_fmt = f"{winner_dp['value']:,}" if isinstance(winner_dp["value"], int) else f"{winner_dp['value']:,.2f}"
                formatted_insights.append(
                    f"{winner_dp['label']} had the {direction_word} {agg_func_str} of '{target_col or 'records'}' at {val_fmt} "
                    f"(across {len(data_points)} {gran_name}s)."
                )
            elif len(data_points) >= 2:
                first_val = data_points[0]["value"]
                last_val = data_points[-1]["value"]
                pct_change = round(((last_val - first_val) / abs(first_val)) * 100.0, 2) if first_val != 0 else 0.0
                direction = "increased" if pct_change > 0 else "decreased"
                formatted_insights.append(
                    f"Over {len(data_points)} periods, metric {direction} by {abs(pct_change)}% (from {first_val:,} to {last_val:,})."
                )

    elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    return ExecutionResult(
        operation=op.value,
        columns_used=columns_used,
        summary_metric=summary_metric,
        metric_name=metric_name,
        data_points=data_points,
        row_count_analyzed=row_count,
        is_empty=(len(data_points) == 0 and summary_metric is None),
        execution_time_ms=elapsed_ms,
        formatted_insights=formatted_insights
    )
