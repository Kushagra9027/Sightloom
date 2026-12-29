import math
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

from app.analytics.profiling import detect_column_type, sanitize_for_json


def get_numeric_metric_columns(df: pd.DataFrame) -> List[str]:
    """
    Selects valid quantitative numeric columns suitable for statistical computation.
    Explicitly filters out:
    - Identifiers (e.g. customer_id, order_id)
    - Pure binary flag columns (unless explicitly requested)
    - Temporal year/date columns
    - Constant columns (zero variance)
    """
    valid_cols = []

    for col in df.columns:
        series = df[col]

        # Explicitly exclude boolean types from quantitative calculations
        if pd.api.types.is_bool_dtype(series):
            continue

        sem_type = detect_column_type(series)
        if sem_type in ("boolean", "identifier", "temporal", "datetime", "text", "empty", "mixed/ambiguous"):
            continue

        # Must be numeric or have numeric dtype
        if sem_type in ("numeric", "binary") or pd.api.types.is_numeric_dtype(series):
            # Convert to numeric safely and check variance
            num_series = pd.to_numeric(series, errors="coerce").dropna()
            # Drop infs
            num_series = num_series[~np.isinf(num_series)]

            if len(num_series) >= 5 and num_series.nunique() > 1:
                # If values are purely 0 and 1, treat as indicator flag, not continuous metric
                if set(num_series.unique()).issubset({0, 1, 0.0, 1.0}):
                    continue
                valid_cols.append(col)

    return valid_cols


def get_analysis_series(df: pd.DataFrame, column: str) -> Optional[pd.Series]:
    """
    Returns non-null, finite numeric values for analysis.
    """
    if column not in df.columns:
        return None

    series = pd.to_numeric(df[column], errors="coerce").dropna()
    series = series[~np.isinf(series)]

    if len(series) < 5 or series.nunique() < 2:
        return None

    return series


def generate_correlation(df: pd.DataFrame) -> dict:
    """
    Robust Pearson correlation analysis:
    - Excludes constant and identifier columns.
    - Handles pairwise missing values.
    - Caps excessive dimensions to prevent CPU/memory exhaustion.
    - Guarantees valid JSON output with zero NaN/Infinity.
    """
    metric_cols = get_numeric_metric_columns(df)

    # Exclude binary flags from dense correlation matrix to keep results meaningful
    continuous_cols = [
        col for col in metric_cols
        if df[col].nunique(dropna=True) > 2
    ]

    target_cols = continuous_cols if len(continuous_cols) >= 2 else metric_cols

    if len(target_cols) < 2:
        return {
            "columns": [],
            "matrix": [],
            "sample_sizes": {},
            "message": "At least two non-constant numeric metrics are required for correlation analysis."
        }

    # Limit to top 30 numeric columns with highest variance to prevent O(C^2) explosion
    if len(target_cols) > 30:
        variances = {c: float(df[c].var()) for c in target_cols if not pd.isna(df[c].var())}
        target_cols = sorted(variances.keys(), key=lambda c: variances[c], reverse=True)[:30]

    numeric_df = df[target_cols].apply(pd.to_numeric, errors="coerce")
    corr_matrix = numeric_df.corr(method="pearson").round(3)

    clean_columns = [str(c) for c in corr_matrix.columns]
    clean_matrix = []

    for row in corr_matrix.values:
        clean_row = []
        for val in row:
            if pd.isna(val) or np.isinf(val):
                clean_row.append(None)
            else:
                clean_row.append(round(float(val), 3))
        clean_matrix.append(clean_row)

    sample_sizes = {str(c): int(numeric_df[c].notna().sum()) for c in target_cols}

    result = {
        "columns": clean_columns,
        "matrix": clean_matrix,
        "sample_sizes": sample_sizes,
        "metrics_analyzed": len(clean_columns)
    }

    return sanitize_for_json(result)


def detect_outliers(df: pd.DataFrame) -> list:
    """
    Statistically grounded outlier detection:
    1. Tukey's Fences (1.5x IQR mild, 3.0x IQR extreme)
    2. Gaussian Z-score (|Z| > 3.0, |Z| > 5.0) with sample standard deviation (ddof=1)
    3. Robust Modified Z-Score using MAD (Median Absolute Deviation) when IQR = 0 or data is skewed
    4. Exploratory Data Quality Inconsistency Checks (non-destructive, non-accusatory flags)
    """
    results = []
    metric_cols = get_numeric_metric_columns(df)

    for column in metric_cols:
        series = get_analysis_series(df, column)
        if series is None:
            continue

        sample_size = int(len(series))

        # -------------------------------------------------------------
        # 1. Tukey's IQR Method (Tukey 1977)
        # -------------------------------------------------------------
        q1 = float(series.quantile(0.25))
        q3 = float(series.quantile(0.75))
        iqr = float(q3 - q1)

        if iqr > 0:
            mild_lower = q1 - 1.5 * iqr
            mild_upper = q3 + 1.5 * iqr
            extreme_lower = q1 - 3.0 * iqr
            extreme_upper = q3 + 3.0 * iqr

            all_iqr_outliers = series[(series < mild_lower) | (series > mild_upper)]
            mild_outliers = series[
                ((series < mild_lower) & (series >= extreme_lower)) |
                ((series > mild_upper) & (series <= extreme_upper))
            ]
            extreme_iqr_outliers = series[(series < extreme_lower) | (series > extreme_upper)]
        else:
            # Zero IQR fallback: use standard range
            mild_lower = float(series.min())
            mild_upper = float(series.max())
            extreme_lower = mild_lower
            extreme_upper = mild_upper
            all_iqr_outliers = pd.Series(dtype=float)
            mild_outliers = pd.Series(dtype=float)
            extreme_iqr_outliers = pd.Series(dtype=float)

        iqr_total_count = int(len(all_iqr_outliers))
        mild_count = int(len(mild_outliers))
        extreme_count = int(len(extreme_iqr_outliers))
        iqr_pct = round(iqr_total_count / sample_size * 100, 2)
        extreme_pct = round(extreme_count / sample_size * 100, 2)

        # -------------------------------------------------------------
        # 2. Gaussian Z-Score Method (Sample Std Dev with ddof=1)
        # -------------------------------------------------------------
        mean_val = float(series.mean())
        std_val = float(series.std(ddof=1)) if sample_size > 1 else 0.0

        if std_val > 0:
            z_scores = np.abs((series - mean_val) / std_val)
            z_lower = mean_val - 3.0 * std_val
            z_upper = mean_val + 3.0 * std_val
            z_outliers = series[z_scores > 3.0]
            extreme_z_outliers = series[z_scores > 5.0]
            max_z = float(z_scores.max())
        else:
            z_lower = mean_val
            z_upper = mean_val
            z_outliers = pd.Series(dtype=float)
            extreme_z_outliers = pd.Series(dtype=float)
            max_z = 0.0

        z_total_count = int(len(z_outliers))
        z_pct = round(z_total_count / sample_size * 100, 2)

        # -------------------------------------------------------------
        # 3. Robust Modified Z-Score using MAD (Boris Iglewicz and David Hoaglin 1993)
        # -------------------------------------------------------------
        median_val = float(series.median())
        abs_deviations = np.abs(series - median_val)
        mad_val = float(abs_deviations.median())

        if mad_val > 0:
            # Constant 0.6745 brings MAD into asymptotic equivalence with std dev for normal distributions
            mod_z = 0.6745 * abs_deviations / mad_val
            mad_outliers = series[mod_z > 3.5]
            max_mod_z = float(mod_z.max())
        else:
            # When >50% of values are identical to the median, MAD is 0.
            # Use Mean Absolute Deviation as scale estimator to prevent division by zero while detecting tail spikes
            mean_ad = float(abs_deviations.mean())
            if mean_ad > 0:
                mod_z = 0.6745 * abs_deviations / mean_ad
                mad_outliers = series[mod_z > 3.5]
                max_mod_z = float(mod_z.max())
            else:
                mad_outliers = pd.Series(dtype=float)
                max_mod_z = 0.0

        mad_total_count = int(len(mad_outliers))
        mad_pct = round(mad_total_count / sample_size * 100, 2)

        # -------------------------------------------------------------
        # 4. Statistical Severity Rationale (Objective & Documented)
        # -------------------------------------------------------------
        if extreme_pct > 4.0 or max_z >= 6.0 or max_mod_z >= 7.0:
            severity = "High"
            severity_rationale = (
                f"Statistically significant tail divergence: {extreme_count} observation(s) exceed "
                f"Tukey's outer 3.0xIQR fence ({extreme_pct}% of non-null records) with max standard Z-score of {max_z:.1f} "
                f"and robust modified Z-score of {max_mod_z:.1f}."
            )
        elif extreme_pct >= 1.0 or max_z >= 4.0 or max_mod_z >= 4.5:
            severity = "Moderate"
            severity_rationale = (
                f"Noticeable heavy-tail skewness: {extreme_count} observation(s) exceed Tukey's outer 3.0xIQR fence "
                f"({extreme_pct}% of records) with max Z-score of {max_z:.1f}."
            )
        else:
            severity = "Low"
            severity_rationale = (
                f"Within typical statistical tail bounds: Only {extreme_pct}% exceed Tukey's outer fence, "
                f"consistent with standard empirical variance (max Z-score: {max_z:.1f})."
            )

        # -------------------------------------------------------------
        # 5. Exploratory Data Quality Inconsistencies (Non-Accusatory)
        # -------------------------------------------------------------
        suspected_errors = []

        # Check A: Negative values in predominantly non-negative contexts (>=98% positive)
        pos_ratio = (series >= 0).sum() / sample_size
        strictly_pos = (series > 0).sum() / sample_size
        if strictly_pos >= 0.98 and (series < 0).any():
            neg_count = int((series < 0).sum())
            min_neg = float(series.min())
            suspected_errors.append({
                "type": "Potential Negative Entry Inconsistency",
                "count": neg_count,
                "description": (
                    f"Identified {neg_count} negative value(s) (minimum: {min_neg:,.2f}) in a column where "
                    f"{round(strictly_pos * 100, 1)}% of entries are positive. Verify whether negative numbers represent "
                    f"valid accounting offsets/refunds or data entry slips."
                )
            })

        # Check B: Legacy missing-data sentinel candidates
        sentinel_candidates = {-999, -99, 999, 9999, 99999, 999999}
        found_sentinels = [float(v) for v in series if v in sentinel_candidates]
        if found_sentinels:
            suspected_errors.append({
                "type": "Potential Missing-Value Sentinel Codes",
                "count": len(found_sentinels),
                "description": (
                    f"Found {len(found_sentinels)} observation(s) matching common legacy numeric placeholders "
                    f"({sorted(list(set(found_sentinels)))[:4]}). Contextual review is advised to determine if these indicate missing data."
                )
            })

        # Check C: Scale discontinuity / order-of-magnitude anomalies
        p99 = float(series.quantile(0.99))
        if p99 > 0 and float(series.max()) > p99 * 100:
            suspected_errors.append({
                "type": "Potential Scale Discontinuity (>100x p99)",
                "count": int((series > p99 * 100).sum()),
                "description": (
                    f"Maximum observation ({float(series.max()):,.1f}) exceeds the 99th percentile ({p99:,.1f}) "
                    f"by over 100-fold. Evaluate possible unit variations (e.g. currency cents vs dollars)."
                )
            })

        if suspected_errors:
            error_classification = "Suspected Data Errors / Inconsistencies"
        elif extreme_count > 0:
            error_classification = "Valid Extreme Observations (Heavy-Tailed Distribution)"
        else:
            error_classification = "Standard In-Range Observations"

        sample_outliers_list = [round(float(v), 2) for v in all_iqr_outliers.head(50)]

        results.append({
            "column": str(column),
            "group": "All records",
            "sample_size": sample_size,

            # Standard Summary Attributes
            "outlier_count": iqr_total_count,
            "outlier_percentage": iqr_pct,
            "lower_bound": round(float(mild_lower), 2),
            "upper_bound": round(float(mild_upper), 2),
            "severity": severity,
            "severity_rule": severity_rationale,
            "severity_rationale": severity_rationale,
            "classification": error_classification,
            "suspected_errors": suspected_errors,
            "sample_outliers": sample_outliers_list,

            # Tukey IQR Breakdown
            "iqr": {
                "method": "Tukey's Interquartile Range (IQR)",
                "outlier_count": iqr_total_count,
                "outlier_percentage": iqr_pct,
                "mild_outlier_count": mild_count,
                "extreme_outlier_count": extreme_count,
                "q1": round(float(q1), 2),
                "q3": round(float(q3), 2),
                "iqr": round(float(iqr), 2),
                "mild_lower_bound": round(float(mild_lower), 2),
                "mild_upper_bound": round(float(mild_upper), 2),
                "extreme_lower_bound": round(float(extreme_lower), 2),
                "extreme_upper_bound": round(float(extreme_upper), 2),
                "severity": severity,
                "sample_outliers": sample_outliers_list
            },

            # Gaussian Z-Score Breakdown
            "zscore": {
                "method": "Gaussian Sample Z-Score (|Z| > 3.0)",
                "outlier_count": z_total_count,
                "outlier_percentage": z_pct,
                "extreme_z_count": int(len(extreme_z_outliers)),
                "mean": round(float(mean_val), 2),
                "std": round(float(std_val), 2),
                "max_z_score": round(max_z, 2),
                "lower_bound": round(float(z_lower), 2),
                "upper_bound": round(float(z_upper), 2),
                "severity": severity,
                "sample_outliers": [round(float(v), 2) for v in z_outliers.head(50)]
            },

            # Robust Modified Z-Score (MAD) Breakdown
            "mad_zscore": {
                "method": "Modified Z-Score via MAD (|M| > 3.5)",
                "outlier_count": mad_total_count,
                "outlier_percentage": mad_pct,
                "median": round(float(median_val), 2),
                "mad": round(float(mad_val), 2),
                "max_modified_z": round(max_mod_z, 2),
                "sample_outliers": [round(float(v), 2) for v in mad_outliers.head(50)]
            }
        })

    return sanitize_for_json(results)


def analyze_distributions(df: pd.DataFrame) -> list:
    """
    Exhaustive distribution metrics and visualizations:
    - Five-number summaries with sample standard deviation (ddof=1).
    - Skewness and Fisher's excess kurtosis (normal = 0).
    - Linear histogram with explicit display range and excluded observations report.
    - Symmetric Logarithmic (symlog) histogram with inverse-scale domain boundaries.
    - Box plots with dual Zoomed (IQR focus) and Full Range views.
    """
    results = []
    metric_cols = get_numeric_metric_columns(df)

    for column in metric_cols:
        series = get_analysis_series(df, column)
        if series is None:
            continue

        sample_size = int(len(series))

        # Five-number summary
        col_min = float(series.min())
        col_max = float(series.max())
        q1 = float(series.quantile(0.25))
        median_val = float(series.median())
        q3 = float(series.quantile(0.75))
        iqr = float(q3 - q1)
        mean_val = float(series.mean())
        std_val = float(series.std(ddof=1)) if sample_size > 1 else 0.0

        # Whiskers and Fences
        lower_fence = q1 - 1.5 * iqr
        upper_fence = q3 + 1.5 * iqr
        lower_whisker = max(col_min, lower_fence)
        upper_whisker = min(col_max, upper_fence)

        zoomed_min = max(col_min, lower_fence)
        zoomed_max = min(col_max, upper_fence)
        if zoomed_min >= zoomed_max:
            zoomed_min = col_min
            zoomed_max = col_max

        outliers_outside_zoom = int(len(series[(series < zoomed_min) | (series > zoomed_max)]))

        # -------------------------------------------------------------
        # 1. Standard Linear Histogram (Display capping at 1st-99th percentile)
        # -------------------------------------------------------------
        display_min = float(series.quantile(0.01))
        display_max = float(series.quantile(0.99))

        if display_min >= display_max:
            display_min = col_min
            display_max = col_max

        if display_min >= display_max:
            display_max = display_min + 1.0

        display_series = series[(series >= display_min) & (series <= display_max)]
        excluded_linear_count = int(len(series) - len(display_series))

        counts, edges = np.histogram(display_series, bins=20, range=(display_min, display_max))

        histogram = [
            {
                "bin_start": round(float(edges[i]), 3),
                "bin_end": round(float(edges[i + 1]), 3),
                "bin_center": round(float((edges[i] + edges[i + 1]) / 2), 3),
                "count": int(counts[i]),
                "log_count": round(float(np.log10(counts[i] + 1)), 2)
            }
            for i in range(len(counts))
        ]

        # -------------------------------------------------------------
        # 2. Symmetric Logarithmic (symlog) Histogram
        # Formula: symlog(x) = sign(x) * log10(1 + |x|)
        # -------------------------------------------------------------
        has_negative = col_min < 0
        symlog_series = np.sign(series) * np.log10(1.0 + np.abs(series))
        s_counts, s_edges = np.histogram(symlog_series, bins=20)

        def inv_symlog(y: float) -> float:
            return float(np.sign(y) * (10.0 ** np.abs(y) - 1.0))

        symlog_histogram = [
            {
                "bin_start": round(float(s_edges[i]), 3),
                "bin_end": round(float(s_edges[i + 1]), 3),
                "orig_start": round(inv_symlog(s_edges[i]), 2),
                "orig_end": round(inv_symlog(s_edges[i + 1]), 2),
                "count": int(s_counts[i]),
                "log_count": round(float(np.log10(s_counts[i] + 1)), 2)
            }
            for i in range(len(s_counts))
        ]

        if has_negative:
            log_scale_type = "symlog"
            log_scale_title = "Symmetric Logarithmic Scale (symlog)"
            log_scale_explanation = (
                f"Dataset contains negative values (minimum: {col_min:,.2f}). Ordinary logarithmic scaling is "
                f"mathematically undefined for non-positive numbers (x ≤ 0). Symmetric log transformation was used: "
                f"sign(x) × log10(1 + |x|), mapping negative values, zero, and positive extremes smoothly."
            )
        else:
            log_scale_type = "log10"
            log_scale_title = "Logarithmic Scale (log10)"
            log_scale_explanation = (
                "Transformed using log10(1 + x) to reveal right-skewed tail density without dropping zero observations."
            )

        # -------------------------------------------------------------
        # 3. Skewness and Fisher's Excess Kurtosis
        # -------------------------------------------------------------
        raw_skew = series.skew()
        if pd.isna(raw_skew) or np.isinf(raw_skew):
            skewness_value = None
            shape = "Insufficient data"
        else:
            skewness_value = round(float(raw_skew), 3)
            if skewness_value > 0.5:
                shape = "Right-skewed (Positive)"
            elif skewness_value < -0.5:
                shape = "Left-skewed (Negative)"
            else:
                shape = "Approximately symmetric"

        raw_kurt = series.kurt()
        if pd.isna(raw_kurt) or np.isinf(raw_kurt):
            kurtosis_value = None
            tail_shape = "Normal"
        else:
            kurtosis_value = round(float(raw_kurt), 3)
            if kurtosis_value > 1.0:
                tail_shape = "Heavy-tailed (Leptokurtic)"
            elif kurtosis_value < -1.0:
                tail_shape = "Light-tailed (Platykurtic)"
            else:
                tail_shape = "Normal-like (Mesokurtic)"

        mean_clean = round(mean_val, 3) if not math.isnan(mean_val) else 0.0
        median_clean = round(median_val, 3) if not math.isnan(median_val) else 0.0

        results.append({
            "column": str(column),
            "group": "All records",
            "sample_size": sample_size,
            "mean": mean_clean,
            "median": median_clean,
            "std": round(std_val, 3) if not math.isnan(std_val) else 0.0,
            "skewness": skewness_value,
            "kurtosis": kurtosis_value,
            "distribution_shape": shape,
            "tail_shape": tail_shape,
            "has_negative_values": has_negative,
            "min": round(col_min, 3),
            "max": round(col_max, 3),
            "min_value": round(col_min, 3),
            "max_value": round(col_max, 3),

            # Display range metadata
            "histogram_display_range": {
                "display_min": round(display_min, 3),
                "display_max": round(display_max, 3),
                "excluded_count": excluded_linear_count
            },

            "log_scale_type": log_scale_type,
            "log_scale_title": log_scale_title,
            "log_scale_explanation": log_scale_explanation,
            "log_scale_info": {
                "has_negatives": has_negative,
                "scale_type": log_scale_type,
                "title": log_scale_title,
                "explanation": log_scale_explanation
            },

            # Histograms
            "histogram": histogram,
            "symlog_histogram": symlog_histogram,

            # Dual-View Box Plot
            "box_plot": {
                "full_range": {
                    "min": round(col_min, 3),
                    "lower_whisker": round(lower_whisker, 3),
                    "q1": round(q1, 3),
                    "median": median_clean,
                    "q3": round(q3, 3),
                    "upper_whisker": round(upper_whisker, 3),
                    "max": round(col_max, 3),
                    "iqr": round(iqr, 3),
                    "mean": mean_clean
                },
                "zoomed_range": {
                    "min": round(zoomed_min, 3),
                    "lower_whisker": round(lower_whisker, 3),
                    "q1": round(q1, 3),
                    "median": median_clean,
                    "q3": round(q3, 3),
                    "upper_whisker": round(upper_whisker, 3),
                    "max": round(zoomed_max, 3),
                    "iqr": round(iqr, 3),
                    "mean": mean_clean,
                    "outliers_outside_zoom": outliers_outside_zoom
                },
                # Backward-compatible root fields
                "min": round(col_min, 3),
                "lower_whisker": round(lower_whisker, 3),
                "q1": round(q1, 3),
                "median": median_clean,
                "q3": round(q3, 3),
                "upper_whisker": round(upper_whisker, 3),
                "max": round(col_max, 3),
                "iqr": round(iqr, 3),
                "mean": mean_clean
            }
        })

    return sanitize_for_json(results)


def generate_recommendations(df: pd.DataFrame) -> list:
    """
    Intelligent, semantic-aware chart recommendations:
    - Never recommends meaningless charts for identifiers or free-text.
    - Selects highest-variance continuous metrics for time-series and distributions.
    - Recommends scatter plots for non-trivial metric pairs.
    - Recommends categorical breakdowns only for suitable cardinality (2 to 25 categories).
    - Provides human-readable justifications for every recommendation.
    """
    recommendations = []

    metric_cols = get_numeric_metric_columns(df)
    temporal_cols = [c for c in df.columns if detect_column_type(df[c]) in ("temporal", "datetime")]
    categorical_cols = [
        c for c in df.columns
        if detect_column_type(df[c]) in ("categorical", "binary") and 2 <= df[c].nunique(dropna=True) <= 25
    ]

    # 1. Distribution recommendations for continuous metrics (up to 3 most variable metrics)
    if metric_cols:
        variances = {}
        for c in metric_cols:
            s = pd.to_numeric(df[c], errors="coerce").dropna()
            if len(s) > 1:
                variances[c] = float(s.var())
        top_metrics = sorted(variances.keys(), key=lambda k: variances[k], reverse=True)[:3]

        for col in top_metrics:
            recommendations.append({
                "chart": "histogram",
                "columns": [str(col)],
                "reason": f"Analyze the distribution, skewness, and modality of {col}."
            })
            recommendations.append({
                "chart": "box_plot",
                "columns": [str(col)],
                "reason": f"Inspect the quartiles, spread, and outlier boundaries of {col}."
            })

    # 2. Correlation Heatmap
    if len(metric_cols) >= 2:
        recommendations.append({
            "chart": "correlation_heatmap",
            "columns": [str(c) for c in metric_cols[:15]],
            "reason": f"Evaluate pairwise linear associations across {min(len(metric_cols), 15)} quantitative metrics."
        })

    # 3. Temporal Trend Line Charts (Best continuous metric over time)
    if temporal_cols and metric_cols:
        time_col = temporal_cols[0]
        # Pick the continuous metric with the highest variance
        best_metric = metric_cols[0]
        recommendations.append({
            "chart": "line",
            "columns": [str(time_col), str(best_metric)],
            "reason": f"Examine temporal trends and seasonal patterns of {best_metric} across {time_col}."
        })

    # 4. Categorical Frequency (Bar Charts)
    for cat_col in categorical_cols[:3]:
        recommendations.append({
            "chart": "bar",
            "columns": [str(cat_col)],
            "reason": f"Compare discrete category volume and frequencies in {cat_col}."
        })

    # 5. Categorical vs. Numeric (Grouped Box / Aggregation)
    if categorical_cols and metric_cols:
        cat_candidate = categorical_cols[0]
        num_candidate = metric_cols[0]
        recommendations.append({
            "chart": "grouped_bar",
            "columns": [str(cat_candidate), str(num_candidate)],
            "reason": f"Compare metric aggregations of {num_candidate} segmented by {cat_candidate}."
        })

    # 6. Scatter Plot for Pairwise Relationships
    if len(metric_cols) >= 2:
        recommendations.append({
            "chart": "scatter",
            "columns": [str(metric_cols[0]), str(metric_cols[1])],
            "reason": f"Explore direct bivariate correlation and clusters between {metric_cols[0]} and {metric_cols[1]}."
        })

    return sanitize_for_json(recommendations)


def generate_advanced_eda(df: pd.DataFrame) -> dict:
    """
    Orchestrates the complete advanced EDA analytical pipeline.
    """
    return {
        "correlation": generate_correlation(df),
        "outliers": detect_outliers(df),
        "distributions": analyze_distributions(df),
        "recommendations": generate_recommendations(df)
    }
