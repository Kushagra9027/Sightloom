import math
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd
from scipy import stats

from app.schemas.insights import InsightItem
from app.analytics.insights.insight_utils import (
    calculate_normalized_entropy,
    calculate_sample_confidence,
    compute_linear_trend,
    format_number,
    format_pct,
)
from app.analytics.insights.scoring import calculate_importance_score, score_to_severity


# =============================================================================
# 1. DATA QUALITY DETECTOR
# =============================================================================

def detect_quality_insights(
    profile: Dict[str, Any],
    df: pd.DataFrame
) -> List[InsightItem]:
    """
    Identifies foundational data health, completeness, redundancy, and casting anomalies.
    """
    insights: List[InsightItem] = []
    overview = profile.get("overview", {})
    total_rows = overview.get("total_rows", len(df))
    if total_rows == 0:
        return insights

    # 1. Duplicate records
    duplicate_rows = overview.get("duplicate_rows", int(df.duplicated().sum()))
    duplicate_pct = overview.get("duplicate_percentage", round(duplicate_rows / total_rows * 100, 2))
    
    if duplicate_rows > 0 and duplicate_pct > 0.0:
        effect_mag = min(1.0, duplicate_pct / 50.0)
        conf_label, conf_score = calculate_sample_confidence(total_rows, 0.0, 1.0)
        score = calculate_importance_score(
            category="Data Quality",
            effect_magnitude=effect_mag,
            confidence_score=conf_score,
            sample_size=total_rows,
            is_critical_quality=(duplicate_pct >= 30.0)
        )
        severity = score_to_severity(score)
        
        insights.append(InsightItem(
            id="quality-duplicate-records",
            category="Data Quality",
            title=f"Duplicate Records Detected ({duplicate_pct:.1f}%)",
            description=(
                f"Identified {duplicate_rows:,} exact duplicate rows ({duplicate_pct:.1f}% of dataset). "
                "Duplicate records can distort statistical distributions, inflate summary counts, and bias downstream aggregations."
            ),
            severity=severity,
            importance_score=score,
            confidence=conf_label,
            confidence_score=conf_score,
            evidence={
                "duplicate_count": duplicate_rows,
                "duplicate_percentage": duplicate_pct,
                "total_rows": total_rows
            },
            affected_columns=list(df.columns[:5]),
            sample_size=total_rows,
            limitations=["Evaluates full-row exact duplicate equivalence; partial key duplications are not measured."],
            recommended_action="Verify whether duplicate entries represent distinct identical transactions or upstream ingestion retries. Deduplicate if necessary.",
            detector="data_quality"
        ))

    # 2. Column-level quality checks
    columns = profile.get("columns", [])
    for col_info in columns:
        col_name = str(col_info.get("column"))
        missing_count = col_info.get("missing_count", 0)
        missing_pct = col_info.get("missing_percentage", 0.0)
        unique_count = col_info.get("unique_count", 0)
        semantic_type = col_info.get("semantic_type", "unknown")
        non_null_count = total_rows - missing_count

        # Severe / High missingness
        if missing_pct >= 20.0:
            is_critical = missing_pct >= 50.0
            effect_mag = missing_pct / 100.0
            conf_label, conf_score = calculate_sample_confidence(total_rows, missing_pct / 100.0, 0.95)
            score = calculate_importance_score(
                category="Data Quality",
                effect_magnitude=effect_mag,
                confidence_score=conf_score,
                sample_size=total_rows,
                is_critical_quality=is_critical
            )
            severity = "critical" if is_critical else score_to_severity(score)

            insights.append(InsightItem(
                id=f"quality-missing-{col_name}",
                category="Data Quality",
                title=f"{'Severe' if is_critical else 'Substantial'} Missing Data in '{col_name}' ({missing_pct:.1f}%)",
                description=(
                    f"Column '{col_name}' is missing {missing_count:,} out of {total_rows:,} values ({missing_pct:.1f}%). "
                    f"High omission rates reduce sample statistical power and can indicate systemic data collection gaps."
                ),
                severity=severity,
                importance_score=score,
                confidence=conf_label,
                confidence_score=conf_score,
                evidence={
                    "missing_count": missing_count,
                    "missing_percentage": missing_pct,
                    "valid_count": non_null_count,
                    "total_rows": total_rows
                },
                affected_columns=[col_name],
                sample_size=total_rows,
                limitations=["Determines presence of null/empty values without distinguishing structural absence from observational omissions."],
                recommended_action=f"Assess whether '{col_name}' is an optional form field or indicates an upstream logging defect. Impute or drop prior to modeling.",
                detector="data_quality"
            ))

        # Constant Column (Zero variance)
        if unique_count == 1 and non_null_count > 0:
            conf_label, conf_score = calculate_sample_confidence(non_null_count, 0.0, 1.0)
            score = calculate_importance_score("Data Quality", 0.70, conf_score, non_null_count)
            sample_val = col_info.get("sample_values", [""])[0] if col_info.get("sample_values") else ""

            insights.append(InsightItem(
                id=f"quality-constant-{col_name}",
                category="Data Quality",
                title=f"Zero Variance: Column '{col_name}' is Constant",
                description=(
                    f"All {non_null_count:,} non-null records in '{col_name}' contain the single constant value '{sample_val}'. "
                    "This column provides zero discriminative variance or analytical information."
                ),
                severity="medium",
                importance_score=score,
                confidence=conf_label,
                confidence_score=conf_score,
                evidence={
                    "unique_values": 1,
                    "constant_value": str(sample_val)[:50],
                    "valid_rows": non_null_count
                },
                affected_columns=[col_name],
                sample_size=non_null_count,
                limitations=["Constant observation holds across the currently loaded dataset slice."],
                recommended_action="Safely exclude this column from statistical models, correlations, and exploratory dashboards to reduce dimensionality.",
                detector="data_quality"
            ))
        elif col_info.get("is_near_constant", False) and unique_count > 1 and non_null_count >= 10:
            # Near-constant
            conf_label, conf_score = calculate_sample_confidence(non_null_count, 0.0, 0.85)
            score = calculate_importance_score("Data Quality", 0.45, conf_score, non_null_count)

            insights.append(InsightItem(
                id=f"quality-near-constant-{col_name}",
                category="Data Quality",
                title=f"Near-Constant Distribution in '{col_name}'",
                description=(
                    f"Column '{col_name}' exhibits over 95% value concentration in a single entry across {non_null_count:,} rows. "
                    "Near-zero variance limits predictive power and may cause numerical instability in certain regression algorithms."
                ),
                severity="low",
                importance_score=score,
                confidence=conf_label,
                confidence_score=conf_score,
                evidence={
                    "unique_count": unique_count,
                    "valid_rows": non_null_count
                },
                affected_columns=[col_name],
                sample_size=non_null_count,
                limitations=["High concentration may reflect genuine operational uniformity."],
                recommended_action="Evaluate whether low-frequency minority values represent rare edge cases or data entry anomalies.",
                detector="data_quality"
            ))

        # Uncast Numeric Strings
        if (semantic_type in ("text", "mixed", "categorical") or str(df[col_name].dtype) in ("object", "string")) and non_null_count >= 10:
            cleaned_num = pd.to_numeric(
                df[col_name].dropna().astype(str).str.replace(",", "", regex=False).str.replace("$", "", regex=False),
                errors="coerce"
            )
            num_ratio = cleaned_num.notna().sum() / non_null_count if non_null_count > 0 else 0.0
            if num_ratio >= 0.70 and unique_count > 2:
                conf_label, conf_score = calculate_sample_confidence(non_null_count, 0.0, 0.85)
                score = calculate_importance_score("Data Quality", 0.50, conf_score, non_null_count)

                insights.append(InsightItem(
                    id=f"quality-uncast-numeric-{col_name}",
                    category="Data Quality",
                    title=f"Numeric Data Stored as Text in '{col_name}' ({int(num_ratio * 100)}% parseable)",
                    description=(
                        f"Over {int(num_ratio * 100)}% of entries in text column '{col_name}' can be parsed as numbers. "
                        "Treating this column as string prevents quantitative aggregations, histograms, and statistical modeling."
                    ),
                    severity="low",
                    importance_score=score,
                    confidence=conf_label,
                    confidence_score=conf_score,
                    evidence={
                        "parseable_numeric_ratio": round(num_ratio, 3),
                        "total_valid_entries": non_null_count
                    },
                    affected_columns=[col_name],
                    sample_size=non_null_count,
                    limitations=["Retained as string to avoid silent precision truncation or data loss on heterogeneous records."],
                    recommended_action="Clean currency symbols or commas and cast column to Float or Integer for advanced quantitative analytics.",
                    detector="data_quality"
                ))

    return insights


# =============================================================================
# 2. DISTRIBUTION & ANOMALY DETECTOR
# =============================================================================

def detect_distribution_insights(
    advanced_eda: Dict[str, Any],
    profile: Dict[str, Any],
    df: pd.DataFrame
) -> List[InsightItem]:
    """
    Identifies severe distributional skewness, heavy tails (leptokurtosis), and extreme outliers.
    """
    insights: List[InsightItem] = []
    distributions = advanced_eda.get("distributions", [])
    outliers = advanced_eda.get("outliers", [])

    # Map outliers by column
    outliers_by_col = {o.get("column"): o for o in outliers if isinstance(o, dict)}

    for dist in distributions:
        if not isinstance(dist, dict):
            continue
        col_name = str(dist.get("column"))
        sample_size = dist.get("sample_size", 0)
        if sample_size < 10:
            continue

        skewness = dist.get("skewness")
        kurtosis = dist.get("kurtosis")
        mean_val = dist.get("mean")
        median_val = dist.get("median")

        # 1. Skewness
        if skewness is not None and not math.isnan(skewness):
            abs_skew = abs(skewness)
            if abs_skew >= 1.0:
                direction = "right (positive)" if skewness > 0 else "left (negative)"
                effect_mag = min(1.0, abs_skew / 5.0)
                conf_label, conf_score = calculate_sample_confidence(sample_size, 0.0, 0.90)
                score = calculate_importance_score("Distribution", effect_mag, conf_score, sample_size)
                severity = score_to_severity(score)

                insights.append(InsightItem(
                    id=f"dist-skew-{col_name}",
                    category="Distribution",
                    title=f"Severe Distribution Skewness in '{col_name}' (Skew: {skewness:.2f})",
                    description=(
                        f"Column '{col_name}' is heavily {direction} skewed (skewness = {skewness:.2f}). "
                        f"The sample mean ({format_number(mean_val)}) diverges significantly from the median ({format_number(median_val)}), "
                        "indicating that tail observations disproportionately pull standard summary averages."
                    ),
                    severity=severity,
                    importance_score=score,
                    confidence=conf_label,
                    confidence_score=conf_score,
                    evidence={
                        "skewness": skewness,
                        "mean": mean_val,
                        "median": median_val,
                        "mean_median_ratio": round(mean_val / median_val, 2) if median_val and median_val != 0 else None,
                        "sample_size": sample_size
                    },
                    affected_columns=[col_name],
                    sample_size=sample_size,
                    limitations=["Assumes unimodal continuous distribution; multimodal distributions require mixture decomposition."],
                    recommended_action="Use median and IQR rather than mean and standard deviation for reporting, or apply log/symlog transformations.",
                    detector="distribution"
                ))

        # 2. Kurtosis (Leptokurtic heavy-tails)
        if kurtosis is not None and not math.isnan(kurtosis):
            if kurtosis > 2.5:  # Excess kurtosis > 2.5 indicates substantial tail thickness
                effect_mag = min(1.0, kurtosis / 15.0)
                conf_label, conf_score = calculate_sample_confidence(sample_size, 0.0, 0.85)
                score = calculate_importance_score("Distribution", effect_mag, conf_score, sample_size)
                severity = score_to_severity(score)

                insights.append(InsightItem(
                    id=f"dist-kurtosis-{col_name}",
                    category="Distribution",
                    title=f"Heavy-Tailed (Leptokurtic) Distribution in '{col_name}' (Kurtosis: {kurtosis:.1f})",
                    description=(
                        f"Excess kurtosis of {kurtosis:.1f} indicates '{col_name}' produces extreme deviations far more frequently "
                        "than a standard Gaussian distribution. The data is prone to concentrated clusters accompanied by severe tail shocks."
                    ),
                    severity=severity,
                    importance_score=score,
                    confidence=conf_label,
                    confidence_score=conf_score,
                    evidence={
                        "excess_kurtosis": kurtosis,
                        "sample_size": sample_size
                    },
                    affected_columns=[col_name],
                    sample_size=sample_size,
                    limitations=["Excess kurtosis measures both tail weight and peakedness around the center."],
                    recommended_action="Employ robust statistical estimators and avoid assumptions of Gaussian normality in confidence intervals.",
                    detector="distribution"
                ))

        # 3. Outlier Volume & Extremes (skip low-cardinality columns; use ONE consistent rule for count & %)
        outlier_data = outliers_by_col.get(col_name)
        col_distinct = int(df[col_name].dropna().nunique()) if col_name in df.columns else sample_size
        if outlier_data and col_distinct >= 6:
            iqr_data = outlier_data.get("iqr") or {}
            z_data = outlier_data.get("zscore") or {}
            mad_data = outlier_data.get("mad_zscore") or {}

            valid_n = int(
                outlier_data.get("valid_count")
                or iqr_data.get("valid_count")
                or (df[col_name].dropna().count() if col_name in df.columns else sample_size)
                or sample_size
                or 0
            )
            has_outer_fence = (
                outlier_data.get("extreme_count") is not None
                or iqr_data.get("extreme_outlier_count") is not None
            )
            if has_outer_fence:
                rule_label = "Tukey's outer 3.0×IQR fence"
                extreme_count = int(
                    outlier_data.get("extreme_count")
                    if outlier_data.get("extreme_count") is not None
                    else iqr_data.get("extreme_outlier_count", 0)
                )
            else:
                rule_label = "Tukey's 1.5×IQR fence"
                extreme_count = int(
                    iqr_data.get("outlier_count")
                    if iqr_data.get("outlier_count") is not None
                    else outlier_data.get("outlier_count", 0)
                )
            extreme_pct = round((extreme_count / valid_n) * 100.0, 2) if valid_n > 0 else 0.0
            max_z = float(outlier_data.get("max_z_score") or z_data.get("max_z_score", 0.0) or 0.0)
            max_mod_z = float(outlier_data.get("max_mod_z_score") or mad_data.get("max_modified_z", 0.0) or 0.0)

            if extreme_count > 0 and (extreme_pct >= 1.0 or max_z >= 4.0 or max_mod_z >= 4.5):
                effect_mag = min(1.0, (extreme_pct / 10.0) + (max_z / 20.0))
                conf_label, conf_score = calculate_sample_confidence(valid_n or sample_size, 0.0, 0.90)
                score = calculate_importance_score("Anomaly", effect_mag, conf_score, valid_n or sample_size)
                severity = "high" if (extreme_pct >= 3.0 or max_z >= 6.0) else "medium"

                insights.append(InsightItem(
                    id=f"anomaly-outliers-{col_name}",
                    category="Anomaly",
                    title=f"Significant Outlier Concentration in '{col_name}' ({extreme_count:,} extreme)",
                    description=(
                        f"Detected {extreme_count:,} observation(s) ({extreme_pct:.2f}% of valid records) exceeding {rule_label} "
                        f"in '{col_name}', with a maximum standard Z-score of {max_z:.1f} and robust modified Z-score of {max_mod_z:.1f}."
                    ),
                    severity=severity,
                    importance_score=score,
                    confidence=conf_label,
                    confidence_score=conf_score,
                    evidence={
                        "extreme_outlier_count": extreme_count,
                        "extreme_percentage": extreme_pct,
                        "outlier_rule": rule_label,
                        "valid_count": valid_n,
                        "max_z_score": max_z,
                        "max_mod_z_score": max_mod_z,
                        "mild_outlier_count": outlier_data.get("outlier_count", 0),
                        "sample_size": valid_n or sample_size
                    },
                    affected_columns=[col_name],
                    sample_size=valid_n or sample_size,
                    limitations=["Statistical anomalies are extreme observations; they do not definitively prove erroneous data entry."],
                    recommended_action="Inspect the top outlier records in exploratory table views to confirm whether they represent genuine high-value events or collection glitches.",
                    detector="anomaly_detector"
                ))

    return insights


# =============================================================================
# 3. BIVARIATE CORRELATION DETECTOR
# =============================================================================

def detect_correlation_insights(
    df: pd.DataFrame,
    advanced_eda: Dict[str, Any],
    profile: Dict[str, Any]
) -> List[InsightItem]:
    """
    Detects strong linear (Pearson) and non-linear monotonic (Spearman) relationships.
    Explicitly filters out identifiers and weak associations (|r| < 0.35).
    """
    insights: List[InsightItem] = []
    corr_info = advanced_eda.get("correlation", {})
    cols = corr_info.get("columns", [])
    matrix = corr_info.get("matrix", [])

    if not cols or not matrix or len(cols) != len(matrix):
        return insights

    # Collect known identifiers or constant columns to exclude
    excluded_cols = set()
    for col_info in profile.get("columns", []):
        if col_info.get("is_potential_identifier") or col_info.get("semantic_type") in ("identifier", "id"):
            excluded_cols.add(str(col_info.get("column")))
        if col_info.get("is_constant"):
            excluded_cols.add(str(col_info.get("column")))

    analyzed_pairs = set()

    for i in range(len(cols)):
        for j in range(i + 1, len(cols)):
            col_a = cols[i]
            col_b = cols[j]

            if col_a in excluded_cols or col_b in excluded_cols:
                continue

            r_val = matrix[i][j]
            if r_val is None or math.isnan(r_val):
                continue

            abs_r = abs(r_val)
            # Only focus on strong correlations (|r| >= 0.70)
            if abs_r < 0.70:
                continue

            pair_key = tuple(sorted([col_a, col_b]))
            if pair_key in analyzed_pairs:
                continue
            analyzed_pairs.add(pair_key)

            # Compute Spearman rank correlation and p-value on clean aligned data
            clean_sub = df[[col_a, col_b]].apply(pd.to_numeric, errors="coerce").dropna()
            clean_sub = clean_sub[~np.isinf(clean_sub).any(axis=1)]
            n = len(clean_sub)

            if n < 10:
                continue

            try:
                spearman_rho, s_pval = stats.spearmanr(clean_sub[col_a], clean_sub[col_b])
                pearson_r, p_pval = stats.pearsonr(clean_sub[col_a], clean_sub[col_b])
            except Exception:
                continue

            if math.isnan(pearson_r) or math.isnan(spearman_rho):
                continue

            direction = "Positive" if pearson_r > 0 else "Inverse"
            strength = "Very Strong" if abs(pearson_r) >= 0.85 else "Strong"

            effect_mag = abs(pearson_r)
            conf_label, conf_score = calculate_sample_confidence(n, 0.0, 0.95 if p_pval < 0.001 else 0.80)
            score = calculate_importance_score("Correlation", effect_mag, conf_score, n)
            severity = score_to_severity(score)

            insights.append(InsightItem(
                id=f"corr-{col_a}-{col_b}",
                category="Correlation",
                title=f"{strength} {direction} Association: '{col_a}' and '{col_b}' (r = {pearson_r:.2f})",
                description=(
                    f"A strong linear correlation exists between '{col_a}' and '{col_b}' (Pearson r = {pearson_r:.2f}, "
                    f"Spearman ρ = {spearman_rho:.2f}, p < {max(0.0001, round(p_pval, 4))}). As '{col_a}' increases, "
                    f"'{col_b}' systematically exhibits a {'higher' if pearson_r > 0 else 'lower'} value across {n:,} records."
                ),
                severity=severity,
                importance_score=score,
                confidence=conf_label,
                confidence_score=conf_score,
                evidence={
                    "pearson_r": round(pearson_r, 3),
                    "spearman_rho": round(spearman_rho, 3),
                    "p_value": float(p_pval),
                    "r_squared": round(pearson_r ** 2, 3),
                    "sample_size": n
                },
                affected_columns=[col_a, col_b],
                sample_size=n,
                limitations=[
                    "Correlation measures statistical co-movement and does NOT imply causal dependency.",
                    "Unmeasured confounding variables or simultaneous co-trending may explain the observed relationship."
                ],
                recommended_action=f"Consider whether '{col_a}' and '{col_b}' are collinear predictors before including both in multivariable regression models.",
                detector="correlation"
            ))

    return insights


# =============================================================================
# 4. CATEGORICAL PATTERN DETECTOR
# =============================================================================

def detect_categorical_insights(
    df: pd.DataFrame,
    profile: Dict[str, Any]
) -> List[InsightItem]:
    """
    Identifies high category concentration (dominance), extreme entropy imbalance, and rare subcategories.
    """
    insights: List[InsightItem] = []
    columns = profile.get("columns", [])

    for col_info in columns:
        col_name = str(col_info.get("column"))
        sem_type = col_info.get("semantic_type")
        cardinality_ratio = col_info.get("cardinality_ratio", 0.0)
        unique_count = col_info.get("unique_count", 0)
        is_identifier = col_info.get("is_potential_identifier", False)

        if is_identifier or sem_type == "identifier":
            continue

        # Target discrete categorical or low-cardinality text
        if sem_type not in ("categorical", "text", "binary") and unique_count > 50:
            continue

        if unique_count <= 1:
            # Constant columns handled by data quality detector
            continue

        series = df[col_name].dropna().astype(str)
        n = len(series)
        if n < 20:
            continue

        counts = series.value_counts()
        top_category = str(counts.index[0])
        top_count = int(counts.iloc[0])
        top_pct = round(top_count / n * 100, 1)

        # 1. Dominant Category (> 75% concentration)
        if top_pct >= 75.0 and unique_count > 1:
            effect_mag = top_pct / 100.0
            conf_label, conf_score = calculate_sample_confidence(n, 0.0, 0.90)
            score = calculate_importance_score("Categorical", effect_mag, conf_score, n)
            severity = "medium" if top_pct >= 90.0 else "low"

            insights.append(InsightItem(
                id=f"cat-dominant-{col_name}",
                category="Categorical",
                title=f"Category Concentration in '{col_name}' ({top_category}: {top_pct:.1f}%)",
                description=(
                    f"The value '{top_category}' accounts for {top_pct:.1f}% ({top_count:,} of {n:,}) of all valid entries in '{col_name}'. "
                    f"The remaining {unique_count - 1} categories share only {100 - top_pct:.1f}% of the distribution."
                ),
                severity=severity,
                importance_score=score,
                confidence=conf_label,
                confidence_score=conf_score,
                evidence={
                    "dominant_value": top_category[:50],
                    "dominant_count": top_count,
                    "dominant_percentage": top_pct,
                    "total_categories": unique_count,
                    "sample_size": n
                },
                affected_columns=[col_name],
                sample_size=n,
                limitations=["Reflects empirical category volume within the dataset."],
                recommended_action=f"Be aware of class imbalance if using '{col_name}' as a stratification key or machine learning target.",
                detector="categorical"
            ))

        # 2. Entropy Imbalance (Normalized Shannon Entropy < 0.40)
        if unique_count >= 3:
            norm_entropy = calculate_normalized_entropy(series)
            if norm_entropy < 0.40:
                effect_mag = 1.0 - norm_entropy
                conf_label, conf_score = calculate_sample_confidence(n, 0.0, 0.85)
                score = calculate_importance_score("Categorical", effect_mag, conf_score, n)

                insights.append(InsightItem(
                    id=f"cat-imbalance-{col_name}",
                    category="Categorical",
                    title=f"Severe Category Imbalance in '{col_name}' (Normalized Entropy: {norm_entropy:.2f})",
                    description=(
                        f"Column '{col_name}' displays high information entropy concentration (normalized Shannon entropy = {norm_entropy:.2f} out of 1.0). "
                        "A small subset of categories captures nearly all dataset volume while others are sparsely represented."
                    ),
                    severity=score_to_severity(score),
                    importance_score=score,
                    confidence=conf_label,
                    confidence_score=conf_score,
                    evidence={
                        "normalized_entropy": round(norm_entropy, 3),
                        "total_categories": unique_count,
                        "sample_size": n
                    },
                    affected_columns=[col_name],
                    sample_size=n,
                    limitations=["Normalized Shannon entropy assumes closed discrete category boundaries."],
                    recommended_action="Consider collapsing sparsely represented long-tail subcategories into an 'Other' bucket.",
                    detector="categorical"
                ))

    return insights


# =============================================================================
# 5. TEMPORAL TREND DETECTOR
# =============================================================================

def detect_temporal_insights(
    df: pd.DataFrame,
    profile: Dict[str, Any]
) -> List[InsightItem]:
    """
    Identifies chronological trends and trajectory shifts across time dimensions.
    """
    insights: List[InsightItem] = []
    columns = profile.get("columns", [])

    # Find candidate datetime / temporal columns
    temporal_cols = []
    metric_cols = []

    for col_info in columns:
        col_name = str(col_info.get("column"))
        sem_type = col_info.get("semantic_type")
        if sem_type in ("datetime", "temporal"):
            temporal_cols.append(col_name)
        elif sem_type == "numeric" and not col_info.get("is_constant"):
            metric_cols.append(col_name)

    if not temporal_cols or not metric_cols:
        return insights

    # Test top temporal columns against top quantitative metrics
    for time_col in temporal_cols[:2]:
        for num_col in metric_cols[:5]:
            trend = compute_linear_trend(df[time_col], df[num_col])
            if not trend:
                continue

            r_squared = trend.get("r_squared", 0.0)
            p_value = trend.get("p_value", 1.0)
            sample_size = trend.get("sample_size", 0)
            slope = trend.get("slope", 0.0)
            daily_pct = trend.get("daily_pct_change", 0.0)

            # Significant trend: R^2 >= 0.40 and p < 0.05
            if r_squared >= 0.40 and p_value < 0.05:
                direction = "Upward" if slope > 0 else "Downward"
                effect_mag = min(1.0, r_squared)
                conf_label, conf_score = calculate_sample_confidence(sample_size, 0.0, 0.90 if p_value < 0.01 else 0.75)
                score = calculate_importance_score("Temporal", effect_mag, conf_score, sample_size)
                severity = score_to_severity(score)

                insights.append(InsightItem(
                    id=f"temporal-trend-{time_col}-{num_col}",
                    category="Temporal",
                    title=f"Chronological {direction} Trend: '{num_col}' over '{time_col}' (R² = {r_squared:.2f})",
                    description=(
                        f"Observed a statistically significant linear {direction.lower()} trajectory in '{num_col}' across '{time_col}' "
                        f"(R² = {r_squared:.2f}, p = {p_value:.4f}, avg daily shift = {daily_pct:+.2f}%) across {sample_size:,} chronological points "
                        f"spanning {trend.get('start_date', '')[:10]} to {trend.get('end_date', '')[:10]}."
                    ),
                    severity=severity,
                    importance_score=score,
                    confidence=conf_label,
                    confidence_score=conf_score,
                    evidence={
                        "slope": round(slope, 4),
                        "r_squared": round(r_squared, 3),
                        "p_value": float(p_value),
                        "daily_pct_change": round(daily_pct, 2),
                        "sample_size": sample_size,
                        "time_span_start": trend.get("start_date"),
                        "time_span_end": trend.get("end_date")
                    },
                    affected_columns=[time_col, num_col],
                    sample_size=sample_size,
                    limitations=[
                        "Linear regression assumes continuous steady progression without seasonal cycles.",
                        "Historical trend is purely observational and does not guarantee future trajectory continuation."
                    ],
                    recommended_action=f"Decompose '{num_col}' into seasonal and cyclical components to detect recurring period-over-period patterns.",
                    detector="temporal"
                ))

    return insights


# =============================================================================
# 6. RELATIONSHIP & SEGMENT COMPARISON DETECTOR
# =============================================================================

def detect_relationship_insights(
    df: pd.DataFrame,
    profile: Dict[str, Any]
) -> List[InsightItem]:
    """
    Identifies significant differences in numeric metric means across categorical segments.
    Uses one-way ANOVA / Kruskal-Wallis with effect size (eta-squared).
    """
    insights: List[InsightItem] = []
    columns = profile.get("columns", [])

    categorical_cols = []
    metric_cols = []

    for col_info in columns:
        col_name = str(col_info.get("column"))
        sem_type = col_info.get("semantic_type")
        unique_count = col_info.get("unique_count", 0)
        is_id = col_info.get("is_potential_identifier", False)

        if not is_id and sem_type in ("categorical", "binary") and 2 <= unique_count <= 8:
            categorical_cols.append(col_name)
        elif sem_type == "numeric" and not col_info.get("is_constant"):
            metric_cols.append(col_name)

    if not categorical_cols or not metric_cols:
        return insights

    for cat_col in categorical_cols[:3]:
        for num_col in metric_cols[:4]:
            clean_df = df[[cat_col, num_col]].dropna()
            clean_df[num_col] = pd.to_numeric(clean_df[num_col], errors="coerce")
            clean_df = clean_df.dropna()
            clean_df = clean_df[~np.isinf(clean_df[num_col])]

            total_n = len(clean_df)
            if total_n < 30:
                continue

            # Group values
            groups = [group[num_col].values for _, group in clean_df.groupby(cat_col) if len(group) >= 5]
            if len(groups) < 2:
                continue

            try:
                f_stat, p_val = stats.f_oneway(*groups)
            except Exception:
                continue

            if math.isnan(f_stat) or math.isnan(p_val) or p_val >= 0.01:
                continue

            # Calculate effect size: eta-squared = SS_between / SS_total
            grand_mean = clean_df[num_col].mean()
            ss_total = np.sum((clean_df[num_col].values - grand_mean) ** 2)
            if ss_total <= 0:
                continue

            ss_between = sum(len(g) * (np.mean(g) - grand_mean) ** 2 for g in groups)
            eta_squared = ss_between / ss_total

            # Only report if effect size is moderate or large (eta^2 >= 0.08)
            if eta_squared < 0.08:
                continue

            group_means = clean_df.groupby(cat_col)[num_col].agg(["count", "mean"]).sort_values("mean", ascending=False)
            highest_group = str(group_means.index[0])
            highest_mean = float(group_means.iloc[0]["mean"])
            lowest_group = str(group_means.index[-1])
            lowest_mean = float(group_means.iloc[-1]["mean"])

            effect_mag = min(1.0, eta_squared * 2.5)
            conf_label, conf_score = calculate_sample_confidence(total_n, 0.0, 0.95 if p_val < 0.001 else 0.85)
            score = calculate_importance_score("Relationship", effect_mag, conf_score, total_n)
            severity = score_to_severity(score)

            insights.append(InsightItem(
                id=f"rel-segment-{cat_col}-{num_col}",
                category="Relationship",
                title=f"Significant Metric Disparity: '{num_col}' across '{cat_col}' (η² = {eta_squared:.2f})",
                description=(
                    f"Statistically significant variance in '{num_col}' across segments of '{cat_col}' "
                    f"(one-way ANOVA F = {f_stat:.1f}, p < {max(0.0001, round(p_val, 4))}, effect size η² = {eta_squared:.2f}). "
                    f"Highest segment '{highest_group}' averages {format_number(highest_mean)}, compared to '{lowest_group}' averaging {format_number(lowest_mean)}."
                ),
                severity=severity,
                importance_score=score,
                confidence=conf_label,
                confidence_score=conf_score,
                evidence={
                    "f_statistic": round(float(f_stat), 2),
                    "p_value": float(p_val),
                    "eta_squared": round(float(eta_squared), 3),
                    "highest_segment": {"name": highest_group, "mean": round(highest_mean, 2)},
                    "lowest_segment": {"name": lowest_group, "mean": round(lowest_mean, 2)},
                    "total_records": total_n
                },
                affected_columns=[cat_col, num_col],
                sample_size=total_n,
                limitations=["ANOVA evaluates variance across categories; does not identify specific pairwise driver interactions."],
                recommended_action=f"Investigate operational or business factors differentiating '{highest_group}' from '{lowest_group}'.",
                detector="relationship"
            ))

    return insights
