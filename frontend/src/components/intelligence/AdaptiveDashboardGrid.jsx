import React, { useState, useEffect, useId, useMemo } from "react";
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
                        <Bar dataKey="value" fill="var(--accent)" radius={[2, 2, 0, 0]} />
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
                        <Scatter data={pts} fill="var(--accent)" fillOpacity={0.78} />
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
                        <Line type="monotone" dataKey={yk} stroke="var(--accent)" strokeWidth={2} dot={false} />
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
                        <Area type="monotone" dataKey={yk} stroke="var(--accent)" strokeWidth={2} fill={`url(#${gradId})`} />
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
                        <Bar dataKey={yk} fill="var(--chart-1, var(--accent))" radius={[0, 4, 4, 0]} />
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
                    <Bar dataKey={yk} fill="var(--chart-1, var(--accent))" radius={[4, 4, 0, 0]} />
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

    const kpis = overview?.kpis || [];
    const charts = overview?.charts || [];
    if (!kpis.length && !charts.length) return null;

    const kpiLinkedFinding = selectedKpi?.finding_id ? findingById[selectedKpi.finding_id] : null;
    const kpiLinkedInv = selectedKpi?.finding_id ? invByFindingId[selectedKpi.finding_id] : null;
    const chartLinkedFinding = drilldownChart?.finding_id ? findingById[drilldownChart.finding_id] : null;
    const chartLinkedInv = drilldownChart?.finding_id ? invByFindingId[drilldownChart.finding_id] : null;

    return (
        <div className="space-y-4">
            {/* Prioritization Context Header */}
            {(overview?.layout_rationale || overview?.hero_finding_summary) && (
                <div className="p-3 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-[var(--accent)]">
                            <Sparkles size={12} />
                            Adaptive Executive Dashboard ({overview.selection_strategy || "importance_ranked"})
                        </span>
                        {overview.priority_metrics?.length > 0 && (
                            <span className="text-[11px] font-mono text-[var(--text-faint)]">
                                Priority metrics: {overview.priority_metrics.join(", ")}
                            </span>
                        )}
                    </div>
                    {overview.hero_finding_summary && (
                        <p className="text-xs text-[var(--text)] leading-relaxed">
                            <span className="font-semibold">Headline pattern: </span>
                            {overview.hero_finding_summary}
                        </p>
                    )}
                </div>
            )}

            {/* 1. Importance-Ranked KPI Cards with Mini-Charts & Interactive Detail View */}
            {kpis.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {kpis.map((kpi, idx) => (
                        <div
                            key={kpi.id}
                            data-kpi-card="true"
                            onClick={() => {
                                setSqlCopied(false);
                                setSelectedKpi(kpi);
                            }}
                            className="group p-3.5 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] transition-colors flex flex-col justify-between gap-2 cursor-pointer text-left"
                        >
                            <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium text-[var(--text-muted)] truncate">
                                        {kpi.label}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {kpi.badge && (
                                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--accent)]">
                                                {kpi.badge}
                                            </span>
                                        )}
                                        <span className="text-[10px] font-mono text-[var(--text-faint)]">
                                            #{idx + 1}
                                        </span>
                                    </div>
                                </div>

                                <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-xl font-bold font-mono tabular-nums text-[var(--text)]">
                                        {kpi.formatted_value}
                                    </span>
                                    {kpi.comparison_text && (
                                        <span
                                            className={`text-[10px] font-mono ${
                                                (kpi.comparison_delta ?? 0) >= 0 ? "text-[var(--success)]" : "text-[var(--warning)]"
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
                                />
                            )}

                            <div className="space-y-1 pt-1 border-t border-[var(--border)]">
                                <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">
                                    {kpi.why_important || kpi.explanation}
                                </p>
                                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                                    <span className="inline-flex items-center gap-1 text-[var(--text-faint)] group-hover:text-[var(--accent)] truncate">
                                        <Info size={10} />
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

            {/* 3. Rich KPI Detail View Modal (Part 8) */}
            {selectedKpi && (
                <div
                    style={{ zIndex: "var(--z-modal)" }}
                    className="fixed inset-0 bg-black/60 flex items-center justify-center p-4"
                    onClick={() => setSelectedKpi(null)}
                >
                    <div
                        role="dialog"
                        aria-label="KPI Analytical Detail"
                        style={{ borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-2)" }}
                        className="w-full max-w-xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-3.5 text-left max-h-[85vh] overflow-y-auto"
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
                </div>
            )}

            {/* 4. Rich Chart Drilldown Modal (Part 12) */}
            {drilldownChart && (
                <div
                    style={{ zIndex: "var(--z-modal)" }}
                    className="fixed inset-0 bg-black/60 flex items-center justify-center p-4"
                    onClick={() => setDrilldownChart(null)}
                >
                    <div
                        role="dialog"
                        aria-label="Chart Analytical Drilldown"
                        style={{ borderRadius: "var(--radius-xl)", boxShadow: "var(--shadow-2)" }}
                        className="w-full max-w-2xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-3.5 text-left max-h-[88vh] overflow-y-auto"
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
                </div>
            )}
        </div>
    );
}
