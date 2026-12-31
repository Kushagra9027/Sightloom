import React, { useState, useEffect, useMemo } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    ResponsiveContainer,
    AreaChart,
    BarChart,
    ScatterChart,
    Area,
    Bar,
    Scatter,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Brush,
    ReferenceLine
} from "recharts";
import HyperChartCard from "./hypercharts/HyperChartCard";
import { CHART_SURFACE, formatCompactNumber, formatValueWithContext } from "./hypercharts/chartTheme";
import { queryDatasetExploration, updateDatasetOverrides, formatApiError } from "../../services/api";

function formatTrendDate(dateStr, granularity) {
    if (!dateStr) return "";
    if (granularity === "year") return dateStr;
    if (granularity === "quarter") return dateStr.replace(/(\d{4})Q(\d)/, "$1 Q$2");
    if (granularity === "month") {
        const parts = dateStr.split("-");
        if (parts.length >= 2) {
            const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
            const m = parseInt(parts[1], 10);
            return `${months[m - 1] || parts[1]} ${parts[0]}`;
        }
        return dateStr;
    }
    if (granularity === "week") return dateStr;
    try {
        const d = new Date(dateStr);
        if (!isNaN(d.getTime())) {
            return `${d.toLocaleString("en", { month: "short" })} ${d.getDate()}`;
        }
    } catch { /* ignore */ }
    return dateStr;
}

function TrendTooltip({ active, payload, label, granularity, metricCol, aggregation }) {
    if (!active || !payload?.length) return null;
    const pt = payload[0];
    return (
        <div style={{ ...CHART_SURFACE.tooltipContainer, minWidth: 190 }}>
            <div className="text-[11px] font-sans text-neutral-500 dark:text-neutral-400 mb-1">
                {formatTrendDate(label, granularity)}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
                {formatValueWithContext(pt.value, metricCol)}
            </div>
            <div className="text-[10px] font-sans text-neutral-500 dark:text-neutral-400 mt-0.5">
                {metricCol} · {aggregation?.toUpperCase()}
            </div>
            {pt.payload?.count != null && (
                <div className="text-[10px] font-mono tabular-nums text-neutral-400 mt-0.5">
                    {pt.payload.count.toLocaleString()} rows in period
                </div>
            )}
        </div>
    );
}

function StatsRibbon({ summary }) {
    if (!summary) return null;
    const directionIcon = summary.direction === "upward" ? "↑" : summary.direction === "downward" ? "↓" : "→";
    const directionClass =
        summary.direction === "upward"
            ? "text-emerald-600 dark:text-emerald-400"
            : summary.direction === "downward"
              ? "text-rose-600 dark:text-rose-400"
              : "text-neutral-500 dark:text-neutral-400";

    return (
        <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 rounded-xl border border-neutral-200/90 dark:border-[#1A202C] bg-white dark:bg-[#0B0E14] text-xs shadow-2xs">
            {[
                {
                    label: "Periods",
                    value:
                        summary.total_periods != null
                            ? `${summary.displayed_periods?.toLocaleString()} / ${summary.total_periods?.toLocaleString()}`
                            : summary.period_count?.toLocaleString()
                },
                { label: "Min", value: formatValueWithContext(summary.overall_min, "") },
                { label: "Max", value: formatValueWithContext(summary.overall_max, "") },
                { label: "Mean", value: formatValueWithContext(summary.overall_mean, "") },
                { label: "Range", value: `${summary.start_period} → ${summary.end_period}` }
            ].map(({ label, value }) => (
                <div key={label} className="flex items-center gap-1.5">
                    <span className="font-sans text-neutral-500 dark:text-neutral-400">{label}:</span>
                    <span className="font-mono tabular-nums text-neutral-900 dark:text-neutral-100 font-semibold">
                        {value ?? "—"}
                    </span>
                </div>
            ))}
            <div className="flex items-center gap-1.5 ml-auto">
                <span className="font-sans text-neutral-500 dark:text-neutral-400">Trend:</span>
                <span className={`font-bold font-mono text-xs uppercase ${directionClass}`}>
                    {directionIcon} {summary.direction}
                </span>
            </div>
        </div>
    );
}

const CHART_TYPES = [
    { id: "area", label: "Area" },
    { id: "bar", label: "Bar" },
    { id: "scatter", label: "Scatter" }
];

export default function TrendsTab({
    datasetId,
    profile,
    activeFilters = {},
    cleaningSteps = [],
    filteredRowCount = null,
    onApplyFilter,
    onRefresh,
    onNavigateTab,
    onOpenCalculation
}) {
    const columns = useMemo(() => profile?.columns || [], [profile]);

    const { temporalCols, numericCols, categoricalCols } = useMemo(() => {
        const time = [];
        const num = [];
        const cat = [];
        columns.forEach((c) => {
            if (c.semantic_type === "temporal" || c.semantic_type === "datetime" || c.role === "date") {
                time.push(c.column);
            } else if (c.semantic_type === "numeric") {
                num.push(c.column);
            } else if (c.semantic_type === "categorical" || c.semantic_type === "binary") {
                cat.push(c.column);
            }
        });
        return { temporalCols: time, numericCols: num, categoricalCols: cat };
    }, [columns]);

    const hasTemporalData = temporalCols.length > 0;
    const hasNumericData = numericCols.length > 0;

    const [dateCol, setDateCol] = useState(temporalCols[0] || "");
    const [metricCol, setMetricCol] = useState(numericCols[0] || "");
    const [granularity, setGranularity] = useState("month");
    const [aggregation, setAggregation] = useState("mean");
    const [chartType, setChartType] = useState("area");
    const [movingAverage, setMovingAverage] = useState(0);
    const [compareMode, setCompareMode] = useState("");
    const [splitBy, setSplitBy] = useState("");
    const [brushRange, setBrushRange] = useState(null);
    const [overrideDateCol, setOverrideDateCol] = useState(columns[0]?.column || "");
    const [savingDateRole, setSavingDateRole] = useState(false);

    const [trendData, setTrendData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    useEffect(() => {
        if (temporalCols.length && !temporalCols.includes(dateCol)) {
            setDateCol(temporalCols[0]);
        }
    }, [temporalCols, dateCol]);

    useEffect(() => {
        if (numericCols.length && !numericCols.includes(metricCol)) {
            setMetricCol(numericCols[0]);
        }
    }, [numericCols, metricCol]);

    useEffect(() => {
        if (!datasetId || !hasTemporalData || !hasNumericData || !dateCol || !metricCol) return;
        let isMounted = true;
        setLoading(true);
        setError("");

        queryDatasetExploration(datasetId, {
            query_type: "trend",
            date_column: dateCol,
            metric_column: metricCol,
            granularity,
            aggregation,
            moving_average: movingAverage || undefined,
            compare_mode: compareMode || undefined,
            split_by: splitBy || undefined,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setTrendData(res.data);
            })
            .catch((err) => {
                if (isMounted) setError(formatApiError(err, "Failed to aggregate temporal trend."));
            })
            .finally(() => {
                if (isMounted) setLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [datasetId, hasTemporalData, hasNumericData, dateCol, metricCol, granularity, aggregation, movingAverage, compareMode, splitBy, activeFilters, cleaningSteps]);

    const dataPoints = trendData?.data_points || [];
    const summary = trendData?.summary || null;

    const xTickInterval = useMemo(() => {
        const n = dataPoints.length;
        if (n <= 10) return 0;
        return Math.max(1, Math.floor(n / 10) - 1);
    }, [dataPoints.length]);

    if (!hasTemporalData) {
        return (
            <div className="p-6 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0B0E14] text-center max-w-xl mx-auto space-y-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center mx-auto text-cyan-600 dark:text-cyan-400">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                </div>
                <div>
                    <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white">
                        No Temporal Features Detected
                    </h3>
                    <p className="text-xs font-sans text-neutral-500 dark:text-neutral-400 mt-1 max-w-sm mx-auto">
                        This dataset does not contain calendar dates or timestamps. Chronological trendlines require at least one temporal dimension.
                    </p>
                </div>
                {columns.length > 0 && datasetId && (
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                        <span className="text-neutral-500">Choose a column to treat as a date:</span>
                        <GlassSelect
                            value={overrideDateCol || columns[0]?.column || ""}
                            onChange={(e) => setOverrideDateCol(e.target.value)}
                            className="h-8 px-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-transparent text-xs font-mono"
                        >
                            {columns.map((c) => (
                                <option key={c.column} value={c.column}>{c.column}</option>
                            ))}
                        </GlassSelect>
                        <button
                            type="button"
                            disabled={savingDateRole}
                            onClick={async () => {
                                const target = overrideDateCol || columns[0]?.column;
                                if (!target) return;
                                setSavingDateRole(true);
                                try {
                                    await updateDatasetOverrides(datasetId, { role_overrides: { [target]: "date" } });
                                    onRefresh?.();
                                } finally {
                                    setSavingDateRole(false);
                                }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                        >
                            {savingDateRole ? "Applying..." : "Use as Date"}
                        </button>
                    </div>
                )}
                {onNavigateTab && (
                    <div className="pt-2 flex items-center justify-center gap-2">
                        <button
                            type="button"
                            onClick={() => onNavigateTab("distributions")}
                            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold cursor-pointer transition shadow-2xs"
                        >
                            View Distributions →
                        </button>
                        <button
                            type="button"
                            onClick={() => onNavigateTab("profile")}
                            className="px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 cursor-pointer transition"
                        >
                            Inspect Schema
                        </button>
                    </div>
                )}
            </div>
        );
    }

    if (!hasNumericData) {
        return (
            <div className="p-6 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0B0E14] text-center max-w-xl mx-auto space-y-3">
                <h3 className="font-display text-sm font-bold text-neutral-900 dark:text-white">
                    No Quantitative Measures for Trend Analysis
                </h3>
                <p className="text-xs font-sans text-neutral-500 dark:text-neutral-400">
                    Temporal analysis requires continuous numeric values to compute rate of change over time.
                </p>
            </div>
        );
    }

    const selectCls =
        "rounded-lg border border-neutral-200 dark:border-[#1E2535] bg-neutral-50 dark:bg-[#111622] px-2.5 py-1 text-xs text-neutral-900 dark:text-white font-sans cursor-pointer focus:outline-none focus:ring-1 focus:ring-cyan-500";

    return (
        <div className="space-y-3">
            {/* Control Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-xl border border-neutral-200/90 dark:border-[#1A202C] bg-white dark:bg-[#0B0E14] shadow-2xs text-xs">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                        <span className="font-sans text-neutral-500 dark:text-neutral-400">Date:</span>
                        <GlassSelect value={dateCol} onChange={(e) => setDateCol(e.target.value)} className={selectCls}>
                            {temporalCols.map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </GlassSelect>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="font-sans text-neutral-500 dark:text-neutral-400">Metric:</span>
                        <GlassSelect value={metricCol} onChange={(e) => setMetricCol(e.target.value)} className={selectCls}>
                            {numericCols.map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </GlassSelect>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="font-sans text-neutral-500 dark:text-neutral-400">Interval:</span>
                        <GlassSelect value={granularity} onChange={(e) => setGranularity(e.target.value)} className={selectCls}>
                            <option value="hour">Hourly</option>
                            <option value="day">Daily</option>
                            <option value="week">Weekly</option>
                            <option value="month">Monthly</option>
                            <option value="quarter">Quarterly</option>
                            <option value="year">Annual</option>
                        </GlassSelect>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="font-sans text-neutral-500 dark:text-neutral-400">Aggregation:</span>
                        <GlassSelect value={aggregation} onChange={(e) => setAggregation(e.target.value)} className={selectCls}>
                            <option value="mean">Mean</option>
                            <option value="sum">Sum</option>
                            <option value="median">Median</option>
                            <option value="count">Count</option>
                            <option value="min">Min</option>
                            <option value="max">Max</option>
                        </GlassSelect>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="font-sans text-neutral-500 dark:text-neutral-400">MA:</span>
                        <GlassSelect value={movingAverage} onChange={(e) => setMovingAverage(Number(e.target.value))} className={selectCls}>
                            <option value={0}>Off</option>
                            <option value={3}>3-period</option>
                            <option value={7}>7-period</option>
                            <option value={14}>14-period</option>
                        </GlassSelect>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="font-sans text-neutral-500 dark:text-neutral-400">Compare:</span>
                        <GlassSelect value={compareMode} onChange={(e) => setCompareMode(e.target.value)} className={selectCls}>
                            <option value="">None</option>
                            <option value="prev_period">Prev Period</option>
                            <option value="prev_year">Prev Year</option>
                        </GlassSelect>
                    </div>
                    {categoricalCols.length > 0 && (
                        <div className="flex items-center gap-1.5">
                            <span className="font-sans text-neutral-500 dark:text-neutral-400">Split:</span>
                            <GlassSelect value={splitBy} onChange={(e) => setSplitBy(e.target.value)} className={selectCls}>
                                <option value="">None</option>
                                {categoricalCols.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </GlassSelect>
                        </div>
                    )}
                </div>

                {/* Chart type toggle */}
                <div className="flex items-center gap-1 p-0.5 rounded-lg border border-neutral-200 dark:border-[#1E2535] bg-neutral-100 dark:bg-[#111622]">
                    {CHART_TYPES.map((ct) => (
                        <button
                            key={ct.id}
                            type="button"
                            onClick={() => setChartType(ct.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all cursor-pointer ${
                                chartType === ct.id
                                    ? "bg-white dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 shadow-2xs ring-1 ring-cyan-500/30"
                                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200"
                            }`}
                        >
                            {ct.label}
                        </button>
                    ))}
                </div>
            </div>

            {summary && !loading && <StatsRibbon summary={summary} />}

            {summary?.is_constant && (
                <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs font-sans text-amber-700 dark:text-amber-300">
                    <span className="font-bold">Notice:</span>
                    <span>{summary.message}</span>
                </div>
            )}

            <HyperChartCard
                title={`${aggregation.charAt(0).toUpperCase() + aggregation.slice(1)} of ${metricCol}`}
                subtitle={`Grouped by ${granularity} · date column: ${dateCol}${summary?.gap_count ? ` · ${summary.gap_count} missing period(s) shown as gaps` : ""}`}
                badge="TIME SERIES"
                statValue={summary?.overall_mean != null ? formatValueWithContext(summary.overall_mean, metricCol) : undefined}
                statLabel={summary ? `${summary.start_period} → ${summary.end_period}` : undefined}
                data={dataPoints}
                loading={loading}
                onInspectCalculation={onOpenCalculation ? () => onOpenCalculation({
                    title: `Trend: ${aggregation}(${metricCol}) by ${granularity}`,
                    queryType: "trend",
                    xColumn: dateCol,
                    metricColumn: metricCol,
                    aggregation,
                    splitBy: splitBy || undefined,
                    filters: activeFilters,
                    cleaningSteps,
                    rowsBefore: profile?.total_rows,
                    rowsAfter: filteredRowCount ?? profile?.total_rows
                }) : undefined}
            >
                {error ? (
                    <div className="py-8 text-center text-xs text-rose-500">{error}</div>
                ) : (
                    <div className="w-full" style={{ height: 350, minHeight: 350 }}>
                        <ResponsiveContainer width="100%" height={350}>
                            {chartType === "bar" ? (
                                <BarChart data={dataPoints} margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
                                    <defs>
                                        <linearGradient id="trendsBarGrad" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.95} />
                                            <stop offset="100%" stopColor="#0891B2" stopOpacity={0.45} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SURFACE.gridStroke} vertical={false} />
                                    <XAxis
                                        dataKey="date"
                                        tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                        angle={-28}
                                        textAnchor="end"
                                        interval={xTickInterval}
                                        tickFormatter={(v) => formatTrendDate(v, granularity)}
                                        height={45}
                                    />
                                    <YAxis
                                        tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                        tickFormatter={formatCompactNumber}
                                        width={55}
                                    />
                                    <Tooltip content={<TrendTooltip granularity={granularity} metricCol={metricCol} aggregation={aggregation} />} />
                                    {dataPoints.length > 20 && (
                                        <Brush
                                            dataKey="date"
                                            height={18}
                                            stroke="var(--chart-1)"
                                            fill="transparent"
                                            travellerWidth={6}
                                            tickFormatter={(v) => formatTrendDate(v, granularity)}
                                            onChange={(range) => {
                                                if (range && range.startIndex != null && range.endIndex != null) {
                                                    const s = dataPoints[range.startIndex]?.date;
                                                    const e = dataPoints[range.endIndex]?.date;
                                                    if (s && e) setBrushRange({ start: s, end: e });
                                                }
                                            }}
                                        />
                                    )}
                                    <Bar dataKey="value" fill="url(#trendsBarGrad)" radius={[4, 4, 0, 0]} maxBarSize={40} />
                                </BarChart>
                            ) : chartType === "scatter" ? (
                                <ScatterChart margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SURFACE.gridStroke} />
                                    <XAxis
                                        dataKey="date"
                                        type="category"
                                        name="Period"
                                        tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                        interval={xTickInterval}
                                        angle={-28}
                                        textAnchor="end"
                                        tickFormatter={(v) => formatTrendDate(v, granularity)}
                                        height={45}
                                    />
                                    <YAxis
                                        dataKey="value"
                                        name={metricCol}
                                        tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                        tickFormatter={formatCompactNumber}
                                        width={55}
                                    />
                                    <Tooltip content={<TrendTooltip granularity={granularity} metricCol={metricCol} aggregation={aggregation} />} />
                                    <Scatter data={dataPoints} fill="var(--chart-1)" opacity={0.8} />
                                </ScatterChart>
                            ) : (
                                <AreaChart data={dataPoints} margin={{ top: 10, right: 20, left: 0, bottom: 40 }}>
                                    <defs>
                                        <linearGradient id="trendsCyanGradient" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.35} />
                                            <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.0} />
                                        </linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" stroke={CHART_SURFACE.gridStroke} vertical={false} />
                                    <XAxis
                                        dataKey="date"
                                        tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                        angle={-28}
                                        textAnchor="end"
                                        interval={xTickInterval}
                                        tickFormatter={(v) => formatTrendDate(v, granularity)}
                                        height={45}
                                    />
                                    <YAxis
                                        tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                        tickFormatter={formatCompactNumber}
                                        width={55}
                                    />
                                    <Tooltip content={<TrendTooltip granularity={granularity} metricCol={metricCol} aggregation={aggregation} />} />
                                    {dataPoints.length > 20 && (
                                        <Brush
                                            dataKey="date"
                                            height={18}
                                            stroke="var(--chart-1)"
                                            fill="transparent"
                                            travellerWidth={6}
                                            tickFormatter={(v) => formatTrendDate(v, granularity)}
                                            onChange={(range) => {
                                                if (range && range.startIndex != null && range.endIndex != null) {
                                                    const s = dataPoints[range.startIndex]?.date;
                                                    const e = dataPoints[range.endIndex]?.date;
                                                    if (s && e) setBrushRange({ start: s, end: e });
                                                }
                                            }}
                                        />
                                    )}
                                    {summary?.overall_mean != null && (
                                        <ReferenceLine
                                            y={summary.overall_mean}
                                            stroke="#64748B"
                                            strokeDasharray="4 4"
                                            strokeWidth={1}
                                            label={{
                                                value: `avg ${formatCompactNumber(summary.overall_mean)}`,
                                                fill: "#64748B",
                                                fontSize: 10,
                                                fontFamily: "'JetBrains Mono', monospace",
                                                position: "insideTopRight"
                                            }}
                                        />
                                    )}
                                    <Area
                                        type="monotone"
                                        dataKey="value"
                                        connectNulls={false}
                                        stroke="var(--chart-1)"
                                        strokeWidth={2.5}
                                        fillOpacity={1}
                                        fill="url(#trendsCyanGradient)"
                                        dot={dataPoints.length <= 40 ? { r: 2.5, fill: "var(--chart-1)", strokeWidth: 0 } : false}
                                        activeDot={{ r: 5, fill: "var(--chart-1)", stroke: "#FFFFFF", strokeWidth: 2 }}
                                        isAnimationActive={dataPoints.length <= 300}
                                    />
                                    {movingAverage > 0 && (
                                        <Area
                                            type="monotone"
                                            dataKey="ma"
                                            connectNulls={false}
                                            stroke="#F59E0B"
                                            strokeWidth={2}
                                            strokeDasharray="4 3"
                                            fill="none"
                                            dot={false}
                                        />
                                    )}
                                    {compareMode && (
                                        <Area
                                            type="monotone"
                                            dataKey="prev_value"
                                            connectNulls={false}
                                            stroke="var(--chart-4)"
                                            strokeWidth={1.8}
                                            strokeDasharray="3 3"
                                            fill="none"
                                            dot={false}
                                        />
                                    )}
                                </AreaChart>
                            )}
                        </ResponsiveContainer>
                        {brushRange && onApplyFilter && (
                            <div className="mt-2 flex items-center justify-end gap-2 text-xs">
                                <span className="font-mono text-neutral-400">
                                    Selected: {brushRange.start} → {brushRange.end}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => onApplyFilter(dateCol, brushRange)}
                                    className="px-2.5 py-1 rounded bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
                                >
                                    Filter to Range
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </HyperChartCard>
        </div>
    );
}
