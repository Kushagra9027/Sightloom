import React, { useState, useEffect, useMemo, useCallback } from "react";
import GlassSelect from "../common/GlassSelect";
import HyperChartCard from "./hypercharts/HyperChartCard";
import GradientBarChart from "./hypercharts/GradientBarChart";
import { CHART_PALETTE, formatCompactNumber, formatValueWithContext } from "./hypercharts/chartTheme";
import { queryDatasetExploration, formatApiError } from "../../services/api";
import { usePalette } from "../../context/PaletteContext";

export default function ComparisonsTab({
    datasetId,
    profile,
    activeFilters = {},
    cleaningSteps = [],
    filteredRowCount = null,
    onApplyFilter,
    onNavigateTab,
    onOpenCalculation
}) {
    const columns = useMemo(() => profile?.columns || [], [profile]);

    const { numericCols, categoricalCols } = useMemo(() => {
        const num = [];
        const cat = [];
        columns.forEach((c) => {
            const st = (c.semantic_type || "").toLowerCase();
            const dt = (c.data_type || "").toLowerCase();
            if (st === "numeric" || dt.includes("int") || dt.includes("float")) {
                num.push(c.column);
            } else if (st === "categorical" || st === "binary" || st === "boolean") {
                cat.push(c.column);
            }
        });
        return { numericCols: num, categoricalCols: cat };
    }, [columns]);

    const hasCategories = categoricalCols.length > 0;
    const hasMetrics = numericCols.length > 0;

    const [compMode, setCompMode] = useState(hasCategories && hasMetrics ? "segmented" : "metrics");

    // Mode 1: Segmented Group Comparison
    const [groupCol, setGroupCol] = useState(categoricalCols[0] || "");
    const [metricCol, setMetricCol] = useState(numericCols[0] || "");
    const [aggFunc, setAggFunc] = useState("mean");
    const [groupOrientation, setGroupOrientation] = useState("auto");
    const { paletteId, allPalettes, cardPalettes, getCardPalette, setCardPalette } = usePalette();
    const hasCompCardOverride = Boolean(cardPalettes?.comparisons_main);
    const compCardPalette = getCardPalette("comparisons_main");
    const paletteVariant = hasCompCardOverride ? compCardPalette?.id || paletteId : paletteId;
    const [groupResult, setGroupResult] = useState(null);
    const [groupLoading, setGroupLoading] = useState(false);
    const [groupError, setGroupError] = useState("");

    // Mode 2: Multi-Metric Comparison
    const [selectedMetrics, setSelectedMetrics] = useState(numericCols.slice(0, 4));

    // Mode 3: Segment A vs Segment B (Welch's t-test + saved comparisons)
    const [segCol, setSegCol] = useState(categoricalCols[0] || "");
    const segValues = useMemo(() => {
        const colObj = columns.find((c) => c.column === segCol);
        return (colObj?.top_values || []).map((t) => String(t.value));
    }, [columns, segCol]);
    const [segAVal, setSegAVal] = useState(segValues[0] || "");
    const [segBVal, setSegBVal] = useState(segValues[1] || segValues[0] || "");
    const [segResult, setSegResult] = useState(null);
    const [segLoading, setSegLoading] = useState(false);
    const [savedComparisons, setSavedComparisons] = useState(() => {
        if (!datasetId) return [];
        try {
            const raw = localStorage.getItem(`sightloom_ds_comparisons_${datasetId}`);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    useEffect(() => {
        if (segValues.length > 0) {
            if (!segValues.includes(segAVal)) setSegAVal(segValues[0]);
            if (!segValues.includes(segBVal)) setSegBVal(segValues[1] || segValues[0]);
        }
    }, [segValues, segAVal, segBVal]);

    useEffect(() => {
        if (!datasetId || !segCol || !segAVal || !segBVal || !metricCol || compMode !== "segments") return;
        let isMounted = true;
        setSegLoading(true);
        queryDatasetExploration(datasetId, {
            query_type: "segment_compare",
            metric_column: metricCol,
            segment_a: { [segCol]: [segAVal] },
            segment_b: { [segCol]: [segBVal] },
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setSegResult(res.data);
            })
            .catch(() => {})
            .finally(() => {
                if (isMounted) setSegLoading(false);
            });
        return () => { isMounted = false; };
    }, [datasetId, segCol, segAVal, segBVal, metricCol, compMode, activeFilters, cleaningSteps]);

    const handleSaveComparison = () => {
        const entry = {
            id: `cmp_${Date.now()}`,
            name: `${metricCol}: ${segAVal} vs ${segBVal}`,
            segCol,
            segAVal,
            segBVal,
            metricCol
        };
        const next = [entry, ...savedComparisons.slice(0, 7)];
        setSavedComparisons(next);
        try {
            localStorage.setItem(`sightloom_ds_comparisons_${datasetId}`, JSON.stringify(next));
        } catch {
            // ignore
        }
    };

    useEffect(() => {
        if (!datasetId || !hasCategories || !hasMetrics || !groupCol || !metricCol || compMode !== "segmented") return;
        let isMounted = true;
        setGroupLoading(true);
        setGroupError("");

        queryDatasetExploration(datasetId, {
            query_type: "group_comparison",
            group_column: groupCol,
            category_column: groupCol,
            metric_column: metricCol,
            aggregation: aggFunc,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setGroupResult(res.data);
            })
            .catch((err) => {
                if (isMounted) setGroupError(formatApiError(err, "Failed to calculate group comparison."));
            })
            .finally(() => {
                if (isMounted) setGroupLoading(false);
            });

        return () => { isMounted = false; };
    }, [datasetId, hasCategories, hasMetrics, groupCol, metricCol, aggFunc, compMode, activeFilters]);

    // Multi-metric statistics for Mode 2
    const metricComparisonData = useMemo(() => {
        if (selectedMetrics.length === 0) return [];
        return selectedMetrics.map((colName) => {
            const col = columns.find((c) => c.column === colName);
            const stats = col?.statistics || {};
            return {
                metric: colName,
                name: colName,
                min: stats.min ?? 0,
                max: stats.max ?? 0,
                mean: stats.mean ?? 0,
                value: stats.mean ?? 0,
                median: stats.median ?? 0,
                std: stats.std ?? 0
            };
        });
    }, [selectedMetrics, columns]);

    const toggleMetric = (colName) => {
        setSelectedMetrics((prev) => {
            if (prev.includes(colName)) {
                if (prev.length === 1) return prev; // keep at least 1
                return prev.filter((m) => m !== colName);
            }
            if (prev.length >= 6) return prev;
            return [...prev, colName];
        });
    };

    const handleBarClick = useCallback((item) => {
        const catName = item?.category || item?.name;
        if (!catName || !onApplyFilter) return;
        onApplyFilter(groupCol, [catName]);
    }, [groupCol, onApplyFilter]);

    if (!hasMetrics) {
        return (
            <div className="p-8 rounded-2xl border border-neutral-800 bg-[#0C0F14] text-center max-w-lg mx-auto space-y-2">
                <h3 className="text-sm font-semibold text-white font-mono">
                    No Continuous Metrics Available for Comparison
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                    Group comparisons require numeric columns in the dataset.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {/* Mode Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(22,28,40,0.58)] backdrop-blur-[12px]">
                <div className="inline-flex rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100/60 dark:bg-neutral-900/40 p-0.5 text-xs font-mono">
                    {hasCategories && (
                        <button
                            type="button"
                            onClick={() => setCompMode("segmented")}
                            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                                compMode === "segmented"
                                    ? "bg-white dark:bg-neutral-800 text-cyan-400 font-semibold shadow-xs"
                                    : "text-neutral-500 hover:text-white"
                            }`}
                        >
                            Segmented Group Comparison
                        </button>
                    )}
                    {hasCategories && (
                        <button
                            type="button"
                            onClick={() => setCompMode("segments")}
                            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                                compMode === "segments"
                                    ? "bg-white dark:bg-neutral-800 text-cyan-400 font-semibold shadow-xs"
                                    : "text-neutral-500 hover:text-white"
                            }`}
                        >
                            Segment A vs B
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setCompMode("metrics")}
                        className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                            compMode === "metrics"
                                ? "bg-white dark:bg-neutral-800 text-cyan-400 font-semibold shadow-xs"
                                : "text-neutral-500 hover:text-white"
                        }`}
                    >
                        Multi-Metric Comparative Overview
                    </button>
                </div>

                <span className="text-[11px] font-mono text-neutral-400">
                    {(filteredRowCount ?? profile?.overview?.total_rows ?? profile?.total_rows ?? 0).toLocaleString()} of {(profile?.overview?.total_rows ?? profile?.total_rows ?? 0).toLocaleString()} rows
                </span>
            </div>

            {compMode === "segments" && hasCategories && (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-xs">
                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Dimension:</span>
                            <GlassSelect value={segCol} onChange={(e) => setSegCol(e.target.value)} className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 py-1 font-mono">
                                {categoricalCols.map((c) => <option key={c} value={c}>{c}</option>)}
                            </GlassSelect>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Segment A:</span>
                            <GlassSelect value={segAVal} onChange={(e) => setSegAVal(e.target.value)} className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 py-1 font-mono">
                                {segValues.map((v) => <option key={v} value={v}>{v}</option>)}
                            </GlassSelect>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Segment B:</span>
                            <GlassSelect value={segBVal} onChange={(e) => setSegBVal(e.target.value)} className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 py-1 font-mono">
                                {segValues.map((v) => <option key={v} value={v}>{v}</option>)}
                            </GlassSelect>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Metric:</span>
                            <GlassSelect value={metricCol} onChange={(e) => setMetricCol(e.target.value)} className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent px-2 py-1 font-mono">
                                {numericCols.map((c) => <option key={c} value={c}>{c}</option>)}
                            </GlassSelect>
                        </div>
                        <button
                            type="button"
                            onClick={handleSaveComparison}
                            className="ml-auto px-3 py-1 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                        >
                            Save Comparison
                        </button>
                    </div>

                    {segLoading ? (
                        <div className="p-6 text-center text-xs font-mono text-neutral-400">Comparing segments...</div>
                    ) : segResult?.summary && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                                <div className="text-[11px] uppercase text-[var(--text-faint)]">Segment A: {segAVal}</div>
                                <div className="text-xl font-bold font-mono mt-1">{segResult.summary.segment_a?.mean ?? "--"}</div>
                                <div className="text-xs text-[var(--text-muted)] font-mono mt-1">
                                    n = {segResult.summary.segment_a?.n?.toLocaleString()} · median = {segResult.summary.segment_a?.median ?? "--"}
                                </div>
                            </div>
                            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                                <div className="text-[11px] uppercase text-[var(--text-faint)]">Segment B: {segBVal}</div>
                                <div className="text-xl font-bold font-mono mt-1">{segResult.summary.segment_b?.mean ?? "--"}</div>
                                <div className="text-xs text-[var(--text-muted)] font-mono mt-1">
                                    n = {segResult.summary.segment_b?.n?.toLocaleString()} · median = {segResult.summary.segment_b?.median ?? "--"}
                                </div>
                            </div>
                            <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                                <div className="text-[11px] uppercase text-[var(--text-faint)]">Difference (A - B)</div>
                                <div className="text-xl font-bold font-mono mt-1">
                                    {segResult.summary.abs_diff != null ? segResult.summary.abs_diff : "--"}
                                    {segResult.summary.pct_diff != null ? ` (${segResult.summary.pct_diff}%)` : ""}
                                </div>
                                <div className="text-xs text-[var(--text-muted)] font-mono mt-1">
                                    {segResult.summary.significance_note || "Welch t-test hint unavailable"}
                                </div>
                            </div>
                        </div>
                    )}

                    {savedComparisons.length > 0 && (
                        <div className="p-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-[var(--text-muted)] font-medium">Saved:</span>
                            {savedComparisons.map((sc) => (
                                <button
                                    key={sc.id}
                                    type="button"
                                    onClick={() => {
                                        setSegCol(sc.segCol);
                                        setSegAVal(sc.segAVal);
                                        setSegBVal(sc.segBVal);
                                        setMetricCol(sc.metricCol);
                                    }}
                                    className="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--surface-raised)] font-mono cursor-pointer hover:border-[var(--accent)]"
                                >
                                    {sc.name}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Mode 1: Segmented Group Comparison */}
            {compMode === "segmented" && hasCategories && (
                <div className="space-y-4">
                    {/* Controls Toolbar */}
                    <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-xs font-mono">
                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Cohort:</span>
                            <GlassSelect
                                value={groupCol}
                                onChange={(e) => setGroupCol(e.target.value)}
                                className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-white cursor-pointer"
                            >
                                {categoricalCols.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </GlassSelect>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Metric:</span>
                            <GlassSelect
                                value={metricCol}
                                onChange={(e) => setMetricCol(e.target.value)}
                                className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-white cursor-pointer"
                            >
                                {numericCols.map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </GlassSelect>
                        </div>

                        <div className="flex items-center gap-1.5">
                            <span className="text-neutral-400">Statistic:</span>
                            <GlassSelect
                                value={aggFunc}
                                onChange={(e) => setAggFunc(e.target.value)}
                                className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-1 text-xs text-white cursor-pointer"
                            >
                                <option value="mean">Mean (Average)</option>
                                <option value="median">Median</option>
                                <option value="sum">Sum (Total)</option>
                            </GlassSelect>
                        </div>

                        <div className="flex items-center gap-1.5 ml-auto">
                            <button
                                type="button"
                                onClick={() => setGroupOrientation(groupOrientation === "vertical" ? "horizontal" : "vertical")}
                                className="px-2 py-1 rounded border border-neutral-700 bg-neutral-900 text-neutral-300 hover:text-white cursor-pointer text-[10px]"
                            >
                                {groupOrientation === "vertical" ? "Horizontal 📋" : "Vertical 📊"}
                            </button>
                            <GlassSelect
                                value={hasCompCardOverride ? (compCardPalette?.id || paletteId) : "__global__"}
                                onChange={(e) => setCardPalette("comparisons_main", e.target.value)}
                                aria-label="Chart palette"
                                className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1 text-[10px] text-neutral-200 cursor-pointer"
                            >
                                <option value="__global__">Global ({allPalettes.find((p) => p.id === paletteId)?.name || paletteId})</option>
                                {allPalettes.map((p) => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </GlassSelect>
                        </div>
                    </div>

                    <HyperChartCard
                        title={`${metricCol} by ${groupCol}`}
                        subtitle={`${aggFunc.charAt(0).toUpperCase() + aggFunc.slice(1)} across categories`}
                        data={groupResult?.data_points}
                        loading={groupLoading}
                        error={groupError}
                        cardKey="comparisons_main"
                    >
                        <GradientBarChart
                            data={(groupResult?.data_points || []).map((d) => ({
                                name: d.category || d.name,
                                value: d.value,
                                count: d.count,
                                share_pct: d.share_pct
                            }))}
                            xKey="name"
                            yKey="value"
                            metricName={metricCol}
                            variant={paletteVariant}
                            layout={groupOrientation}
                            showValuesOnTop={true}
                            height={340}
                            onBarClick={handleBarClick}
                        />

                        {/* Statistical Footer */}
                        <div className="mt-3 px-3 py-2 rounded-xl bg-neutral-900/60 border border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
                            <span>Dimension: <strong className="text-white">{groupCol}</strong> ({groupResult?.data_points?.length || 0} categories)</span>
                            <span>Target: <strong className="text-cyan-400">{metricCol}</strong></span>
                        </div>
                    </HyperChartCard>
                </div>
            )}

            {/* Mode 2: Multi-Metric Comparative Overview */}
            {compMode === "metrics" && (
                <div className="space-y-4">
                    {/* Metric Selector Pills */}
                    <div className="p-3.5 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] space-y-2">
                        <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block font-mono">
                            Select up to 6 quantitative metrics to compare:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                            {numericCols.map((colName) => {
                                const isSelected = selectedMetrics.includes(colName);
                                return (
                                    <button
                                        key={colName}
                                        type="button"
                                        onClick={() => toggleMetric(colName)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                                            isSelected
                                                ? "bg-cyan-600 text-white font-semibold shadow-xs"
                                                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-400 hover:text-white"
                                        }`}
                                    >
                                        {colName}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Multi-Metric Comparison Card */}
                    <HyperChartCard
                        title="Mean across numeric columns"
                        subtitle="Comparison of mean values across selected columns"
                        data={metricComparisonData}
                    >
                        <GradientBarChart
                            data={metricComparisonData}
                            xKey="name"
                            yKey="mean"
                            metricName="Mean Value"
                            variant={paletteVariant}
                            layout="auto"
                            showValuesOnTop={true}
                            height={280}
                        />
                    </HyperChartCard>

                    {/* Statistical Summary Table */}
                    <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] shadow-xs overflow-x-auto">
                        <table className="w-full border-collapse text-xs font-mono">
                            <thead>
                                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 text-[10px] font-semibold text-neutral-400 uppercase">
                                    <th className="p-2.5 text-left">Metric Feature</th>
                                    <th className="p-2.5 text-right">Min</th>
                                    <th className="p-2.5 text-right text-cyan-400">Mean (&mu;)</th>
                                    <th className="p-2.5 text-right">Median</th>
                                    <th className="p-2.5 text-right">Std Dev (&sigma;)</th>
                                    <th className="p-2.5 text-right">Max</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
                                {metricComparisonData.map((m) => (
                                    <tr key={m.metric} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/40 text-[11px]">
                                        <td className="p-2.5 font-semibold text-neutral-200">{m.metric}</td>
                                        <td className="p-2.5 text-right text-neutral-500">{m.min?.toLocaleString()}</td>
                                        <td className="p-2.5 text-right text-cyan-400 font-bold">{m.mean?.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                                        <td className="p-2.5 text-right text-neutral-300">{m.median?.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                                        <td className="p-2.5 text-right text-neutral-500">{m.std?.toLocaleString(undefined, { maximumFractionDigits: 2 })}</td>
                                        <td className="p-2.5 text-right text-neutral-500">{m.max?.toLocaleString()}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}
