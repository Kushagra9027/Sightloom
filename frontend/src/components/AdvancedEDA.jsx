import { Fragment, useEffect, useState } from "react";
import API from "../services/api";

import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine
} from "recharts";

const cardStyle =
    "rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 sm:p-6 shadow-sm transition-all";

function getCorrelationColor(value) {
    if (value === null || value === undefined) {
        return "#1e293b";
    }

    const intensity = Math.abs(value);

    if (value >= 0) {
        return `rgba(6, 182, 212, ${0.15 + intensity * 0.85})`;
    }

    return `rgba(239, 68, 68, ${0.15 + intensity * 0.85})`;
}

function SeverityBadge({ severity, rationale }) {
    const configs = {
        High: {
            bg: "bg-red-950/70",
            text: "text-red-400",
            border: "border-red-800/60",
            dot: "bg-red-500 animate-pulse"
        },
        Moderate: {
            bg: "bg-amber-950/70",
            text: "text-amber-400",
            border: "border-amber-800/60",
            dot: "bg-amber-500"
        },
        Low: {
            bg: "bg-emerald-950/70",
            text: "text-emerald-400",
            border: "border-emerald-800/60",
            dot: "bg-emerald-500"
        }
    };
    const config = configs[severity] || configs.Low;

    return (
        <span
            title={rationale || `Statistical severity: ${severity}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border cursor-help ${config.bg} ${config.text} ${config.border}`}
        >
            <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
            {severity || "Low"}
        </span>
    );
}

function ClassificationBadge({ classification }) {
    if (!classification) return null;

    const isError = classification.toLowerCase().includes("error") || classification.toLowerCase().includes("inconsistency");

    if (isError) {
        return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-amber-950/60 border-amber-800/60 text-amber-300">
                <span>⚠️</span>
                <span>Suspected Data Errors</span>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-cyan-950/60 border-cyan-800/60 text-cyan-300">
            <span>📊</span>
            <span>Valid Extreme Observations (Heavy Tail)</span>
        </span>
    );
}

function HorizontalBoxPlot({ boxPlotData }) {
    const [viewMode, setViewMode] = useState("zoomed"); // "zoomed" | "full"

    if (!boxPlotData) return null;

    const fullData = boxPlotData.full_range || boxPlotData;
    const zoomedData = boxPlotData.zoomed_range || fullData;

    const active = viewMode === "zoomed" ? zoomedData : fullData;
    const { min, lower_whisker, q1, median, q3, upper_whisker, max, mean } = active;

    const range = (max - min) || 1;
    const toPercent = (val) => {
        if (val == null) return 0;
        const clamped = Math.max(min, Math.min(max, val));
        return Math.max(2, Math.min(98, ((clamped - min) / range) * 100));
    };

    const leftWhiskerPct = toPercent(lower_whisker);
    const q1Pct = toPercent(q1);
    const medianPct = toPercent(median);
    const meanPct = toPercent(mean);
    const q3Pct = toPercent(q3);
    const rightWhiskerPct = toPercent(upper_whisker);

    const hasExtremeCompression = fullData.max > (fullData.q3 * 10);

    return (
        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/90 p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-200">Box Plot &amp; Quartiles</span>
                    {hasExtremeCompression && (
                        <div className="flex rounded border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                            <button
                                type="button"
                                onClick={() => setViewMode("zoomed")}
                                className={`px-2.5 py-0.5 rounded transition-colors ${
                                    viewMode === "zoomed"
                                        ? "bg-cyan-500 font-semibold text-slate-950"
                                        : "text-slate-400 hover:text-white"
                                }`}
                            >
                                Zoomed (IQR Focus)
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("full")}
                                className={`px-2.5 py-0.5 rounded transition-colors ${
                                    viewMode === "full"
                                        ? "bg-cyan-500 font-semibold text-slate-950"
                                        : "text-slate-400 hover:text-white"
                                }`}
                            >
                                Full Range (Max: {fullData.max?.toLocaleString()})
                            </button>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-3 text-[11px]">
                    <span className="flex items-center gap-1 text-cyan-400">
                        <span className="inline-block h-2 w-2 rounded-full bg-cyan-400"></span> Median: {median?.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                    </span>
                    <span className="flex items-center gap-1 text-amber-400">
                        <span className="inline-block h-2 w-2 rounded-full bg-amber-400"></span> Mean: {mean?.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                    </span>
                </div>
            </div>

            {/* Context Note for Zoomed Mode */}
            {viewMode === "zoomed" && hasExtremeCompression && (
                <div className="mb-2 text-[11px] text-slate-400 bg-slate-900/60 px-2.5 py-1.5 rounded border border-slate-800/80 flex items-center justify-between">
                    <span>
                        🔍 <strong>Zoomed IQR View</strong>: Scaled to core Tukey fences [{min?.toLocaleString()} to {max?.toLocaleString()}] to resolve severe right-skew compression.
                    </span>
                    {zoomedData.outliers_outside_zoom > 0 && (
                        <span className="text-amber-400 font-mono text-[10px]">
                            {zoomedData.outliers_outside_zoom.toLocaleString()} extreme values truncated
                        </span>
                    )}
                </div>
            )}

            {/* Visual Box Plot Track */}
            <div className="relative my-6 h-12 w-full">
                {/* Horizontal Center Whisker Line */}
                <div
                    className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-slate-600"
                    style={{
                        left: `${leftWhiskerPct}%`,
                        width: `${Math.max(1, rightWhiskerPct - leftWhiskerPct)}%`
                    }}
                />

                {/* Left Whisker End Cap */}
                <div
                    className="absolute top-2 h-8 w-0.5 bg-slate-500"
                    style={{ left: `${leftWhiskerPct}%` }}
                    title={`Lower Fence/Whisker: ${lower_whisker?.toLocaleString()}`}
                />

                {/* Right Whisker End Cap */}
                <div
                    className="absolute top-2 h-8 w-0.5 bg-slate-500"
                    style={{ left: `${rightWhiskerPct}%` }}
                    title={`Upper Fence/Whisker: ${upper_whisker?.toLocaleString()}`}
                />

                {/* The IQR Box (Q1 to Q3) */}
                <div
                    className="absolute top-1 h-10 rounded border border-cyan-500/70 bg-cyan-950/60 backdrop-blur-sm shadow-[0_0_12px_rgba(6,182,212,0.15)]"
                    style={{
                        left: `${q1Pct}%`,
                        width: `${Math.max(2, q3Pct - q1Pct)}%`
                    }}
                    title={`IQR Box [Q1: ${q1?.toLocaleString()} to Q3: ${q3?.toLocaleString()}] (Spread: ${(q3 - q1)?.toLocaleString()})`}
                />

                {/* Median Line (Solid Cyan) */}
                <div
                    className="absolute top-0 h-12 w-1 -translate-x-1/2 bg-cyan-400 shadow-[0_0_8px_rgba(6,182,212,0.9)]"
                    style={{ left: `${medianPct}%` }}
                    title={`Median: ${median?.toLocaleString()}`}
                />

                {/* Mean Line (Dashed Amber) */}
                <div
                    className="absolute top-0 h-12 w-0.5 -translate-x-1/2 border-l-2 border-dashed border-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.7)]"
                    style={{ left: `${meanPct}%` }}
                    title={`Mean: ${mean?.toLocaleString()}`}
                />
            </div>

            {/* Five-Number Summary Legend */}
            <div className="grid grid-cols-5 text-center text-[10px] text-slate-400 pt-1.5 border-t border-slate-800/80">
                <div>
                    <span className="block text-slate-500">{viewMode === "zoomed" ? "Lower Fence" : "Min"}</span>
                    <span className="font-mono text-slate-300">{min?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
                <div>
                    <span className="block text-slate-500">Q1 (25%)</span>
                    <span className="font-mono text-slate-300">{q1?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
                <div>
                    <span className="block text-cyan-400 font-medium">Median</span>
                    <span className="font-mono font-semibold text-cyan-300">{median?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
                <div>
                    <span className="block text-slate-500">Q3 (75%)</span>
                    <span className="font-mono text-slate-300">{q3?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
                <div>
                    <span className="block text-slate-500">{viewMode === "zoomed" ? "Upper Fence" : "Max"}</span>
                    <span className="font-mono text-slate-300">{max?.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
                </div>
            </div>
        </div>
    );
}

function CorrelationHeatmap({ data }) {
    if (!data?.columns?.length) {
        return (
            <p className="text-slate-400">
                {data?.message || "At least two numeric columns are required for correlation analysis."}
            </p>
        );
    }

    return (
        <div className="overflow-x-auto">
            <div
                className="grid gap-1"
                style={{
                    gridTemplateColumns: `120px repeat(${data.columns.length}, minmax(75px, 1fr))`,
                    minWidth: `${120 + data.columns.length * 76}px`
                }}
            >
                <div />

                {data.columns.map((column) => (
                    <div
                        key={column}
                        className="truncate p-2 text-center text-xs text-slate-400"
                        title={column}
                    >
                        {column}
                    </div>
                ))}

                {data.matrix.map((row, rowIndex) => (
                    <Fragment key={`row-group-${rowIndex}`}>
                        <div
                            key={`label-${rowIndex}`}
                            className="flex items-center truncate p-2 text-xs text-slate-300"
                            title={data.columns[rowIndex]}
                        >
                            {data.columns[rowIndex]}
                        </div>

                        {row.map((value, columnIndex) => (
                            <div
                                key={`${rowIndex}-${columnIndex}`}
                                title={`${data.columns[rowIndex]} vs ${data.columns[columnIndex]}: ${value ?? "N/A"}`}
                                className="flex min-h-14 items-center justify-center rounded text-xs font-semibold text-white"
                                style={{ backgroundColor: getCorrelationColor(value) }}
                            >
                                {value ?? "N/A"}
                            </div>
                        ))}
                    </Fragment>
                ))}
            </div>

            <p className="mt-4 text-xs text-slate-500">
                Cyan = positive correlation · Red = negative correlation.
                Values closer to -1 or +1 indicate stronger linear relationships.
            </p>
        </div>
    );
}

export default function AdvancedEDA({ datasetId, analytics = null }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    // Outlier UI State: "iqr" | "zscore" | "compare"
    const [outlierMethod, setOutlierMethod] = useState("iqr");
    const [expandedOutliers, setExpandedOutliers] = useState({});

    // Distribution UI State: track view mode per column ("linear" | "symlog")
    const [chartScales, setChartScales] = useState({});

    const toggleOutlierExpand = (key) => {
        setExpandedOutliers((prev) => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    const toggleScaleMode = (key) => {
        setChartScales((prev) => ({
            ...prev,
            [key]: prev[key] === "symlog" ? "linear" : "symlog"
        }));
    };

    useEffect(() => {
        if (!datasetId) {
            setData(null);
            return;
        }

        // Use filtered analytics supplied by the parent dashboard
        if (analytics) {
            setData(analytics);
            setError("");
            setLoading(false);
            return;
        }

        let cancelled = false;

        const fetchAnalytics = async () => {
            setLoading(true);
            setError("");
            setData(null);

            try {
                const response = await API.get(
                    `/datasets/${datasetId}/advanced-eda`
                );

                if (!cancelled) {
                    setData(response.data.advanced_eda);
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.detail ||
                        "Unable to load advanced analytics."
                    );
                }
            } finally {
                if (!cancelled) {
                    setLoading(false);
                }
            }
        };

        fetchAnalytics();

        return () => {
            cancelled = true;
        };
    }, [datasetId, analytics]);

    if (!datasetId) return null;

    if (loading) {
        return (
            <div className={cardStyle}>
                <p className="animate-pulse text-cyan-400">
                    Generating advanced analytics...
                </p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="rounded-xl border border-red-800 bg-red-950/30 p-5 text-red-300">
                {error}
            </div>
        );
    }

    if (!data) return null;

    return (
        <section className="space-y-7">

            <div>
                <p className="text-sm text-cyan-400 font-semibold tracking-wider">
                    ADVANCED ANALYTICS
                </p>
                <h2 className="mt-2 text-2xl font-bold text-white">
                    Deeper data insights
                </h2>
                <p className="mt-2 text-slate-400">
                    Explore correlations, statistical outlier validation, and symmetric log distributions.
                </p>
            </div>

            {/* Correlation heatmap */}
            <div className={cardStyle}>
                <h3 className="mb-5 text-lg font-semibold text-white">
                    Correlation heatmap
                </h3>

                <CorrelationHeatmap data={data.correlation} />
            </div>

            {/* Outlier Detection Section */}
            <div className={cardStyle}>
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                        <h3 className="text-lg font-bold text-neutral-950 dark:text-white">
                            Outlier Detection &amp; Anomaly Classification
                        </h3>
                        <p className="mt-1 text-xs text-neutral-600 dark:text-slate-400">
                            Severity evaluated using Tukey's documented outer fence rule (3×IQR) and Gaussian Z-Score (|Z| &gt; 3).
                        </p>
                    </div>

                    {/* Method Toggle */}
                    <div className="flex rounded-xl border border-neutral-200 dark:border-slate-700 bg-neutral-100 dark:bg-slate-950 p-1 text-xs font-semibold shadow-sm">
                        <button
                            type="button"
                            onClick={() => setOutlierMethod("iqr")}
                            className={`rounded-lg px-3 py-1.5 transition-all cursor-pointer ${
                                outlierMethod === "iqr"
                                    ? "bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 shadow-sm"
                                    : "text-neutral-600 dark:text-slate-400 hover:text-neutral-950 dark:hover:text-white"
                            }`}
                        >
                            Tukey IQR Method
                        </button>
                        <button
                            type="button"
                            onClick={() => setOutlierMethod("zscore")}
                            className={`rounded-lg px-3 py-1.5 transition-all cursor-pointer ${
                                outlierMethod === "zscore"
                                    ? "bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 shadow-sm"
                                    : "text-neutral-600 dark:text-slate-400 hover:text-neutral-950 dark:hover:text-white"
                            }`}
                        >
                            Z-Score (|Z| &gt; 3)
                        </button>
                        <button
                            type="button"
                            onClick={() => setOutlierMethod("compare")}
                            className={`rounded-lg px-3 py-1.5 transition-all cursor-pointer ${
                                outlierMethod === "compare"
                                    ? "bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 shadow-sm"
                                    : "text-neutral-600 dark:text-slate-400 hover:text-neutral-950 dark:hover:text-white"
                            }`}
                        >
                            Compare Both
                        </button>
                    </div>
                </div>

                {(!data.outliers || data.outliers.length === 0) ? (
                    <p className="text-slate-400">
                        No numeric columns available for outlier analysis.
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm">
                            <thead className="border-b border-neutral-200 dark:border-slate-700 text-neutral-600 dark:text-slate-400 font-semibold text-xs">
                                <tr>
                                    <th className="p-3">Column</th>
                                    <th className="p-3">Classification</th>
                                    <th className="p-3">Statistical Severity</th>
                                    <th className="p-3">Outliers</th>
                                    <th className="p-3">Percentage</th>
                                    <th className="p-3">Tukey Valid Range</th>
                                    <th className="p-3 text-right">Actions</th>
                                </tr>
                            </thead>

                            <tbody>
                                {data.outliers.map((item) => {
                                    const rowKey = `${item.column}-${item.group}`;
                                    const isExpanded = !!expandedOutliers[rowKey];

                                    const iqrData = item.iqr || {
                                        outlier_count: item.outlier_count,
                                        outlier_percentage: item.outlier_percentage,
                                        mild_outlier_count: item.outlier_count,
                                        extreme_outlier_count: 0,
                                        mild_lower_bound: item.lower_bound,
                                        mild_upper_bound: item.upper_bound,
                                        extreme_lower_bound: item.lower_bound,
                                        extreme_upper_bound: item.upper_bound,
                                        severity: item.severity,
                                        sample_outliers: item.sample_outliers
                                    };

                                    const zData = item.zscore || {
                                        outlier_count: 0,
                                        outlier_percentage: 0,
                                        extreme_z_count: 0,
                                        max_z_score: 0,
                                        lower_bound: item.lower_bound,
                                        upper_bound: item.upper_bound,
                                        severity: "Low",
                                        sample_outliers: []
                                    };

                                    const activeData = outlierMethod === "zscore" ? zData : iqrData;

                                    return (
                                        <Fragment key={rowKey}>
                                            <tr className="border-b border-neutral-100 dark:border-slate-800 hover:bg-neutral-50 dark:hover:bg-slate-800/40 transition-colors">
                                                <td className="p-3 font-semibold text-neutral-900 dark:text-white">
                                                    <div>{item.column}</div>
                                                    {item.group && item.group !== "All records" && (
                                                        <div className="text-xs text-neutral-500 dark:text-slate-500">{item.group}</div>
                                                    )}
                                                </td>

                                                <td className="p-3">
                                                    <ClassificationBadge classification={item.classification} />
                                                </td>

                                                <td className="p-3">
                                                    <SeverityBadge
                                                        severity={item.severity}
                                                        rationale={item.severity_rationale}
                                                    />
                                                </td>

                                                <td className="p-3 text-amber-400 font-semibold font-mono">
                                                    {outlierMethod === "compare" ? (
                                                        <div className="flex flex-col text-xs">
                                                            <span>IQR: {iqrData.outlier_count?.toLocaleString()}</span>
                                                            <span className="text-purple-400">Z-Score: {zData.outlier_count?.toLocaleString()}</span>
                                                        </div>
                                                    ) : (
                                                        activeData.outlier_count?.toLocaleString()
                                                    )}
                                                </td>

                                                <td className="p-3">
                                                    {outlierMethod === "compare" ? (
                                                        <div className="flex flex-col text-xs font-mono">
                                                            <span>IQR: {iqrData.outlier_percentage}%</span>
                                                            <span className="text-purple-400">Z-Score: {zData.outlier_percentage}%</span>
                                                        </div>
                                                    ) : (
                                                        `${activeData.outlier_percentage ?? 0}%`
                                                    )}
                                                </td>

                                                <td className="p-3 text-xs font-mono text-slate-300">
                                                    {outlierMethod === "compare" ? (
                                                        <div className="flex flex-col text-[11px]">
                                                            <span>IQR: [{iqrData.mild_lower_bound?.toLocaleString()} to {iqrData.mild_upper_bound?.toLocaleString()}]</span>
                                                            <span className="text-purple-300">Z-Score: [{zData.lower_bound?.toLocaleString()} to {zData.upper_bound?.toLocaleString()}]</span>
                                                        </div>
                                                    ) : (
                                                        outlierMethod === "zscore"
                                                            ? `[${zData.lower_bound?.toLocaleString()} to ${zData.upper_bound?.toLocaleString()}]`
                                                            : `[${iqrData.mild_lower_bound?.toLocaleString()} to ${iqrData.mild_upper_bound?.toLocaleString()}]`
                                                    )}
                                                </td>

                                                <td className="p-3 text-right">
                                                    <button
                                                        type="button"
                                                        onClick={() => toggleOutlierExpand(rowKey)}
                                                        className="inline-flex items-center gap-1 rounded bg-slate-800 px-3 py-1 text-xs font-medium text-cyan-400 hover:bg-slate-700 hover:text-cyan-300"
                                                    >
                                                        <span>{isExpanded ? "Hide" : "Records"}</span>
                                                        <span className="text-[10px]">{isExpanded ? "▲" : "▼"}</span>
                                                    </button>
                                                </td>
                                            </tr>

                                            {/* Expandable Outlier Records View */}
                                            {isExpanded && (
                                                <tr className="bg-slate-950/80 border-b border-slate-800">
                                                    <td colSpan={7} className="p-4">
                                                        <div className="space-y-4">
                                                            {/* Rationale and rule explanation */}
                                                            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3 text-xs space-y-2">
                                                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                                                                    <span className="font-semibold text-slate-200">
                                                                        Documented Statistical Assessment ({item.column}):
                                                                    </span>
                                                                    <span className="text-slate-400">
                                                                        Total Rows: <strong>{item.sample_size?.toLocaleString()}</strong>
                                                                    </span>
                                                                </div>

                                                                <p className="text-slate-300 leading-relaxed">
                                                                    {item.severity_rationale}
                                                                </p>

                                                                {/* Tukey Fences & Robust MAD Breakdown */}
                                                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[11px] pt-1">
                                                                    <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
                                                                        <span className="text-slate-400 font-semibold block">Tukey Mild (1.5×IQR):</span>
                                                                        <span className="font-mono text-cyan-300">
                                                                            [{iqrData.mild_lower_bound?.toLocaleString()} to {iqrData.mild_upper_bound?.toLocaleString()}]
                                                                        </span>
                                                                        <span className="text-slate-500 block mt-0.5">
                                                                            {iqrData.mild_outlier_count?.toLocaleString()} mild outliers
                                                                        </span>
                                                                    </div>

                                                                    <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
                                                                        <span className="text-slate-400 font-semibold block">Tukey Extreme (3.0×IQR):</span>
                                                                        <span className="font-mono text-amber-300">
                                                                            [{iqrData.extreme_lower_bound?.toLocaleString()} to {iqrData.extreme_upper_bound?.toLocaleString()}]
                                                                        </span>
                                                                        <span className="text-slate-500 block mt-0.5">
                                                                            {iqrData.extreme_outlier_count?.toLocaleString()} extreme outliers
                                                                        </span>
                                                                    </div>

                                                                    <div className="rounded border border-slate-800 bg-slate-950/60 p-2">
                                                                        <span className="text-slate-400 font-semibold block">Robust Modified Z (MAD):</span>
                                                                        <span className="font-mono text-purple-300">
                                                                            {item.mad_zscore?.outlier_count?.toLocaleString() ?? 0} outliers (|M| &gt; 3.5)
                                                                        </span>
                                                                        <span className="text-slate-500 block mt-0.5">
                                                                            Median: {item.mad_zscore?.median?.toLocaleString() ?? "-"}, MAD: {item.mad_zscore?.mad?.toLocaleString() ?? "-"}
                                                                        </span>
                                                                    </div>
                                                                </div>

                                                                {/* Suspected Data Errors Section */}
                                                                {item.suspected_errors && item.suspected_errors.length > 0 && (
                                                                    <div className="rounded border border-amber-900/60 bg-amber-950/30 p-2.5 text-[11px] space-y-1">
                                                                        <span className="font-semibold text-amber-300 block flex items-center gap-1">
                                                                            <span>⚠️</span> Potential Data Errors Distinguished from Heavy Tails:
                                                                        </span>
                                                                        {item.suspected_errors.map((err, errIdx) => (
                                                                            <p key={errIdx} className="text-amber-200/90 pl-3 border-l-2 border-amber-500/50">
                                                                                <strong>{err.type}</strong> ({err.count} records): {err.description}
                                                                            </p>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Outlier Data Points List */}
                                                            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-3">
                                                                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                                                                    <span>Sample Outlier Values (Top {activeData.sample_outliers?.length || 0}):</span>
                                                                    <span>Total Outlier Count: <strong className="text-amber-400 font-mono">{activeData.outlier_count?.toLocaleString()}</strong></span>
                                                                </div>

                                                                {(!activeData.sample_outliers || activeData.sample_outliers.length === 0) ? (
                                                                    <p className="text-xs text-slate-500">
                                                                        No individual outlier values fell outside the computed bounds.
                                                                    </p>
                                                                ) : (
                                                                    <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1">
                                                                        {activeData.sample_outliers.map((val, idx) => (
                                                                            <span
                                                                                key={idx}
                                                                                className="inline-block px-2.5 py-1 rounded bg-red-950/70 border border-red-800/80 text-red-300 font-mono text-xs"
                                                                            >
                                                                                {val?.toLocaleString()}
                                                                            </span>
                                                                        ))}
                                                                        {activeData.outlier_count > activeData.sample_outliers.length && (
                                                                            <span className="text-xs text-slate-400 self-center pl-2 italic">
                                                                                + {activeData.outlier_count - activeData.sample_outliers.length} additional outliers
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Distribution analysis with Box Plot, Symlog & Reference Lines */}
            <div>
                <div className="mb-4">
                    <h3 className="text-xl font-bold text-neutral-950 dark:text-white">
                        Distribution Analysis
                    </h3>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-slate-400">
                        Histograms with Mean/Median reference lines, Skewness, Kurtosis, Symmetric Log (symlog) scaling, and dual-range Box Plots.
                    </p>
                </div>

                {(!data.distributions || data.distributions.length === 0) ? (
                    <div className={cardStyle}>
                        No numeric distributions available.
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        {data.distributions.map((item) => {
                            const cardKey = `${item.column}-${item.group}`;
                            const isSymlog = chartScales[cardKey] === "symlog";

                            // Choose dataset based on scale mode
                            const chartData = (isSymlog && item.symlog_histogram)
                                ? item.symlog_histogram
                                : (item.histogram || []);

                            // Find nearest bin for Mean & Median ReferenceLines
                            const meanBin = chartData.find(
                                (b) => isSymlog
                                    ? (item.mean >= b.orig_start && item.mean <= b.orig_end)
                                    : (item.mean >= b.bin_start && item.mean <= b.bin_end)
                            )?.bin_start;

                            const medianBin = chartData.find(
                                (b) => isSymlog
                                    ? (item.median >= b.orig_start && item.median <= b.orig_end)
                                    : (item.median >= b.bin_start && item.median <= b.bin_end)
                            )?.bin_start;

                            return (
                                <div key={cardKey} className={cardStyle}>
                                    {/* Header & Symlog Scale Toggle */}
                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                                        <div>
                                            <h4 className="font-semibold text-cyan-400 text-base">
                                                {item.column}
                                            </h4>
                                            <p className="text-xs text-slate-400">
                                                {item.group} · {item.sample_size.toLocaleString()} observations
                                            </p>
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => toggleScaleMode(cardKey)}
                                                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                                                    isSymlog
                                                        ? "border-purple-500 bg-purple-500/20 text-purple-300 font-semibold"
                                                        : "border-slate-700 bg-slate-950 text-slate-400 hover:text-white"
                                                }`}
                                            >
                                                {isSymlog
                                                    ? `✓ ${item.log_scale_title || "Symmetric Log (symlog)"}`
                                                    : "Enable Symmetric Log (symlog)"}
                                            </button>
                                        </div>
                                    </div>

                                    {/* Mathematical Log Explanation Note */}
                                    {isSymlog && (
                                        <div className="mb-3 rounded-lg border border-purple-800/60 bg-purple-950/30 p-2.5 text-xs text-purple-200/90 leading-relaxed">
                                            <p>
                                                📐 <strong>{item.log_scale_title}</strong>: {item.log_scale_explanation}
                                            </p>
                                        </div>
                                    )}

                                    {/* Statistical Metrics Grid: Mean, Median, Skewness, Kurtosis */}
                                    <div className="mb-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                                            <p className="text-slate-500">Mean</p>
                                            <p className="mt-0.5 font-mono font-semibold text-amber-400">
                                                {item.mean != null
                                                    ? item.mean.toLocaleString(undefined, { maximumFractionDigits: 1 })
                                                    : "N/A"}
                                            </p>
                                        </div>

                                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                                            <p className="text-slate-500">Median</p>
                                            <p className="mt-0.5 font-mono font-semibold text-cyan-400">
                                                {item.median != null
                                                    ? item.median.toLocaleString(undefined, { maximumFractionDigits: 1 })
                                                    : "N/A"}
                                            </p>
                                        </div>

                                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                                            <p className="text-slate-500">Skewness</p>
                                            <p className="mt-0.5 font-mono font-semibold text-white">
                                                {item.skewness != null ? item.skewness : "N/A"}
                                            </p>
                                            <span className="text-[10px] text-slate-400">
                                                {item.distribution_shape}
                                            </span>
                                        </div>

                                        <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                                            <p className="text-slate-500">Kurtosis</p>
                                            <p className="mt-0.5 font-mono font-semibold text-white">
                                                {item.kurtosis != null ? item.kurtosis : "N/A"}
                                            </p>
                                            <span className="text-[10px] text-slate-400">
                                                {item.tail_shape || "Excess kurtosis"}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Histogram Reference Lines Legend */}
                                    <div className="mb-2 flex items-center justify-end gap-4 text-[11px]">
                                        <span className="flex items-center gap-1.5 text-amber-400">
                                            <span className="inline-block h-0.5 w-3 bg-amber-400 border-t border-dashed border-amber-400" />
                                            Mean ({item.mean?.toLocaleString(undefined, { maximumFractionDigits: 1 })})
                                        </span>
                                        <span className="flex items-center gap-1.5 text-cyan-400">
                                            <span className="inline-block h-0.5 w-3 bg-cyan-400 border-t border-dashed border-cyan-400" />
                                            Median ({item.median?.toLocaleString(undefined, { maximumFractionDigits: 1 })})
                                        </span>
                                    </div>

                                    {/* Histogram Chart with Reference Lines */}
                                    <div className="h-64 w-full">
                                        <ResponsiveContainer width="100%" height="100%">
                                            <BarChart data={chartData}>
                                                <CartesianGrid
                                                    strokeDasharray="3 3"
                                                    stroke="#334155"
                                                />

                                                <XAxis
                                                    dataKey="bin_start"
                                                    stroke="#94a3b8"
                                                    tick={{ fontSize: 10 }}
                                                    tickFormatter={(val) => {
                                                        if (isSymlog) {
                                                            const match = chartData.find(b => b.bin_start === val);
                                                            if (match && match.orig_start != null) {
                                                                return match.orig_start.toLocaleString();
                                                            }
                                                        }
                                                        return typeof val === "number" ? val.toLocaleString() : val;
                                                    }}
                                                />

                                                <YAxis
                                                    stroke="#94a3b8"
                                                    allowDecimals={false}
                                                    label={{
                                                        value: "Frequency",
                                                        angle: -90,
                                                        position: "insideLeft",
                                                        fill: "#64748b",
                                                        fontSize: 10
                                                    }}
                                                />

                                                <Tooltip
                                                    contentStyle={{
                                                        backgroundColor: "#0f172a",
                                                        border: "1px solid #334155",
                                                        borderRadius: "8px"
                                                    }}
                                                    formatter={(val, name, payload) => [
                                                        `${payload.payload.count.toLocaleString()} observations`,
                                                        "Frequency"
                                                    ]}
                                                    labelFormatter={(value, items) => {
                                                        const p = items?.[0]?.payload;
                                                        if (isSymlog && p && p.orig_start != null) {
                                                            return `Original range: [${p.orig_start.toLocaleString()} to ${p.orig_end.toLocaleString()}] (symlog: ${p.bin_start})`;
                                                        }
                                                        return `Bin starts: ${value}`;
                                                    }}
                                                />

                                                {/* Mean Reference Line */}
                                                {meanBin !== undefined && (
                                                    <ReferenceLine
                                                        x={meanBin}
                                                        stroke="#f59e0b"
                                                        strokeWidth={2}
                                                        strokeDasharray="4 4"
                                                    />
                                                )}

                                                {/* Median Reference Line */}
                                                {medianBin !== undefined && (
                                                    <ReferenceLine
                                                        x={medianBin}
                                                        stroke="#06b6d4"
                                                        strokeWidth={2}
                                                        strokeDasharray="4 4"
                                                    />
                                                )}

                                                <Bar
                                                    dataKey="count"
                                                    fill={isSymlog ? "#a855f7" : "#06b6d4"}
                                                    radius={[4, 4, 0, 0]}
                                                />
                                            </BarChart>
                                        </ResponsiveContainer>
                                    </div>

                                    {/* Parallel Box Plot with Zoomed & Full-Range Views */}
                                    <HorizontalBoxPlot boxPlotData={item.box_plot} />
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Chart recommendations */}
            <div className={cardStyle}>
                <h3 className="mb-5 text-lg font-semibold text-white">
                    Recommended visualizations
                </h3>

                {(!data.recommendations || data.recommendations.length === 0) ? (
                    <p className="text-slate-400">
                        No chart recommendations available.
                    </p>
                ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {data.recommendations.map((item, index) => (
                            <div
                                key={`${item.chart}-${index}`}
                                className="rounded-lg border border-slate-800 bg-slate-950 p-4"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <h4 className="font-semibold capitalize text-cyan-400">
                                        {(item.chart || "").replace(/_/g, " ")}
                                    </h4>

                                    <span className="text-xs text-slate-500">
                                        {item.columns?.length || 0} column(s)
                                    </span>
                                </div>

                                <p className="mt-2 text-sm text-slate-300">
                                    {item.reason}
                                </p>

                                <p className="mt-3 text-xs text-slate-500">
                                    Columns: {item.columns ? item.columns.join(", ") : ""}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </div>

        </section>
    );
}
