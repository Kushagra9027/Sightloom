import React, { useEffect, useMemo, useState } from "react";
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    Line,
    LineChart,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis
} from "recharts";
import {
    AlertTriangle,
    BarChart3,
    MessageSquare,
    Search,
    X
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import GlassSelect from "../common/GlassSelect";
import {
    computeComparison,
    generateContextualInquiry,
    getMethodologyInfo
} from "../../utils/analyticalIntelligence";

const CHART_COLORS = [
    "#0284C7", "#38BDF8", "#10B981", "#3B82F6", "#F59E0B",
    "#06B6D4", "#8B5CF6", "#14B8A6", "#F97316", "#64748B"
];

const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        const sampleSize = payload[0]?.payload?.sample_size;
        return (
            <div className="rounded-xl border border-neutral-200 dark:border-[#20232A] bg-white/95 dark:bg-[#0D0F13]/95 p-2.5 shadow-xl text-xs backdrop-blur-md">
                <p className="font-semibold text-neutral-900 dark:text-white mb-1">{label}</p>
                {payload.map((entry, index) => (
                    <p key={`item-${index}`} className="text-neutral-600 dark:text-[#CBD5E1] flex items-center gap-1.5 font-mono text-[11px]">
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                        <span>{entry.name || "Value"}:</span>
                        <span className="font-bold text-neutral-900 dark:text-white">
                            {typeof entry.value === "number" ? entry.value.toLocaleString(undefined, { maximumFractionDigits: 4 }) : entry.value}
                        </span>
                    </p>
                ))}
                {sampleSize && (
                    <p className="text-[10px] text-neutral-500 dark:text-[#8E96A4] mt-1 border-t border-neutral-100 dark:border-[#20232A] pt-1 font-mono">
                        Sample size: <span className="text-sky-600 dark:text-[#38BDF8] font-semibold">{sampleSize.toLocaleString()}</span> observations
                    </p>
                )}
            </div>
        );
    }
    return null;
};

export default function AnalyticsPanel({
    result,
    plan,
    activeMsgId = null,
    activeMsg = null,
    onClose,
    isOpen = true,
    onAskQuestion = () => {},
    sending = false
}) {
    const { isDark } = useTheme();
    const [viewMode, setViewMode] = useState("chart");
    const [selectedElement, setSelectedElement] = useState(null);
    const [comparisonTarget, setComparisonTarget] = useState(null);
    const [searchQuery, setSearchQuery] = useState("");
    const [sortConfig, setSortConfig] = useState({ key: null, direction: "desc" });

    useEffect(() => {
        setSelectedElement(null);
        setComparisonTarget(null);
        setSearchQuery("");
        setSortConfig({ key: null, direction: "desc" });
    }, [activeMsgId, result]);

    const op = result?.operation || plan?.operation || "analytics";
    const dataPoints = useMemo(() => result?.data_points || [], [result?.data_points]);
    const summaryMetric = result?.summary_metric;
    const metricName = result?.metric_name || "metric";
    const targetCol = plan?.target_column || result?.columns_used?.[0] || "";

    const isOutlier = op === "outlier_summary" || (metricName && metricName.startsWith("outliers_"));

    let outlierCount = summaryMetric;
    let outlierPct = null;
    let lowerBound = null;
    let upperBound = null;
    let lowerCount = null;
    let upperCount = null;

    if (isOutlier) {
        dataPoints.forEach((dp) => {
            const m = (dp.metric || "").toLowerCase();
            if (m === "outlier_count") outlierCount = dp.value;
            else if (m === "outlier_percentage") outlierPct = dp.value;
            else if (m === "lower_outlier_count" || m === "lower_outliers") lowerCount = dp.value;
            else if (m === "upper_outlier_count" || m === "upper_outliers") upperCount = dp.value;
            else if (m.includes("lower_bound")) lowerBound = dp.value;
            else if (m.includes("upper_bound")) upperBound = dp.value;
        });
    }

    const firstPoint = dataPoints[0];
    const keys = useMemo(() => (firstPoint ? Object.keys(firstPoint) : []), [firstPoint]);
    const categoryKey = useMemo(() => {
        if (!firstPoint) return "category";
        if (op === "top_n_observations" || op === "bottom_n_observations") {
            if ("observation" in firstPoint) return "observation";
            if ("row_label" in firstPoint) return "row_label";
        }
        return keys.find((k) => k === "category" || k === "column" || k === "period" || (!k.includes("count") && !k.includes("sum") && !k.includes("mean") && !k.includes("value") && typeof firstPoint[k] === "string")) || keys[0] || "category";
    }, [keys, firstPoint, op]);

    const valueKey = useMemo(() => {
        if (!firstPoint) return "value";
        if (op === "top_n_observations" || op === "bottom_n_observations") {
            if ("value" in firstPoint) return "value";
        }
        return keys.find((k) => k !== categoryKey && typeof firstPoint[k] === "number") || keys[1] || "value";
    }, [keys, categoryKey, firstPoint, op]);

    const isTimeSeries = op === "time_aggregation" || op === "trend_summary" || op === "period_over_period";
    const isCorrelation = op === "correlation";
    const methodology = getMethodologyInfo(op, metricName, result?.columns_used);

    const comparisonResult = useMemo(() => {
        if (!selectedElement || !comparisonTarget) return null;
        return computeComparison(selectedElement.raw, comparisonTarget.raw, valueKey);
    }, [selectedElement, comparisonTarget, valueKey]);

    const processedTableData = useMemo(() => {
        let rows = [...dataPoints];
        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            rows = rows.filter((r) =>
                Object.values(r).some((v) => String(v).toLowerCase().includes(q))
            );
        }
        if (sortConfig.key) {
            rows.sort((a, b) => {
                const valA = a[sortConfig.key];
                const valB = b[sortConfig.key];
                if (typeof valA === "number" && typeof valB === "number") {
                    return sortConfig.direction === "asc" ? valA - valB : valB - valA;
                }
                return sortConfig.direction === "asc"
                    ? String(valA).localeCompare(String(valB))
                    : String(valB).localeCompare(String(valA));
            });
        }
        return rows;
    }, [dataPoints, searchQuery, sortConfig]);

    const handleSort = (key) => {
        setSortConfig((prev) => ({
            key,
            direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc"
        }));
    };

    const handleElementSelect = (type, rawData, label, val, extra = {}) => {
        if (!rawData) return;
        const formattedLabel = String(label || rawData[categoryKey] || rawData.compared_column || rawData.period || "Selected Item");
        const numericVal = val ?? rawData[valueKey] ?? rawData.correlation_coefficient ?? rawData.count ?? rawData.percentage ?? rawData.value;

        if (selectedElement && selectedElement.label === formattedLabel) {
            setSelectedElement(null);
            setComparisonTarget(null);
            return;
        }

        setSelectedElement({
            type,
            raw: rawData,
            label: formattedLabel,
            value: numericVal,
            categoryKey,
            valueKey,
            ...extra
        });
        setComparisonTarget(null);
    };

    if (!isOpen) return null;

    const gridStroke = isDark ? "#20232A" : "#E5E7EB";
    const axisStroke = isDark ? "#8E96A4" : "#64748B";
    const selectedBarStroke = isDark ? "#FFFFFF" : "#0F172A";

    if (!result || (result.is_empty && result.summary_metric === null && (!result.data_points || result.data_points.length === 0))) {
        return (
            <div className="fixed inset-0 lg:static z-40 lg:z-auto flex justify-end lg:flex-none">
                <div onClick={onClose} className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-sm" />
                <div className="relative w-80 sm:w-96 shrink-0 border-l border-neutral-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0D0F13] flex flex-col h-full p-6 text-center justify-center z-10 shadow-2xl lg:shadow-none">
                    <button
                        type="button"
                        onClick={onClose}
                        className="absolute top-3.5 right-3.5 p-1.5 rounded-xl text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
                        title="Close panel"
                        aria-label="Close analytics panel"
                    >
                        <X className="w-4 h-4" />
                    </button>
                    <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-2xl bg-neutral-100 dark:bg-[#11141A] border border-neutral-200/80 dark:border-[#20232A] text-neutral-400 dark:text-[#777F8C] mb-3">
                        <BarChart3 className="w-6 h-6" />
                    </div>
                    <h4 className="text-xs font-bold text-neutral-900 dark:text-[#F7F8FA] mb-1.5">
                        No Active Visualization
                    </h4>
                    <p className="text-[11.5px] text-neutral-500 dark:text-[#9CA3AF] max-w-xs mx-auto leading-relaxed">
                        Ask a quantitative question about metrics, trends, correlations, or outliers to render interactive charts here.
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div className="fixed inset-0 lg:static z-40 lg:z-auto flex justify-end lg:flex-none">
            <div onClick={onClose} className="lg:hidden fixed inset-0 bg-black/50 backdrop-blur-sm" />
            <div className="relative w-80 sm:w-[360px] shrink-0 border-l border-neutral-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0D0F13] flex flex-col h-full overflow-hidden z-10 shadow-2xl lg:shadow-none">
                {/* 1. Header with View Switcher */}
                <div className="px-4 py-3 border-b border-neutral-200/80 dark:border-[#20232A] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                            <h3 className="text-xs font-bold text-neutral-900 dark:text-[#F7F8FA] truncate">
                                Analytical Results
                            </h3>
                            <p className="text-[10px] font-mono text-neutral-500 dark:text-[#8E96A4] mt-0.5">
                                {result.row_count_analyzed?.toLocaleString()} records processed
                            </p>
                        </div>

                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1 rounded-xl text-neutral-400 hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer shrink-0"
                            title="Close panel"
                            aria-label="Close analytics panel"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center bg-neutral-100 dark:bg-[#11141A] border border-neutral-200/80 dark:border-[#20232A] rounded-xl p-0.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => setViewMode("chart")}
                                className={`px-2.5 py-1 text-[10.5px] font-semibold rounded-lg transition-all cursor-pointer ${
                                    viewMode === "chart"
                                        ? "bg-white dark:bg-white/[0.1] text-neutral-950 dark:text-white shadow-xs"
                                        : "text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white"
                                }`}
                                title="Interactive Visualizations"
                            >
                                {isOutlier ? "Diagnostics" : "Chart"}
                            </button>

                            {dataPoints.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setViewMode("table")}
                                    className={`px-2.5 py-1 text-[10.5px] font-semibold rounded-lg transition-all cursor-pointer ${
                                        viewMode === "table"
                                            ? "bg-white dark:bg-white/[0.1] text-neutral-950 dark:text-white shadow-xs"
                                            : "text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white"
                                    }`}
                                    title="Data Table"
                                >
                                    Table
                                </button>
                            )}

                            <button
                                type="button"
                                onClick={() => setViewMode("evidence")}
                                className={`px-2.5 py-1 text-[10.5px] font-semibold rounded-lg transition-all cursor-pointer ${
                                    viewMode === "evidence"
                                        ? "bg-white dark:bg-white/[0.1] text-neutral-950 dark:text-white shadow-xs"
                                        : "text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white"
                                }`}
                                title="Statistical Evidence & Methodology"
                            >
                                Evidence
                            </button>
                        </div>

                        <span
                            className="font-mono text-[9.5px] uppercase px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-700 dark:text-[#38BDF8] border border-sky-500/20 truncate max-w-[140px]"
                            title={op}
                        >
                            {op}
                        </span>
                    </div>
                </div>

                {/* Scrollable Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Selected Drill-Down Detail Card */}
                    {selectedElement && (
                        <div className="rounded-2xl border border-sky-500/35 bg-sky-50/70 dark:bg-[#11141A] p-3.5 space-y-3">
                            <div className="flex items-center justify-between pb-2 border-b border-sky-200/70 dark:border-[#20232A]">
                                <div className="flex items-center gap-1.5">
                                    <span className="h-2 w-2 rounded-full bg-sky-500 animate-ping" />
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-[#38BDF8]">
                                        Selected Drill-Down Detail
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSelectedElement(null);
                                        setComparisonTarget(null);
                                    }}
                                    className="text-neutral-400 hover:text-neutral-800 dark:hover:text-white p-0.5 rounded cursor-pointer"
                                    title="Clear selection"
                                >
                                    <X className="w-3.5 h-3.5" />
                                </button>
                            </div>

                            <div className="space-y-1">
                                <div className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                                    {selectedElement.label}
                                </div>
                                <div className="text-xl font-black text-neutral-900 dark:text-white font-mono">
                                    {typeof selectedElement.value === "number"
                                        ? selectedElement.value.toLocaleString(undefined, { maximumFractionDigits: 4 })
                                        : String(selectedElement.value)}
                                </div>
                                {selectedElement.raw?.percentage !== undefined && (
                                    <div className="text-[10px] text-sky-700 dark:text-[#7DD3FC] font-mono">
                                        Proportion: {selectedElement.raw.percentage}% of visible category distribution
                                    </div>
                                )}
                                {selectedElement.raw?.sample_size !== undefined && (
                                    <div className="text-[10px] text-neutral-500 dark:text-[#8E96A4] font-mono">
                                        Sample size: {selectedElement.raw.sample_size.toLocaleString()} observations
                                    </div>
                                )}
                            </div>

                            <div className="flex flex-col gap-2 pt-2 border-t border-sky-200/70 dark:border-[#20232A]">
                                <button
                                    type="button"
                                    onClick={() => {
                                        const q = generateContextualInquiry(selectedElement.type, {
                                            targetColumn: targetCol,
                                            category: selectedElement.label,
                                            period: selectedElement.label,
                                            value: selectedElement.value,
                                            comparedColumn: selectedElement.label,
                                            metricName
                                        });
                                        onAskQuestion(q);
                                    }}
                                    disabled={sending}
                                    className="w-full text-left rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-[#0284C7] dark:hover:bg-[#0369A1] p-2.5 text-xs text-white transition-all cursor-pointer flex items-center justify-between group disabled:opacity-50"
                                >
                                    <span className="truncate pr-2 inline-flex items-center gap-1.5">
                                        <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">
                                            Ask Sightloom about <strong>{selectedElement.label}</strong>
                                        </span>
                                    </span>
                                    <span className="group-hover:translate-x-0.5 transition-transform text-sm shrink-0">→</span>
                                </button>

                                {dataPoints.length > 1 && (
                                    <div className="pt-1">
                                        <div className="text-[10px] font-semibold text-neutral-500 dark:text-[#9CA3AF] mb-1.5">
                                            Compare with another item:
                                        </div>
                                        <GlassSelect
                                            value={comparisonTarget?.label || ""}
                                            onChange={(e) => {
                                                const chosen = dataPoints.find((dp) => String(dp[categoryKey] || dp.compared_column || dp.period) === e.target.value);
                                                if (chosen) {
                                                    const lbl = String(chosen[categoryKey] || chosen.compared_column || chosen.period);
                                                    const val = chosen[valueKey] ?? chosen.correlation_coefficient ?? chosen.count ?? chosen.percentage ?? chosen.value;
                                                    setComparisonTarget({ raw: chosen, label: lbl, value: val });
                                                } else {
                                                    setComparisonTarget(null);
                                                }
                                            }}
                                            placeholder="Select comparison target..."
                                            className="w-full font-mono"
                                        >
                                            <option value="">Select comparison target...</option>
                                            {dataPoints
                                                .filter((dp) => String(dp[categoryKey] || dp.compared_column || dp.period) !== selectedElement.label)
                                                .map((dp, idx) => {
                                                    const lbl = String(dp[categoryKey] || dp.compared_column || dp.period || `Item ${idx}`);
                                                    return (
                                                        <option key={idx} value={lbl}>
                                                            {lbl}
                                                        </option>
                                                    );
                                                })}
                                        </GlassSelect>
                                    </div>
                                )}
                            </div>

                            {comparisonResult && comparisonTarget && (
                                <div className="rounded-xl border border-neutral-200 dark:border-[#20232A] bg-white dark:bg-[#0D0F13] p-3 space-y-2 mt-2">
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                        Mathematical Comparison
                                    </div>
                                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                                        <div>
                                            <div className="text-[9px] text-neutral-400 dark:text-[#777F8C]">{selectedElement.label}</div>
                                            <div className="font-bold text-neutral-900 dark:text-neutral-200">
                                                {comparisonResult.valA.toLocaleString(undefined, { maximumFractionDigits: 3 })}
                                            </div>
                                        </div>
                                        <div>
                                            <div className="text-[9px] text-neutral-400 dark:text-[#777F8C]">{comparisonTarget.label}</div>
                                            <div className="font-bold text-neutral-900 dark:text-neutral-200">
                                                {comparisonResult.valB.toLocaleString(undefined, { maximumFractionDigits: 3 })}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="pt-1 border-t border-neutral-100 dark:border-[#20232A] text-[11px] font-mono flex items-center justify-between">
                                        <span className="text-neutral-500 dark:text-[#9CA3AF]">Difference (Δ):</span>
                                        <span className={`font-bold ${comparisonResult.isHigher ? "text-emerald-600 dark:text-emerald-400" : comparisonResult.isLower ? "text-rose-600 dark:text-rose-400" : "text-neutral-700 dark:text-neutral-300"}`}>
                                            {comparisonResult.diffFormatted} ({comparisonResult.pctFormatted})
                                        </span>
                                    </div>

                                    <div className="text-[9px] text-neutral-400 dark:text-[#777F8C] italic pt-0.5">
                                        *Observational difference only; does not prove causality.
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            const q = generateContextualInquiry("comparison", {
                                                targetColumn: targetCol,
                                                category: selectedElement.label,
                                                elementB: comparisonTarget.label,
                                                metricName
                                            });
                                            onAskQuestion(q);
                                        }}
                                        disabled={sending}
                                        className="w-full text-center rounded-xl bg-sky-600 hover:bg-sky-500 py-1.5 text-[11px] font-semibold text-white transition-all cursor-pointer shadow-xs disabled:opacity-50"
                                    >
                                        Ask Sightloom to Compare These Two →
                                    </button>
                                </div>
                            )}
                        </div>
                    )}

                    {/* View Mode A: Charts */}
                    {viewMode === "chart" && (
                        <>
                            {isOutlier && (
                                <div className="space-y-4">
                                    <div className="grid grid-cols-2 gap-3">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const q = generateContextualInquiry("kpi_outlier_count", { targetColumn: targetCol, metricName });
                                                onAskQuestion(q);
                                            }}
                                            disabled={sending}
                                            className="text-left rounded-2xl border border-sky-500/30 bg-sky-50/60 dark:bg-[#11141A] p-3.5 shadow-xs hover:border-sky-500 transition-all cursor-pointer group disabled:opacity-50"
                                            title="Click to explore outliers"
                                        >
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-[#38BDF8] flex items-center justify-between">
                                                <span>Outlier Count</span>
                                                <MessageSquare className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                                            </div>
                                            <div className="text-2xl font-black text-neutral-900 dark:text-white mt-1 font-mono tracking-tight">
                                                {typeof outlierCount === "number" ? outlierCount.toLocaleString() : outlierCount ?? 0}
                                            </div>
                                            <div className="text-[10px] text-neutral-500 dark:text-[#9CA3AF] mt-1 flex items-center justify-between">
                                                <span>{outlierCount > 0 ? "anomalous rows" : "clean column"}</span>
                                                <span className="text-[9px] text-sky-600 dark:text-[#38BDF8] group-hover:underline">Explore →</span>
                                            </div>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                const q = generateContextualInquiry("kpi_outlier_pct", { targetColumn: targetCol, metricName });
                                                onAskQuestion(q);
                                            }}
                                            disabled={sending}
                                            className="text-left rounded-2xl border border-amber-500/30 bg-amber-50/50 dark:bg-[#11141A] p-3.5 shadow-xs hover:border-amber-500 transition-all cursor-pointer group disabled:opacity-50"
                                            title="Click to investigate outlier proportion"
                                        >
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center justify-between">
                                                <span>Outlier Rate</span>
                                                <MessageSquare className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                                            </div>
                                            <div className="text-2xl font-black text-neutral-900 dark:text-white mt-1 font-mono tracking-tight">
                                                {typeof outlierPct === "number" ? `${outlierPct.toFixed(2)}%` : outlierPct ?? "0%"}
                                            </div>
                                            <div className="text-[10px] text-neutral-500 dark:text-[#9CA3AF] mt-1 flex items-center justify-between">
                                                <span>of total records</span>
                                                <span className="text-[9px] text-amber-600 dark:text-amber-400 group-hover:underline">Investigate →</span>
                                            </div>
                                        </button>
                                    </div>

                                    {(lowerCount !== null || upperCount !== null) && (
                                        <div className="grid grid-cols-2 gap-2.5">
                                            <div className="rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] p-2.5">
                                                <div className="text-[9px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                                    Lower (&lt; Q1 - 1.5×IQR)
                                                </div>
                                                <div className="text-base font-bold text-neutral-900 dark:text-white font-mono mt-0.5">
                                                    {lowerCount !== null ? lowerCount.toLocaleString() : 0}
                                                </div>
                                                <div className="text-[9px] text-neutral-500 dark:text-[#777F8C]">below lower boundary</div>
                                            </div>
                                            <div className="rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] p-2.5">
                                                <div className="text-[9px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                                                    Upper (&gt; Q3 + 1.5×IQR)
                                                </div>
                                                <div className="text-base font-bold text-neutral-900 dark:text-white font-mono mt-0.5">
                                                    {upperCount !== null ? upperCount.toLocaleString() : 0}
                                                </div>
                                                <div className="text-[9px] text-neutral-500 dark:text-[#777F8C]">above upper boundary</div>
                                            </div>
                                        </div>
                                    )}

                                    <div className="rounded-2xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50/70 dark:bg-[#11141A] p-4 space-y-3">
                                        <div className="flex items-center justify-between">
                                            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                                IQR Boundary Range (1.5 × IQR)
                                            </div>
                                            <span className="text-[10px] font-mono text-sky-600 dark:text-[#38BDF8] bg-sky-500/10 px-2 py-0.5 rounded border border-sky-500/20">
                                                {result.columns_used?.[0] || metricName.replace("outliers_", "")}
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const q = generateContextualInquiry("kpi_lower_bound", { targetColumn: targetCol, metricName });
                                                    onAskQuestion(q);
                                                }}
                                                disabled={sending}
                                                className="text-left rounded-xl bg-white dark:bg-[#0D0F13] border border-neutral-200 dark:border-[#20232A] p-2.5 hover:border-sky-500/40 cursor-pointer transition-colors group"
                                            >
                                                <div className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold group-hover:text-sky-600 dark:group-hover:text-[#38BDF8]">
                                                    Lower Bound
                                                </div>
                                                <div className="text-sm font-bold text-neutral-900 dark:text-neutral-200 font-mono mt-0.5">
                                                    {lowerBound !== null && lowerBound !== undefined
                                                        ? typeof lowerBound === "number"
                                                            ? lowerBound.toLocaleString(undefined, { maximumFractionDigits: 3 })
                                                            : lowerBound
                                                        : "—"}
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const q = generateContextualInquiry("kpi_upper_bound", { targetColumn: targetCol, metricName });
                                                    onAskQuestion(q);
                                                }}
                                                disabled={sending}
                                                className="text-left rounded-xl bg-white dark:bg-[#0D0F13] border border-neutral-200 dark:border-[#20232A] p-2.5 hover:border-sky-500/40 cursor-pointer transition-colors group"
                                            >
                                                <div className="text-[9px] uppercase tracking-wider text-neutral-500 font-semibold group-hover:text-sky-600 dark:group-hover:text-[#38BDF8]">
                                                    Upper Bound
                                                </div>
                                                <div className="text-sm font-bold text-neutral-900 dark:text-neutral-200 font-mono mt-0.5">
                                                    {upperBound !== null && upperBound !== undefined
                                                        ? typeof upperBound === "number"
                                                            ? upperBound.toLocaleString(undefined, { maximumFractionDigits: 3 })
                                                            : upperBound
                                                        : "—"}
                                                </div>
                                            </button>
                                        </div>

                                        <p className="text-[11px] text-neutral-500 dark:text-[#9CA3AF] leading-relaxed pt-1">
                                            Observations outside these bounds are flagged as statistical outliers under Tukey boxplot rules.
                                        </p>
                                    </div>
                                </div>
                            )}

                            {!isOutlier && summaryMetric !== null && summaryMetric !== undefined && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const inquiryType = op === "max" ? "kpi_max" : op === "min" ? "kpi_min" : "kpi_mean";
                                        const q = generateContextualInquiry(inquiryType, { targetColumn: targetCol, metricName });
                                        onAskQuestion(q);
                                    }}
                                    disabled={sending}
                                    className="w-full text-left rounded-2xl border border-sky-500/30 bg-sky-50/50 dark:bg-[#11141A] p-4 shadow-xs hover:border-sky-500 transition-all cursor-pointer group disabled:opacity-50"
                                    title="Click to investigate distribution and spread"
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-[#38BDF8]">
                                            {metricName.replace(/_/g, " ")}
                                        </div>
                                        <span className="text-[10px] text-sky-600 dark:text-[#38BDF8] opacity-0 group-hover:opacity-100 transition-opacity">
                                            Investigate →
                                        </span>
                                    </div>
                                    <div className="text-2xl font-black text-neutral-900 dark:text-white mt-1 font-mono tracking-tight">
                                        {typeof summaryMetric === "number"
                                            ? summaryMetric.toLocaleString(undefined, { maximumFractionDigits: 2 })
                                            : summaryMetric}
                                    </div>
                                    {result.columns_used?.length > 0 && (
                                        <div className="mt-2 text-[10px] text-neutral-500 dark:text-[#8E96A4] flex items-center gap-1.5">
                                            <span>Columns:</span>
                                            <span className="font-mono text-neutral-700 dark:text-[#CBD5E1]">{result.columns_used.join(", ")}</span>
                                        </div>
                                    )}
                                </button>
                            )}

                            {!isOutlier && dataPoints.length > 0 && (
                                <div className="rounded-2xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50/60 dark:bg-[#11141A] p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                            {isTimeSeries ? "Temporal Progression" : isCorrelation ? "Correlation Strength" : "Distribution & Breakdown"}
                                        </div>
                                        <span className="text-[10px] text-neutral-400 dark:text-[#777F8C]">
                                            Click bars to drill down
                                        </span>
                                    </div>

                                    <div className="h-56 w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            {isTimeSeries ? (
                                                <LineChart
                                                    data={dataPoints}
                                                    margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                                                    onClick={(e) => {
                                                        if (e && e.activePayload && e.activePayload.length) {
                                                            const p = e.activePayload[0].payload;
                                                            handleElementSelect("line_element", p, p.period, p.value);
                                                        }
                                                    }}
                                                >
                                                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                                                    <XAxis dataKey="period" stroke={axisStroke} fontSize={9} tickLine={false} />
                                                    <YAxis stroke={axisStroke} fontSize={9} tickLine={false} />
                                                    <Tooltip content={<CustomTooltip />} />
                                                    <Line
                                                        type="monotone"
                                                        dataKey="value"
                                                        stroke="#0284C7"
                                                        strokeWidth={2.5}
                                                        dot={{ fill: "#0284C7", r: 3.5, cursor: "pointer" }}
                                                        activeDot={{ r: 6, fill: "#38BDF8", stroke: selectedBarStroke, strokeWidth: 2, cursor: "pointer" }}
                                                    />
                                                </LineChart>
                                            ) : isCorrelation ? (
                                                <BarChart
                                                    data={dataPoints}
                                                    layout="vertical"
                                                    margin={{ top: 10, right: 10, left: 10, bottom: 0 }}
                                                >
                                                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                                                    <XAxis type="number" domain={[-1, 1]} stroke={axisStroke} fontSize={9} />
                                                    <YAxis dataKey="compared_column" type="category" stroke={axisStroke} fontSize={9} width={80} />
                                                    <Tooltip content={<CustomTooltip />} />
                                                    <Bar
                                                        dataKey="correlation_coefficient"
                                                        radius={[0, 4, 4, 0]}
                                                        cursor="pointer"
                                                        onClick={(entry) => handleElementSelect("correlation_element", entry, entry.compared_column, entry.correlation_coefficient)}
                                                    >
                                                        {dataPoints.map((entry, index) => {
                                                            const isSelected = selectedElement?.label === entry.compared_column;
                                                            const baseColor = entry.correlation_coefficient >= 0 ? "#10B981" : "#F43F5E";
                                                            return (
                                                                <Cell
                                                                    key={`cell-${index}`}
                                                                    fill={baseColor}
                                                                    fillOpacity={selectedElement && !isSelected ? 0.35 : 1}
                                                                    stroke={isSelected ? selectedBarStroke : "none"}
                                                                    strokeWidth={isSelected ? 2 : 0}
                                                                />
                                                            );
                                                        })}
                                                    </Bar>
                                                </BarChart>
                                            ) : dataPoints.length <= 4 && op === "category_proportions" ? (
                                                <PieChart>
                                                    <Pie
                                                        data={dataPoints}
                                                        dataKey={valueKey || "percentage"}
                                                        nameKey={categoryKey}
                                                        cx="50%"
                                                        cy="50%"
                                                        innerRadius={40}
                                                        outerRadius={65}
                                                        paddingAngle={3}
                                                        cursor="pointer"
                                                        onClick={(entry) => handleElementSelect("pie_element", entry, entry[categoryKey], entry[valueKey || "percentage"])}
                                                    >
                                                        {dataPoints.map((entry, index) => {
                                                            const isSelected = selectedElement?.label === String(entry[categoryKey]);
                                                            return (
                                                                <Cell
                                                                    key={`cell-${index}`}
                                                                    fill={CHART_COLORS[index % CHART_COLORS.length]}
                                                                    fillOpacity={selectedElement && !isSelected ? 0.4 : 1}
                                                                    stroke={isSelected ? selectedBarStroke : "none"}
                                                                    strokeWidth={isSelected ? 2 : 0}
                                                                />
                                                            );
                                                        })}
                                                    </Pie>
                                                    <Tooltip content={<CustomTooltip />} />
                                                    <Legend
                                                        verticalAlign="bottom"
                                                        height={30}
                                                        iconSize={8}
                                                        formatter={(value) => <span className="text-[10px] text-neutral-500 dark:text-[#9CA3AF]">{value}</span>}
                                                    />
                                                </PieChart>
                                            ) : (
                                                <BarChart
                                                    data={dataPoints}
                                                    margin={{ top: 10, right: 10, left: -20, bottom: 20 }}
                                                >
                                                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                                                    <XAxis
                                                        dataKey={categoryKey}
                                                        stroke={axisStroke}
                                                        fontSize={9}
                                                        tickLine={false}
                                                        interval={0}
                                                        angle={-25}
                                                        textAnchor="end"
                                                    />
                                                    <YAxis stroke={axisStroke} fontSize={9} tickLine={false} />
                                                    <Tooltip content={<CustomTooltip />} />
                                                    <Bar
                                                        dataKey={valueKey || "count"}
                                                        fill="#0284C7"
                                                        radius={[4, 4, 0, 0]}
                                                        cursor="pointer"
                                                        onClick={(entry) => handleElementSelect("bar_element", entry, entry[categoryKey], entry[valueKey || "count"])}
                                                    >
                                                        {dataPoints.map((entry, index) => {
                                                            const isSelected = selectedElement?.label === String(entry[categoryKey]);
                                                            return (
                                                                <Cell
                                                                    key={`cell-${index}`}
                                                                    fill={CHART_COLORS[index % CHART_COLORS.length]}
                                                                    fillOpacity={selectedElement && !isSelected ? 0.35 : 1}
                                                                    stroke={isSelected ? selectedBarStroke : "none"}
                                                                    strokeWidth={isSelected ? 2 : 0}
                                                                />
                                                            );
                                                        })}
                                                    </Bar>
                                                </BarChart>
                                            )}
                                        </ResponsiveContainer>
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* View Mode B: Interactive Data Table */}
                    {viewMode === "table" && dataPoints.length > 0 && (
                        <div className="rounded-2xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50/70 dark:bg-[#11141A] p-4 space-y-3">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                Tabular Records ({processedTableData.length} of {dataPoints.length})
                            </div>

                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Search table records..."
                                    className="w-full rounded-xl bg-white dark:bg-[#0D0F13] border border-neutral-200 dark:border-[#20232A] pl-8 pr-7 py-1.5 text-xs text-neutral-900 dark:text-neutral-200 placeholder-neutral-400 dark:placeholder-neutral-500 !outline-none focus:!outline-none focus-visible:!outline-none focus:border-sky-500/60"
                                />
                                {searchQuery && (
                                    <button
                                        type="button"
                                        onClick={() => setSearchQuery("")}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            <div className="overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-neutral-200 dark:border-[#20232A] bg-white dark:bg-[#0D0F13]">
                                <table className="w-full text-left text-xs">
                                    <thead className="sticky top-0 bg-neutral-100/95 dark:bg-[#11141A]/95 backdrop-blur-sm z-10">
                                        <tr className="border-b border-neutral-200 dark:border-[#20232A] text-[10px] font-bold text-neutral-500 dark:text-[#8E96A4] uppercase">
                                            {keys.map((k) => (
                                                <th
                                                    key={k}
                                                    onClick={() => handleSort(k)}
                                                    className="py-2 px-2.5 font-mono cursor-pointer hover:text-neutral-900 dark:hover:text-white transition-colors select-none"
                                                >
                                                    <div className="flex items-center gap-1">
                                                        <span>{k.replace(/_/g, " ")}</span>
                                                        {sortConfig.key === k && (
                                                            <span>{sortConfig.direction === "asc" ? "↑" : "↓"}</span>
                                                        )}
                                                    </div>
                                                </th>
                                            ))}
                                            <th className="py-2 px-2 text-right">Action</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-neutral-100 dark:divide-[#20232A] font-mono text-[11px]">
                                        {processedTableData.length === 0 ? (
                                            <tr>
                                                <td colSpan={keys.length + 1} className="py-6 text-center text-neutral-400">
                                                    No matching records found.
                                                </td>
                                            </tr>
                                        ) : (
                                            processedTableData.map((row, idx) => (
                                                <tr key={idx} className="hover:bg-neutral-50 dark:hover:bg-white/[0.03] transition-colors group">
                                                    {keys.map((k) => (
                                                        <td key={k} className="py-2 px-2.5 text-neutral-700 dark:text-neutral-300">
                                                            {typeof row[k] === "number"
                                                                ? row[k].toLocaleString(undefined, { maximumFractionDigits: 3 })
                                                                : String(row[k] ?? "")}
                                                        </td>
                                                    ))}
                                                    <td className="py-2 px-2 text-right">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const q = generateContextualInquiry("table_row", {
                                                                    targetColumn: targetCol,
                                                                    category: String(row[categoryKey] || row.compared_column || row[keys[0]]),
                                                                    metricName
                                                                });
                                                                onAskQuestion(q);
                                                            }}
                                                            disabled={sending}
                                                            className="px-2 py-0.5 rounded-lg bg-sky-500/10 hover:bg-sky-600 text-sky-700 dark:text-[#7DD3FC] hover:text-white text-[10px] font-sans font-semibold transition-all cursor-pointer opacity-80 group-hover:opacity-100"
                                                            title="Ask about this row"
                                                        >
                                                            Ask
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* View Mode C: Evidence & Methodology */}
                    {viewMode === "evidence" && (
                        <div className="space-y-4">
                            {result.formatted_insights?.length > 0 && (
                                <div className="rounded-2xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50/70 dark:bg-[#11141A] p-4 space-y-2.5">
                                    <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                        Verified Statistical Evidence
                                    </div>
                                    <ul className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
                                        {result.formatted_insights.map((f, i) => (
                                            <li
                                                key={i}
                                                className="p-2.5 rounded-xl bg-white dark:bg-[#0D0F13] border border-neutral-200/80 dark:border-[#20232A] hover:border-sky-500/40 transition-all flex items-start justify-between gap-2"
                                            >
                                                <div className="flex items-start gap-2">
                                                    <span className="text-sky-600 dark:text-[#38BDF8] font-bold">•</span>
                                                    <span className="leading-relaxed">{f}</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        const q = generateContextualInquiry("finding", {
                                                            findingText: f,
                                                            targetColumn: targetCol,
                                                            metricName
                                                        });
                                                        onAskQuestion(q);
                                                    }}
                                                    disabled={sending}
                                                    className="shrink-0 p-1 text-neutral-400 hover:text-sky-600 dark:hover:text-[#38BDF8] cursor-pointer"
                                                    title="Ask about this finding"
                                                >
                                                    <MessageSquare className="w-3.5 h-3.5" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <div className="rounded-2xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50/70 dark:bg-[#11141A] p-4 space-y-3">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                    Analytical Methodology
                                </div>

                                <div className="space-y-1.5">
                                    <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                        {methodology.name}
                                    </div>
                                    <p className="text-[11px] text-neutral-600 dark:text-[#9CA3AF] leading-relaxed">
                                        {methodology.description}
                                    </p>
                                </div>

                                <div className="pt-2 border-t border-neutral-200 dark:border-[#20232A] space-y-2 text-[10px] font-mono">
                                    <div className="flex items-center justify-between">
                                        <span className="text-neutral-500 dark:text-[#777F8C]">Columns Analyzed:</span>
                                        <span className="text-neutral-800 dark:text-neutral-200 font-semibold">{result.columns_used?.join(", ") || "None"}</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-neutral-500 dark:text-[#777F8C]">Verified Sample Size:</span>
                                        <span className="text-neutral-800 dark:text-neutral-200">{result.row_count_analyzed?.toLocaleString()} rows</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-neutral-500 dark:text-[#777F8C]">Execution Runtime:</span>
                                        <span className="text-neutral-800 dark:text-neutral-200">{Math.round(result.execution_time_ms)}ms</span>
                                    </div>
                                    {plan?.confidence !== undefined && plan?.confidence !== null && (
                                        <div className="flex items-center justify-between">
                                            <span className="text-neutral-500 dark:text-[#777F8C]">Planner Confidence:</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{Math.round(plan.confidence * 100)}%</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/40 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-2 text-xs">
                                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                                    <AlertTriangle className="w-3.5 h-3.5" />
                                    <span>Analytical Boundaries & Caveats</span>
                                </div>
                                <p className="text-[11px] text-amber-800 dark:text-amber-200/80 leading-relaxed">
                                    Insights reflect observed mathematical distributions and associations in the active dataset, not causality.
                                </p>
                                {activeMsg?.limitations?.length > 0 && (
                                    <ul className="pt-1 space-y-1 text-[11px] text-amber-800 dark:text-amber-200/90 list-disc pl-4">
                                        {activeMsg.limitations.map((lim, lIdx) => (
                                            <li key={lIdx}>{lim}</li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Precalculated Insights Preview in Chart View */}
                    {viewMode === "chart" && result.formatted_insights?.length > 0 && !selectedElement && (
                        <div className="rounded-2xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50/70 dark:bg-[#11141A] p-4 space-y-2">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-[#8E96A4]">
                                Key Statistical Findings
                            </div>
                            <ul className="space-y-1.5 text-xs text-neutral-700 dark:text-neutral-300">
                                {result.formatted_insights.map((f, i) => (
                                    <li key={i} className="flex items-start justify-between gap-2">
                                        <div className="flex items-start gap-2">
                                            <span className="text-sky-600 dark:text-[#38BDF8] font-bold">•</span>
                                            <span>{f}</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const q = generateContextualInquiry("finding", {
                                                    findingText: f,
                                                    targetColumn: targetCol,
                                                    metricName
                                                });
                                                onAskQuestion(q);
                                            }}
                                            disabled={sending}
                                            className="text-neutral-400 hover:text-sky-600 dark:hover:text-[#38BDF8] shrink-0 cursor-pointer p-0.5"
                                            title="Ask about this finding"
                                        >
                                            <MessageSquare className="w-3.5 h-3.5" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
