/**
 * Universal Analytical Intelligence Helpers
 *
 * Dataset-agnostic utilities for interactive chart drill-downs,
 * comparative calculations, methodology explanations, and contextual "Ask Sightloom" inquiries.
 */

/**
 * Computes comparative metrics between two analytical data points safely.
 * Handles zero denominators, non-numeric values, and produces delta + percentage change.
 */
export function computeComparison(itemA, itemB, valKey = "value") {
    if (!itemA || !itemB) return null;

    const rawA = itemA[valKey] ?? itemA.value ?? itemA.count ?? itemA.percentage ?? itemA.correlation_coefficient;
    const rawB = itemB[valKey] ?? itemB.value ?? itemB.count ?? itemB.percentage ?? itemB.correlation_coefficient;

    const valA = typeof rawA === "number" ? rawA : parseFloat(rawA);
    const valB = typeof rawB === "number" ? rawB : parseFloat(rawB);

    if (isNaN(valA) || isNaN(valB)) return null;

    const diff = valB - valA;
    let pctChange = null;
    let pctFormatted = "N/A (base is 0)";

    if (valA !== 0) {
        pctChange = ((valB - valA) / Math.abs(valA)) * 100;
        pctFormatted = `${pctChange >= 0 ? "+" : ""}${pctChange.toFixed(2)}%`;
    }

    return {
        valA,
        valB,
        diff,
        diffFormatted: typeof diff === "number" ? diff.toLocaleString(undefined, { maximumFractionDigits: 3 }) : String(diff),
        pctChange,
        pctFormatted,
        isHigher: diff > 0,
        isLower: diff < 0,
        isEqual: diff === 0
    };
}

/**
 * Returns factual mathematical methodology metadata for the given operation.
 * Clearly separates observational correlation from causation.
 */
export function getMethodologyInfo(operation, metricName = "", columnsUsed = []) {
    const op = (operation || "").toLowerCase();
    const colStr = columnsUsed.length > 0 ? columnsUsed.join(", ") : "specified columns";

    switch (op) {
        case "outlier_summary":
            return {
                name: "Tukey 1.5 × IQR Boxplot Rule",
                description: "Observations beyond [Q1 - 1.5·IQR, Q3 + 1.5·IQR] are classified as statistical outliers. The interquartile range measures middle 50% spread.",
                isCausal: false
            };
        case "correlation":
            return {
                name: "Pearson Product-Moment Correlation",
                description: "Measures linear bivariate co-movement on a [-1.0, +1.0] scale. Observational association only; correlation strictly does not imply causation.",
                isCausal: false
            };
        case "mean":
            return {
                name: "Arithmetic Sample Mean",
                description: `Sum of valid numerical observations in ${colStr} divided by sample size. Sensitive to extreme skewness and heavy tails.`,
                isCausal: false
            };
        case "median":
            return {
                name: "Sample Median (50th Percentile)",
                description: `Value separating the higher half from the lower half of ordered observations in ${colStr}. Robust against outliers.`,
                isCausal: false
            };
        case "group_by_aggregation":
        case "compare_groups":
        case "compare_categories":
        case "highest_lowest_groups":
            return {
                name: "Deterministic Group-by Aggregation",
                description: `Observations partitioned across categorical levels, aggregating ${colStr} via verified deterministic Pandas routines.`,
                isCausal: false
            };
        case "time_aggregation":
        case "trend_summary":
        case "period_over_period":
            return {
                name: "Temporal Progression Aggregation",
                description: `Chronologically bucketed observations summarizing ${colStr} across successive time intervals. Historical movement only; not a forecast.`,
                isCausal: false
            };
        case "top_n_observations":
            return {
                name: "Observation Ranking (Highest Observations)",
                description: `Deterministic ranking and retrieval of individual records sorted in descending order by ${colStr}.`,
                isCausal: false
            };
        case "bottom_n_observations":
            return {
                name: "Observation Ranking (Lowest Observations)",
                description: `Deterministic ranking and retrieval of individual records sorted in ascending order by ${colStr}.`,
                isCausal: false
            };
        case "threshold_count":
        case "filter_observations":
            return {
                name: "Numerical Threshold Filter & Count",
                description: `Deterministic filtering and frequency count of dataset records satisfying exact comparison criteria on ${colStr}.`,
                isCausal: false
            };
        case "category_proportions":
        case "top_n_categories":
        case "value_counts":
            return {
                name: "Discrete Frequency & Percentage Distribution",
                description: `Frequency counts and relative proportions of distinct discrete levels in ${colStr}.`,
                isCausal: false
            };
        case "missing_count":
        case "missing_percentage":
            return {
                name: "Data Completeness & Null Audit",
                description: "Exhaustive scan identifying missing, NaN, or null values across dataset records.",
                isCausal: false
            };
        case "duplicate_count":
            return {
                name: "Exact Duplicate Row Detection",
                description: "Identification of identical row entries across all column values in the dataset.",
                isCausal: false
            };
        default:
            return {
                name: "Deterministic Python Analytics",
                description: `Calculated deterministically using exact Pandas/NumPy algorithms across verified dataset records.`,
                isCausal: false
            };
    }
}

/**
 * Generates grounded, contextual follow-up questions from actual interactions
 * (chart data points, KPI cards, table rows, comparison pairs, or statistical findings).
 * Dataset-agnostic and does not hardcode business column names.
 */
export function generateContextualInquiry(type, context = {}) {
    const {
        targetColumn,
        category,
        period,
        value,
        comparedColumn,
        elementB,
        metricName,
        findingText
    } = context;

    const cleanTarget = targetColumn || (metricName ? metricName.replace(/_/g, " ") : "this metric");

    switch (type) {
        case "bar_element":
        case "pie_element":
            if (category && targetColumn) {
                return `What factors explain why ${category} has ${value !== undefined && value !== null ? (typeof value === "number" ? value.toLocaleString() : value) : "this value"} in ${targetColumn}?`;
            }
            if (category) {
                return `Analyze records and distribution for category '${category}'`;
            }
            return `Investigate key drivers for ${cleanTarget}`;

        case "line_element":
            if (period && targetColumn) {
                return `What caused the change in ${targetColumn} during ${period}?`;
            }
            if (period) {
                return `Analyze the records and activity for period '${period}'`;
            }
            return `Explain the trend pattern in ${cleanTarget}`;

        case "correlation_element":
            if (targetColumn && comparedColumn) {
                return `What explains the correlation between ${targetColumn} and ${comparedColumn}?`;
            }
            if (comparedColumn) {
                return `What explains the correlation with ${comparedColumn}?`;
            }
            return `Analyze the relationship between key metrics`;

        case "kpi_mean":
            return `What is the distribution and spread of ${cleanTarget}?`;

        case "kpi_max":
            return `What are the highest observations and peak drivers in ${cleanTarget}?`;

        case "kpi_min":
            return `What are the lowest observations in ${cleanTarget}?`;

        case "kpi_outlier_count":
        case "kpi_outlier_pct":
            return `Explore the outliers and anomalous values in ${cleanTarget}`;

        case "kpi_lower_bound":
            return `What records fall below the lower IQR boundary in ${cleanTarget}?`;

        case "kpi_upper_bound":
            return `What records exceed the upper IQR boundary in ${cleanTarget}?`;

        case "kpi_missing":
            return `Which columns or rows have missing records in this dataset?`;

        case "kpi_duplicate":
            return `Which duplicate rows exist in this dataset?`;

        case "table_row":
            if (category && targetColumn) {
                return `Analyze records where ${targetColumn} is '${category}'`;
            }
            if (category) {
                return `Investigate records corresponding to '${category}'`;
            }
            return `Explain the factors contributing to row values in ${cleanTarget}`;

        case "comparison":
            if (category && elementB && targetColumn) {
                return `Compare ${targetColumn} between ${category} and ${elementB}`;
            }
            if (category && elementB) {
                return `Compare records between ${category} and ${elementB}`;
            }
            return `Compare key segments in ${cleanTarget}`;

        case "finding":
            if (findingText) {
                const preview = findingText.replace(/\*\*/g, "").slice(0, 80);
                return `Can you explain in more detail: "${preview}..."?`;
            }
            return `Provide deeper analytical context on this finding`;

        default:
            return `Provide more insights about ${cleanTarget}`;
    }
}

