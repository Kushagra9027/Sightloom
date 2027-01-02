import React, { useState, useEffect, useId, useMemo } from "react";
import { createPortal } from "react-dom";
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    LineChart,
    Line,
    BarChart,
    Bar,
    ScatterChart,
    Scatter,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
} from "recharts";
import { ArrowUpRight, MessageSquare, Sparkles, SlidersHorizontal, AlertTriangle, X, Info, Copy, Check } from "lucide-react";
import HyperChartCard from "../explorations/hypercharts/HyperChartCard";
import LiquidDonutChart from "../explorations/hypercharts/LiquidDonutChart";
import { CHART_SURFACE, formatCompactNumber } from "../explorations/hypercharts/chartTheme";

const stripStatJargon = (text) => {
    if (!text) return "";
    return String(text)
        .replace(/\s*\([^)]*(?:pearson|spearman|p[-\s]?value|tukey|z[-\s]?score|iqr|r\s*=|ρ\s*=)[^)]*\)/gi, "")
        .replace(/\s*(?:pearson|spearman|tukey|z[-\s]?score)[^.,;)]*/gi, "")
        .replace(/\s{2,}/g, " ")
        .trim();
};

const TIER_STYLES = {
    strong: "text-[var(--success)] border-[var(--success)]/40",
    moderate: "text-[var(--accent)] border-[var(--border)]",
    exploratory: "text-[var(--warning)] border-[var(--border)]",
    low_confidence: "text-[var(--text-faint)] border-[var(--border)]",
};

function KPISparkline({ points = [], type = "area", gradId, heightClass = "h-11" }) {
    if (!points || points.length < 2) return null;

    if (type === "bar") {
        return (
            <div className={`${heightClass} w-full min-w-0`}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={points} margin={{ top: 4, right: 4, left: 4, bottom: 2 }}>
                        <Tooltip
                            contentStyle={CHART_SURFACE.tooltipContainer}
                            formatter={(val) => [formatCompactNumber(val), "Value"]}
                        />
                        <Bar dataKey="value" fill="var(--accent)" radius={[2, 2, 0, 0]} animationDuration={480} animationEasing="ease-out" />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        );
    }

    return (
        <div className={`${heightClass} w-full min-w-0`}>
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 4, right: 4, left: 4, bottom: 2 }}>
                    <defs>
                        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
                            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.0} />
                        </linearGradient>
                    </defs>
                    <Tooltip
                        contentStyle={CHART_SURFACE.tooltipContainer}
                        formatter={(val) => [formatCompactNumber(val), "Value"]}
                    />
                    <Area
                        type="monotone"
                        dataKey="value"
                        stroke="var(--accent)"
                        strokeWidth={1.75}
                        fill={`url(#${gradId})`}
                        dot={false}
                        animationDuration={500}
                        animationEasing="ease-out"
                    />
                </AreaChart>
            </ResponsiveContainer>
        </div>
    );
}

function AdaptiveChartRenderer({ chart, heightClass = "h-64", onOpenDrilldown }) {
    const gradId = useId().replace(/:/g, "");
    const pts = chart?.data_points || [];
    const xk = chart?.x_key || "name";
    const yk = chart?.y_key || "value";

    if (!pts.length) return null;

    if (chart.chart_type === "donut") {
        const totalObs = chart.summary?.total_value ?? chart.summary?.total_rows ?? 0;
        const metricName = chart.summary?.metric_column || chart.columns?.[1] || chart.columns?.[0] || "Share";
        return (
            <div className="w-full flex items-center justify-center py-1 min-h-[250px]">
                <LiquidDonutChart
                    data={pts}
                    totalObservations={totalObs}
                    metricName={metricName}
                    onSliceClick={() => onOpenDrilldown?.(chart)}
                    height={heightClass === "h-56" ? 220 : 240}
                />
            </div>
        );
    }

    if (chart.chart_type === "scatter") {
        return (
            <div className={`w-full ${heightClass} min-w-0`}>
                <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis type="number" dataKey={xk} name={chart.columns?.[0] || "X"} tick={{ fontSize: 10, fill: "var(--text-muted)" }} tickFormatter={formatCompactNumber} />
                        <YAxis type="number" dataKey={yk} name={chart.columns?.[1] || "Y"} tick={{ fontSize: 10, fill: "var(--text-muted)" }} tickFormatter={formatCompactNumber} />
                        <Tooltip contentStyle={CHART_SURFACE.tooltipContainer} />
                        <Scatter data={pts} fill="var(--accent)" fillOpacity={0.78} animationDuration={500} animationEasing="ease-out" />
                    </ScatterChart>
                </ResponsiveContainer>
            </div>
        );
    }

    if (chart.chart_type === "line") {
        return (
            <div className={`w-full ${heightClass} min-w-0`}>
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={pts} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey={xk} tick={{ fontSize: 10, fill: "var(--text-muted)" }} minTickGap={18} />
                        <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} tickFormatter={formatCompactNumber} />
                        <Tooltip contentStyle={CHART_SURFACE.tooltipContainer} />
                        <Line type="monotone" dataKey={yk} stroke="var(--accent)" strokeWidth={2} dot={false} animationDuration={520} animationEasing="ease-out" />
                    </LineChart>
                </ResponsiveContainer>
            </div>
        );
    }

    if (chart.chart_type === "area") {
        return (
            <div className={`w-full ${heightClass} min-w-0`}>
                <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={pts} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                        <defs>
                            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.35} />
                                <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey={xk} tick={{ fontSize: 10, fill: "var(--text-muted)" }} minTickGap={18} />
                        <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} tickFormatter={formatCompactNumber} />
                        <Tooltip contentStyle={CHART_SURFACE.tooltipContainer} />
                        <Area type="monotone" dataKey={yk} stroke="var(--accent)" strokeWidth={2} fill={`url(#${gradId})`} animationDuration={520} animationEasing="ease-out" />
                    </AreaChart>
                </ResponsiveContainer>
            </div>
        );
    }

    if (chart.chart_type === "horizontal_bar") {
        return (
            <div className={`w-full ${heightClass} min-w-0`}>
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pts} layout="vertical" margin={{ top: 6, right: 20, left: 12, bottom: 6 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis type="number" tick={{ fontSize: 10, fill: "var(--text-muted)" }} tickFormatter={formatCompactNumber} />
                        <YAxis type="category" dataKey={xk} width={96} tick={{ fontSize: 10, fill: "var(--text-muted)" }} />
                        <Tooltip contentStyle={CHART_SURFACE.tooltipContainer} />
                        <Bar dataKey={yk} fill="var(--chart-1, var(--accent))" radius={[0, 4, 4, 0]} animationDuration={520} animationEasing="ease-out" />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        );
    }

    return (
        <div className={`w-full ${heightClass} min-w-0`}>
            <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pts} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey={xk} tick={{ fontSize: 10, fill: "var(--text-muted)" }} minTickGap={14} />
                    <YAxis tick={{ fontSize: 10, fill: "var(--text-muted)" }} tickFormatter={formatCompactNumber} />
                    <Tooltip contentStyle={CHART_SURFACE.tooltipContainer} />
                    <Bar dataKey={yk} fill="var(--chart-1, var(--accent))" radius={[4, 4, 0, 0]} animationDuration={520} animationEasing="ease-out" />
                </BarChart>
            </ResponsiveContainer>
        </div>
    );
}

export default function AdaptiveDashboardGrid({
    overview,
    findings = [],
    investigations = [],
    onNavigateTab,
    onAskFollowUp,
    onNotify,
}) {
    const baseId = useId().replace(/:/g, "");
    const [selectedKpi, setSelectedKpi] = useState(null);
    const [drilldownChart, setDrilldownChart] = useState(null);
    const [sqlCopied, setSqlCopied] = useState(false);

    const findingById = useMemo(() => {
        const m = {};
        (findings || []).forEach((f) => {
            if (f?.finding_id) m[f.finding_id] = f;
        });
        return m;
    }, [findings]);

    const invByFindingId = useMemo(() => {
        const m = {};
        (investigations || []).forEach((inv) => {
            if (inv?.target_finding_id) m[inv.target_finding_id] = inv;
        });
        return m;
    }, [investigations]);

    useEffect(() => {
        if (!drilldownChart && !selectedKpi) return;
        const onKey = (e) => {
            if (e.key === "Escape") {
                setDrilldownChart(null);
                setSelectedKpi(null);
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [drilldownChart, selectedKpi]);

    const kpis = (overview?.kpis || []).filter(
        (k) => k && k.formatted_value != null && String(k.formatted_value).trim() !== "" && String(k.formatted_value).trim() !== "--"
    );
    const charts = overview?.charts || [];
    if (!kpis.length && !charts.length) return null;

    const kpiLinkedFinding = selectedKpi?.finding_id ? findingById[selectedKpi.finding_id] : null;
    const kpiLinkedInv = selectedKpi?.finding_id ? invByFindingId[selectedKpi.finding_id] : null;
    const chartLinkedFinding = drilldownChart?.finding_id ? findingById[drilldownChart.finding_id] : null;
    const chartLinkedInv = drilldownChart?.finding_id ? invByFindingId[drilldownChart.finding_id] : null;

    return (
        <div className="space-y-4">
            {/* Prioritization Context Header / Hero Executive Brief */}
            {(overview?.layout_rationale || overview?.hero_finding_summary) && (
                <div className="relative overflow-hidden p-5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.10] bg-white/80 dark:bg-[rgba(18,22,32,0.68)] backdrop-blur-[16px] shadow-[0_12px_36px_rgba(0,0,0,0.06)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.08)] space-y-2.5">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-20 -right-16 h-44 w-44 rounded-full bg-[var(--accent)]/12 blur-3xl"
                    />
                    <div className="relative flex flex-wrap items-center justify-between gap-2.5">
                        <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                            <Sparkles size={13} strokeWidth={2} />
                            Executive Brief
                        </span>
                        {overview.priority_metrics?.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                                {overview.priority_metrics.slice(0, 4).map((m) => (
                                    <span
                                        key={m}
                                        className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-neutral-100/90 dark:bg-white/[0.06] border border-neutral-200/70 dark:border-white/[0.08] text-[var(--text-muted)]"
                                    >
                                        {m}
                                    </span>
                                ))}
                            </div>
                        )}
                    </div>
                    {overview.hero_finding_summary && (
                        <p className="relative text-[15px] sm:text-[17px] font-medium text-[var(--text)] leading-[1.55] tracking-[-0.015em] max-w-4xl">
                            {stripStatJargon(overview.hero_finding_summary)}
                        </p>
                    )}
                </div>
            )}

            {/* 1. Importance-Ranked KPI Cards with Big Executive Numbers & Glass Depth */}
            {kpis.length > 0 && (
                <div className={`grid gap-3 ${
                    kpis.length === 5
                        ? "grid-cols-1 sm:grid-cols-3 min-[1180px]:grid-cols-5"
                        : kpis.length === 3
                            ? "grid-cols-1 sm:grid-cols-3"
                            : kpis.length === 2
                                ? "grid-cols-1 sm:grid-cols-2"
                                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                }`}>
                    {kpis.map((kpi, idx) => (
                        <div
                            key={kpi.id}
                            data-kpi-card="true"
                            onClick={() => {
                                setSqlCopied(false);
                                setSelectedKpi(kpi);
                            }}
                            className="group relative overflow-hidden p-4 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] hover:border-[var(--accent)]/50 hover:-translate-y-[2px] hover:shadow-[0_14px_34px_rgba(0,0,0,0.10)] dark:hover:shadow-[0_18px_42px_rgba(0,0,0,0.45),0_0_24px_rgba(139,92,246,0.08)] transition-all duration-[180ms] flex flex-col justify-between gap-2.5 cursor-pointer text-left"
                        >
                            <div
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
                            />
                            <div className="space-y-1.5">
                                <div className="flex items-start justify-between gap-2">
                                    <span className="text-[12.5px] font-medium text-[var(--text-muted)] leading-snug">
                                        {kpi.label}
                                    </span>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {kpi.badge && (
                                            <span className="text-[10.5px] font-medium px-2 py-0.5 rounded-full bg-[var(--accent)]/10 border border-[var(--accent)]/25 text-[var(--accent)]">
                                                {kpi.badge}
                                            </span>
                                        )}
                                        <span className="text-[10.5px] font-mono text-[var(--text-faint)] tabular-nums">
                                            #{idx + 1}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-[28px] sm:text-[32px] font-bold font-mono tabular-nums tracking-[-0.03em] leading-none text-[var(--text)]">
                                        {kpi.formatted_value}
                                    </span>
                                    {kpi.comparison_text && (
                                        <span
                                            className={`text-[11px] font-mono font-medium ${
                                                (kpi.comparison_delta ?? 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                                            }`}
                                        >
                                            {kpi.comparison_text}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {kpi.sparkline_data?.length >= 2 && (
                                <KPISparkline
                                    points={kpi.sparkline_data}
                                    type={kpi.sparkline_type || "area"}
                                    gradId={`kpi_${baseId}_${idx}`}
                                    heightClass="h-12"
                                />
                            )}

                            <div className="space-y-1.5 pt-2 border-t border-neutral-200/70 dark:border-white/[0.07]">
                                <p className="text-[12px] text-[var(--text-muted)] leading-snug line-clamp-2">
                                    {stripStatJargon(kpi.why_important || kpi.explanation)}
                                </p>
                                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-medium">
                                    <span className="inline-flex items-center gap-1 text-[var(--text-faint)] group-hover:text-[var(--accent)] transition-colors whitespace-nowrap">
                                        <Info size={11} />
                                        Inspect metric
                                    </span>
                                    {onNavigateTab && kpi.drilldown_tab && (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onNavigateTab(kpi.drilldown_tab);
                                            }}
                                            className="inline-flex items-center gap-0.5 text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                                        >
                                            <span>Explore</span>
                                            <ArrowUpRight size={11} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {/* 2. Finding-Driven Adaptive Charts Grid (balanced Hero + Hyper Donut layout) */}
            {charts.length > 0 && (() => {
                const heroChart = charts.find((c) => c.role === "hero") || charts[0];
                const donutChart = charts.find((c) => c.chart_type === "donut" && c.id !== heroChart?.id);
                const orderedCharts = donutChart
                    ? [heroChart, donutChart, ...charts.filter((c) => c.id !== heroChart?.id && c.id !== donutChart?.id)]
                    : charts;
                return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                    {orderedCharts.map((chart) => {
                        const isHero = chart.id === heroChart?.id;
                        const isDonutPair = donutChart && chart.id === donutChart.id;
                        let spanClass = "lg:col-span-6";
                        if (isHero) {
                            spanClass = donutChart ? "lg:col-span-7" : "lg:col-span-12";
                        } else if (isDonutPair) {
                            spanClass = "lg:col-span-5";
                        }
                        return (
                            <div
                                key={chart.id}
                                className={spanClass}
                            >
                                <HyperChartCard
                                    title={chart.title}
                                    subtitle={chart.subtitle}
                                    data={chart.data_points}
                                    controls={
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {chart.quality_tier && (
                                                <span
                                                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded border bg-[var(--surface-raised)] ${
                                                        TIER_STYLES[chart.quality_tier] || TIER_STYLES.moderate
                                                    }`}
                                                >
                                                    {chart.quality_tier} · {chart.importance_score}
                                                </span>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => setDrilldownChart(chart)}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border)] bg-[var(--surface-raised)] text-[11px] font-mono text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                                            >
                                                <SlidersHorizontal size={11} />
                                                Drilldown
                                            </button>
                                        </div>
                                    }
                                >
                                    <AdaptiveChartRenderer chart={chart} onOpenDrilldown={setDrilldownChart} />

                                    <div className="mt-2.5 pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                        <span className="text-[var(--text-muted)] line-clamp-1 flex-1 min-w-0">
                                            {chart.why_selected || chart.explanation}
                                        </span>
                                        <div className="flex items-center gap-3 shrink-0 font-mono">
                                            {onNavigateTab && chart.explorations_tab && (
                                                <button
                                                    type="button"
                                                    onClick={() => onNavigateTab(chart.explorations_tab)}
                                                    className="inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                                                >
                                                    <ArrowUpRight size={12} />
                                                    Open {chart.explorations_tab}
                                                </button>
                                            )}
                                            {onAskFollowUp && chart.follow_up_question && (
                                                <button
                                                    type="button"
                                                    onClick={() => onAskFollowUp(chart.follow_up_question)}
                                                    className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                                                >
                                                    <MessageSquare size={12} />
                                                    Ask Sightloom
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </HyperChartCard>
                            </div>
                        );
                    })}
                </div>
                );
            })()}

            {/* 3. Rich KPI Detail View Modal (Part 8, portaled to viewport center) */}
            {selectedKpi && typeof document !== "undefined" && createPortal(
                <div
                    style={{ zIndex: 9999 }}
                    className="modal-backdrop-in fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setSelectedKpi(null)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="KPI Analytical Detail"
                        className="modal-glass-in w-full max-w-xl rounded-3xl border border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#050609]/94 backdrop-blur-2xl shadow-[0_28px_72px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] p-5 space-y-3.5 text-left max-h-[85vh] overflow-y-auto no-scrollbar"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                            <div>
                                <div className="text-[10px] font-mono uppercase text-[var(--accent)]">
                                    KPI Detail · {selectedKpi.metric_type} · Score {selectedKpi.importance_score}
                                </div>
                                <h3 className="text-base font-semibold text-[var(--text)] mt-0.5">
                                    {selectedKpi.label}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSelectedKpi(null)}
                                className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-3">
                            <span className="text-3xl font-bold font-mono tabular-nums text-[var(--text)]">
                                {selectedKpi.formatted_value}
                            </span>
                            {selectedKpi.comparison_text && (
                                <span className="text-xs font-mono text-[var(--accent)]">
                                    {selectedKpi.comparison_text}
                                </span>
                            )}
                        </div>

                        {selectedKpi.sparkline_data?.length >= 2 && (
                            <div className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1">
                                <div className="text-[10px] font-mono uppercase text-[var(--text-faint)]">
                                    {selectedKpi.sparkline_source === "temporal_buckets"
                                        ? "Chronological Trend Sparkline"
                                        : selectedKpi.sparkline_source === "top_category_counts"
                                            ? "Category Share Breakdown"
                                            : "Value Distribution Profile"}
                                </div>
                                <KPISparkline
                                    points={selectedKpi.sparkline_data}
                                    type={selectedKpi.sparkline_type || "area"}
                                    gradId={`kpi_modal_${baseId}`}
                                    heightClass="h-32"
                                />
                            </div>
                        )}

                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                            {selectedKpi.why_important || selectedKpi.explanation}
                        </p>

                        {selectedKpi.detail_specification && Object.keys(selectedKpi.detail_specification).length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                {Object.entries(selectedKpi.detail_specification)
                                    .filter(([k, v]) => k !== "sql_equivalent" && v != null && typeof v !== "object")
                                    .slice(0, 8)
                                    .map(([k, v]) => (
                                        <div key={k} className="p-2 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                                            <div className="text-[10px] font-mono text-[var(--text-faint)]">{k}</div>
                                            <div className="text-xs font-mono font-semibold text-[var(--text)]">{String(v)}</div>
                                        </div>
                                    ))}
                            </div>
                        )}

                        {selectedKpi.detail_specification?.sql_equivalent && (
                            <div className="space-y-1">
                                <div className="flex items-center justify-between text-[10px] font-mono text-[var(--text-faint)]">
                                    <span>CALCULATION & EQUIVALENT SQL ({selectedKpi.calculation_method})</span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            navigator.clipboard?.writeText(selectedKpi.detail_specification.sql_equivalent);
                                            setSqlCopied(true);
                                            onNotify?.("Copied SQL to clipboard", "success");
                                        }}
                                        className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                                    >
                                        {sqlCopied ? <Check size={11} /> : <Copy size={11} />}
                                        {sqlCopied ? "Copied" : "Copy SQL"}
                                    </button>
                                </div>
                                <pre className="p-2.5 rounded bg-[var(--surface-raised)] border border-[var(--border)] text-[11px] font-mono text-[var(--text)] overflow-x-auto">
                                    {selectedKpi.detail_specification.sql_equivalent}
                                </pre>
                            </div>
                        )}

                        {(kpiLinkedFinding || kpiLinkedInv) && (
                            <div className="p-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] text-xs space-y-1">
                                <div className="font-mono text-[10px] uppercase text-[var(--accent)]">
                                    Linked Discovery & Investigation
                                </div>
                                {kpiLinkedFinding && (
                                    <p className="text-[var(--text)] font-medium">{kpiLinkedFinding.title}</p>
                                )}
                                {kpiLinkedInv && (
                                    <p className="text-[var(--text-muted)]">{kpiLinkedInv.robustness_verdict}</p>
                                )}
                            </div>
                        )}

                        {selectedKpi.caveats?.length > 0 && (
                            <div className="p-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1">
                                <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--warning)]">
                                    <AlertTriangle size={11} />
                                    Analytical Caveats
                                </div>
                                <ul className="list-disc pl-4 text-xs text-[var(--text-muted)] space-y-0.5">
                                    {selectedKpi.caveats.map((c, idx) => (
                                        <li key={idx}>{c}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
                            {onNavigateTab && selectedKpi.drilldown_tab && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const tab = selectedKpi.drilldown_tab;
                                        setSelectedKpi(null);
                                        onNavigateTab(tab);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                                >
                                    <ArrowUpRight size={13} />
                                    Explore {selectedKpi.drilldown_tab}
                                </button>
                            )}
                            {onAskFollowUp && (selectedKpi.follow_up_question || selectedKpi.column) && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const q = selectedKpi.follow_up_question || `Analyze ${selectedKpi.column || selectedKpi.label} across this dataset`;
                                        setSelectedKpi(null);
                                        onAskFollowUp(q);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-md)] bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
                                >
                                    <MessageSquare size={13} />
                                    Ask Sightloom
                                </button>
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}

            {/* 4. Rich Chart Drilldown Modal (Part 12, portaled to viewport center) */}
            {drilldownChart && typeof document !== "undefined" && createPortal(
                <div
                    style={{ zIndex: 9999 }}
                    className="modal-backdrop-in fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setDrilldownChart(null)}
                >
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Chart Analytical Drilldown"
                        className="modal-glass-in w-full max-w-2xl rounded-3xl border border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#050609]/94 backdrop-blur-2xl shadow-[0_28px_72px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] p-5 space-y-3.5 text-left max-h-[88vh] overflow-y-auto no-scrollbar"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                            <div>
                                <div className="text-[10px] font-mono uppercase text-[var(--accent)]">
                                    Analytical Drilldown · {drilldownChart.chart_type} · Importance {drilldownChart.importance_score}
                                </div>
                                <h3 className="text-base font-semibold text-[var(--text)] mt-0.5">
                                    {drilldownChart.title}
                                </h3>
                                {drilldownChart.columns?.length > 0 && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                        {drilldownChart.columns.map((c) => (
                                            <span key={c} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text-muted)]">
                                                {c}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setDrilldownChart(null)}
                                className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-raised)]">
                            <AdaptiveChartRenderer chart={drilldownChart} heightClass="h-56" />
                        </div>

                        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                            {drilldownChart.explanation || drilldownChart.subtitle}
                        </p>

                        {drilldownChart.why_selected && (
                            <div className="p-2.5 rounded-[var(--radius-md)] bg-[var(--surface-raised)] border border-[var(--border)] text-xs">
                                <span className="font-mono text-[10px] uppercase text-[var(--text-faint)] block mb-0.5">
                                    Selection Rationale
                                </span>
                                <span className="text-[var(--text)]">{drilldownChart.why_selected}</span>
                            </div>
                        )}

                        {drilldownChart.summary && Object.keys(drilldownChart.summary).length > 0 && (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {Object.entries(drilldownChart.summary)
                                    .filter(([, v]) => v != null && typeof v !== "object")
                                    .slice(0, 6)
                                    .map(([k, v]) => (
                                        <div key={k} className="p-2 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                                            <div className="text-[10px] font-mono text-[var(--text-faint)]">{k}</div>
                                            <div className="text-xs font-mono font-semibold text-[var(--text)]">{String(v)}</div>
                                        </div>
                                    ))}
                            </div>
                        )}

                        {(chartLinkedFinding || chartLinkedInv || drilldownChart.drilldown_summary?.robustness_verdict) && (
                            <div className="p-2.5 rounded-[var(--radius-md)] bg-[var(--surface-raised)] border border-[var(--border)] text-xs space-y-1">
                                <div className="font-mono text-[10px] uppercase text-[var(--accent)]">
                                    Supporting Evidence & Robustness Check
                                </div>
                                {chartLinkedFinding && (
                                    <p className="text-[var(--text)] font-medium">{chartLinkedFinding.title}</p>
                                )}
                                <p className="text-[var(--text-muted)]">
                                    {chartLinkedInv?.robustness_verdict || drilldownChart.drilldown_summary?.robustness_verdict}
                                </p>
                            </div>
                        )}

                        {drilldownChart.caveats?.length > 0 && (
                            <div className="p-2.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1">
                                <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--warning)]">
                                    <AlertTriangle size={11} />
                                    Active Caveats
                                </div>
                                <ul className="list-disc pl-4 text-xs text-[var(--text-muted)] space-y-0.5">
                                    {drilldownChart.caveats.map((c, idx) => (
                                        <li key={idx}>{c}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--border)]">
                            {onNavigateTab && drilldownChart.explorations_tab && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const tab = drilldownChart.explorations_tab;
                                        setDrilldownChart(null);
                                        onNavigateTab(tab);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                                >
                                    <ArrowUpRight size={13} />
                                    Explore in {drilldownChart.explorations_tab}
                                </button>
                            )}
                            {onAskFollowUp && drilldownChart.follow_up_question && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        const q = drilldownChart.follow_up_question;
                                        setDrilldownChart(null);
                                        onAskFollowUp(q);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-md)] bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
                                >
                                    <MessageSquare size={13} />
                                    Investigate in Ask Sightloom
                                </button>
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
}
