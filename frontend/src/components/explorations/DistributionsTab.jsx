import React, { useState, useMemo, useEffect, useCallback } from "react";
import GlassSelect from "../common/GlassSelect";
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
import HyperChartCard from "./hypercharts/HyperChartCard";
import GradientBarChart from "./hypercharts/GradientBarChart";
import ParetoHyperChart from "./hypercharts/ParetoHyperChart";
import HyperBoxPlot from "./hypercharts/HyperBoxPlot";
const HorizontalBoxPlot = HyperBoxPlot;
import { formatCompactNumber } from "./hypercharts/chartTheme";
import { queryDatasetExploration, updateDatasetOverrides } from "../../services/api";
import { usePalette } from "../../context/PaletteContext";

export default function DistributionsTab({
    datasetId,
    profile,
    advancedEda,
    activeFilters = {},
    cleaningSteps = [],
    filteredRowCount = null,
    onApplyFilter,
    onRefresh,
    onOpenCalculation
}) {
    const columns = useMemo(() => profile?.columns || [], [profile]);

    // Categorize features by semantic and data types
    const { numericCols, categoricalCols, temporalCols, booleanCols } = useMemo(() => {
        const num = [];
        const cat = [];
        const temp = [];
        const bool = [];

        columns.forEach((c) => {
            const st = (c.semantic_type || "").toLowerCase();
            const dt = (c.data_type || "").toLowerCase();

            if (st === "temporal" || st === "datetime" || st === "date" || dt.includes("date") || dt.includes("time")) {
                temp.push(c.column);
            } else if (st === "boolean" || st === "binary" || dt.includes("bool")) {
                bool.push(c.column);
            } else if (st === "numeric" || dt.includes("int") || dt.includes("float")) {
                num.push(c.column);
            } else {
                cat.push(c.column);
            }
        });

        return {
            numericCols: num,
            categoricalCols: cat,
            temporalCols: temp,
            booleanCols: bool
        };
    }, [columns]);

    // Initial selected column (and reset when dataset/columns change)
    const [selectedFeature, setSelectedFeature] = useState(
        numericCols[0] || categoricalCols[0] || temporalCols[0] || booleanCols[0] || (columns[0]?.column ?? "")
    );

    useEffect(() => {
        const validNames = columns.map((c) => c.column);
        if (validNames.length > 0 && !validNames.includes(selectedFeature)) {
            setSelectedFeature(
                numericCols[0] || categoricalCols[0] || temporalCols[0] || booleanCols[0] || validNames[0]
            );
            setSplitBy("");
        }
    }, [columns, numericCols, categoricalCols, temporalCols, booleanCols, selectedFeature]);

    // Profile info for active column
    const activeColProfile = useMemo(() => {
        return columns.find((c) => c.column === selectedFeature) || null;
    }, [columns, selectedFeature]);

    // EDA distribution data if available (static fallback)
    const activeEdaDist = useMemo(() => {
        if (!advancedEda?.distributions) return null;
        return advancedEda.distributions.find((d) => d.column === selectedFeature) || null;
    }, [advancedEda, selectedFeature]);

    // Palette variant for distributions (wired to PaletteContext, auto-syncs with global palette when no per-card override)
    const { paletteId, allPalettes, cardPalettes, getCardPalette, setCardPalette } = usePalette();
    const hasDistCardOverride = Boolean(cardPalettes?.distributions_main);
    const distCardPalette = getCardPalette("distributions_main");
    const paletteVariant = hasDistCardOverride ? distCardPalette?.id || paletteId : paletteId;
    // View modes for continuous numeric: "histogram" | "kde" | "pareto" | "ecdf"
    const [viewMode, setViewMode] = useState("histogram");
    // View modes for discrete categorical: "frequencies" | "pareto"
    const [catViewMode, setCatViewMode] = useState("frequencies");
    // Orientation override: "auto" | "horizontal" | "vertical"
    const [orientationOverride, setOrientationOverride] = useState("auto");
    // Top-N selection for categorical
    const [catTopN, setCatTopN] = useState(15);
    // Searchable column filter, numeric bin count, log scale, split-by, and range brush
    const [colSearch, setColSearch] = useState("");
    const [binCount, setBinCount] = useState("auto");
    const [logScale, setLogScale] = useState(false);
    const [splitBy, setSplitBy] = useState("");
    const [brushMin, setBrushMin] = useState("");
    const [brushMax, setBrushMax] = useState("");
    // Missing-value controls (default on for distributions)
    const [includeMissing, setIncludeMissing] = useState(true);
    const [showMissingPopover, setShowMissingPopover] = useState(false);
    const activeTokens = profile?.missing_info?.tokens_used || ["", "?", "na", "n/a", "null", "none", "nan", "-", "--"];
    const [tokensDraft, setTokensDraft] = useState(activeTokens.filter(Boolean).join(", "));

    // Dynamic backend distribution result
    const [distResponse, setDistResponse] = useState(null);
    const [distLoading, setDistLoading] = useState(false);
    const [distError, setDistError] = useState(null);

    // Fetch dynamic distribution from backend with stale-response cancellation
    useEffect(() => {
        if (!datasetId || !selectedFeature) return;
        let isMounted = true;
        setDistLoading(true);
        setDistError(null);

        queryDatasetExploration(datasetId, {
            query_type: "distribution",
            column: selectedFeature,
            include_missing: includeMissing,
            max_points: binCount === "auto" ? undefined : Number(binCount),
            split_by: splitBy || undefined,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setDistResponse(res.data || null);
            })
            .catch((err) => {
                if (isMounted) {
                    console.warn("Distribution query failed:", err);
                    setDistError(err.message || "Failed to load distribution query.");
                }
            })
            .finally(() => {
                if (isMounted) setDistLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, [datasetId, selectedFeature, includeMissing, binCount, splitBy, activeFilters, cleaningSteps]);

    // Effective feature type from response summary or profile fallback
    const resolvedFeatureType = useMemo(() => {
        const summaryType = distResponse?.summary?.semantic_type;
        if (summaryType) return summaryType;
        const st = (activeColProfile?.semantic_type || "").toLowerCase();
        const dt = (activeColProfile?.data_type || "").toLowerCase();
        if (st === "temporal" || st === "datetime" || st === "date" || dt.includes("date") || dt.includes("time")) return "temporal";
        if (st === "boolean" || st === "binary" || dt.includes("bool")) return "boolean";
        if (st === "numeric" || dt.includes("int") || dt.includes("float")) return "numeric";
        return "categorical";
    }, [distResponse, activeColProfile]);

    const isNumeric = resolvedFeatureType === "numeric";
    const isTemporal = resolvedFeatureType === "temporal";
    const isBoolean = resolvedFeatureType === "boolean";
    const isEmpty = resolvedFeatureType === "empty";

    // Summary statistics from backend or fallback (unwrap nested .statistics object)
    const summaryStats = useMemo(() => {
        return (
            distResponse?.summary?.statistics ||
            distResponse?.summary ||
            activeEdaDist?.statistics ||
            activeColProfile?.statistics ||
            {}
        );
    }, [distResponse, activeEdaDist, activeColProfile]);

    // Formatted and prepared numerical histogram data
    const preparedHistogramData = useMemo(() => {
        const raw = (distResponse?.data_points && (resolvedFeatureType === "numeric" || resolvedFeatureType === "temporal"))
            ? distResponse.data_points
            : (activeEdaDist?.histogram || []);

        if (!raw || raw.length === 0) return [];
        return raw.map((d, i) => {
            const start = d.bin_start;
            const end = d.bin_end;
            const center = d.bin_center ?? (start != null && end != null ? (start + end) / 2 : i);
            const label = d.label || (start != null && end != null
                ? `${formatCompactNumber(start)} - ${formatCompactNumber(end)}`
                : String(d.name || center));
            return {
                ...d,
                label,
                bin_center: center,
                count: Number(d.count ?? d.value ?? 0)
            };
        });
    }, [distResponse, resolvedFeatureType, activeEdaDist]);

    const totalHistogramCount = useMemo(() => {
        return preparedHistogramData.reduce((acc, d) => acc + (d.count || 0), 0);
    }, [preparedHistogramData]);

    // Continuous Density (KDE) data points
    const kdeData = useMemo(() => {
        if (!preparedHistogramData.length || totalHistogramCount === 0) return [];
        return preparedHistogramData.map((d) => ({
            label: d.label,
            bin_center: d.bin_center,
            density: Number(((d.count / totalHistogramCount) * 100).toFixed(2)),
            count: d.count
        }));
    }, [preparedHistogramData, totalHistogramCount]);

    // Categorical frequencies
    const preparedCategoricalData = useMemo(() => {
        const points = distResponse?.data_points || [];
        if (points.length > 0 && (resolvedFeatureType === "categorical" || resolvedFeatureType === "boolean")) {
            const normalized = points.map((p) => ({
                name: String(p.name || p.label || p.category || ""),
                count: Number(p.count ?? p.value ?? 0),
                share_pct: Number(p.share_pct ?? 0),
                cum_pct: Number(p.cum_pct ?? 0),
                is_above_80: Boolean(p.is_above_80)
            }));

            if (catTopN === 0 || normalized.length <= catTopN) {
                return normalized;
            }
            const topSlice = normalized.slice(0, catTopN);
            const remaining = normalized.slice(catTopN);
            const remainingCount = remaining.reduce((acc, r) => acc + r.count, 0);
            const totalCount = normalized.reduce((acc, r) => acc + r.count, 0);
            if (remainingCount > 0) {
                topSlice.push({
                    name: `Other (${remaining.length} categories)`,
                    count: remainingCount,
                    share_pct: totalCount > 0 ? Number(((remainingCount / totalCount) * 100).toFixed(1)) : 0,
                    cum_pct: 100,
                    is_above_80: false
                });
            }
            return topSlice;
        }

        // Fallback to activeColProfile top_values
        if (!activeColProfile) return [];
        const topVals = activeColProfile.top_values || [];
        if (!topVals || topVals.length === 0) return [];
        const total = topVals.reduce((acc, v) => acc + (v.count || 0), 0);
        const effectiveSlice = catTopN > 0 ? topVals.slice(0, catTopN) : topVals;
        return effectiveSlice.map((v) => ({
            name: String(v.value ?? ""),
            count: Number(v.count ?? 0),
            share_pct: total > 0 ? Number(((v.count / total) * 100).toFixed(1)) : 0
        }));
    }, [distResponse, resolvedFeatureType, catTopN, activeColProfile]);

    // Pareto (80/20) data points (immutable reduce)
    const paretoData = useMemo(() => {
        const source = isNumeric
            ? preparedHistogramData.map((d) => ({ name: d.label, count: d.count }))
            : preparedCategoricalData.map((c) => ({ name: c.name, count: c.count }));
        if (!source || source.length === 0) return [];
        const sorted = [...source].sort((a, b) => b.count - a.count);
        const total = sorted.reduce((acc, d) => acc + (d.count || 0), 0);
        if (total === 0) return [];
        return sorted.reduce((acc, d) => {
            const prevCum = acc.length > 0 ? acc[acc.length - 1]._cumRaw : 0;
            const cum = prevCum + d.count;
            acc.push({
                name: d.name,
                count: d.count,
                _cumRaw: cum,
                cum_pct: Number(((cum / total) * 100).toFixed(1)),
                share_pct: Number(((d.count / total) * 100).toFixed(1))
            });
            return acc;
        }, []);
    }, [isNumeric, preparedHistogramData, preparedCategoricalData]);

    // ECDF data points (immutable reduce)
    const ecdfData = useMemo(() => {
        if (!preparedHistogramData.length || totalHistogramCount === 0) return [];
        const sorted = [...preparedHistogramData].sort((a, b) => a.bin_center - b.bin_center);
        return sorted.reduce((acc, d) => {
            const prevCum = acc.length > 0 ? acc[acc.length - 1]._cumRaw : 0;
            const cum = prevCum + d.count;
            acc.push({
                label: d.label,
                bin_center: d.bin_center,
                _cumRaw: cum,
                cum_pct: Number(((cum / totalHistogramCount) * 100).toFixed(1)),
                count: d.count
            });
            return acc;
        }, []);
    }, [preparedHistogramData, totalHistogramCount]);

    // Box plot data
    const boxPlotData = useMemo(() => {
        return summaryStats?.box_plot || activeEdaDist?.box_plot || null;
    }, [summaryStats, activeEdaDist]);

    const handleCategoryClick = useCallback((name) => {
        if (!name || name.startsWith("Other (") || !onApplyFilter) return;
        onApplyFilter(selectedFeature, [name]);
    }, [selectedFeature, onApplyFilter]);

    return (
        <div className="space-y-3">
            {/* Feature Selector Toolbar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 p-3 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(22,28,40,0.58)] backdrop-blur-[12px]">
                <div className="flex flex-wrap items-center gap-3">
                    <input
                        type="text"
                        value={colSearch}
                        onChange={(e) => setColSearch(e.target.value)}
                        placeholder="Search column..."
                        aria-label="Search distribution columns"
                        className="h-8 w-40 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2.5 text-xs text-neutral-900 dark:text-white"
                    />
                    <label className="text-xs font-semibold text-neutral-400">
                        Feature:
                    </label>
                    <GlassSelect
                        value={selectedFeature}
                        onChange={(e) => setSelectedFeature(e.target.value)}
                        className="rounded-xl border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-3 py-1.5 text-xs font-semibold text-neutral-900 dark:text-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-cyan-500/20 font-mono"
                    >
                        {numericCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).length > 0 && (
                            <optgroup label="Quantitative Numeric">
                                {numericCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </optgroup>
                        )}
                        {categoricalCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).length > 0 && (
                            <optgroup label="Categorical & Discrete">
                                {categoricalCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </optgroup>
                        )}
                        {temporalCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).length > 0 && (
                            <optgroup label="Temporal Dimensions">
                                {temporalCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </optgroup>
                        )}
                        {booleanCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).length > 0 && (
                            <optgroup label="Boolean & Binary Flags">
                                {booleanCols.filter((c) => c.toLowerCase().includes(colSearch.toLowerCase())).map((c) => (
                                    <option key={c} value={c}>{c}</option>
                                ))}
                            </optgroup>
                        )}
                    </GlassSelect>

                    <span className="text-[11px] px-2 py-0.5 rounded-md font-mono bg-neutral-100 dark:bg-neutral-800 text-cyan-400 uppercase">
                        {resolvedFeatureType}
                    </span>

                    {categoricalCols.length > 0 && (
                        <GlassSelect
                            value={splitBy}
                            onChange={(e) => setSplitBy(e.target.value)}
                            aria-label="Split distribution by dimension"
                            className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2.5 py-1 text-xs text-neutral-700 dark:text-neutral-200 cursor-pointer"
                        >
                            <option value="">Split by: None</option>
                            {categoricalCols.filter((c) => c !== selectedFeature).map((c) => (
                                <option key={c} value={c}>Split: {c}</option>
                            ))}
                        </GlassSelect>
                    )}

                    <span className="text-xs font-mono tabular-nums text-neutral-500">
                        {(filteredRowCount ?? profile?.overview?.total_rows ?? profile?.total_rows ?? 0).toLocaleString()} of {(profile?.overview?.total_rows ?? profile?.total_rows ?? 0).toLocaleString()} rows
                    </span>
                </div>

                {distLoading && (
                    <div className="flex items-center gap-1.5 text-xs font-mono text-cyan-400">
                        <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                        <span>Computing distribution...</span>
                    </div>
                )}
            </div>

            {/* Error Notice if query failed */}
            {distError && (
                <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-300 text-xs flex items-center justify-between font-mono">
                    <span>{distError}</span>
                    <button
                        type="button"
                        onClick={fetchDistribution}
                        className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 font-semibold cursor-pointer"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* Feature Statistics Ribbon */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
                <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                    <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Distinct Values</span>
                    <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                        {(summaryStats.unique_count ?? activeColProfile?.unique_count)?.toLocaleString() ?? "--"}
                    </span>
                </div>
                <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                    <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Missing Values</span>
                    <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                        {(summaryStats.missing_count ?? activeColProfile?.missing_count ?? 0).toLocaleString()} ({(summaryStats.missing_percentage ?? activeColProfile?.missing_percentage ?? 0)}%)
                    </span>
                </div>

                {isNumeric ? (
                    <>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Mean (<span className="normal-case">&mu;</span>)</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {summaryStats.mean?.toLocaleString(undefined, { maximumFractionDigits: 2 }) ?? "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Std Deviation (<span className="normal-case">&sigma;</span>)</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {summaryStats.std?.toLocaleString(undefined, { maximumFractionDigits: 2 }) ?? "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Skewness</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {summaryStats.skewness?.toLocaleString(undefined, { maximumFractionDigits: 2 }) ?? "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Excess Kurtosis</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {summaryStats.excess_kurtosis?.toLocaleString(undefined, { maximumFractionDigits: 2 }) ?? "--"}
                            </span>
                        </div>
                    </>
                ) : isTemporal ? (
                    <>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] col-span-2">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Date Range</span>
                            <span className="text-xs font-bold text-cyan-400 font-mono truncate block">
                                {summaryStats.temporal_summary?.min_date || "--"} &rarr; {summaryStats.temporal_summary?.max_date || "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Days Span</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {summaryStats.temporal_summary?.days_span?.toLocaleString() ?? "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Intervals</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {preparedHistogramData.length}
                            </span>
                        </div>
                    </>
                ) : isBoolean ? (
                    <>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">True / 1</span>
                            <span className="text-base font-bold text-cyan-400 font-mono">
                                {summaryStats.class_balance?.["True"]?.toLocaleString() ?? preparedCategoricalData[0]?.count?.toLocaleString() ?? "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">False / 0</span>
                            <span className="text-base font-bold text-neutral-300 font-mono">
                                {summaryStats.class_balance?.["False"]?.toLocaleString() ?? preparedCategoricalData[1]?.count?.toLocaleString() ?? "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] col-span-2">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Total Sample</span>
                            <span className="text-xs text-neutral-300 font-mono">
                                {summaryStats.sample_size?.toLocaleString() ?? "--"} records analyzed
                            </span>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Top Category</span>
                            <span className="text-xs font-bold text-neutral-900 dark:text-white font-mono truncate block" title={summaryStats.top_category || preparedCategoricalData[0]?.name}>
                                {summaryStats.top_category || preparedCategoricalData[0]?.name || "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Top Frequency</span>
                            <span className="text-base font-bold text-neutral-900 dark:text-white font-mono">
                                {(summaryStats.top_frequency || preparedCategoricalData[0]?.count)?.toLocaleString() || "--"}
                            </span>
                        </div>
                        <div className="p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] col-span-2">
                            <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider block">Sample Size</span>
                            <span className="text-xs text-neutral-300 font-mono">
                                {summaryStats.sample_size?.toLocaleString() ?? "--"} observations
                            </span>
                        </div>
                    </>
                )}
            </div>

            {/* Main Distribution Chart Area */}
            <div className="space-y-6">
                {isEmpty ? (
                    <div className="p-8 rounded-2xl border border-neutral-800 bg-[#0C0F14] text-center text-xs font-mono text-neutral-400">
                        <span className="text-amber-400 font-bold block mb-1">Column Contains 100% Missing Values</span>
                        No non-null records available to compute distribution for &quot;{selectedFeature}&quot;.
                    </div>
                ) : isNumeric ? (
                    <>
                        <HyperChartCard
                            title={
                                viewMode === "kde"
                                    ? `Kernel Density Estimation: ${selectedFeature}`
                                    : viewMode === "pareto"
                                    ? `Pareto 80/20 Distribution: ${selectedFeature}`
                                    : viewMode === "ecdf"
                                    ? `Empirical CDF Function: ${selectedFeature}`
                                    : `Frequency Histogram: ${selectedFeature}`
                            }
                            subtitle={
                                viewMode === "kde"
                                    ? "Continuous probability density curve"
                                    : viewMode === "pareto"
                                    ? "Ranked observation volume with 80% threshold line"
                                    : viewMode === "ecdf"
                                    ? "Cumulative probability function across quartile milestones"
                                    : "Binned frequency distribution across uniform value intervals"
                            }
                            badge={
                                viewMode === "kde"
                                    ? "DENSITY"
                                    : viewMode === "pareto"
                                    ? "PARETO 80/20"
                                    : viewMode === "ecdf"
                                    ? "ECDF"
                                    : summaryStats?.outliers_detected > 0
                                    ? `${summaryStats.outliers_detected} OUTLIERS`
                                    : "HISTOGRAM"
                            }
                            data={preparedHistogramData}
                            loading={distLoading}
                            controls={
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <div className="flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 p-0.5 text-[10px] font-mono">
                                        <button
                                            type="button"
                                            onClick={() => setViewMode("histogram")}
                                            className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                                                viewMode === "histogram"
                                                    ? "bg-neutral-800 text-cyan-400 font-semibold"
                                                    : "text-neutral-500 hover:text-white"
                                            }`}
                                        >
                                            Histogram
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setViewMode("kde")}
                                            className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                                                viewMode === "kde"
                                                    ? "bg-neutral-800 text-cyan-400 font-semibold"
                                                    : "text-neutral-500 hover:text-white"
                                            }`}
                                        >
                                            KDE
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setViewMode("pareto")}
                                            className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                                                viewMode === "pareto"
                                                    ? "bg-neutral-800 text-cyan-400 font-semibold"
                                                    : "text-neutral-500 hover:text-white"
                                            }`}
                                        >
                                            Pareto
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setViewMode("ecdf")}
                                            className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                                                viewMode === "ecdf"
                                                    ? "bg-neutral-800 text-cyan-400 font-semibold"
                                                    : "text-neutral-500 hover:text-white"
                                            }`}
                                        >
                                            ECDF
                                        </button>
                                    </div>

                                    {viewMode === "histogram" && (
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <GlassSelect
                                                value={binCount}
                                                onChange={(e) => setBinCount(e.target.value)}
                                                aria-label="Histogram bin count"
                                                className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-0.5 text-[10px] text-neutral-300 font-mono cursor-pointer"
                                            >
                                                <option value="auto">Bins: Auto</option>
                                                <option value="10">10 bins</option>
                                                <option value="20">20 bins</option>
                                                <option value="30">30 bins</option>
                                                <option value="50">50 bins</option>
                                            </GlassSelect>
                                            <button
                                                type="button"
                                                onClick={() => setLogScale((v) => !v)}
                                                className={`px-2 py-0.5 rounded border text-[10px] font-mono cursor-pointer ${
                                                    logScale
                                                        ? "border-cyan-500 text-cyan-400 bg-cyan-500/10"
                                                        : "border-neutral-700 text-neutral-400"
                                                }`}
                                            >
                                                {logScale ? "Log Y" : "Linear Y"}
                                            </button>
                                            <GlassSelect
                                                value={hasDistCardOverride ? (distCardPalette?.id || paletteId) : "__global__"}
                                                onChange={(e) => setCardPalette("distributions_main", e.target.value)}
                                                aria-label="Chart palette"
                                                className="rounded-lg border border-neutral-700 bg-neutral-900 px-2 py-0.5 text-[10px] text-neutral-300 font-mono cursor-pointer"
                                            >
                                                <option value="__global__">Global ({allPalettes.find((p) => p.id === paletteId)?.name || paletteId})</option>
                                                {allPalettes.map((p) => (
                                                    <option key={p.id} value={p.id}>{p.name}</option>
                                                ))}
                                            </GlassSelect>
                                        </div>
                                    )}
                                </div>
                            }
                            cardKey="distributions_main"
                            onInspectCalculation={onOpenCalculation ? () => onOpenCalculation({
                                title: `Distribution: ${selectedFeature}`,
                                queryType: "distribution",
                                column: selectedFeature,
                                groupColumn: selectedFeature,
                                aggregation: "count",
                                splitBy: splitBy || undefined,
                                filters: activeFilters,
                                cleaningSteps,
                                rowsBefore: profile?.total_rows,
                                rowsAfter: filteredRowCount ?? profile?.total_rows
                            }) : undefined}
                        >
                            {viewMode === "histogram" && (
                                <div className="space-y-3">
                                    <GradientBarChart
                                        data={logScale ? preparedHistogramData.map((d) => ({ ...d, count: d.count > 0 ? Number(Math.log10(d.count + 1).toFixed(2)) : 0 })) : preparedHistogramData}
                                        xKey="label"
                                        yKey="count"
                                        variant={paletteVariant}
                                        layout="horizontal"
                                        showValuesOnTop={true}
                                        height={300}
                                    />
                                    {onApplyFilter && (
                                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-200/60 dark:border-neutral-800 text-xs">
                                            <span className="text-neutral-400 font-medium">Range filter:</span>
                                            <input
                                                type="number"
                                                placeholder="Min"
                                                value={brushMin}
                                                onChange={(e) => setBrushMin(e.target.value)}
                                                className="w-24 h-7 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                                            />
                                            <span className="text-neutral-400">to</span>
                                            <input
                                                type="number"
                                                placeholder="Max"
                                                value={brushMax}
                                                onChange={(e) => setBrushMax(e.target.value)}
                                                className="w-24 h-7 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs font-mono"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (brushMin !== "" || brushMax !== "") {
                                                        onApplyFilter(selectedFeature, {
                                                            min: brushMin !== "" ? Number(brushMin) : undefined,
                                                            max: brushMax !== "" ? Number(brushMax) : undefined
                                                        });
                                                    }
                                                }}
                                                className="px-2.5 py-1 rounded bg-[var(--accent)] text-white text-xs font-medium cursor-pointer"
                                            >
                                                Apply Range
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {viewMode === "kde" && (
                                <div className="h-72 w-full">
                                    <ResponsiveContainer width="100%" height={280}>
                                        <AreaChart data={kdeData} margin={{ top: 10, right: 15, left: -10, bottom: 15 }}>
                                            <defs>
                                                <linearGradient id="kdeDensityGradient" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.4} />
                                                    <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#262626" opacity={0.15} vertical={false} />
                                            <XAxis
                                                dataKey="label"
                                                tick={{ fill: "#888", fontSize: 9 }}
                                                angle={-20}
                                                textAnchor="end"
                                            />
                                            <YAxis
                                                tick={{ fill: "#888", fontSize: 9 }}
                                                tickFormatter={(v) => `${v}%`}
                                            />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: "var(--surface-raised)",
                                                    borderColor: "var(--border-strong)",
                                                    borderRadius: 8,
                                                    fontSize: 11,
                                                    color: "var(--text)"
                                                }}
                                                labelStyle={{ color: "var(--text)", fontWeight: 600 }}
                                                itemStyle={{ color: "var(--text)" }}
                                                formatter={(val, name, item) => [
                                                    `${val}% Probability Density (${item.payload.count?.toLocaleString()} obs)`,
                                                    "Density"
                                                ]}
                                            />
                                            <Area
                                                type="monotone"
                                                dataKey="density"
                                                stroke="var(--chart-1)"
                                                strokeWidth={2.5}
                                                fillOpacity={1}
                                                fill="url(#kdeDensityGradient)"
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            )}

                            {viewMode === "pareto" && (
                                <ParetoHyperChart data={paretoData} height={300} />
                            )}

                            {viewMode === "ecdf" && (
                                <div className="h-72 w-full">
                                    <ResponsiveContainer width="100%" height={280}>
                                        <AreaChart data={ecdfData} margin={{ top: 12, right: 15, left: -5, bottom: 15 }}>
                                            <defs>
                                                <linearGradient id="ecdfAreaGradient" x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor="var(--chart-4)" stopOpacity={0.35} />
                                                    <stop offset="95%" stopColor="var(--chart-4)" stopOpacity={0.0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#262626" opacity={0.15} vertical={false} />
                                            <XAxis
                                                dataKey="label"
                                                tick={{ fill: "#888", fontSize: 9 }}
                                                angle={-20}
                                                textAnchor="end"
                                            />
                                            <YAxis
                                                domain={[0, 100]}
                                                tick={{ fill: "#888", fontSize: 9 }}
                                                tickFormatter={(v) => `${v}%`}
                                            />
                                            <ReferenceLine
                                                y={25}
                                                stroke="#6B7280"
                                                strokeDasharray="2 2"
                                                label={{ value: "Q1", fill: "#9CA3AF", fontSize: 9, position: "insideTopLeft" }}
                                            />
                                            <ReferenceLine
                                                y={50}
                                                stroke="#06B6D4"
                                                strokeDasharray="2 2"
                                                label={{ value: "Median", fill: "#06B6D4", fontSize: 9, position: "insideTopLeft" }}
                                            />
                                            <ReferenceLine
                                                y={75}
                                                stroke="#6B7280"
                                                strokeDasharray="2 2"
                                                label={{ value: "Q3", fill: "#9CA3AF", fontSize: 9, position: "insideTopLeft" }}
                                            />
                                            <Tooltip
                                                contentStyle={{
                                                    backgroundColor: "var(--surface-raised)",
                                                    borderColor: "var(--border-strong)",
                                                    borderRadius: 8,
                                                    fontSize: 11,
                                                    color: "var(--text)"
                                                }}
                                                labelStyle={{ color: "var(--text)", fontWeight: 600 }}
                                                itemStyle={{ color: "var(--text)" }}
                                                formatter={(val, name, item) => [
                                                    `${val}% observations \u2264 boundary (${item.payload.count?.toLocaleString()} in bin)`,
                                                    "Cumulative"
                                                ]}
                                            />
                                            <Area
                                                type="stepAfter"
                                                dataKey="cum_pct"
                                                stroke="#A78BFA"
                                                strokeWidth={2.5}
                                                fillOpacity={1}
                                                fill="url(#ecdfAreaGradient)"
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                </div>
                            )}

                            {/* Statistical Footer */}
                            <div className="mt-3 px-3 py-2 rounded-xl bg-neutral-900/60 border border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
                                <span>Total Sample: {totalHistogramCount.toLocaleString()} observations</span>
                                <span>Spread: [{summaryStats.min?.toLocaleString()} to {summaryStats.max?.toLocaleString()}]</span>
                            </div>
                        </HyperChartCard>

                        {/* Horizontal Box Plot */}
                        {boxPlotData && (
                            <HorizontalBoxPlot boxPlotData={boxPlotData} kdeData={kdeData} featureName={selectedFeature} />
                        )}
                    </>
                ) : isTemporal ? (
                    /* Temporal Dimension Distribution */
                    <HyperChartCard
                        title={`Temporal Period Distribution: ${selectedFeature}`}
                        subtitle="Chronological observation volume aggregated across uniform intervals"
                        badge="TEMPORAL"
                        data={preparedHistogramData}
                        loading={distLoading}
                    >
                        <GradientBarChart
                            data={preparedHistogramData}
                            xKey="label"
                            yKey="count"
                            variant={paletteVariant}
                            layout="auto"
                            showValuesOnTop={true}
                            height={300}
                        />

                        {/* Seasonality Breakdown */}
                        {summaryStats.temporal_summary && (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4 pt-4 border-t border-neutral-800">
                                {summaryStats.temporal_summary.seasonality_day_of_week && (
                                    <div>
                                        <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider block mb-2 font-mono">
                                            Day-of-Week Seasonality
                                        </span>
                                        <GradientBarChart
                                            data={Object.entries(summaryStats.temporal_summary.seasonality_day_of_week).map(([k, v]) => ({ name: k, value: v }))}
                                            xKey="name"
                                            yKey="value"
                                            variant={paletteVariant}
                                            layout="horizontal"
                                            showValuesOnTop={true}
                                            height={200}
                                        />
                                    </div>
                                )}
                                {summaryStats.temporal_summary.seasonality_month_of_year && (
                                    <div>
                                        <span className="text-[11px] font-semibold text-neutral-400 uppercase tracking-wider block mb-2 font-mono">
                                            Monthly Seasonality
                                        </span>
                                        <GradientBarChart
                                            data={Object.entries(summaryStats.temporal_summary.seasonality_month_of_year).map(([k, v]) => ({ name: k, value: v }))}
                                            xKey="name"
                                            yKey="value"
                                            variant={paletteVariant}
                                            layout="horizontal"
                                            showValuesOnTop={true}
                                            height={200}
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </HyperChartCard>
                ) : (
                    /* Categorical Bar & Pareto Analysis */
                    <HyperChartCard
                        title={
                            catViewMode === "pareto"
                                ? `Categorical Pareto Analysis: ${selectedFeature}`
                                : `Category Frequencies: ${selectedFeature}`
                        }
                        subtitle={
                            catViewMode === "pareto"
                                ? "Rank-ordered volume with 80% cumulative threshold"
                                : "Observation count per category (click bar to filter)"
                        }
                        badge={catViewMode === "pareto" ? "PARETO 80/20" : `TOP ${preparedCategoricalData.length} BARS`}
                        data={catViewMode === "pareto" ? paretoData : preparedCategoricalData}
                        loading={distLoading}
                        controls={
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                                <div className="flex rounded-lg border border-neutral-800 bg-neutral-900 p-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setCatViewMode("frequencies")}
                                        className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                                            catViewMode === "frequencies"
                                                ? "bg-neutral-800 text-cyan-400 font-semibold"
                                                : "text-neutral-500 hover:text-white"
                                        }`}
                                    >
                                        Frequencies
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCatViewMode("pareto")}
                                        className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                                            catViewMode === "pareto"
                                                ? "bg-neutral-800 text-cyan-400 font-semibold"
                                                : "text-neutral-500 hover:text-white"
                                        }`}
                                    >
                                        Pareto
                                    </button>
                                </div>

                                {/* Orientation Toggle */}
                                {catViewMode === "frequencies" && (
                                    <button
                                        type="button"
                                        onClick={() => setOrientationOverride((prev) => prev === "vertical" ? "horizontal" : "vertical")}
                                        className="px-2 py-0.5 rounded border border-neutral-800 bg-neutral-900 text-neutral-300 hover:text-white cursor-pointer"
                                        title="Toggle bar chart orientation"
                                    >
                                        {orientationOverride === "horizontal" ? "Horizontal 📋" : "Vertical 📊"}
                                    </button>
                                )}

                                {/* Top-N Selector */}
                                <div className="flex items-center gap-1 text-neutral-400">
                                    <span>Top:</span>
                                    <GlassSelect
                                        value={catTopN}
                                        onChange={(e) => setCatTopN(Number(e.target.value))}
                                        className="rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-neutral-200 cursor-pointer"
                                    >
                                        <option value={5}>5</option>
                                        <option value={10}>10</option>
                                        <option value={15}>15</option>
                                        <option value={25}>25</option>
                                        <option value={0}>All</option>
                                    </GlassSelect>
                                </div>

                                {catViewMode === "frequencies" && (
                                    <GlassSelect
                                        value={hasDistCardOverride ? (distCardPalette?.id || paletteId) : "__global__"}
                                        onChange={(e) => setCardPalette("distributions_main", e.target.value)}
                                        aria-label="Chart palette"
                                        className="rounded border border-neutral-700 bg-neutral-900 px-1.5 py-0.5 text-neutral-200 cursor-pointer"
                                    >
                                        <option value="__global__">Global ({allPalettes.find((p) => p.id === paletteId)?.name || paletteId})</option>
                                        {allPalettes.map((p) => (
                                            <option key={p.id} value={p.id}>{p.name}</option>
                                        ))}
                                    </GlassSelect>
                                )}

                                {/* Include Missing toggle + Editable Missing Tokens Popover */}
                                <label className="inline-flex items-center gap-1 text-[11px] text-neutral-400 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={includeMissing}
                                        onChange={(e) => setIncludeMissing(e.target.checked)}
                                        className="rounded cursor-pointer"
                                    />
                                    <span>Include missing</span>
                                </label>

                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setTokensDraft(activeTokens.filter(Boolean).join(", "));
                                            setShowMissingPopover((p) => !p);
                                        }}
                                        className="px-2 py-0.5 rounded border border-neutral-700 bg-neutral-900 text-[10px] text-neutral-300 hover:text-white cursor-pointer"
                                    >
                                        Missing tokens
                                    </button>
                                    {showMissingPopover && (
                                        <div className="absolute right-0 top-7 z-30 w-64 p-3 rounded-xl border border-neutral-700 bg-[#0B0E14] shadow-xl space-y-2 text-xs">
                                            <div className="font-semibold text-neutral-200">Missing-value tokens (comma-separated)</div>
                                            <input
                                                type="text"
                                                value={tokensDraft}
                                                onChange={(e) => setTokensDraft(e.target.value)}
                                                className="w-full px-2 py-1 rounded border border-neutral-700 bg-neutral-900 text-white font-mono text-[11px]"
                                            />
                                            <div className="flex justify-end gap-1.5">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowMissingPopover(false)}
                                                    className="px-2 py-0.5 rounded text-neutral-400 hover:text-white cursor-pointer"
                                                >
                                                    Cancel
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const parsed = tokensDraft.split(",").map((s) => s.trim());
                                                        setShowMissingPopover(false);
                                                        if (datasetId) {
                                                            await updateDatasetOverrides(datasetId, { missing_tokens: parsed });
                                                            onRefresh?.();
                                                        }
                                                    }}
                                                    className="px-2.5 py-0.5 rounded bg-cyan-600 text-white font-semibold cursor-pointer"
                                                >
                                                    Apply
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        }
                    >
                        {catViewMode === "frequencies" ? (
                            <GradientBarChart
                                data={preparedCategoricalData}
                                xKey="name"
                                yKey="count"
                                variant={paletteVariant}
                                layout={orientationOverride}
                                showValuesOnTop={true}
                                onBarClick={(entry) => handleCategoryClick(entry.name)}
                                height={380}
                            />
                        ) : (
                            <ParetoHyperChart
                                data={paretoData}
                                onBarClick={(name) => handleCategoryClick(name)}
                                height={320}
                            />
                        )}

                        {/* Statistical Footer */}
                        <div className="mt-3 px-3 py-2 rounded-xl bg-neutral-900/60 border border-neutral-800 flex items-center justify-between text-xs font-mono text-neutral-400">
                            <span>Top Category: <strong className="text-white">{summaryStats.top_category || preparedCategoricalData[0]?.name}</strong> ({summaryStats.top_frequency?.toLocaleString() || preparedCategoricalData[0]?.count})</span>
                            <span>{preparedCategoricalData.length} visible categories</span>
                        </div>
                    </HyperChartCard>
                )}
            </div>
        </div>
    );
}
