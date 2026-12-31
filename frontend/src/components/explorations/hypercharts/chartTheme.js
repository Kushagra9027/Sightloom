/**
 * Sightloom V4 Chart Theme & Token Configuration
 * Single source of truth referencing CSS variables in index.css.
 * Zero hard-coded neon colors, gradients, or glows.
 */

export { default as HyperChartDefs } from "./HyperChartDefs.jsx";
export {
    formatCategoryLabel,
    getFullCategoryLabel,
    calculateAxisMargins,
    getResponsiveCategoryLimit,
    copyCategoryToClipboard
} from "./labelIntelligence";

export const CHART_PALETTE = {
    primary: "var(--chart-1)",
    secondary: "var(--chart-2)",
    accent: "var(--accent)",
    mint: "var(--chart-2)",
    cyan: "var(--chart-1)",
    violet: "var(--chart-4)",
    amber: "var(--chart-3)",
    rose: "var(--chart-5)",
    slate: "var(--text-faint)",
    series: [
        "var(--chart-1)",
        "var(--chart-2)",
        "var(--chart-3)",
        "var(--chart-4)",
        "var(--chart-5)",
        "var(--chart-6)",
        "var(--chart-7)",
        "var(--chart-8)"
    ],
    sequential: [
        "var(--seq-1)",
        "var(--seq-2)",
        "var(--seq-3)",
        "var(--seq-4)",
        "var(--seq-5)"
    ],
    diverging: {
        negative: "var(--div-neg)",
        neutral: "var(--div-mid)",
        positive: "var(--div-pos)"
    }
};

export const CHART_SURFACE = {
    tooltipContainer: {
        background: "var(--surface-raised)",
        border: "1px solid var(--border-strong)",
        borderRadius: "var(--radius-md)",
        padding: "8px 12px",
        boxShadow: "var(--shadow-2)",
        color: "var(--text)",
        fontFamily: "var(--font-sans)",
        fontSize: "12px"
    },
    gridStroke: "var(--chart-grid)",
    axisTickFill: "var(--text-muted)",
    textPrimary: "var(--text)",
    textSecondary: "var(--text-muted)",
    textMuted: "var(--text-faint)",
    borderSubtle: "var(--border)",
    surface: "var(--surface)",
    surfaceElevated: "var(--surface-raised)"
};

export function formatCompactNumber(val) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
    const num = Number(val);
    const abs = Math.abs(num);
    if (abs >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1)}B`;
    if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
    if (abs >= 10_000) return `${(num / 1_000).toFixed(1)}k`;
    if (Number.isInteger(num)) return num.toLocaleString();
    return num.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 });
}

export function formatValueWithContext(val, metricName = "", currencySymbol = "") {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
    const m = (metricName || "").toLowerCase();
    const formatted = formatCompactNumber(val);
    if (
        currencySymbol &&
        (
            m.includes("price") ||
            m.includes("revenue") ||
            m.includes("sales") ||
            m.includes("spend") ||
            m.includes("cost") ||
            m.includes("income") ||
            m.includes("profit") ||
            m.includes("balance") ||
            m.includes("amount") ||
            m.includes("gdp")
        )
    ) {
        return `${currencySymbol}${formatted}`;
    }
    if (
        m.includes("percent") ||
        m.includes("pct") ||
        m.includes("rate") ||
        m.includes("ratio") ||
        m.includes("share")
    ) {
        return `${Number(val).toFixed(1)}%`;
    }
    return formatted;
}
