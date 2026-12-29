/**
 * Unified formatting, auto-title generation, and client-side default selection
 * for Sightloom Explorations.
 */

export function formatNumber(value, { style = "compact", unit = "", locale = undefined } = {}) {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
    const num = Number(value);

    if (style === "percent") {
        return `${num.toFixed(1)}%`;
    }

    if (style === "duration") {
        if (Math.abs(num) >= 3600) return `${(num / 3600).toFixed(1)}h`;
        if (Math.abs(num) >= 60) return `${(num / 60).toFixed(1)}m`;
        return `${num.toFixed(1)}s`;
    }

    const abs = Math.abs(num);
    let core;
    if (style === "integer") {
        core = Math.round(num).toLocaleString(locale);
    } else if (abs >= 1_000_000_000) {
        core = `${(num / 1_000_000_000).toFixed(1)}B`;
    } else if (abs >= 1_000_000) {
        core = `${(num / 1_000_000).toFixed(1)}M`;
    } else if (abs >= 10_000) {
        core = `${(num / 1_000).toFixed(1)}k`;
    } else if (Number.isInteger(num)) {
        core = num.toLocaleString(locale);
    } else {
        core = num.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
    }

    if (style === "currency") {
        const sym = unit || "$";
        return `${sym}${core}`;
    }
    if (unit) {
        return `${core} ${unit}`;
    }
    return core;
}

function toSentenceCase(str) {
    if (!str) return "";
    const s = String(str).replace(/_/g, " ").trim();
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Generates clean sentence-case chart titles from query configuration using display names.
 * Examples:
 *  - "Rows by workclass"
 *  - "Mean age by education"
 *  - "Revenue over time"
 */
export function buildChartTitle({
    aggregation = "count",
    measure = "__row_count__",
    groupBy = null,
    timeColumn = null,
    filters = {},
    displayNames = {}
} = {}) {
    const getDisplay = (col) => {
        if (!col || col === "__row_count__") return "Rows";
        return displayNames[col] || col.replace(/_/g, " ");
    };

    const aggLabelMap = {
        count: "Rows",
        distinct: "Distinct",
        sum: "Total",
        mean: "Mean",
        median: "Median",
        min: "Min",
        max: "Max",
        p25: "P25",
        p75: "P75",
        stddev: "Std dev",
        weighted_mean: "Weighted mean"
    };

    const aggClean = String(aggregation || "count").toLowerCase();
    const isCount = !measure || measure === "__row_count__" || aggClean === "count";
    const metricLabel = isCount ? "Rows" : `${aggLabelMap[aggClean] || toSentenceCase(aggClean)} ${getDisplay(measure)}`;

    let base;
    if (timeColumn && !groupBy) {
        base = `${metricLabel} over time`;
    } else if (groupBy) {
        base = `${metricLabel} by ${getDisplay(groupBy)}`;
    } else {
        base = metricLabel;
    }

    const activeFilterKeys = Object.keys(filters || {}).filter((k) => {
        const v = filters[k];
        return Array.isArray(v) ? v.length > 0 : v != null && v !== "";
    });
    if (activeFilterKeys.length > 0) {
        base += ` (filtered by ${activeFilterKeys.map(getDisplay).join(", ")})`;
    }

    return base.charAt(0).toUpperCase() + base.slice(1);
}

/**
 * Client-side fallback for chooseDefaults(profile) matching backend rules:
 * Never picks identifier or weight-candidate columns as default measure.
 */
export function chooseDefaults(profile) {
    if (profile?.defaults) return profile.defaults;
    const columns = profile?.columns || [];
    const measures = columns.filter(
        (c) => (c.role ? c.role === "measure" : c.semantic_type === "numeric") && !c.is_constant
    );
    const dims = columns.filter(
        (c) =>
            (c.role ? (c.role === "dimension" || c.role === "target-candidate") : (c.semantic_type === "categorical" || c.semantic_type === "binary")) &&
            (c.unique_count || 0) >= 2 &&
            (c.unique_count || 0) <= 50
    );
    const dates = columns.filter(
        (c) => c.role === "date" || c.semantic_type === "datetime" || c.semantic_type === "temporal"
    );

    const bestMeasure = measures[0]?.column || "__row_count__";
    const bestDim = dims[0]?.column || null;
    const bestDate = dates[0]?.column || null;
    const agg = bestMeasure === "__row_count__" ? "count" : "mean";

    return {
        measure: bestMeasure,
        dimension: bestDim,
        timeColumn: bestDate,
        aggregation: agg,
        alternatives: measures.slice(1, 5).map((m) => m.column),
        reasons: {}
    };
}
