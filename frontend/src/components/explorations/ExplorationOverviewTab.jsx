import React, { useState, useEffect, useMemo, useCallback, useId } from "react";
import { createPortal } from "react-dom";
import { LayoutGrid, Sparkles } from "lucide-react";
import GlassSelect from "../common/GlassSelect";
import {
    ResponsiveContainer,
    AreaChart,
    Area,
    BarChart,
    Bar,
    PieChart,
    Pie,
    Cell,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip
} from "recharts";
import HyperChartCard from "./hypercharts/HyperChartCard";
import LiquidFillGauge from "./hypercharts/LiquidFillGauge";
import RadialProgressChart from "./hypercharts/RadialProgressChart";
import ArcGaugeChart from "./hypercharts/ArcGaugeChart";
import GradientBarChart from "./hypercharts/GradientBarChart";
import MultiRingChart from "./hypercharts/MultiRingChart";
import SegmentedBarTrack from "./hypercharts/SegmentedBarTrack";
import SegmentedPillMeters from "./hypercharts/SegmentedPillMeters";
import HyperDonutChart from "./hypercharts/HyperDonutChart";
import LiquidDonutChart from "./hypercharts/LiquidDonutChart";
import {
    CHART_PALETTE,
    CHART_SURFACE,
    formatCompactNumber,
    formatValueWithContext,
    calculateAxisMargins,
    formatCategoryLabel,
    copyCategoryToClipboard
} from "./hypercharts/chartTheme";
import { usePalette } from "../../context/PaletteContext";
import AdaptiveIntelligenceSection from "../intelligence/AdaptiveIntelligenceSection";
import AdaptiveDashboardGrid from "../intelligence/AdaptiveDashboardGrid";
import { useDatasetIntelligence } from "../../hooks/useDatasetIntelligence";
import { queryDatasetExploration, analyzeFilteredDataset } from "../../services/api";
import { buildChartTitle, chooseDefaults } from "../../utils/formatters";
import { Button, Popover, SegmentedControl, Select } from "../ui";

export default function ExplorationOverviewTab({
    datasetId,
    profile,
    advancedEda,
    insightsData,
    activeFilters = {},
    crossFilter = null,
    onCrossFilter,
    onApplyFilter,
    onClearFilters,
    onFilteredRowCountChange,
    kpiOverrides = {},
    onUpdateKpiOverride,
    onNavigateTab,
    onAskFollowUp,
    onNotify
}) {
    const columns = useMemo(() => profile?.columns || [], [profile]);
    const { activeTokens } = usePalette();
    const heroGradId = useId().replace(/:/g, "");

    const [dashboardMode, setDashboardMode] = useState(() => {
        try {
            const saved = sessionStorage.getItem("sightloom_overview_dashboard_mode");
            return saved === "ai" || saved === "general" ? saved : "general";
        } catch {
            return "general";
        }
    });
    const [aiActivated, setAiActivated] = useState(() => dashboardMode === "ai");

    const handleDashboardModeChange = useCallback((nextMode) => {
        const normalized = nextMode === "ai" ? "ai" : "general";
        setDashboardMode(normalized);
        if (normalized === "ai") {
            setAiActivated(true);
        }
        try {
            sessionStorage.setItem("sightloom_overview_dashboard_mode", normalized);
        } catch {
            // Ignore storage errors
        }
    }, []);

    const intelState = useDatasetIntelligence(datasetId, {
        enabled: Boolean(datasetId) && aiActivated,
        filters: activeFilters
    });
    const hasBackendDashboard = Boolean(intelState?.intelligence?.overview?.kpis?.length);
    const showGeneralDashboard = dashboardMode === "general";
    const showAiDashboard = dashboardMode === "ai";

    // Categorize columns by semantic types
    const { numericCols, categoricalCols, temporalCols } = useMemo(() => {
        const num = [];
        const cat = [];
        const time = [];
        columns.forEach((c) => {
            if (c.semantic_type === "numeric") num.push(c);
            else if (c.semantic_type === "categorical" || c.semantic_type === "binary" || c.semantic_type === "boolean") cat.push(c);
            else if (c.semantic_type === "temporal" || c.semantic_type === "datetime") time.push(c);
        });
        return { numericCols: num, categoricalCols: cat, temporalCols: time };
    }, [columns]);

    // Dataset Understanding & Domain Classification from backend or client fallback
    const understanding = useMemo(() => {
        return advancedEda?.understanding || advancedEda?.dataset_understanding || null;
    }, [advancedEda]);

    const domainInfo = useMemo(() => {
        if (understanding?.domain) return understanding.domain;
        // Deterministic client fallback if understanding endpoint is pending
        return {
            domain: "general_tabular",
            label: "General Tabular Data",
            confidence: 0.50,
            is_general: true
        };
    }, [understanding]);

    // Resolve evidence-based defaults (never picks identifier or weight-candidate as primary measure)
    const defaults = useMemo(() => chooseDefaults(profile), [profile]);

    const displayNames = useMemo(() => {
        const map = {};
        columns.forEach((c) => {
            map[c.column] = c.display_name || c.column;
        });
        return map;
    }, [columns]);

    const primaryMetricCol = useMemo(() => {
        if (!defaults?.measure || defaults.measure === "__row_count__") return null;
        return defaults.measure;
    }, [defaults]);

    const { primaryCategoryCol, secondaryCategoryCol } = useMemo(() => {
        const pCat = defaults?.dimension || (categoricalCols[0]?.column ?? null);
        const sCat = categoricalCols.find((c) => c.column !== pCat && (c.role ? c.role === "dimension" : true))?.column || null;
        return { primaryCategoryCol: pCat, secondaryCategoryCol: sCat };
    }, [defaults, categoricalCols]);

    const primaryDateCol = useMemo(() => {
        return defaults?.timeColumn || (temporalCols.length > 0 ? temporalCols[0].column : null);
    }, [defaults, temporalCols]);

    // Donut dimension: if no date exists, show secondary category to prevent duplicating Hero chart
    const donutCategoryCol = useMemo(() => {
        if (primaryDateCol) return primaryCategoryCol;
        return secondaryCategoryCol || primaryCategoryCol;
    }, [primaryDateCol, primaryCategoryCol, secondaryCategoryCol]);

    // Interactive metric switcher for the hero chart
    const [heroMetric, setHeroMetric] = useState(primaryMetricCol || "");
    const [heroGranularity, setHeroGranularity] = useState("month");
    const [heroChartType, setHeroChartType] = useState("spline"); // "spline" | "bars"
    const [heroBarOrientation, setHeroBarOrientation] = useState("vertical"); // "auto" | "horizontal" (vertical bars) | "vertical" (horizontal bars)

    // Dynamic data states for executive charts
    const [heroTrendData, setHeroTrendData] = useState(null);
    const [heroTrendLoading, setHeroTrendLoading] = useState(false);

    const [compositionData, setCompositionData] = useState(null);
    const [compositionLoading, setCompositionLoading] = useState(false);

    const [rankingData, setRankingData] = useState(null);
    const [rankingLoading, setRankingLoading] = useState(false);
    const [rankingTopN, setRankingTopN] = useState(7);
    const [rankingSortBy, setRankingSortBy] = useState("value"); // "value" | "label"
    const [rankingSortDir, setRankingSortDir] = useState("desc"); // "desc" | "asc"
    const [rankingIncludeMissing, setRankingIncludeMissing] = useState(false);
    const [rankingGroupOther, setRankingGroupOther] = useState(true);
    const [rankingGroupCol, setRankingGroupCol] = useState("");
    const [rankingMeasureCol, setRankingMeasureCol] = useState("");
    const [rankingAgg, setRankingAgg] = useState("");
    const [rankingCopied, setRankingCopied] = useState(null);

    // Modal / Drawer state for KPI "How is this calculated?" & Health breakdown
    const [kpiModal, setKpiModal] = useState(null);
    const [filteredProfile, setFilteredProfile] = useState(null);
    const hasActiveFilters = useMemo(
        () => Object.entries(activeFilters || {}).some(([, v]) => (Array.isArray(v) ? v.length > 0 : v != null && v !== "")),
        [activeFilters]
    );

    useEffect(() => {
        if (!datasetId || !hasActiveFilters) {
            setFilteredProfile(null);
            return;
        }
        let cancelled = false;
        analyzeFilteredDataset(datasetId, activeFilters)
            .then((res) => {
                if (!cancelled) {
                    setFilteredProfile(res?.data?.profile || null);
                    if (res?.data?.filtered_rows != null) {
                        onFilteredRowCountChange?.(res.data.filtered_rows);
                    }
                }
            })
            .catch(() => {
                if (!cancelled) setFilteredProfile(null);
            });
        return () => {
            cancelled = true;
        };
    }, [datasetId, activeFilters, hasActiveFilters, onFilteredRowCountChange]);

    const ADDITIVE_COL_RE = /(?:^|_)(amount|total|revenue|sales|profit|cost|qty|quantity|units|count|volume|spend|balance|salary|income|weight|distance|hours|minutes|seconds|fee|tax)(?:$|_)/i;
    const isAdditiveCol = (name) => Boolean(name) && ADDITIVE_COL_RE.test(String(name));

    const effectiveRankGroup = rankingGroupCol || primaryCategoryCol;
    const effectiveRankMeasure = rankingMeasureCol || primaryMetricCol || "__row_count__";
    const effectiveRankAgg =
        rankingAgg ||
        (effectiveRankMeasure === "__row_count__"
            ? "count"
            : isAdditiveCol(effectiveRankMeasure)
                ? "sum"
                : "mean");

    // -------------------------------------------------------------------------
    // 1. Fetch Hero Trend (if temporal) or Group Distribution
    // Single source of truth for aggregation so titles & values always agree.
    const heroIsAdditive = isAdditiveCol(heroMetric || primaryMetricCol);
    const heroAggregation = primaryDateCol
        ? (defaults?.aggregation || (heroIsAdditive ? "sum" : "mean"))
        : (heroMetric || primaryMetricCol)
            ? (defaults?.aggregation || (heroIsAdditive ? "sum" : "mean"))
            : "count";
    const donutAggregation = isAdditiveCol(primaryMetricCol) ? "sum" : "count";

    // -------------------------------------------------------------------------
    useEffect(() => {
        if (!datasetId) return;
        let isMounted = true;
        setHeroTrendLoading(true);

        const targetMetric = heroMetric || primaryMetricCol;

        if (primaryDateCol && targetMetric) {
            queryDatasetExploration(datasetId, {
                query_type: "trend",
                x_column: primaryDateCol,
                metric_column: targetMetric,
                time_granularity: heroGranularity,
                aggregation: heroAggregation,
                filters: activeFilters
            })
                .then((res) => {
                    if (isMounted) setHeroTrendData(res.data);
                })
                .catch(() => {
                    if (isMounted) setHeroTrendData(null);
                })
                .finally(() => {
                    if (isMounted) setHeroTrendLoading(false);
                });
        } else if (primaryCategoryCol) {
            // Pure frequency distribution (count) or matched aggregation
            queryDatasetExploration(datasetId, {
                query_type: "group_comparison",
                category_column: primaryCategoryCol,
                metric_column: heroAggregation === "count" ? null : (targetMetric || null),
                aggregation: heroAggregation,
                filters: activeFilters
            })
                .then((res) => {
                    if (isMounted) setHeroTrendData(res.data);
                })
                .catch(() => {
                    if (isMounted) setHeroTrendData(null);
                })
                .finally(() => {
                    if (isMounted) setHeroTrendLoading(false);
                });
        } else {
            setHeroTrendData(null);
            setHeroTrendLoading(false);
        }

        return () => { isMounted = false; };
    }, [datasetId, primaryDateCol, heroMetric, primaryMetricCol, heroGranularity, primaryCategoryCol, activeFilters, heroAggregation]);

    // -------------------------------------------------------------------------
    // 2. Fetch Category Composition (Donut) - On non-duplicated dimension
    // -------------------------------------------------------------------------
    useEffect(() => {
        if (!datasetId || !donutCategoryCol) {
            setCompositionData(null);
            return;
        }
        let isMounted = true;
        setCompositionLoading(true);

        queryDatasetExploration(datasetId, {
            query_type: "composition",
            category_column: donutCategoryCol,
            metric_column: donutAggregation === "count" ? null : (primaryMetricCol || null),
            aggregation: donutAggregation,
            filters: activeFilters
        })
            .then((res) => {
                if (isMounted) setCompositionData(res.data);
            })
            .catch(() => {
                if (isMounted) setCompositionData(null);
            })
            .finally(() => {
                if (isMounted) setCompositionLoading(false);
            });

        return () => { isMounted = false; };
    }, [datasetId, donutCategoryCol, primaryMetricCol, activeFilters, donutAggregation]);

    // -------------------------------------------------------------------------
    // 3. Fetch Top Rankings (Horizontal Bars) - Only if category exists
    // -------------------------------------------------------------------------
    useEffect(() => {
        if (!datasetId || !effectiveRankGroup) {
            setRankingData(null);
            return;
        }
        let isMounted = true;
        setRankingLoading(true);

        queryDatasetExploration(datasetId, {
            query_type: "ranking",
            category_column: effectiveRankGroup,
            metric_column: effectiveRankMeasure === "__row_count__" ? null : effectiveRankMeasure,
            aggregation: effectiveRankAgg,
            include_missing: rankingIncludeMissing,
            filters: activeFilters
        })
            .then((res) => {
                if (isMounted) {
                    setRankingData(res.data);
                    const totalElig = res.data?.summary?.total_eligible_observations;
                    if (totalElig != null) onFilteredRowCountChange?.(totalElig);
                }
            })
            .catch(() => {
                if (isMounted) setRankingData(null);
            })
            .finally(() => {
                if (isMounted) setRankingLoading(false);
            });

        return () => { isMounted = false; };
    }, [datasetId, effectiveRankGroup, effectiveRankMeasure, effectiveRankAgg, rankingIncludeMissing, activeFilters, onFilteredRowCountChange]);

    // -------------------------------------------------------------------------
    // Adaptive KPI Cards Generation
    // -------------------------------------------------------------------------
    const adaptiveKpis = useMemo(() => {
        const effProfile = hasActiveFilters && filteredProfile ? filteredProfile : profile;
        if (!effProfile) return { kpiList: [], healthScore: 100 };
        const effColumns = effProfile.columns || columns;
        const overview = effProfile.overview || {};
        const totalRows = overview.total_rows ?? 0;
        const totalCols = overview.total_columns ?? effColumns.length;
        const missingVals = overview.missing_values ?? 0;
        const dupRows = overview.duplicate_rows ?? 0;
        const totalCells = totalRows * totalCols;
        const missingPct = totalCells > 0 ? ((missingVals / totalCells) * 100).toFixed(1) : "0.0";

        // Health score from backend (floor, never 100 when any penalty > 0)
        let healthScore = effProfile.health?.score ?? overview.health_score;
        if (healthScore == null) {
            const missingPenalty = Math.min(40, parseFloat(missingPct) * 0.4);
            const dupPenalty = Math.min(25, (overview.duplicate_percentage ?? 0) * 0.25);
            const hasPenalty = missingVals > 0 || dupRows > 0;
            healthScore = Math.max(0, Math.floor(100 - missingPenalty - dupPenalty));
            if (hasPenalty && healthScore >= 100) healthScore = 99;
        }

        const buildWhereSql = () => {
            const entries = Object.entries(activeFilters || {});
            if (!entries.length) return "";
            const parts = entries.map(([col, val]) => {
                if (Array.isArray(val)) return `"${col}" IN (${val.map((v) => `'${v}'`).join(", ")})`;
                if (val && typeof val === "object" && val.min != null) return `"${col}" >= ${val.min}`;
                return `"${col}" = '${val}'`;
            });
            return ` WHERE ${parts.join(" AND ")}`;
        };
        const whereSql = buildWhereSql();
        const kpiList = [];

        // KPI 1: Primary Measure (supports per-card measure & aggregation override)
        const measureOverride = kpiOverrides["primary-metric"] || {};
        const kpiMeasure = measureOverride.measure || primaryMetricCol;
        const kpiIsAdditive = Boolean(kpiMeasure) && /(?:^|_)(amount|total|revenue|sales|profit|cost|qty|quantity|units|count|volume|spend|balance|salary|income|weight|distance|hours|minutes|seconds|fee|tax)(?:$|_)/i.test(String(kpiMeasure));
        const kpiAgg = measureOverride.aggregation || (kpiIsAdditive ? "sum" : (defaults?.aggregation || "mean"));
        if (kpiMeasure) {
            const pCol = effColumns.find((c) => c.column === kpiMeasure);
            const stats = pCol?.statistics;
            const isIntCol = String(pCol?.data_type || "").toLowerCase().includes("int");
            const rawSum = stats?.sum != null
                ? stats.sum
                : (stats?.mean != null ? stats.mean * totalRows : null);
            const metricVal =
                kpiAgg === "median"
                    ? stats?.median
                    : kpiAgg === "min"
                        ? stats?.min
                        : kpiAgg === "max"
                            ? stats?.max
                            : kpiAgg === "sum" && rawSum != null
                                ? (isIntCol ? Math.round(rawSum) : Number(rawSum.toFixed(2)))
                                : stats?.mean;
            const labelName = displayNames[kpiMeasure] || kpiMeasure;
            const aggLabel = kpiAgg.charAt(0).toUpperCase() + kpiAgg.slice(1);
            const sqlFn = kpiAgg === "median" ? "PERCENTILE_CONT(0.5)" : kpiAgg.toUpperCase();
            kpiList.push({
                id: "primary-metric",
                isConfigurableMeasure: true,
                measureCol: kpiMeasure,
                aggregation: kpiAgg,
                columnsUsed: [kpiMeasure],
                rowCountUsed: totalRows,
                sql: `SELECT ${sqlFn}("${kpiMeasure}") AS value FROM dataset${whereSql};`,
                title: `${aggLabel} ${labelName.replace(/_/g, " ")}`,
                value: formatValueWithContext(metricVal, kpiMeasure),
                subtitle: `${aggLabel} across ${totalRows.toLocaleString()} rows`,
                detail: `Computed from '${labelName}'. Mean: ${stats?.mean}, Median: ${stats?.median}, Std: ${stats?.std}, Min: ${stats?.min}, Max: ${stats?.max}.`
            });
        }

        // KPI 2: Total Rows
        kpiList.push({
            id: "total-rows",
            aggregation: "COUNT(*)",
            columnsUsed: ["*"],
            rowCountUsed: totalRows,
            sql: `SELECT COUNT(*) AS total_rows FROM dataset${whereSql};`,
            title: "Total rows",
            value: totalRows.toLocaleString(),
            subtitle: `${totalCols} columns`,
            detail: `${totalRows.toLocaleString()} rows across ${totalCols} columns.`
        });

        // KPI 3: Top Category Dominance (never show identifiers, empty placeholders, or single-value filtered columns)
        const filteredColSet = new Set(Object.keys(activeFilters || {}));
        const nonIdCatCol =
            effColumns.find((c) => {
                if (c.column !== primaryCategoryCol) return false;
                if (hasActiveFilters && filteredColSet.has(c.column)) return false;
                const st = String(c.semantic_type || "").toLowerCase();
                if (st === "identifier" || /(?:^|_)(id|uuid|code|sku)(?:$|_)/i.test(c.column)) return false;
                return (c.top_values?.[0]?.count || 0) > 0;
            }) ||
            effColumns.find((c) => {
                if (hasActiveFilters && filteredColSet.has(c.column)) return false;
                const st = String(c.semantic_type || "").toLowerCase();
                if (st !== "categorical" && st !== "boolean") return false;
                if (/(?:^|_)(id|uuid|code|sku)(?:$|_)/i.test(c.column)) return false;
                return (c.top_values?.[0]?.count || 0) > 0;
            });
        if (nonIdCatCol) {
            const topVal = nonIdCatCol.top_values[0];
            const topShare = totalRows > 0 ? ((topVal.count / totalRows) * 100).toFixed(1) : "0";
            kpiList.push({
                id: "top-category",
                aggregation: "MODE / COUNT",
                columnsUsed: [nonIdCatCol.column],
                rowCountUsed: totalRows,
                sql: `SELECT "${nonIdCatCol.column}", COUNT(*) AS cnt FROM dataset${whereSql} GROUP BY "${nonIdCatCol.column}" ORDER BY cnt DESC LIMIT 1;`,
                title: `Top ${displayNames[nonIdCatCol.column] || nonIdCatCol.column.replace(/_/g, " ")}`,
                value: topVal.value,
                subtitle: `${topShare}% (${topVal.count.toLocaleString()} rows)`,
                detail: `Column '${nonIdCatCol.column}' has ${nonIdCatCol.unique_count} distinct values. Most frequent: '${topVal.value}' (${topShare}%).`
            });
        }

        // KPI 4: Data Health Score (with penalty breakdown)
        kpiList.push({
            id: "health-score",
            aggregation: "WEIGHTED PENALTY SCORE",
            columnsUsed: columns.map((c) => c.column),
            rowCountUsed: totalRows,
            penalties: effProfile.health?.penalties || [],
            title: "Data health",
            value: `${healthScore}/100`,
            subtitle: `${missingPct}% missing, ${dupRows} duplicates`,
            badge: healthScore >= 80 ? "Good" : "Review",
            isHealth: true,
            healthScore,
            detail: `Evaluated from missing cells (${missingPct}%), duplicate rows (${dupRows}), type-inconsistent cells, and measure outliers.`
        });

        return { kpiList, healthScore };
    }, [profile, filteredProfile, hasActiveFilters, columns, primaryMetricCol, primaryCategoryCol, defaults, displayNames, kpiOverrides, activeFilters]);

    const handleDrilldownClick = useCallback((colName, categoryVal, multiSelect = false) => {
        if (!colName || !categoryVal) return;
        if (onCrossFilter) onCrossFilter(colName, categoryVal, multiSelect);
        else onApplyFilter?.(colName, [categoryVal]);
    }, [onCrossFilter, onApplyFilter]);

    // Cleaned series data for Donut Chart
    const donutData = useMemo(() => {
        if (!compositionData?.data_points || compositionData.data_points.length === 0) return [];
        return compositionData.data_points.slice(0, 6).map((item, idx) => ({
            name: item.category || item.group || `Category ${idx + 1}`,
            value: item.value || item.count || 0,
            share_pct: item.share_pct ?? item.count_share_pct ?? 0,
            count: item.count,
            color: activeTokens.categorical[idx % activeTokens.categorical.length]
        }));
    }, [compositionData, activeTokens]);

    const donutTotal = useMemo(() => {
        if (!compositionData?.data_points || compositionData.data_points.length === 0) return 0;
        return compositionData.data_points.reduce((acc, it) => acc + (it.value || it.count || 0), 0);
    }, [compositionData]);

    // Sorted & Top-N grouped (with optional "Other" bucket) Ranking data
    const rankingsList = useMemo(() => {
        if (!rankingData?.data_points || rankingData.data_points.length === 0) return [];
        const mapped = rankingData.data_points.map((item) => ({
            name: item.category || item.group || "Segment",
            value: item.value ?? item.count ?? 0,
            count: item.count,
            share_pct: item.share_pct ?? item.count_share_pct ?? 0
        }));

        mapped.sort((a, b) => {
            if (rankingSortBy === "label") {
                return rankingSortDir === "asc" ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
            }
            return rankingSortDir === "asc" ? a.value - b.value : b.value - a.value;
        });

        if (!rankingTopN || rankingTopN <= 0 || mapped.length <= rankingTopN) {
            return mapped.map((it, idx) => ({ ...it, rank: idx + 1 }));
        }

        const head = mapped.slice(0, rankingTopN);
        const tail = mapped.slice(rankingTopN);
        if (rankingGroupOther && tail.length > 0) {
            const otherVal = tail.reduce((acc, it) => acc + (Number(it.value) || 0), 0);
            const otherCnt = tail.reduce((acc, it) => acc + (Number(it.count) || 0), 0);
            const otherShare = tail.reduce((acc, it) => acc + (Number(it.share_pct) || 0), 0);
            head.push({
                name: `Other (${tail.length})`,
                value: Number(otherVal.toFixed(2)),
                count: otherCnt,
                share_pct: Number(otherShare.toFixed(1)),
                isOther: true
            });
        }
        return head.map((it, idx) => ({ ...it, rank: idx + 1 }));
    }, [rankingData, rankingTopN, rankingSortBy, rankingSortDir, rankingGroupOther]);

    // Dynamic collision-proof axis margins for horizontal ranking
    const rankingAxisConfig = useMemo(() => {
        return calculateAxisMargins({
            data: rankingsList,
            key: "name",
            layout: "vertical"
        });
    }, [rankingsList]);

    // -------------------------------------------------------------------------
    // INTELLIGENT EMPTY-SECTION SUPPRESSION & CAPABILITY FLAGS
    // -------------------------------------------------------------------------
    const hasHeroData = heroTrendData?.data_points && heroTrendData.data_points.length > 0;
    const hasDonutData = donutData.length > 0;
    const hasRankingsData = rankingsList.length > 0;

    return (
        <div className="space-y-2.5">
            {/* Slim Mode Switcher */}
            <div className="flex items-center justify-between gap-2 -mt-1">
                <span className="text-[11px] text-[var(--text-faint)] truncate">
                    {adaptiveKpis.kpiList.length} key metrics &middot; {columns.length} columns
                </span>
                <div
                    role="tablist"
                    aria-label="Overview mode"
                    className="relative inline-grid grid-cols-2 items-center p-1 rounded-full border border-neutral-200/70 dark:border-white/[0.08] bg-white/60 dark:bg-[rgba(10,13,20,0.48)] backdrop-blur-[20px] backdrop-saturate-[180%] shadow-[0_6px_20px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                    {/* Gliding liquid glass active pill */}
                    <span
                        aria-hidden="true"
                        style={{
                            transform: dashboardMode === "ai" ? "translateX(100%)" : "translateX(0%)",
                            transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
                        }}
                        className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full ${
                            dashboardMode === "ai"
                                ? "bg-[var(--accent)]/18 border border-[var(--accent)]/40 shadow-[0_0_16px_color-mix(in_srgb,var(--accent)_28%,transparent),inset_0_1px_0_rgba(255,255,255,0.16)]"
                                : "bg-white dark:bg-white/[0.11] border border-neutral-200/80 dark:border-white/[0.12] shadow-[0_2px_10px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.16)]"
                        }`}
                    />
                    <button
                        type="button"
                        role="tab"
                        aria-selected={dashboardMode === "general"}
                        onClick={() => handleDashboardModeChange("general")}
                        className={`relative z-10 h-7 px-3.5 rounded-full text-[11.5px] tracking-[-0.01em] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                            dashboardMode === "general"
                                ? "text-[var(--text)] font-semibold"
                                : "text-[var(--text-muted)] font-medium hover:text-[var(--text)]"
                        }`}
                    >
                        <LayoutGrid size={12} strokeWidth={1.9} />
                        <span>General</span>
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={dashboardMode === "ai"}
                        onClick={() => handleDashboardModeChange("ai")}
                        className={`relative z-10 h-7 px-3.5 rounded-full text-[11.5px] tracking-[-0.01em] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                            dashboardMode === "ai"
                                ? "text-[var(--text)] font-semibold"
                                : "text-[var(--text-muted)] font-medium hover:text-[var(--text)]"
                        }`}
                    >
                        <Sparkles size={12} strokeWidth={1.9} className={dashboardMode === "ai" ? "text-[var(--accent)]" : ""} />
                        <span>AI Insights</span>
                    </button>
                </div>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* MODE 2: AI ADAPTIVE EXECUTIVE DASHBOARD (Independent mode)    */}
            {/* ------------------------------------------------------------- */}
            {aiActivated && (
                <div className={showAiDashboard ? "overview-mode-ai-in space-y-4 block" : "hidden"}>
                    {intelState.error && !intelState.intelligence && (
                        <div className="p-3.5 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center justify-between gap-3 text-xs">
                            <span className="text-[var(--text-muted)]">{intelState.error}</span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={intelState.refetch}
                                    className="px-2.5 py-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer"
                                >
                                    Retry AI Insights
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDashboardModeChange("general")}
                                    className="px-2.5 py-1 rounded-[var(--radius-md)] bg-[var(--accent)] text-white font-medium cursor-pointer"
                                >
                                    Switch to General Dashboard
                                </button>
                            </div>
                        </div>
                    )}

                    {hasBackendDashboard && (
                        <AdaptiveDashboardGrid
                            overview={intelState.intelligence.overview}
                            findings={intelState.intelligence.findings}
                            investigations={intelState.intelligence.investigations}
                            onNavigateTab={onNavigateTab}
                            onAskFollowUp={onAskFollowUp}
                            onNotify={onNotify}
                        />
                    )}

                    <AdaptiveIntelligenceSection
                        datasetId={datasetId}
                        intelState={intelState}
                        hideDashboardGrid={hasBackendDashboard}
                        onNavigateTab={onNavigateTab}
                        onAskFollowUp={onAskFollowUp}
                    />
                </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* MODE 1: ORIGINAL GENERAL DASHBOARD (Always preserved)         */}
            {/* ------------------------------------------------------------- */}
            <div className={showGeneralDashboard ? "overview-mode-general-in space-y-2.5 block" : "hidden"}>
            <div className={`grid gap-3 ${
                adaptiveKpis.kpiList.length >= 5
                    ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-6"
                    : adaptiveKpis.kpiList.length === 3
                        ? "grid-cols-1 sm:grid-cols-3"
                        : adaptiveKpis.kpiList.length === 2
                            ? "grid-cols-1 sm:grid-cols-2"
                            : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
            }`}>
                {adaptiveKpis.kpiList.map((kpi) => (
                    <div
                        key={kpi.id}
                        onClick={() => setKpiModal(kpi)}
                        className="group relative min-w-0 overflow-hidden flex flex-col justify-between px-3 py-2.5 rounded-2xl border border-white/80 dark:border-white/[0.09] bg-white/68 dark:bg-[rgba(22,28,40,0.55)] backdrop-blur-[18px] backdrop-saturate-[160%] shadow-[0_8px_26px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.92)] dark:shadow-none hover:border-[var(--accent)]/45 hover:shadow-[0_12px_30px_rgba(15,23,42,0.09),inset_0_1px_0_rgba(255,255,255,0.95)] dark:hover:shadow-[0_8px_24px_rgba(0,0,0,0.32)] transition-all cursor-pointer text-left"
                    >
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5 min-h-[22px]">
                                <span className="text-[11px] font-medium text-[var(--text-muted)] truncate">
                                    {kpi.title}
                                </span>
                                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                                    {kpi.isConfigurableMeasure && numericCols.length > 0 && (
                                        <Popover
                                            trigger={
                                                <button
                                                    type="button"
                                                    aria-label="Configure KPI measure"
                                                    className="px-1.5 py-0.5 rounded text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-hover)] cursor-pointer"
                                                >
                                                    •••
                                                </button>
                                            }
                                        >
                                            {(close) => (
                                                <div className="w-48 space-y-2 text-xs">
                                                    <div>
                                                        <span className="text-[11px] text-[var(--text-muted)] block mb-1">Measure</span>
                                                        <Select
                                                            size="sm"
                                                            className="w-full"
                                                            value={kpi.measureCol}
                                                            onChange={(e) => {
                                                                onUpdateKpiOverride?.(kpi.id, { measure: e.target.value });
                                                                close();
                                                            }}
                                                        >
                                                            {numericCols.map((c) => (
                                                                <option key={c.column} value={c.column}>
                                                                    {displayNames[c.column] || c.column}
                                                                </option>
                                                            ))}
                                                        </Select>
                                                    </div>
                                                    <div>
                                                        <span className="text-[11px] text-[var(--text-muted)] block mb-1">Aggregation</span>
                                                        <Select
                                                            size="sm"
                                                            className="w-full"
                                                            value={kpi.aggregation}
                                                            onChange={(e) => {
                                                                onUpdateKpiOverride?.(kpi.id, { aggregation: e.target.value });
                                                                close();
                                                            }}
                                                        >
                                                            <option value="mean">Mean</option>
                                                            <option value="sum">Sum</option>
                                                            <option value="median">Median</option>
                                                            <option value="min">Min</option>
                                                            <option value="max">Max</option>
                                                        </Select>
                                                    </div>
                                                </div>
                                            )}
                                        </Popover>
                                    )}
                                    {kpi.badge && (
                                        <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--surface-raised)] text-[var(--text-muted)] border border-[var(--border)]">
                                            {kpi.badge}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 min-h-[34px]">
                                <span className={`text-xl sm:text-2xl font-extrabold font-mono tracking-tight ${kpi.isHealth
                                    ? kpi.healthScore >= 80 ? "text-[var(--positive)]" : "text-[var(--warning)]"
                                    : "text-[var(--text)]"
                                    }`}>
                                    {kpi.value}
                                </span>

                                {/* Embed RadialProgressChart or LiquidFillGauge for health score */}
                                {kpi.isHealth && (
                                    <div className="shrink-0 mt-0.5">
                                        <RadialProgressChart
                                            value={kpi.healthScore}
                                            size={44}
                                            strokeWidth={4}
                                            color={kpi.healthScore >= 80 ? "var(--positive)" : "var(--warning)"}
                                        />
                                    </div>
                                )}
                            </div>

                            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5 truncate">
                                {kpi.subtitle}
                            </p>
                        </div>

                        <div className="mt-1.5 pt-1.5 border-t border-[var(--border)] flex items-center justify-between text-[11px] text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors">
                            <span>How is this calculated?</span>
                            <span>&rarr;</span>
                        </div>
                    </div>
                ))}
            </div>

            {/* ------------------------------------------------------------- */}
            {/* 2. GENERAL DASHBOARD EXECUTIVE ANALYTICAL ROW                 */}
            {/* Dynamic Grid: Suppresses cards that cannot be generated       */}
            {/* ------------------------------------------------------------- */}
            {showGeneralDashboard && (hasHeroData || hasDonutData) && (
                <div className="grid grid-cols-1 min-[1150px]:grid-cols-12 gap-5 items-stretch">
                    {/* Hero Primary Visual (Occupies 7 cols if Donut exists, 12 cols if Donut is suppressed) */}
                    {hasHeroData && (
                        <HyperChartCard
                            title={buildChartTitle({
                                aggregation: heroAggregation,
                                measure: heroAggregation === "count" ? "__row_count__" : (heroMetric || primaryMetricCol || "__row_count__"),
                                groupBy: primaryDateCol ? null : primaryCategoryCol,
                                timeColumn: primaryDateCol,
                                filters: activeFilters,
                                displayNames
                            })}
                            subtitle={primaryDateCol ? `Grouped by ${heroGranularity}` : `${(heroTrendData?.data_points || []).length} categories`}
                            data={heroTrendData?.data_points}
                            loading={heroTrendLoading}
                            className={hasDonutData ? "min-[1150px]:col-span-7" : "min-[1150px]:col-span-12"}
                            controls={
                                <div className="flex items-center gap-1.5 text-xs font-mono">
                                    {primaryDateCol ? (
                                        <>
                                            <div className="flex rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 p-0.5 text-[10px]">
                                                <button
                                                    type="button"
                                                    onClick={() => setHeroChartType("spline")}
                                                    className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${heroChartType === "spline"
                                                        ? "bg-[var(--accent)] font-semibold text-white"
                                                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                                                        }`}
                                                >
                                                    Spline
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setHeroChartType("bars")}
                                                    className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${heroChartType === "bars"
                                                        ? "bg-[var(--accent)] font-semibold text-white"
                                                        : "text-[var(--text-muted)] hover:text-[var(--text)]"
                                                        }`}
                                                >
                                                    Bars
                                                </button>
                                            </div>
                                            <GlassSelect
                                                value={heroGranularity}
                                                onChange={(e) => setHeroGranularity(e.target.value)}
                                                className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 text-[10px] text-[var(--text)] cursor-pointer"
                                            >
                                                <option value="day">Day</option>
                                                <option value="week">Week</option>
                                                <option value="month">Month</option>
                                                <option value="year">Year</option>
                                            </GlassSelect>
                                        </>
                                    ) : (
                                        <div className="flex rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-0.5 text-[10px]">
                                            <button
                                                type="button"
                                                onClick={() => setHeroBarOrientation(heroBarOrientation === "vertical" ? "horizontal" : "vertical")}
                                                className="px-2 py-0.5 rounded cursor-pointer transition-colors bg-[var(--accent-subtle)] text-[var(--accent)] font-semibold border border-[var(--border-strong)]"
                                                title="Toggle bar chart orientation"
                                            >
                                                {heroBarOrientation === "vertical" ? "Horizontal" : "Vertical"}
                                            </button>
                                        </div>
                                    )}
                                    {numericCols.length > 1 && (
                                        <GlassSelect
                                            value={heroMetric || primaryMetricCol || ""}
                                            onChange={(e) => setHeroMetric(e.target.value)}
                                            className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-2 py-0.5 text-[10px] text-[var(--text)] cursor-pointer"
                                        >
                                            {numericCols.map((c) => (
                                                <option key={c.column} value={c.column}>{c.column}</option>
                                            ))}
                                        </GlassSelect>
                                    )}
                                </div>
                            }
                        >
                            <div className="w-full min-h-[340px] flex-1">
                                {primaryDateCol && heroChartType === "spline" ? (
                                    <ResponsiveContainer width="100%" height={340}>
                                        <AreaChart
                                            data={heroTrendData?.data_points || []}
                                            margin={{ top: 8, right: 12, left: -10, bottom: 15 }}
                                        >
                                            <defs>
                                                <linearGradient id={`hero-area-${heroGradId}`} x1="0" y1="0" x2="0" y2="1">
                                                    <stop offset="5%" stopColor={activeTokens.categorical[0]} stopOpacity={0.38} />
                                                    <stop offset="95%" stopColor={activeTokens.categorical[0]} stopOpacity={0.0} />
                                                </linearGradient>
                                            </defs>
                                            <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" vertical={false} />
                                            <XAxis
                                                dataKey="date"
                                                tick={{ fill: "var(--text-muted)", fontSize: 10, fontFamily: "var(--font-mono)" }}
                                                angle={-20}
                                                textAnchor="end"
                                            />
                                            <YAxis
                                                tick={{ fill: "var(--text-muted)", fontSize: 10, fontFamily: "var(--font-mono)" }}
                                                tickFormatter={(v) => formatCompactNumber(v)}
                                            />
                                            <Tooltip
                                                contentStyle={CHART_SURFACE.tooltipContainer}
                                                formatter={(val) => [formatValueWithContext(val, heroMetric || primaryMetricCol), heroMetric || primaryMetricCol]}
                                            />
                                            <Area
                                                type="monotone"
                                                dataKey="value"
                                                stroke={activeTokens.categorical[0]}
                                                strokeWidth={2.5}
                                                fillOpacity={1}
                                                fill={`url(#hero-area-${heroGradId})`}
                                            />
                                        </AreaChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <GradientBarChart
                                        data={heroTrendData?.data_points || []}
                                        xKey={primaryDateCol ? "date" : "category"}
                                        yKey="value"
                                        metricName={heroMetric || primaryMetricCol}
                                        layout={heroBarOrientation}
                                        showValuesOnTop={true}
                                        height={268}
                                    />
                                )}
                            </div>
                        </HyperChartCard>
                    )}

                    {/* Category Composition Donut (Occupies 5 cols if hero exists, 12 cols if hero is suppressed) */}
                    {hasDonutData && (
                        <HyperChartCard
                            title={buildChartTitle({
                                aggregation: donutAggregation,
                                measure: donutAggregation === "count" ? "__row_count__" : (primaryMetricCol || "__row_count__"),
                                groupBy: donutCategoryCol,
                                filters: activeFilters,
                                displayNames
                            })}
                            subtitle={`Top ${donutData.length} of ${compositionData?.data_points?.length || donutData.length}`}
                            data={donutData}
                            loading={compositionLoading}
                            className={hasHeroData ? "min-[1150px]:col-span-5" : "min-[1150px]:col-span-12"}
                        >
                            <LiquidDonutChart
                                data={donutData}
                                totalObservations={donutTotal}
                                metricName={primaryMetricCol}
                                onSliceClick={(name) => handleDrilldownClick(donutCategoryCol, name)}
                                activeCategory={activeFilters[donutCategoryCol]?.[0]}
                                height={206}
                            />
                        </HyperChartCard>
                    )}
                </div>
            )}

            {/* ------------------------------------------------------------- */}
            {/* 3. GENERAL DASHBOARD TOP RANKINGS & SEGMENT BREAKDOWN         */}
            {/* Only rendered in General mode when data exists                */}
            {/* ------------------------------------------------------------- */}
            {showGeneralDashboard && hasRankingsData && (
                <div className="grid grid-cols-1 min-[1150px]:grid-cols-12 gap-5 items-stretch">
                    {/* Horizontal Bar Rankings (8 cols) */}
                    <HyperChartCard
                        title={buildChartTitle({
                            aggregation: effectiveRankAgg,
                            measure: effectiveRankMeasure,
                            groupBy: effectiveRankGroup,
                            filters: activeFilters,
                            displayNames
                        })}
                        subtitle={`Top ${rankingsList.length} of ${rankingData?.data_points?.length || rankingsList.length}`}
                        data={rankingsList}
                        loading={rankingLoading}
                        className={hasDonutData ? "min-[1150px]:col-span-8" : "min-[1150px]:col-span-12"}
                        controls={
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                {categoricalCols.length > 1 && (
                                    <Select
                                        size="sm"
                                        value={effectiveRankGroup || ""}
                                        onChange={(e) => setRankingGroupCol(e.target.value)}
                                        aria-label="Group by column"
                                    >
                                        {categoricalCols.map((c) => (
                                            <option key={c.column} value={c.column}>{displayNames[c.column] || c.column}</option>
                                        ))}
                                    </Select>
                                )}

                                <Select
                                    size="sm"
                                    value={effectiveRankMeasure}
                                    onChange={(e) => {
                                        const v = e.target.value;
                                        setRankingMeasureCol(v);
                                        if (v === "__row_count__") setRankingAgg("count");
                                    }}
                                    aria-label="Measure column"
                                >
                                    <option value="__row_count__">Row count</option>
                                    {numericCols.map((c) => (
                                        <option key={c.column} value={c.column}>{displayNames[c.column] || c.column}</option>
                                    ))}
                                </Select>

                                {effectiveRankMeasure !== "__row_count__" && (
                                    <Select
                                        size="sm"
                                        value={effectiveRankAgg}
                                        onChange={(e) => setRankingAgg(e.target.value)}
                                        aria-label="Aggregation function"
                                    >
                                        <option value="sum">Sum</option>
                                        <option value="mean">Mean</option>
                                        <option value="median">Median</option>
                                        <option value="min">Min</option>
                                        <option value="max">Max</option>
                                    </Select>
                                )}

                                <Select
                                    size="sm"
                                    value={`${rankingSortBy}:${rankingSortDir}`}
                                    onChange={(e) => {
                                        const [sb, sd] = e.target.value.split(":");
                                        setRankingSortBy(sb);
                                        setRankingSortDir(sd);
                                    }}
                                    aria-label="Sort order"
                                >
                                    <option value="value:desc">Value ↓</option>
                                    <option value="value:asc">Value ↑</option>
                                    <option value="label:asc">Label A–Z</option>
                                    <option value="label:desc">Label Z–A</option>
                                </Select>

                                <Select
                                    size="sm"
                                    value={rankingTopN}
                                    onChange={(e) => setRankingTopN(Number(e.target.value))}
                                    aria-label="Top N limit"
                                >
                                    <option value={5}>Top 5</option>
                                    <option value={7}>Top 7</option>
                                    <option value={10}>Top 10</option>
                                    <option value={20}>Top 20</option>
                                    <option value={0}>All</option>
                                </Select>

                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={rankingIncludeMissing}
                                    onClick={() => setRankingIncludeMissing((v) => !v)}
                                    className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer select-none px-1.5 py-1 rounded-md hover:bg-[var(--surface-hover)]"
                                >
                                    <span
                                        className={`w-7 h-4 rounded-full relative transition-colors ${
                                            rankingIncludeMissing ? "bg-[var(--accent)]" : "bg-[var(--border-strong)]"
                                        }`}
                                    >
                                        <span
                                            className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                                                rankingIncludeMissing ? "left-3.5" : "left-0.5"
                                            }`}
                                        />
                                    </span>
                                    <span>Include missing</span>
                                </button>
                            </div>
                        }
                    >
                        <div
                            className="w-full"
                            style={{ height: Math.max(190, Math.min(280, rankingsList.length * 32 + 40)) }}
                        >
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart
                                    layout="vertical"
                                    data={rankingsList}
                                    margin={rankingAxisConfig.margin}
                                >
                                    <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" horizontal={false} />
                                    <XAxis
                                        type="number"
                                        tickCount={5}
                                        tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                                        tickFormatter={(v) => formatCompactNumber(v)}
                                    />
                                    <YAxis
                                        type="category"
                                        dataKey="name"
                                        tickLine={false}
                                        axisLine={false}
                                        width={rankingAxisConfig.yAxisWidth}
                                        tick={({ x, y, payload }) => {
                                            const fullText = String(payload.value ?? "");
                                            const displayText = formatCategoryLabel(fullText, rankingAxisConfig.truncateLength);
                                            return (
                                                <g transform={`translate(${x},${y})`}>
                                                    <text
                                                        x={-6}
                                                        y={3}
                                                        textAnchor="end"
                                                        className="text-[10px] font-mono select-none fill-neutral-600 dark:fill-neutral-300 hover:fill-cyan-400 transition-colors cursor-pointer"
                                                    >
                                                        <title>{fullText}</title>
                                                        {displayText}
                                                    </text>
                                                </g>
                                            );
                                        }}
                                    />
                                    <Tooltip
                                        content={({ active, payload }) => {
                                            if (!active || !payload || !payload.length) return null;
                                            const item = payload[0].payload;
                                            const fullLabel = item.name;

                                            return (
                                                <div
                                                    style={CHART_SURFACE.tooltipContainer}
                                                    className="text-xs font-mono min-w-[190px]"
                                                >
                                                    <div className="flex items-center justify-between gap-3 mb-1.5 border-b border-[var(--border)] pb-1">
                                                        <span className="font-semibold text-[var(--text)] max-w-[180px] truncate" title={fullLabel}>
                                                            #{item.rank} {fullLabel}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={async (e) => {
                                                                e.stopPropagation();
                                                                const ok = await copyCategoryToClipboard(fullLabel);
                                                                if (ok) {
                                                                    setRankingCopied(fullLabel);
                                                                    setTimeout(() => setRankingCopied(null), 2000);
                                                                }
                                                            }}
                                                            className="text-[10px] text-neutral-400 hover:text-cyan-400 cursor-pointer ml-1"
                                                            title="Copy full category name"
                                                        >
                                                            {rankingCopied === fullLabel ? "Copied" : "Copy"}
                                                        </button>
                                                    </div>
                                                    <div className="space-y-0.5">
                                                        <div className="flex items-center justify-between text-cyan-400">
                                                            <span className="text-neutral-400">Magnitude:</span>
                                                            <span className="font-bold">{formatValueWithContext(item.value, primaryMetricCol)}</span>
                                                        </div>
                                                        {item.count != null && (
                                                            <div className="flex items-center justify-between text-neutral-300">
                                                                <span className="text-neutral-400">Observations:</span>
                                                                <span>{item.count.toLocaleString()}</span>
                                                            </div>
                                                        )}
                                                        {item.share_pct != null && (
                                                            <div className="flex items-center justify-between text-emerald-400">
                                                                <span className="text-neutral-400">Volume Share:</span>
                                                                <span className="font-bold">{item.share_pct}%</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="mt-1.5 pt-1 border-t border-neutral-800/60 text-[9px] text-neutral-500 italic">
                                                        Click bar to filter related views
                                                    </div>
                                                </div>
                                            );
                                        }}
                                    />
                                    <Bar
                                        dataKey="value"
                                        fill="var(--chart-1)"
                                        radius={[0, 4, 4, 0]}
                                        onClick={(entry) => handleDrilldownClick(primaryCategoryCol, entry.name)}
                                        cursor="pointer"
                                    />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </HyperChartCard>

                    {/* Share of rows list (4 cols) */}
                    {hasDonutData && (
                        <div
                            data-chart-surface="card"
                            className="min-[1150px]:col-span-4 h-full flex flex-col p-5 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] gap-3"
                        >
                            <div className="flex items-center justify-between">
                                <div>
                                    <h4 className="text-sm font-semibold text-[var(--text)]">
                                        Share by {displayNames[donutCategoryCol || primaryCategoryCol] || (donutCategoryCol || primaryCategoryCol)}
                                    </h4>
                                    <p className="text-xs text-[var(--text-muted)]">
                                        Top {donutData.length} categories
                                    </p>
                                </div>
                            </div>

                            <div className="flex-1 min-h-0 max-h-[280px] overflow-y-auto pr-1">
                                <SegmentedPillMeters
                                    items={donutData.map((d) => ({
                                        label: d.name,
                                        value: d.value ?? d.count ?? d.share_pct,
                                        share_pct: d.share_pct,
                                        color: d.color
                                    }))}
                                    onItemClick={(item) => handleDrilldownClick(donutCategoryCol || primaryCategoryCol, item.label)}
                                    activeItemName={activeFilters[donutCategoryCol || primaryCategoryCol]?.[0]}
                                />
                            </div>

                            <div className="mt-auto pt-2.5 border-t border-[var(--border)] flex items-center justify-between text-xs">
                                <span className="text-[var(--text-muted)]">Explore further</span>
                                <button
                                    type="button"
                                    onClick={() => onNavigateTab("distributions")}
                                    className="font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                >
                                    Distributions &rarr;
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
            </div>

            {/* Column types summary strip */}
            <div className="p-3.5 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]">
                <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--text)]">Column types</span>
                        <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">({columns.length} columns)</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => onNavigateTab("profile")}
                        className="text-xs font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                        View Data Profile &rarr;
                    </button>
                </div>
                {/* Segmented bar */}
                <div className="w-full h-2 rounded-full overflow-hidden flex bg-[var(--surface-raised)]">
                    {numericCols.length > 0 && (
                        <div
                            style={{ width: `${(numericCols.length / (columns.length || 1)) * 100}%`, backgroundColor: "var(--chart-1)" }}
                            className="h-full"
                            title={`Numeric: ${numericCols.length} features`}
                        />
                    )}
                    {categoricalCols.length > 0 && (
                        <div
                            style={{ width: `${(categoricalCols.length / (columns.length || 1)) * 100}%`, backgroundColor: "var(--chart-2)" }}
                            className="h-full"
                            title={`Categorical: ${categoricalCols.length} features`}
                        />
                    )}
                    {temporalCols.length > 0 && (
                        <div
                            style={{ width: `${(temporalCols.length / (columns.length || 1)) * 100}%`, backgroundColor: "var(--chart-3)" }}
                            className="h-full"
                            title={`Temporal: ${temporalCols.length} features`}
                        />
                    )}
                    {columns.filter((c) => c.semantic_type === "identifier").length > 0 && (
                        <div
                            style={{ width: `${(columns.filter((c) => c.semantic_type === "identifier").length / (columns.length || 1)) * 100}%`, backgroundColor: "var(--neutral)" }}
                            className="h-full"
                            title={`Identifier: ${columns.filter((c) => c.semantic_type === "identifier").length} features`}
                        />
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono mt-1.5 text-[var(--text-muted)]">
                    <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "var(--chart-1)" }} /> Numeric ({numericCols.length})</span>
                    <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "var(--chart-2)" }} /> Categorical ({categoricalCols.length})</span>
                    {temporalCols.length > 0 && (
                        <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "var(--chart-3)" }} /> Temporal ({temporalCols.length})</span>
                    )}
                    <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "var(--neutral)" }} /> Other ({columns.length - numericCols.length - categoricalCols.length - temporalCols.length})</span>
                </div>
            </div>

            {/* ------------------------------------------------------------- */}
            {/* 4. MODAL: HOW IS THIS CALCULATED? / HEALTH PENALTY BREAKDOWN  */}
            {/* ------------------------------------------------------------- */}
            {kpiModal && typeof document !== "undefined" && createPortal(
                <div
                    style={{ zIndex: 9999 }}
                    className="modal-backdrop-in fixed inset-0 bg-black/60 backdrop-blur-[6px] flex items-center justify-center p-4"
                    onClick={() => setKpiModal(null)}
                >
                    <div
                        role="dialog"
                        aria-label="How is this calculated"
                        onClick={(e) => e.stopPropagation()}
                        className="modal-glass-in w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-[24px] border border-white/60 dark:border-white/[0.10] bg-white/88 dark:bg-[rgba(10,13,20,0.82)] backdrop-blur-[28px] backdrop-saturate-[180%] shadow-[0_28px_72px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.14)] p-5 text-left space-y-4"
                    >
                        <div className="flex items-center justify-between pb-3 border-b border-[var(--border)]">
                            <span className="text-xs font-semibold text-[var(--text-muted)]">
                                {kpiModal.isHealth ? "Data health score breakdown" : "How is this calculated?"}
                            </span>
                            <button
                                type="button"
                                onClick={() => setKpiModal(null)}
                                className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer text-base leading-none"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-semibold text-[var(--text)]">{kpiModal.title}</h3>
                                <p className="text-2xl font-semibold font-mono tabular-nums text-[var(--text)] mt-0.5">
                                    {kpiModal.value}
                                </p>
                            </div>
                            {kpiModal.isHealth && (
                                <ArcGaugeChart
                                    value={kpiModal.healthScore}
                                    size={105}
                                    variant="rainbow"
                                    title="Health"
                                    unit="%"
                                />
                            )}
                        </div>

                        {kpiModal.isHealth ? (
                            <div className="space-y-2">
                                {(kpiModal.penalties || []).map((p) => (
                                    <div key={p.name} className="flex items-center justify-between px-3 py-2 rounded-[var(--radius-md)] bg-[var(--surface-raised)] border border-[var(--border)] text-xs">
                                        <div>
                                            <span className="font-medium text-[var(--text)]">{p.label}</span>
                                            <span className="text-[var(--text-muted)] ml-2 font-mono tabular-nums">({p.value?.toLocaleString()})</span>
                                        </div>
                                        <span className={`font-mono tabular-nums font-semibold ${p.points > 0 ? "text-[var(--danger)]" : "text-[var(--success)]"}`}>
                                            {p.points > 0 ? `-${p.points} pts` : "0 pts"}
                                        </span>
                                    </div>
                                ))}
                                {onNavigateTab && (
                                    <Button
                                        size="sm"
                                        variant="secondary"
                                        className="w-full"
                                        onClick={() => {
                                            setKpiModal(null);
                                            onNavigateTab("quality");
                                        }}
                                    >
                                        Open Data Quality tab &rarr;
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-2.5 text-xs">
                                <div className="grid grid-cols-2 gap-2 p-3 rounded-[var(--radius-md)] bg-[var(--surface-raised)] border border-[var(--border)]">
                                    <div>
                                        <span className="text-[var(--text-muted)] block">Aggregation</span>
                                        <span className="font-mono text-[var(--text)] font-medium">{kpiModal.aggregation}</span>
                                    </div>
                                    <div>
                                        <span className="text-[var(--text-muted)] block">Rows used</span>
                                        <span className="font-mono tabular-nums text-[var(--text)] font-medium">
                                            {kpiModal.rowCountUsed?.toLocaleString()}
                                        </span>
                                    </div>
                                    <div className="col-span-2">
                                        <span className="text-[var(--text-muted)] block">Columns used</span>
                                        <span className="font-mono text-[var(--text)]">{(kpiModal.columnsUsed || []).join(", ")}</span>
                                    </div>
                                    {Object.keys(activeFilters || {}).length > 0 && (
                                        <div className="col-span-2">
                                            <span className="text-[var(--text-muted)] block">Active filters</span>
                                            <span className="font-mono text-[var(--text)]">{JSON.stringify(activeFilters)}</span>
                                        </div>
                                    )}
                                </div>

                                {kpiModal.sql && (
                                    <div className="space-y-1.5">
                                        <div className="flex items-center justify-between">
                                            <span className="text-[var(--text-muted)]">Equivalent SQL</span>
                                            <Button
                                                size="sm"
                                                variant="secondary"
                                                onClick={() => {
                                                    navigator.clipboard?.writeText(kpiModal.sql);
                                                    onNotify?.("Copied SQL to clipboard", "success");
                                                }}
                                            >
                                                Copy SQL
                                            </Button>
                                        </div>
                                        <pre className="p-2.5 rounded-[var(--radius-md)] bg-[var(--surface-raised)] border border-[var(--border)] font-mono text-[11px] text-[var(--text)] overflow-x-auto">
                                            {kpiModal.sql}
                                        </pre>
                                    </div>
                                )}
                            </div>
                        )}

                        <Button variant="primary" size="md" className="w-full" onClick={() => setKpiModal(null)}>
                            Close
                        </Button>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
}
