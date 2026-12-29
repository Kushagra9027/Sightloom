import React, { useState, useMemo } from "react";
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine
} from "recharts";
import { CHART_SURFACE, formatCompactNumber } from "./chartTheme";

/**
 * HyperBoxPlot — Premium Theme-Adaptive Quartile & Density Inspector
 *
 * - Displays Min, Lower Fence, Q1, Median, Mean, Q3, Upper Fence, Max, and IQR.
 * - Gradient IQR box with interactive marker hover tooltips.
 * - Supports Zoomed (IQR Tukey Fences) vs Full Range view when extreme outliers exist.
 * - Optional View Switcher between Box Plot and Density Distribution when KDE data is provided.
 */
export default function HyperBoxPlot({ boxPlotData, kdeData = [], featureName = "" }) {
    const [viewMode, setViewMode] = useState("zoomed"); // "zoomed" | "full"
    const [chartStyle, setChartStyle] = useState("box"); // "box" | "density"
    const [hoveredStat, setHoveredStat] = useState(null);

    const hasDensity = Array.isArray(kdeData) && kdeData.length > 2;

    const { active, fullData, hasExtremeCompression } = useMemo(() => {
        if (!boxPlotData) return { active: null, fullData: null, hasExtremeCompression: false };
        const full = boxPlotData.full_range || boxPlotData;
        const zoomed = boxPlotData.zoomed_range || full;
        const act = viewMode === "zoomed" ? zoomed : full;
        const extreme = full.max > (full.q3 || 1) * 8;
        return { active: act, fullData: full, hasExtremeCompression: extreme };
    }, [boxPlotData, viewMode]);

    if (!boxPlotData || !active) return null;

    const { min, lower_whisker, q1, median, q3, upper_whisker, max, mean } = active;
    const range = max - min || 1;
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
    const iqrValue = q3 != null && q1 != null ? q3 - q1 : null;

    const markers = [
        { key: "lower_whisker", label: "Lower Fence", val: lower_whisker, desc: "Q1 - 1.5 × IQR" },
        { key: "q1", label: "Q1 (25th)", val: q1, desc: "25% of observations fall below" },
        { key: "median", label: "Median (50th)", val: median, desc: "Exact midpoint of distribution" },
        { key: "mean", label: "Mean", val: mean, desc: "Arithmetic average" },
        { key: "q3", label: "Q3 (75th)", val: q3, desc: "75% of observations fall below" },
        { key: "upper_whisker", label: "Upper Fence", val: upper_whisker, desc: "Q3 + 1.5 × IQR" }
    ];

    return (
        <div className="rounded-2xl border border-neutral-200/90 dark:border-[#1A202C] bg-white dark:bg-[#0B0E14] p-5 shadow-xs dark:shadow-xl transition-colors">
            {/* Header */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-display text-sm font-bold text-neutral-900 dark:text-white">
                        Box Plot &amp; Quartile Distribution
                    </span>
                    {iqrValue != null && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono tabular-nums bg-cyan-500/10 text-cyan-700 dark:text-cyan-400 border border-cyan-500/20">
                            IQR: {formatCompactNumber(iqrValue)}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                    {hasDensity && (
                        <div className="flex rounded-lg border border-neutral-200 dark:border-[#1E2535] bg-neutral-100 dark:bg-[#111622] p-0.5 text-[11px]">
                            <button
                                type="button"
                                onClick={() => setChartStyle("box")}
                                className={`px-2.5 py-0.5 rounded-md cursor-pointer transition ${
                                    chartStyle === "box"
                                        ? "bg-white dark:bg-cyan-500/20 font-semibold text-cyan-700 dark:text-cyan-300 shadow-2xs"
                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                }`}
                            >
                                Box Plot
                            </button>
                            <button
                                type="button"
                                onClick={() => setChartStyle("density")}
                                className={`px-2.5 py-0.5 rounded-md cursor-pointer transition ${
                                    chartStyle === "density"
                                        ? "bg-white dark:bg-cyan-500/20 font-semibold text-cyan-700 dark:text-cyan-300 shadow-2xs"
                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                }`}
                            >
                                Density
                            </button>
                        </div>
                    )}

                    {chartStyle === "box" && hasExtremeCompression && (
                        <div className="flex rounded-lg border border-neutral-200 dark:border-[#1E2535] bg-neutral-100 dark:bg-[#111622] p-0.5 text-[11px]">
                            <button
                                type="button"
                                onClick={() => setViewMode("zoomed")}
                                className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                                    viewMode === "zoomed"
                                        ? "bg-white dark:bg-cyan-500/20 font-semibold text-cyan-700 dark:text-cyan-300 shadow-2xs"
                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                }`}
                            >
                                Zoomed (IQR)
                            </button>
                            <button
                                type="button"
                                onClick={() => setViewMode("full")}
                                className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                                    viewMode === "full"
                                        ? "bg-white dark:bg-cyan-500/20 font-semibold text-cyan-700 dark:text-cyan-300 shadow-2xs"
                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                }`}
                            >
                                Full Range
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {chartStyle === "density" && hasDensity ? (
                <div className="w-full" style={{ height: 220 }}>
                    <ResponsiveContainer width="100%" height={220}>
                        <AreaChart data={kdeData} margin={{ top: 10, right: 16, left: -8, bottom: 10 }}>
                            <defs>
                                <linearGradient id="boxDensityGrad" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.45} />
                                    <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.02} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke={CHART_SURFACE.gridStroke} vertical={false} />
                            <XAxis
                                dataKey="label"
                                tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                            />
                            <YAxis
                                tick={{ fill: CHART_SURFACE.axisTickFill, fontSize: 10, fontFamily: "'JetBrains Mono', monospace" }}
                                tickFormatter={formatCompactNumber}
                            />
                            <Tooltip
                                contentStyle={CHART_SURFACE.tooltipContainer}
                                formatter={(val) => [formatCompactNumber(val), featureName || "Density"]}
                            />
                            {median != null && (
                                <ReferenceLine x={String(median)} stroke="#00F59B" strokeDasharray="4 4" />
                            )}
                            <Area
                                type="monotone"
                                dataKey="density"
                                stroke="var(--chart-1)"
                                strokeWidth={2.2}
                                fill="url(#boxDensityGrad)"
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            ) : (
                <>
                    {viewMode === "zoomed" && hasExtremeCompression && active.outliers_outside_zoom > 0 && (
                        <div className="mb-3 text-[11px] font-sans text-neutral-600 dark:text-neutral-400 bg-neutral-100 dark:bg-white/[0.03] px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-[#1E2535] flex items-center justify-between">
                            <span>
                                Scaled to core Tukey fences [<span className="font-mono">{min?.toLocaleString()}</span> to{" "}
                                <span className="font-mono">{max?.toLocaleString()}</span>]
                            </span>
                            <span className="text-amber-600 dark:text-amber-400 font-mono text-[10px] font-semibold">
                                {active.outliers_outside_zoom.toLocaleString()} extreme outliers outside view
                            </span>
                        </div>
                    )}

                    {/* Interactive Inspector Bar */}
                    <div className="mb-2 h-6 flex items-center justify-between text-[11px]">
                        {hoveredStat ? (
                            <div className="flex items-center gap-2 text-cyan-700 dark:text-cyan-300 font-sans">
                                <span className="font-semibold">{hoveredStat.label}:</span>
                                <span className="font-mono font-bold tabular-nums">
                                    {hoveredStat.val?.toLocaleString(undefined, { maximumFractionDigits: 3 })}
                                </span>
                                <span className="text-neutral-500 dark:text-neutral-400">— {hoveredStat.desc}</span>
                            </div>
                        ) : (
                            <span className="text-neutral-400 dark:text-neutral-500 font-sans">
                                Hover box markers to inspect quartile boundaries
                            </span>
                        )}
                        <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                            <span className="flex items-center gap-1.5 text-cyan-600 dark:text-cyan-400">
                                <span className="inline-block h-2 w-2 rounded-full bg-cyan-500" />
                                Median: {median?.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </span>
                            <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                                <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                                Mean: {mean?.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                            </span>
                        </div>
                    </div>

                    {/* Visual Box Plot Track */}
                    <div className="relative my-5 h-14 w-full">
                        {/* Baseline axis track */}
                        <div className="absolute top-1/2 left-0 right-0 h-px bg-neutral-200 dark:bg-white/10 -translate-y-1/2" />

                        {/* Whisker Line */}
                        <div
                            className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-neutral-400 dark:bg-neutral-500 transition-all duration-300"
                            style={{
                                left: `${leftWhiskerPct}%`,
                                width: `${Math.max(1, rightWhiskerPct - leftWhiskerPct)}%`
                            }}
                        />

                        {/* Left Whisker Cap */}
                        <div
                            onMouseEnter={() => setHoveredStat(markers[0])}
                            onMouseLeave={() => setHoveredStat(null)}
                            className="absolute top-3 h-8 w-1 rounded-full bg-neutral-500 dark:bg-neutral-400 cursor-pointer hover:bg-cyan-500 transition-colors"
                            style={{ left: `${leftWhiskerPct}%` }}
                        />

                        {/* Right Whisker Cap */}
                        <div
                            onMouseEnter={() => setHoveredStat(markers[5])}
                            onMouseLeave={() => setHoveredStat(null)}
                            className="absolute top-3 h-8 w-1 rounded-full bg-neutral-500 dark:bg-neutral-400 cursor-pointer hover:bg-cyan-500 transition-colors"
                            style={{ left: `${rightWhiskerPct}%` }}
                        />

                        {/* Gradient IQR Box (Q1 to Q3) */}
                        <div
                            onMouseEnter={() => setHoveredStat({ label: "IQR (Q1 → Q3)", val: iqrValue, desc: "Middle 50% of observations" })}
                            onMouseLeave={() => setHoveredStat(null)}
                            className="absolute top-1.5 h-11 rounded-lg border border-cyan-500/70 bg-gradient-to-r from-cyan-500/25 via-emerald-400/20 to-cyan-500/25 backdrop-blur-xs shadow-xs cursor-pointer transition-all duration-300 hover:border-cyan-400"
                            style={{
                                left: `${q1Pct}%`,
                                width: `${Math.max(2, q3Pct - q1Pct)}%`
                            }}
                        />

                        {/* Median Line */}
                        <div
                            onMouseEnter={() => setHoveredStat(markers[2])}
                            onMouseLeave={() => setHoveredStat(null)}
                            className="absolute top-0 h-14 w-1.5 -translate-x-1/2 rounded-full bg-cyan-500 dark:bg-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.5)] cursor-pointer transition-all duration-300"
                            style={{ left: `${medianPct}%` }}
                        />

                        {/* Mean Dashed Line */}
                        <div
                            onMouseEnter={() => setHoveredStat(markers[3])}
                            onMouseLeave={() => setHoveredStat(null)}
                            className="absolute top-0.5 h-13 w-0.5 -translate-x-1/2 border-l-2 border-dashed border-amber-500 dark:border-amber-400 cursor-pointer transition-all duration-300"
                            style={{ left: `${meanPct}%` }}
                        />
                    </div>
                </>
            )}

            {/* Five-Number Summary */}
            <div className="grid grid-cols-5 text-center text-[11px] pt-3 border-t border-neutral-200 dark:border-[#1E2535]">
                {[
                    { label: "Min", val: min, highlight: false },
                    { label: "Q1 (25%)", val: q1, highlight: false },
                    { label: "Median", val: median, highlight: true },
                    { label: "Q3 (75%)", val: q3, highlight: false },
                    { label: "Max", val: max, highlight: false }
                ].map((item) => (
                    <div key={item.label}>
                        <span className={`block font-sans text-[10px] ${item.highlight ? "text-cyan-600 dark:text-cyan-400 font-semibold" : "text-neutral-500 dark:text-neutral-400"}`}>
                            {item.label}
                        </span>
                        <span className={`font-mono tabular-nums font-semibold ${item.highlight ? "text-cyan-600 dark:text-cyan-400" : "text-neutral-900 dark:text-neutral-100"}`}>
                            {item.val?.toLocaleString(undefined, { maximumFractionDigits: 1 }) ?? "—"}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
