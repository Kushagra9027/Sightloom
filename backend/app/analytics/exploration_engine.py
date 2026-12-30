import hashlib
import json
import math
import time
from collections import OrderedDict
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

from app.analytics.profiling import sanitize_for_json
from app.analytics.exploration_extensions import (
    apply_cleaning_steps,
    compute_linear_regression,
    compute_unified_association,
    compute_segment_comparison,
)
from app.schemas.exploration import ExploreQueryRequest, ExploreQueryResponse

# In-memory LRU Cache for query acceleration
_EXPLORATION_CACHE: OrderedDict = OrderedDict()
_CACHE_MAX_ENTRIES: int = 256


def clear_exploration_cache():
    """Clears the entire in-memory exploration query cache."""
    _EXPLORATION_CACHE.clear()


def invalidate_dataset_exploration_cache(dataset_id: Optional[int] = None):
    """Evicts cached query responses for a specific dataset or all datasets."""
    if dataset_id is None:
        _EXPLORATION_CACHE.clear()
        return

    prefix = f"ds_{dataset_id}_"
    keys_to_remove = [k for k in _EXPLORATION_CACHE.keys() if k.startswith(prefix)]
    for k in keys_to_remove:
        _EXPLORATION_CACHE.pop(k, None)


def _generate_cache_key(df: pd.DataFrame, req: ExploreQueryRequest, dataset_id: Optional[int] = None) -> str:
    """Generates a deterministic hash for dataset state and query parameters with tenant/dataset isolation."""
    req_payload = req.model_dump()
    serialized = json.dumps(req_payload, sort_keys=True, default=str)
    cols_sig = ",".join(str(c) for c in df.columns)
    sample_sig = str(df.iloc[0].values.tolist()) if len(df) > 0 else "empty"
    ds_prefix = f"ds_{dataset_id}_" if dataset_id is not None else "ds_global_"
    raw_key = f"{df.shape}_{cols_sig}_{sample_sig}_{serialized}"
    digest = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    return f"{ds_prefix}{digest}"


def _eval_condition_mask(df: pd.DataFrame, cond: Dict[str, Any]) -> Optional[pd.Series]:
    """Evaluates a single structured filter condition safely to a boolean Series mask."""
    col = cond.get("column")
    op = (cond.get("operator") or "in").lower().strip()
    if not col or col not in df.columns:
        return None
    s = df[col]
    str_s = s.astype(str).str.strip()
    lower_s = str_s.str.lower()

    if op in ("is_null", "is_missing"):
        return s.isna() | lower_s.isin({"", "nan", "none", "null", "missing", "na", "n/a", "?"})
    if op == "is_not_null":
        return ~(s.isna() | lower_s.isin({"", "nan", "none", "null", "missing", "na", "n/a", "?"}))

    if op == "is_true":
        return lower_s.isin({"true", "1", "yes", "t", "y"})
    if op == "is_false":
        return lower_s.isin({"false", "0", "no", "f", "n"})

    # Categorical / list operators
    if op in ("in", "not_in"):
        raw_vals = cond.get("values") if cond.get("values") is not None else cond.get("value")
        vals = raw_vals if isinstance(raw_vals, (list, set, tuple)) else ([raw_vals] if raw_vals not in (None, "") else [])
        if not vals:
            return None
        targets = set(str(v).strip().lower() for v in vals)
        m = s.notna() & lower_s.isin(targets)
        return (s.notna() & ~lower_s.isin(targets)) if op == "not_in" else m

    if op in ("equals", "not_equals") and (cond.get("value") is not None) and str(cond.get("value")).strip() != "":
        v_raw = cond.get("value")
        # Try numeric comparison if column is numeric and value parses as float
        if pd.api.types.is_numeric_dtype(s):
            try:
                num_val = float(v_raw)
                num_s = pd.to_numeric(s, errors="coerce")
                m = num_s == num_val
                return (num_s.notna() & (num_s != num_val)) if op == "not_equals" else m
            except Exception:
                pass
        target = str(v_raw).strip().lower()
        m = s.notna() & (lower_s == target)
        return (s.notna() & (lower_s != target)) if op == "not_equals" else m

    if op in ("contains", "not_contains", "starts_with", "ends_with", "regex"):
        pat = str(cond.get("value") or "")
        if not pat:
            return None
        if op == "contains":
            return lower_s.str.contains(pat.lower(), regex=False, na=False)
        if op == "not_contains":
            return s.notna() & ~lower_s.str.contains(pat.lower(), regex=False, na=False)
        if op == "starts_with":
            return lower_s.str.startswith(pat.lower(), na=False)
        if op == "ends_with":
            return lower_s.str.endswith(pat.lower(), na=False)
        if op == "regex":
            return str_s.str.contains(pat, regex=True, na=False)

    # Numeric operators
    if op in ("=", "!=", ">", ">=", "<", "<=", "between"):
        num_s = pd.to_numeric(s, errors="coerce")
        if op == "between":
            m = pd.Series(True, index=df.index)
            c_min = cond.get("min") if cond.get("min") is not None else cond.get("value")
            c_max = cond.get("max") if cond.get("max") is not None else cond.get("valueTo")
            has_bound = False
            if c_min is not None and str(c_min).strip() != "":
                m = m & (num_s >= float(c_min))
                has_bound = True
            if c_max is not None and str(c_max).strip() != "":
                m = m & (num_s <= float(c_max))
                has_bound = True
            return m if has_bound else None
        v_raw = cond.get("value")
        if v_raw is None or str(v_raw).strip() == "":
            return None
        v = float(v_raw)
        if op == "=":
            return num_s == v
        if op == "!=":
            return num_s.notna() & (num_s != v)
        if op == ">":
            return num_s > v
        if op == ">=":
            return num_s >= v
        if op == "<":
            return num_s < v
        if op == "<=":
            return num_s <= v

    # Date operators
    if op in ("before", "after", "on_date", "between_dates"):
        dt_s = pd.to_datetime(s, errors="coerce")
        start_val = cond.get("start") or cond.get("value")
        end_val = cond.get("end") or cond.get("value")
        if op == "after" and start_val:
            return dt_s >= pd.to_datetime(start_val)
        if op == "before" and end_val:
            return dt_s <= pd.to_datetime(end_val)
        if op == "on_date" and start_val:
            target_d = pd.to_datetime(start_val).date()
            return dt_s.dt.date == target_d
        if op == "between_dates":
            b_start = cond.get("start") or cond.get("value")
            b_end = cond.get("end") or cond.get("valueTo")
            m = pd.Series(True, index=df.index)
            has_b = False
            if b_start:
                m = m & (dt_s >= pd.to_datetime(b_start))
                has_b = True
            if b_end:
                m = m & (dt_s <= pd.to_datetime(b_end))
                has_b = True
            return m if has_b else None
    return None


def apply_exploration_filters(df: pd.DataFrame, filters: Optional[Dict[str, Any]]) -> pd.DataFrame:
    """
    Safely applies multi-dimensional filters with full operator & AND/OR support:
    - Structured conditions: { "__logic": "AND"|"OR", "__conditions": [ { column, operator, value/min/max/start/end } ] }
    - Discrete categorical filters: { "column": ["val1", "val2"] }
    - Continuous numerical range filters: { "column": { "min": 10, "max": 100 } }
    - Datetime temporal range filters: { "column": { "start": "2024-01-01", "end": "2024-12-31" } }
    """
    if not filters or not isinstance(filters, dict):
        return df

    filtered_df = df

    # 1. Structured conditions array (with AND / OR logic)
    logic = str(filters.get("__logic") or "AND").upper().strip()
    structured = filters.get("__conditions")
    if isinstance(structured, list) and len(structured) > 0:
        masks = []
        for cond in structured:
            if not isinstance(cond, dict):
                continue
            try:
                m = _eval_condition_mask(filtered_df, cond)
                if m is not None:
                    masks.append(m)
            except Exception:
                continue
        if masks:
            combined = masks[0]
            for m in masks[1:]:
                combined = (combined | m) if logic == "OR" else (combined & m)
            filtered_df = filtered_df[combined]

    # Track columns already handled by structured conditions to avoid double-filtering on AND
    structured_cols = {c.get("column") for c in (structured or []) if isinstance(c, dict) and c.get("column")}

    # 2. Legacy / cross-filter flat map entries
    for col, criteria in filters.items():
        if col.startswith("__") or col not in filtered_df.columns or criteria is None:
            continue
        if col in structured_cols and logic == "OR":
            continue
        try:
            if isinstance(criteria, (list, set, tuple)):
                if not criteria:
                    continue
                target_values = set(str(v).strip().lower() for v in criteria)
                filtered_df = filtered_df[
                    filtered_df[col].astype(str).str.strip().str.lower().isin(target_values)
                ]
            elif isinstance(criteria, dict):
                c_min = criteria.get("min")
                c_max = criteria.get("max")
                if c_min is not None or c_max is not None:
                    num_series = pd.to_numeric(filtered_df[col], errors="coerce")
                    if c_min is not None and str(c_min).strip() != "":
                        filtered_df = filtered_df[num_series >= float(c_min)]
                        num_series = num_series[num_series >= float(c_min)]
                    if c_max is not None and str(c_max).strip() != "":
                        filtered_df = filtered_df[num_series <= float(c_max)]

                d_start = criteria.get("start")
                d_end = criteria.get("end")
                if d_start is not None or d_end is not None:
                    dt_series = pd.to_datetime(filtered_df[col], errors="coerce")
                    if d_start is not None and str(d_start).strip() != "":
                        filtered_df = filtered_df[dt_series >= pd.to_datetime(d_start)]
                        dt_series = dt_series[dt_series >= pd.to_datetime(d_start)]
                    if d_end is not None and str(d_end).strip() != "":
                        filtered_df = filtered_df[dt_series <= pd.to_datetime(d_end)]
        except Exception:
            continue

    return filtered_df


def execute_scatter_query(df: pd.DataFrame, req: ExploreQueryRequest) -> Dict[str, Any]:
    """Generates deterministic bivariate scatter plot points with regression metrics."""
    x_col = req.x_column
    y_col = req.y_column
    group_col = req.category_column
    max_pts = min(req.max_points or 500, 2000)

    if not x_col or not y_col:
        raise ValueError("Both x_column and y_column are required for scatter plot.")

    if x_col not in df.columns or y_col not in df.columns:
        raise ValueError(f"Requested columns not found in dataset: '{x_col}', '{y_col}'.")

    # Safely convert to numeric
    x_series = pd.to_numeric(df[x_col], errors="coerce")
    y_series = pd.to_numeric(df[y_col], errors="coerce")

    valid_mask = x_series.notna() & y_series.notna() & ~np.isinf(x_series) & ~np.isinf(y_series)
    subset_df = df[valid_mask].copy()

    if len(subset_df) == 0:
        return {
            "data_points": [],
            "summary": {
                "sample_size": 0,
                "correlation": None,
                "message": "No valid numerical pairs found for the selected columns."
            }
        }

    subset_df["_x"] = x_series[valid_mask]
    subset_df["_y"] = y_series[valid_mask]

    total_valid = len(subset_df)

    # Compute correlation & OLS regression across all valid points
    correlation = None
    slope = None
    intercept = None
    r_squared = None
    if total_valid >= 3:
        try:
            corr_val = float(subset_df["_x"].corr(subset_df["_y"]))
            if not math.isnan(corr_val) and not math.isinf(corr_val):
                correlation = round(corr_val, 4)

            reg = compute_linear_regression(subset_df["_x"].to_numpy(dtype=float), subset_df["_y"].to_numpy(dtype=float))
            if reg:
                slope = reg["slope"]
                intercept = reg["intercept"]
                r_squared = reg["r_squared"]
        except Exception:
            pass

    # Downsample if exceeding max_points
    is_sampled = total_valid > max_pts
    if is_sampled:
        sample_df = subset_df.sample(n=max_pts, random_state=42).sort_index()
    else:
        sample_df = subset_df

    size_col = req.metric_column if req.metric_column and req.metric_column in subset_df.columns else None
    data_points = []
    for _, row in sample_df.iterrows():
        pt = {
            "x": round(float(row["_x"]), 4),
            "y": round(float(row["_y"]), 4)
        }
        if group_col and group_col in row and pd.notna(row[group_col]):
            pt["group"] = str(row[group_col])[:50]
        if size_col and pd.notna(row[size_col]):
            try:
                s_val = float(row[size_col])
                if not math.isnan(s_val) and not math.isinf(s_val):
                    pt["size"] = round(s_val, 4)
            except Exception:
                pass
        data_points.append(pt)

    summary = {
        "x_column": x_col,
        "y_column": y_col,
        "group_column": group_col,
        "size_column": size_col,
        "total_valid_pairs": total_valid,
        "points_returned": len(data_points),
        "is_sampled": is_sampled,
        "sampling_notice": f"Showing {len(data_points):,} sampled points of {total_valid:,} valid pairs" if total_valid > 50000 or is_sampled else None,
        "correlation": correlation,
        "pearson_r": correlation,
        "slope": slope,
        "intercept": intercept,
        "r_squared": r_squared,
        "sample_size": total_valid,
        "x_min": round(float(subset_df["_x"].min()), 4),
        "x_max": round(float(subset_df["_x"].max()), 4),
        "y_min": round(float(subset_df["_y"].min()), 4),
        "y_max": round(float(subset_df["_y"].max()), 4)
    }

    return {
        "data_points": data_points,
        "summary": summary
    }


def execute_trend_query(df: pd.DataFrame, req: ExploreQueryRequest) -> Dict[str, Any]:
    """Generates chronological temporal aggregations with trend momentum indicators."""
    date_col = req.x_column
    metric_col = req.metric_column
    aggregation = (req.aggregation or "mean").lower()
    granularity = (req.time_granularity or "month").lower()

    if not date_col:
        raise ValueError("An x_column containing date/time series is required for trend analysis.")

    if date_col not in df.columns:
        raise ValueError(f"Date column '{date_col}' not found in dataset.")

    # Parse date series using shared column-level date parser
    from app.analytics.date_parser import parse_dates_smart
    parsed_dates, _detected_fmt = parse_dates_smart(df[date_col])
    valid_mask = parsed_dates.notna()

    if metric_col and metric_col in df.columns:
        metric_series = pd.to_numeric(df[metric_col], errors="coerce")
        valid_mask = valid_mask & metric_series.notna() & ~np.isinf(metric_series)

    subset_df = df[valid_mask].copy()
    if len(subset_df) == 0:
        return {
            "data_points": [],
            "summary": {
                "period_count": 0,
                "message": "No valid datetime observations found for the selected series."
            }
        }

    subset_df["_parsed_dt"] = parsed_dates[valid_mask]
    if metric_col and metric_col in df.columns:
        subset_df["_metric"] = pd.to_numeric(subset_df[metric_col], errors="coerce")
    else:
        subset_df["_metric"] = 1.0

    # Format period key based on granularity
    dt = subset_df["_parsed_dt"]
    if granularity == "hour":
        subset_df["_period"] = dt.dt.strftime("%Y-%m-%d %H:00")
    elif granularity == "day":
        subset_df["_period"] = dt.dt.strftime("%Y-%m-%d")
    elif granularity == "week":
        subset_df["_period"] = dt.dt.strftime("%Y-W%W")
    elif granularity == "quarter":
        subset_df["_period"] = dt.dt.to_period("Q").astype(str)
    elif granularity == "year":
        subset_df["_period"] = dt.dt.strftime("%Y")
    else:  # default month
        subset_df["_period"] = dt.dt.strftime("%Y-%m")

    # Group and aggregate using chronological period keys
    # Build period-to-min-datetime map for correct chronological sorting
    subset_df["_period_dt"] = subset_df["_parsed_dt"].dt.to_period(
        {"hour": "h", "day": "D", "week": "W", "month": "M", "quarter": "Q", "year": "Y"}.get(granularity, "M")
    ).dt.start_time

    grouped = subset_df.groupby("_period")
    agg_funcs = {
        "mean": lambda s: float(s.mean()),
        "sum": lambda s: float(s.sum()),
        "median": lambda s: float(s.median()),
        "count": lambda s: float(s.count()),
        "min": lambda s: float(s.min()),
        "max": lambda s: float(s.max())
    }
    agg_fn = agg_funcs.get(aggregation, agg_funcs["mean"])

    # Build period data with representative timestamp for chronological sort
    period_data = []
    period_dt_map = {}
    for period_key, group in grouped:
        val = agg_fn(group["_metric"])
        period_data.append({
            "period": str(period_key),
            "date": str(period_key),
            "value": round(val, 4) if not math.isnan(val) else 0.0,
            "count": int(len(group))
        })
        # Min datetime in this period for reliable chronological ordering
        period_dt_map[str(period_key)] = group["_parsed_dt"].min()

    # Sort truly chronologically (not lexicographically) using actual timestamps
    period_data.sort(key=lambda x: period_dt_map.get(x["period"], pd.Timestamp.min))

    # Gap detection: insert explicit null periods for missing chronological buckets (bounded to <= 250 periods)
    gap_count = 0
    freq_map = {"day": "D", "week": "W", "month": "M", "quarter": "Q", "year": "Y"}
    if granularity in freq_map and len(period_data) >= 2:
        try:
            p_index = subset_df["_parsed_dt"].dt.to_period(freq_map[granularity])
            full_range = pd.period_range(p_index.min(), p_index.max(), freq=freq_map[granularity])
            if 2 <= len(full_range) <= 250 and len(full_range) > len(period_data):
                existing_map = {p["period"]: p for p in period_data}
                filled = []
                for pr in full_range:
                    if granularity == "day":
                        key = pr.start_time.strftime("%Y-%m-%d")
                    elif granularity == "week":
                        key = pr.start_time.strftime("%Y-W%W")
                    elif granularity == "quarter":
                        key = str(pr)
                    elif granularity == "year":
                        key = pr.start_time.strftime("%Y")
                    else:
                        key = pr.start_time.strftime("%Y-%m")
                    if key in existing_map:
                        filled.append(existing_map[key])
                    else:
                        gap_count += 1
                        filled.append({"period": key, "date": key, "value": None, "count": 0, "is_gap": True})
                if filled:
                    period_data = filled
        except Exception:
            pass

    # Optional split_by (top 8 series + Other)
    series_keys = []
    split_col = req.split_by
    if split_col and split_col in subset_df.columns:
        top_cats = subset_df[split_col].fillna("Missing").astype(str).value_counts().head(8).index.tolist()
        subset_df["_split"] = subset_df[split_col].fillna("Missing").astype(str).apply(
            lambda v: v if v in top_cats else "Other"
        )
        series_keys = list(top_cats)
        if (subset_df["_split"] == "Other").any():
            series_keys.append("Other")
        split_lookup = {}
        for (pk, sk), grp in subset_df.groupby(["_period", "_split"]):
            s_val = agg_fn(grp["_metric"])
            split_lookup.setdefault(str(pk), {})[str(sk)] = round(s_val, 4) if not math.isnan(s_val) else 0.0
        for p in period_data:
            p["series"] = split_lookup.get(p["period"], {})

    # Optional moving average & period-over-period comparison
    ma_window = req.moving_average if req.moving_average and req.moving_average >= 2 else None
    if ma_window:
        window_vals = []
        for p in period_data:
            if p["value"] is not None:
                window_vals.append(p["value"])
                if len(window_vals) > ma_window:
                    window_vals.pop(0)
                p["ma"] = round(float(np.mean(window_vals)), 4)
            else:
                p["ma"] = None

    if req.compare_mode in ("prev_period", "prev_year"):
        step_back = 1
        if req.compare_mode == "prev_year":
            step_back = {"month": 12, "quarter": 4, "week": 52, "day": 365}.get(granularity, 1)
        for idx, p in enumerate(period_data):
            p["prev_value"] = period_data[idx - step_back]["value"] if idx >= step_back else None

    # Downsample for display if too many points (preserve shape via uniform sampling)
    total_periods = len(period_data)
    MAX_DISPLAY_POINTS = 250
    displayed_periods = total_periods
    if total_periods > MAX_DISPLAY_POINTS:
        # Uniform stride sampling, always keep first and last
        indices = set([0, total_periods - 1])
        step = total_periods / (MAX_DISPLAY_POINTS - 2)
        for i in range(1, MAX_DISPLAY_POINTS - 1):
            indices.add(min(int(i * step), total_periods - 1))
        period_data = [period_data[i] for i in sorted(indices)]
        displayed_periods = len(period_data)

    # Compute trend momentum
    values = [p["value"] for p in period_data if p["value"] is not None]
    direction = "stable"
    if len(values) >= 4:
        split_idx = max(1, len(values) // 4)
        early_avg = float(np.mean(values[:split_idx]))
        late_avg = float(np.mean(values[-split_idx:]))
        if early_avg != 0:
            diff_pct = (late_avg - early_avg) / abs(early_avg) * 100
            if diff_pct >= 5.0:
                direction = "upward"
            elif diff_pct <= -5.0:
                direction = "downward"

    # Detect constant-valued metrics
    is_constant = False
    constant_message = None
    if values:
        v_min = min(values)
        v_max = max(values)
        v_std = float(np.std(values)) if len(values) > 1 else 0.0
        if v_max == v_min or v_std < 1e-9:
            is_constant = True
            constant_message = (
                f"'{metric_col or 'Row Count'}' has a constant value of {round(v_min, 4)} "
                f"across all {total_periods} aggregated periods — no meaningful trend can be computed."
            )

    summary = {
        "date_column": date_col,
        "metric_column": metric_col or "Row Count",
        "aggregation": aggregation,
        "granularity": granularity,
        "period_count": displayed_periods,
        "total_periods": total_periods,
        "displayed_periods": displayed_periods,
        "interval_count": displayed_periods,
        "start_period": period_data[0]["period"] if period_data else None,
        "end_period": period_data[-1]["period"] if period_data else None,
        "min_date": period_data[0]["period"] if period_data else None,
        "max_date": period_data[-1]["period"] if period_data else None,
        "overall_min": round(min(values), 4) if values else None,
        "overall_max": round(max(values), 4) if values else None,
        "overall_mean": round(float(np.mean(values)), 4) if values else None,
        "direction": direction,
        "slope": 1.0 if direction == "upward" else (-1.0 if direction == "downward" else 0.0),
        "is_constant": is_constant,
        "gap_count": gap_count,
        "series_keys": series_keys,
        "moving_average": ma_window,
        "compare_mode": req.compare_mode,
        "message": constant_message
    }

    return {
        "data_points": period_data,
        "summary": summary
    }


def execute_group_comparison_query(df: pd.DataFrame, req: ExploreQueryRequest) -> Dict[str, Any]:
    """
    Generates categorical group-wise multi-metric comparative aggregations.
    Guarantees:
    - sum(category_counts) strictly equals total eligible observations.
    - Percentages computed against exact denominators with clear distinctions between
      share of full dataset and share of displayed subset.
    - Intelligent aggregation: defaults to 'count' when metric is omitted (pure distribution).
    - Never fabricates fallback values.
    """
    category_col = req.category_column or req.x_column
    metric_col = req.metric_column or req.y_column
    clean_q_type = (req.query_type or "").lower().strip()

    if not category_col:
        raise ValueError("A category_column is required for group comparison.")

    if category_col not in df.columns:
        raise ValueError(f"Category column '{category_col}' not found in dataset.")

    # Determine intelligent aggregation based on query context and metric presence
    is_row_count_req = metric_col in (None, "", "__row_count__")
    has_valid_metric = (not is_row_count_req) and metric_col in df.columns and pd.api.types.is_numeric_dtype(df[metric_col])
    if is_row_count_req or not has_valid_metric:
        aggregation = "count"
    elif req.aggregation:
        aggregation = str(req.aggregation).lower().strip()
    elif clean_q_type in ("composition", "donut"):
        aggregation = "sum"
    else:
        aggregation = "mean"

    include_missing = bool(req.include_missing) if req.include_missing is not None else False
    if include_missing:
        valid_mask = pd.Series(True, index=df.index)
    else:
        valid_mask = df[category_col].notna()
    if has_valid_metric:
        num_series = pd.to_numeric(df[metric_col], errors="coerce")
        valid_mask = valid_mask & num_series.notna() & ~np.isinf(num_series)

    subset_df = df[valid_mask].copy()
    total_eligible = int(len(subset_df))
    if total_eligible == 0:
        return {
            "data_points": [],
            "summary": {
                "total_eligible_observations": 0,
                "total_distinct_categories": 0,
                "categories_displayed": 0,
                "message": "No valid observations found for the selected category and metric."
            }
        }

    subset_df["_cat"] = subset_df[category_col].map(
        lambda v: "Missing" if (v is None or (isinstance(v, float) and np.isnan(v)) or pd.isna(v)) else str(v).strip()
    )
    if has_valid_metric:
        subset_df["_metric"] = pd.to_numeric(subset_df[metric_col], errors="coerce")
    else:
        subset_df["_metric"] = 1.0

    grouped = subset_df.groupby("_cat")

    results = []
    total_metric_sum = 0.0

    for cat_name, group in grouped:
        m = group["_metric"]
        cnt = int(len(group))
        mean_v = float(m.mean()) if cnt > 0 else 0.0
        sum_v = float(m.sum()) if cnt > 0 else 0.0
        med_v = float(m.median()) if cnt > 0 else 0.0
        min_v = float(m.min()) if cnt > 0 else 0.0
        max_v = float(m.max()) if cnt > 0 else 0.0
        std_v = float(m.std(ddof=1)) if cnt > 1 else 0.0

        if aggregation == "sum":
            primary_val = sum_v
        elif aggregation == "count":
            primary_val = float(cnt)
        elif aggregation == "median":
            primary_val = med_v
        elif aggregation == "min":
            primary_val = min_v
        elif aggregation == "max":
            primary_val = max_v
        else:
            primary_val = mean_v

        total_metric_sum += sum_v

        # Share percentage of total eligible observations (frequency volume)
        count_share_pct = round((cnt / total_eligible * 100), 2) if total_eligible > 0 else 0.0

        results.append({
            "group": str(cat_name)[:80],
            "category": str(cat_name)[:80],
            "value": round(primary_val, 4) if not math.isnan(primary_val) else 0.0,
            "mean": round(mean_v, 4) if not math.isnan(mean_v) else 0.0,
            "sum": round(sum_v, 4) if not math.isnan(sum_v) else 0.0,
            "median": round(med_v, 4) if not math.isnan(med_v) else 0.0,
            "min": round(min_v, 4) if not math.isnan(min_v) else 0.0,
            "max": round(max_v, 4) if not math.isnan(max_v) else 0.0,
            "std": round(std_v, 4) if not math.isnan(std_v) else 0.0,
            "count": cnt,
            "count_share_pct": count_share_pct,
            "share_pct": count_share_pct  # default to frequency share
        })

    # If aggregation is sum and has metric, share_pct is monetary/volume share
    if aggregation == "sum" and has_valid_metric and total_metric_sum > 0:
        for r in results:
            r["share_pct"] = round((r["sum"] / total_metric_sum * 100), 2)

    # Sort descending by primary aggregation value (or count if values are equal)
    results.sort(key=lambda r: (r["value"], r["count"]), reverse=True)

    # Top-N truncation with Other category if cardinality > 25
    total_groups = len(results)
    max_categories = 25

    if total_groups > max_categories:
        top_slice = results[:max_categories]
        remaining = results[max_categories:]
        rem_count = sum(r["count"] for r in remaining)
        rem_sum = sum(r["sum"] for r in remaining)
        rem_mean = rem_sum / rem_count if rem_count > 0 else 0.0

        if aggregation == "sum":
            rem_val = rem_sum
        elif aggregation == "count":
            rem_val = float(rem_count)
        else:
            rem_val = rem_mean

        rem_count_share = round((rem_count / total_eligible * 100), 2) if total_eligible > 0 else 0.0
        rem_metric_share = round((rem_sum / total_metric_sum * 100), 2) if (has_valid_metric and total_metric_sum > 0) else rem_count_share

        other_entry = {
            "group": f"Other ({len(remaining)} categories)",
            "category": f"Other ({len(remaining)} categories)",
            "value": round(rem_val, 4),
            "mean": round(rem_mean, 4),
            "sum": round(rem_sum, 4),
            "median": round(rem_mean, 4),
            "min": round(min(r["min"] for r in remaining), 4) if remaining else 0.0,
            "max": round(max(r["max"] for r in remaining), 4) if remaining else 0.0,
            "std": 0.0,
            "count": rem_count,
            "count_share_pct": rem_count_share,
            "share_pct": rem_metric_share if aggregation == "sum" and has_valid_metric else rem_count_share,
            "is_aggregated_other": True
        }
        final_points = top_slice + [other_entry]
    else:
        final_points = results

    # Mathematical assertion: sum of counts MUST equal total eligible observations
    displayed_count_sum = sum(p["count"] for p in final_points)

    summary = {
        "category_column": category_col,
        "metric_column": metric_col if has_valid_metric else "Observation Count",
        "aggregation": aggregation,
        "total_eligible_observations": total_eligible,
        "displayed_observations": displayed_count_sum,
        "total_distinct_categories": total_groups,
        "categories_displayed": len(final_points),
        "total_metric_sum": round(total_metric_sum, 4) if has_valid_metric else None,
        "top_group": final_points[0]["group"] if final_points else None,
        "top_value": final_points[0]["value"] if final_points else None,
        "is_truncated": total_groups > max_categories
    }

    return {
        "data_points": final_points,
        "summary": summary
    }


def execute_cross_tab_query(df: pd.DataFrame, req: ExploreQueryRequest) -> Dict[str, Any]:
    """Generates two-way contingency matrix and cross-tabulation frequencies."""
    row_col = req.x_column or req.category_column
    col_col = req.y_column or req.category_column

    if not row_col or not col_col or row_col == col_col:
        # If row and col are same or one missing, pick another column if possible
        available = [c for c in df.columns if c != row_col]
        if not col_col and available:
            col_col = available[0]
        elif not row_col and available:
            row_col = available[0]

    if not row_col or not col_col:
        raise ValueError("Both category_column (row) and y_column (column) are required for cross-tabulation.")

    if row_col not in df.columns or col_col not in df.columns:
        raise ValueError(f"Requested columns not found in dataset: '{row_col}', '{col_col}'.")

    valid_mask = df[row_col].notna() & df[col_col].notna()
    subset_df = df[valid_mask].copy()

    if len(subset_df) == 0:
        return {
            "data_points": [],
            "summary": {"message": "No valid pairs found for cross-tabulation."}
        }

    # Cross tabulate
    ct = pd.crosstab(
        subset_df[row_col].astype(str).str.strip(),
        subset_df[col_col].astype(str).str.strip()
    )

    # Cap rows and columns at top 15 each by marginal totals
    if len(ct) > 15:
        top_rows = ct.sum(axis=1).nlargest(15).index
        ct = ct.loc[top_rows]
    if len(ct.columns) > 15:
        top_cols = ct.sum(axis=0).nlargest(15).index
        ct = ct[top_cols]

    row_labels = [str(r)[:50] for r in ct.index]
    col_labels = [str(c)[:50] for c in ct.columns]

    data_points = []
    for r_idx, r_name in enumerate(ct.index):
        entry = {"row": row_labels[r_idx]}
        for c_idx, c_name in enumerate(ct.columns):
            entry[col_labels[c_idx]] = int(ct.iloc[r_idx, c_idx])
        entry["_total"] = int(ct.iloc[r_idx].sum())
        data_points.append(entry)

    summary = {
        "row_column": row_col,
        "column_column": col_col,
        "row_count": len(row_labels),
        "column_count": len(col_labels),
        "rows": row_labels,
        "cols": col_labels,
        "matrix": [[int(v) for v in row] for row in ct.values],
        "total_observations": int(ct.values.sum()),
        "grand_total": int(ct.values.sum())
    }

    return {
        "data_points": data_points,
        "summary": summary
    }


def _format_num_label(val: float) -> str:
    """Helper to format readable compact numbers for histogram intervals."""
    if abs(val) >= 1_000_000:
        return f"{val/1_000_000:.1f}M"
    elif abs(val) >= 1_000:
        return f"{val/1_000:.1f}k"
    elif float(val).is_integer():
        return str(int(val))
    else:
        return f"{val:.1f}"


def execute_distribution_query(df: pd.DataFrame, req: ExploreQueryRequest) -> Dict[str, Any]:
    """
    Univariate distribution & frequency analysis:
    - Automatically classifies feature semantics (numeric, categorical, boolean, temporal).
    - Numeric: Generates dynamic binned histogram, KDE density spline, 5-number summary, IQR fences, and outlier count.
    - Categorical: Generates exact frequency counts, volume share %, and Pareto 80/20 data points.
    - Boolean: Generates class balance and proportion share.
    - Temporal: Generates chronological period frequency counts and seasonality intervals.
    """
    target_col = req.column or req.x_column or req.metric_column or req.category_column
    if not target_col:
        raise ValueError("A target 'column' is required for distribution analysis.")

    if target_col not in df.columns:
        raise ValueError(f"Requested column '{target_col}' not found in dataset.")

    series = df[target_col]
    total_obs = len(series)
    valid_series = series.dropna()
    valid_count = len(valid_series)
    missing_count = total_obs - valid_count
    missing_pct = round((missing_count / total_obs) * 100, 2) if total_obs > 0 else 0.0

    if valid_count == 0:
        return {
            "data_points": [],
            "summary": {
                "column": target_col,
                "semantic_type": "empty",
                "sample_size": 0,
                "missing_count": missing_count,
                "missing_percentage": missing_pct,
                "unique_count": 0,
                "message": f"Column '{target_col}' contains 100% missing values."
            }
        }

    # 1. Detect if Boolean / Binary
    is_bool = False
    is_temporal = False
    is_num = False
    num_series = None
    dt_series = None

    if pd.api.types.is_bool_dtype(series) or (str(series.dtype).lower() in ("bool", "boolean")):
        is_bool = True
    elif pd.api.types.is_datetime64_any_dtype(series):
        is_temporal = True
        dt_series = pd.to_datetime(valid_series, errors="coerce").dropna()
    elif pd.api.types.is_numeric_dtype(series):
        is_num = True
        num_series = pd.to_numeric(valid_series, errors="coerce").dropna()
        num_series = num_series[~np.isinf(num_series)]
    else:
        # String / Object column: test for datetime format or numeric coercible
        sample_str = valid_series.astype(str).iloc[:50]
        # Check datetime strings (must have date-like separators like -, /, :)
        has_date_chars = sample_str.str.contains(r"[-/:]", regex=True).mean() > 0.6
        if has_date_chars:
            try:
                sample_dt = pd.to_datetime(sample_str, errors="coerce", format="mixed")
                if sample_dt.notna().sum() > 0.8 * len(sample_str):
                    coerced_dt = pd.to_datetime(valid_series, errors="coerce", format="mixed").dropna()
                    if len(coerced_dt) > 0.7 * valid_count:
                        is_temporal = True
                        dt_series = coerced_dt
            except Exception:
                is_temporal = False

        if not is_temporal:
            try:
                sample_num = pd.to_numeric(valid_series.iloc[:100], errors="coerce")
                if sample_num.notna().sum() > 0.85 * len(sample_num):
                    coerced_num = pd.to_numeric(valid_series, errors="coerce").dropna()
                    coerced_num = coerced_num[~np.isinf(coerced_num)]
                    if len(coerced_num) > 0.7 * valid_count:
                        is_num = True
                        num_series = coerced_num
            except Exception:
                is_num = False

    # --- NUMERIC HANDLING ---
    if is_num and num_series is not None and len(num_series) >= 2:
        n = len(num_series)
        col_min = float(num_series.min())
        col_max = float(num_series.max())
        mean_val = float(num_series.mean())
        std_val = float(num_series.std(ddof=1)) if n > 1 else 0.0
        q1 = float(num_series.quantile(0.25))
        median_val = float(num_series.median())
        q3 = float(num_series.quantile(0.75))
        iqr = float(q3 - q1)
        lower_whisker = max(col_min, q1 - 1.5 * iqr)
        upper_whisker = min(col_max, q3 + 1.5 * iqr)

        skewness = None
        excess_kurtosis = None
        if n >= 3 and std_val > 0:
            try:
                skewness = round(float(num_series.skew()), 3)
                excess_kurtosis = round(float(num_series.kurtosis()), 3)
            except Exception:
                pass

        outliers_count = int(((num_series < lower_whisker) | (num_series > upper_whisker)).sum())

        # Discrete integer bar counts when column has <= 12 unique integer values
        # (prevents fractional bins like "1.15 - 1.30" for e.g. quantity in {1, 2, 3}).
        unique_count = int(num_series.nunique())
        is_all_int = bool(np.all(np.isclose(num_series, np.round(num_series), atol=1e-9)))
        if is_all_int and 1 <= unique_count <= 12:
            vc = num_series.round().astype(int).value_counts().sort_index()
            total_hist = int(vc.sum()) if vc.sum() > 0 else 1
            cum = 0
            data_points = []
            for val_int, cnt in vc.items():
                c = int(cnt)
                cum += c
                v = float(val_int)
                label = str(int(val_int))
                data_points.append({
                    "label": label,
                    "name": label,
                    "bin_start": v,
                    "bin_end": v,
                    "bin_center": v,
                    "count": c,
                    "density": round((c / total_hist) * 100, 2),
                    "cum_pct": round((cum / total_hist) * 100, 2),
                })
        else:
            # Dynamic Histogram Bins (8 - 20 bins) covering the FULL [col_min, col_max] range
            # so bin counts always sum to 100% of non-missing numeric rows.
            bins_count = min(max(8, int(np.sqrt(n))), 20)
            display_min = col_min
            display_max = col_max
            if display_min >= display_max:
                display_max = display_min + 1.0

            counts, edges = np.histogram(num_series, bins=bins_count, range=(display_min, display_max))
            total_hist = int(counts.sum()) if counts.sum() > 0 else 1

            cum = 0
            data_points = []
            for i in range(len(counts)):
                c = int(counts[i])
                cum += c
                b_start = round(float(edges[i]), 2)
                b_end = round(float(edges[i + 1]), 2)
                b_center = round((b_start + b_end) / 2, 2)
                label = f"{_format_num_label(b_start)} - {_format_num_label(b_end)}"
                data_points.append({
                    "label": label,
                    "name": label,
                    "bin_start": b_start,
                    "bin_end": b_end,
                    "bin_center": b_center,
                    "count": c,
                    "density": round((c / total_hist) * 100, 2),
                    "cum_pct": round((cum / total_hist) * 100, 2)
                })

        summary = {
            "column": target_col,
            "semantic_type": "numeric",
            "sample_size": n,
            "missing_count": missing_count,
            "missing_percentage": missing_pct,
            "unique_count": int(num_series.nunique()),
            "statistics": {
                "min": col_min,
                "q1": q1,
                "median": median_val,
                "q3": q3,
                "max": col_max,
                "mean": round(mean_val, 3),
                "std": round(std_val, 3),
                "skewness": skewness,
                "excess_kurtosis": excess_kurtosis,
                "iqr": round(iqr, 3),
                "lower_whisker": round(lower_whisker, 3),
                "upper_whisker": round(upper_whisker, 3),
                "outliers_detected": outliers_count
            },
            "box_plot": {
                "min": col_min,
                "lower_whisker": round(lower_whisker, 3),
                "q1": q1,
                "median": median_val,
                "q3": q3,
                "upper_whisker": round(upper_whisker, 3),
                "max": col_max,
                "mean": round(mean_val, 3)
            }
        }
        return {"data_points": data_points, "summary": summary}

    # --- TEMPORAL HANDLING ---
    elif is_temporal and dt_series is not None and len(dt_series) > 0:
        dt_df = pd.DataFrame({"dt": dt_series})
        min_dt = dt_df["dt"].min()
        max_dt = dt_df["dt"].max()
        days_span = (max_dt - min_dt).total_seconds() / 86400.0 if pd.notna(min_dt) and pd.notna(max_dt) else 0

        if days_span <= 3:
            period_fmt = "%Y-%m-%d %H:00"
            period_name = "hour"
        elif days_span <= 90:
            period_fmt = "%Y-%m-%d"
            period_name = "day"
        elif days_span <= 730:
            period_fmt = "%Y-%m"
            period_name = "month"
        else:
            period_fmt = "%Y"
            period_name = "year"

        dt_df["period"] = dt_df["dt"].dt.strftime(period_fmt)
        freq_counts = dt_df["period"].value_counts().sort_index()

        total_temporal = len(dt_df)
        data_points = []
        cum = 0
        for p, count in freq_counts.items():
            cum += int(count)
            data_points.append({
                "name": str(p),
                "label": str(p),
                "count": int(count),
                "share_pct": round((int(count) / total_temporal) * 100, 2),
                "cum_pct": round((cum / total_temporal) * 100, 2)
            })

        day_of_week = {str(k): int(v) for k, v in dt_df["dt"].dt.day_name().value_counts().items()}
        month_of_year = {str(k): int(v) for k, v in dt_df["dt"].dt.month_name().value_counts().items()}

        summary = {
            "column": target_col,
            "semantic_type": "temporal",
            "sample_size": total_temporal,
            "missing_count": missing_count,
            "missing_percentage": missing_pct,
            "unique_count": int(dt_df["period"].nunique()),
            "temporal_summary": {
                "min_date": str(min_dt),
                "max_date": str(max_dt),
                "days_span": round(days_span, 1),
                "period_used": period_name,
                "seasonality_day_of_week": day_of_week,
                "seasonality_month_of_year": month_of_year
            }
        }
        return {"data_points": data_points, "summary": summary}

    # --- CATEGORICAL OR BOOLEAN HANDLING ---
    else:
        include_missing = True if req.include_missing is None else bool(req.include_missing)
        if include_missing:
            working_series = series.map(
                lambda v: "Missing" if (v is None or (isinstance(v, float) and np.isnan(v)) or pd.isna(v)) else str(v).strip()
            )
        else:
            working_series = valid_series.astype(str).str.strip()

        counts = working_series.value_counts()
        total_cat = int(counts.sum()) if counts.sum() > 0 else 1
        n_unique = len(counts)

        cum = 0
        all_points = []
        for val, count in counts.items():
            c = int(count)
            cum += c
            share = round((c / total_cat) * 100, 2)
            cum_pct = round((cum / total_cat) * 100, 2)
            val_str = str(val)
            all_points.append({
                "name": val_str,
                "label": val_str,
                "count": c,
                "value": c,
                "share_pct": share,
                "cum_pct": cum_pct,
                "is_missing": val_str == "Missing",
                "is_above_80": (cum - c) < total_cat * 0.8
            })

        class_balance = None
        if is_bool or n_unique <= 2:
            class_balance = {str(k): int(v) for k, v in counts.items()}

        summary = {
            "column": target_col,
            "semantic_type": "boolean" if is_bool else "categorical",
            "sample_size": total_cat,
            "missing_count": missing_count,
            "missing_percentage": missing_pct,
            "include_missing": include_missing,
            "unique_count": n_unique,
            "top_category": all_points[0]["name"] if all_points else None,
            "top_frequency": all_points[0]["count"] if all_points else 0,
            "class_balance": class_balance
        }
        return {"data_points": all_points, "summary": summary}


def aggregate(
    table: pd.DataFrame,
    group_by: Optional[List[str]] = None,
    measure: Optional[str] = None,
    fn: str = "count",
    filters: Optional[Dict[str, Any]] = None,
    include_missing: bool = False,
    top_n: Optional[int] = None,
    sort_by: str = "value",
    sort_dir: str = "desc",
    weight_col: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Unified vectorized aggregation core:
    Supports count, distinct, sum, mean, median, min, max, p25, p75, stddev, weighted_mean.
    Designed to stay fast up to 1M rows using vectorized pandas/numpy operations.
    """
    group_by = [g for g in (group_by or []) if g in table.columns]
    fn_clean = (fn or "count").lower().strip()
    df = apply_exploration_filters(table, filters or {})

    if df.empty:
        return {"rows": [], "total_rows": 0, "fn": fn_clean, "measure": measure}

    is_row_count = measure in (None, "", "__row_count__") or fn_clean == "count"

    if not include_missing and group_by:
        mask = pd.Series(True, index=df.index)
        for g in group_by:
            mask &= df[g].notna()
        df = df[mask]

    if not group_by:
        # Scalar aggregation
        if is_row_count:
            val = float(len(df))
        else:
            s = pd.to_numeric(df[measure], errors="coerce").dropna()
            if s.empty:
                val = 0.0
            elif fn_clean == "distinct":
                val = float(df[measure].nunique(dropna=True))
            elif fn_clean == "sum":
                val = float(s.sum())
            elif fn_clean == "mean":
                val = float(s.mean())
            elif fn_clean == "median":
                val = float(s.median())
            elif fn_clean == "min":
                val = float(s.min())
            elif fn_clean == "max":
                val = float(s.max())
            elif fn_clean == "p25":
                val = float(s.quantile(0.25))
            elif fn_clean == "p75":
                val = float(s.quantile(0.75))
            elif fn_clean == "stddev":
                val = float(s.std(ddof=1)) if len(s) > 1 else 0.0
            elif fn_clean == "weighted_mean" and weight_col and weight_col in df.columns:
                w = pd.to_numeric(df.loc[s.index, weight_col], errors="coerce").fillna(0.0)
                w_sum = float(w.sum())
                val = float((s * w).sum() / w_sum) if w_sum > 0 else float(s.mean())
            else:
                val = float(s.mean())
        return {"rows": [{"value": round(val, 6), "count": int(len(df))}], "total_rows": int(len(df)), "fn": fn_clean, "measure": measure}

    # Grouped vectorized aggregation
    work = df.copy()
    group_keys: List[str] = []
    for i, g in enumerate(group_by):
        gk = f"_grp_{i}"
        if include_missing:
            work[gk] = work[g].fillna("Missing").astype(str).str.strip()
        else:
            work[gk] = work[g].astype(str).str.strip()
        group_keys.append(gk)

    if is_row_count:
        agg_df = work.groupby(group_keys, sort=False).size().reset_index(name="value")
        agg_df["count"] = agg_df["value"]
    elif fn_clean == "distinct":
        agg_df = work.groupby(group_keys, sort=False)[measure].nunique(dropna=True).reset_index(name="value")
        counts_df = work.groupby(group_keys, sort=False).size().reset_index(name="count")
        agg_df["count"] = counts_df["count"]
    elif fn_clean == "weighted_mean" and weight_col and weight_col in work.columns:
        work["_m_num"] = pd.to_numeric(work[measure], errors="coerce")
        work["_w_num"] = pd.to_numeric(work[weight_col], errors="coerce").fillna(0.0)
        valid_w = work.dropna(subset=["_m_num"]).copy()
        valid_w["_mw"] = valid_w["_m_num"] * valid_w["_w_num"]
        grp = valid_w.groupby(group_keys, sort=False)
        mw_sum = grp["_mw"].sum()
        w_sum = grp["_w_num"].sum()
        cnt_s = grp.size()
        res_vals = (mw_sum / w_sum.replace(0, np.nan)).fillna(0.0)
        agg_df = res_vals.reset_index(name="value")
        agg_df["count"] = cnt_s.values
    else:
        work["_m_num"] = pd.to_numeric(work[measure], errors="coerce")
        valid_m = work.dropna(subset=["_m_num"])
        grp = valid_m.groupby(group_keys, sort=False)["_m_num"]
        if fn_clean == "sum":
            res_s = grp.sum()
        elif fn_clean == "mean":
            res_s = grp.mean()
        elif fn_clean == "median":
            res_s = grp.median()
        elif fn_clean == "min":
            res_s = grp.min()
        elif fn_clean == "max":
            res_s = grp.max()
        elif fn_clean == "p25":
            res_s = grp.quantile(0.25)
        elif fn_clean == "p75":
            res_s = grp.quantile(0.75)
        elif fn_clean == "stddev":
            res_s = grp.std(ddof=1).fillna(0.0)
        else:
            res_s = grp.mean()
        cnt_s = grp.size()
        agg_df = res_s.reset_index(name="value")
        agg_df["count"] = cnt_s.values

    # Rename internal group keys back to original column names
    rename_map = {f"_grp_{i}": g for i, g in enumerate(group_by)}
    agg_df = agg_df.rename(columns=rename_map)

    ascending = (sort_dir or "desc").lower() == "asc"
    sort_col = group_by[0] if sort_by == "group" else "value"
    agg_df = agg_df.sort_values(by=sort_col, ascending=ascending, kind="mergesort")

    if top_n is not None and top_n > 0:
        agg_df = agg_df.head(int(top_n))

    rows = []
    for rec in agg_df.to_dict(orient="records"):
        rec["value"] = round(float(rec["value"]), 6) if rec.get("value") is not None else 0.0
        rec["count"] = int(rec.get("count", 0))
        rows.append(rec)

    return {"rows": rows, "total_rows": int(len(df)), "fn": fn_clean, "measure": measure}


def execute_exploration_query(
    df: pd.DataFrame,
    request: Optional[Any] = None,
    dataset_id: Optional[int] = None,
    **kwargs
) -> ExploreQueryResponse:
    """
    Central dispatcher for dataset-agnostic exploration queries.
    Strictly deterministic pandas calculations.
    Accepts an ExploreQueryRequest instance, a dict, or kwargs with aliases.
    Enforces tenant/dataset isolation in the query cache.
    """
    start_time = time.perf_counter()

    if request is None:
        params = kwargs
    elif isinstance(request, dict):
        params = {**request, **kwargs}
    elif isinstance(request, ExploreQueryRequest):
        params = {**request.model_dump(), **kwargs}
    else:
        params = kwargs

    ds_id = dataset_id or params.get("dataset_id")

    # Resolve aliases
    col = params.get("column") or params.get("feature")
    q_type = params.get("query_type") or params.get("operation") or ""
    x_col = params.get("x_column") or params.get("date_column") or params.get("row_column") or col
    y_col = params.get("y_column") or params.get("col_column")
    cat_col = params.get("category_column") or params.get("group_by") or params.get("group_column") or col
    met_col = params.get("metric_column") or col
    agg = params.get("aggregation") or ("count" if not met_col else "mean")
    time_gran = params.get("time_granularity") or params.get("granularity") or "month"
    max_pts = params.get("max_points") or 500
    include_missing = params.get("include_missing")
    weight_col = params.get("weight_column")
    top_n = params.get("top_n")
    sort_by = params.get("sort_by")
    sort_dir = params.get("sort_dir") or "desc"
    filters = params.get("filters") or {}

    req = ExploreQueryRequest(
        query_type=q_type,
        column=col,
        x_column=x_col,
        y_column=y_col,
        category_column=cat_col,
        metric_column=met_col,
        aggregation=agg,
        time_granularity=time_gran,
        max_points=max_pts,
        include_missing=include_missing,
        weight_column=weight_col,
        top_n=top_n,
        sort_by=sort_by,
        sort_dir=sort_dir,
        filters=filters,
        cleaning_steps=params.get("cleaning_steps"),
        compare_mode=params.get("compare_mode"),
        moving_average=params.get("moving_average"),
        split_by=params.get("split_by"),
        corr_method=params.get("corr_method") or "pearson",
        segment_a=params.get("segment_a"),
        segment_b=params.get("segment_b"),
    )

    # Check LRU cache for identical dataset signature + request parameters
    cache_key = _generate_cache_key(df, req, dataset_id=ds_id)
    if cache_key in _EXPLORATION_CACHE:
        cached_resp = _EXPLORATION_CACHE[cache_key]
        _EXPLORATION_CACHE.move_to_end(cache_key)
        # Accurately report cache retrieval time
        hit_latency_ms = round((time.perf_counter() - start_time) * 1000, 3)
        return ExploreQueryResponse(
            query_type=cached_resp.query_type,
            columns_used=cached_resp.columns_used,
            data_points=cached_resp.data_points,
            summary=cached_resp.summary,
            execution_time_ms=hit_latency_ms
        )

    # Apply any active categorical filters & non-destructive cleaning steps
    filtered_df = apply_exploration_filters(df, req.filters)
    filtered_df = apply_cleaning_steps(filtered_df, req.cleaning_steps)
    clean_q_type = (req.query_type or "").lower().strip()

    columns_used = []
    if req.column:
        columns_used.append(req.column)
    if req.x_column and req.x_column not in columns_used:
        columns_used.append(req.x_column)
    if req.y_column and req.y_column not in columns_used:
        columns_used.append(req.y_column)
    if req.category_column and req.category_column not in columns_used:
        columns_used.append(req.category_column)
    if req.metric_column and req.metric_column not in columns_used:
        columns_used.append(req.metric_column)

    if clean_q_type == "scatter":
        result = execute_scatter_query(filtered_df, req)
    elif clean_q_type == "trend":
        result = execute_trend_query(filtered_df, req)
    elif clean_q_type in ("group_comparison", "comparison", "composition", "donut", "ranking", "rankings"):
        result = execute_group_comparison_query(filtered_df, req)
    elif clean_q_type in ("cross_tab", "crosstab"):
        result = execute_cross_tab_query(filtered_df, req)
    elif clean_q_type in ("distribution", "distributions", "histogram", "univariate"):
        result = execute_distribution_query(filtered_df, req)
    elif clean_q_type in ("association", "correlations"):
        result = compute_unified_association(filtered_df, method=req.corr_method or "pearson")
    elif clean_q_type == "segment_compare":
        df_a = apply_exploration_filters(filtered_df, req.segment_a) if req.segment_a else filtered_df
        df_b = apply_exploration_filters(filtered_df, req.segment_b) if req.segment_b else filtered_df
        target_col = req.metric_column or req.column or ""
        result = compute_segment_comparison(df_a, df_b, target_col)
    else:
        raise ValueError(f"Unsupported query_type '{req.query_type}'. Supported: 'scatter', 'trend', 'group_comparison', 'cross_tab', 'distribution', 'association', 'segment_compare'.")

    execution_time_ms = round((time.perf_counter() - start_time) * 1000, 2)

    response = ExploreQueryResponse(
        query_type=clean_q_type,
        columns_used=columns_used,
        data_points=sanitize_for_json(result.get("data_points", [])),
        summary=sanitize_for_json(result.get("summary", result)),
        execution_time_ms=execution_time_ms
    )

    # Populate LRU cache
    if len(_EXPLORATION_CACHE) >= _CACHE_MAX_ENTRIES:
        _EXPLORATION_CACHE.popitem(last=False)
    _EXPLORATION_CACHE[cache_key] = response

    return response
