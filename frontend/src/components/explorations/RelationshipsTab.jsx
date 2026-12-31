import React, { useState, useEffect, useMemo, useCallback } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    ResponsiveContainer,
    ScatterChart,
    Scatter,
    ZAxis,
    ReferenceLine,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Cell
} from "recharts";
import HyperChartCard from "./hypercharts/HyperChartCard";
import GradientBarChart from "./hypercharts/GradientBarChart";
import { CHART_SURFACE, formatCompactNumber, formatValueWithContext } from "./hypercharts/chartTheme";
import { usePalette } from "../../context/PaletteContext";
import { queryDatasetExploration, formatApiError } from "../../services/api";

function getDivergingCellBg(value, posHex = "#22D3EE", negHex = "#A78BFA") {
    if (value === null || value === undefined || Number.isNaN(Number(value))) return "var(--surface-raised)";
    const absV = Math.min(1, Math.max(0, Math.abs(Number(value))));
    const pct = Math.round(14 + absV * 66);
    const tint = Number(value) >= 0 ? posHex : negHex;
    return `color-mix(in srgb, ${tint} ${pct}%, var(--surface))`;
}

export default function RelationshipsTab({
    datasetId,
    profile,
    advancedEda,
    activeFilters = {},
    cleaningSteps = [],
    filteredRowCount = null,
    onApplyFilter,
    onNavigateTab,
    onOpenCalculation
}) {
    const columns = useMemo(() => profile?.columns || [], [profile]);
    const { activeTokens } = usePalette();

    // Numeric and categorical columns
    const { numericCols, categoricalCols } = useMemo(() => {
        const num = [];
        const cat = [];
        columns.forEach((c) => {
            if (c.semantic_type === "numeric") num.push(c.column);
            else if (c.semantic_type === "categorical" || c.semantic_type === "binary" || c.semantic_type === "boolean") cat.push(c.column);
        });
        return { numericCols: num, categoricalCols: cat };
    }, [columns]);

    const hasBivariate = numericCols.length >= 2;
    const hasGroupPair = categoricalCols.length >= 1 && numericCols.length >= 1;
    const hasCrossTab = categoricalCols.length >= 2;

    // Default subTab based on available capabilities
    const [subTab, setSubTab] = useState(
        hasBivariate ? "scatter" : hasGroupPair ? "group" : hasCrossTab ? "crosstab" : "scatter"
    );

    // -------------------------------------------------------------------------
    // Scatter Plot State
    // -------------------------------------------------------------------------
    const [scatterX, setScatterX] = useState(numericCols[0] || "");
    const [scatterY, setScatterY] = useState(numericCols[1] || numericCols[0] || "");
    const [scatterGroup, setScatterGroup] = useState("");
    const [scatterSize, setScatterSize] = useState("");
    const [scatterData, setScatterData] = useState(null);
    const [scatterLoading, setScatterLoading] = useState(false);
    const [scatterError, setScatterError] = useState("");

    // Association Matrix State (Pearson / Spearman + Cramér's V + Eta)
    const [corrMethod, setCorrMethod] = useState("pearson");
    const [assocSearch, setAssocSearch] = useState("");
    const [assocData, setAssocData] = useState(null);
    const [assocLoading, setAssocLoading] = useState(false);

    // Group Comparison State
    const [groupCol, setGroupCol] = useState(categoricalCols[0] || "");
    const [groupMetric, setGroupMetric] = useState(numericCols[0] || "");
    const [groupAgg, setGroupAgg] = useState("mean");
    const [groupData, setGroupData] = useState(null);
    const [groupLoading, setGroupLoading] = useState(false);

    // Cross Tabulation State
    const [crossRow, setCrossRow] = useState(categoricalCols[0] || "");
    const [crossCol, setCrossCol] = useState(categoricalCols[1] || categoricalCols[0] || "");
    const [crossData, setCrossData] = useState(null);
    const [crossLoading, setCrossLoading] = useState(false);

    // Keep selected columns synchronized when dataset changes
    useEffect(() => {
        if (numericCols.length > 0 && !numericCols.includes(scatterX)) setScatterX(numericCols[0]);
        if (numericCols.length > 0 && !numericCols.includes(scatterY)) setScatterY(numericCols[1] || numericCols[0]);
        if (scatterGroup && !categoricalCols.includes(scatterGroup)) setScatterGroup("");
        if (scatterSize && !numericCols.includes(scatterSize)) setScatterSize("");
        if (categoricalCols.length > 0 && !categoricalCols.includes(groupCol)) setGroupCol(categoricalCols[0]);
        if (numericCols.length > 0 && !numericCols.includes(groupMetric)) setGroupMetric(numericCols[0]);
        if (categoricalCols.length > 0 && !categoricalCols.includes(crossRow)) setCrossRow(categoricalCols[0]);
        if (categoricalCols.length > 0 && !categoricalCols.includes(crossCol)) setCrossCol(categoricalCols[1] || categoricalCols[0]);
    }, [numericCols, categoricalCols, scatterX, scatterY, scatterGroup, scatterSize, groupCol, groupMetric, crossRow, crossCol]);

    // Fetch Scatter Query (only if bivariate possible)
    useEffect(() => {
        if (!datasetId || !hasBivariate || !scatterX || !scatterY || subTab !== "scatter") return;
        let isMounted = true;
        setScatterLoading(true);
        setScatterError("");

        queryDatasetExploration(datasetId, {
            query_type: "scatter",
            x_column: scatterX,
            y_column: scatterY,
            category_column: scatterGroup || undefined,
            group_by: scatterGroup || undefined,
            metric_column: scatterSize || undefined,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setScatterData(res.data);
            })
            .catch((err) => {
                if (isMounted) setScatterError(formatApiError(err, "Failed to query scatter points."));
            })
            .finally(() => {
                if (isMounted) setScatterLoading(false);
            });

        return () => { isMounted = false; };
    }, [datasetId, hasBivariate, scatterX, scatterY, scatterGroup, scatterSize, subTab, activeFilters, cleaningSteps]);

    // Fetch Unified Association Matrix (Pearson/Spearman + Cramér's V + Eta)
    useEffect(() => {
        if (!datasetId || subTab !== "correlation") return;
        let isMounted = true;
        setAssocLoading(true);
        queryDatasetExploration(datasetId, {
            query_type: "association",
            corr_method: corrMethod,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setAssocData(res.data);
            })
            .catch(() => {})
            .finally(() => {
                if (isMounted) setAssocLoading(false);
            });
        return () => { isMounted = false; };
    }, [datasetId, subTab, corrMethod, activeFilters, cleaningSteps]);

    // Fetch Group Comparison (only if group pair possible)
    useEffect(() => {
        if (!datasetId || !hasGroupPair || !groupCol || !groupMetric || subTab !== "group") return;
        let isMounted = true;
        setGroupLoading(true);

        queryDatasetExploration(datasetId, {
            query_type: "group_comparison",
            category_column: groupCol,
            group_column: groupCol,
            metric_column: groupMetric,
            aggregation: groupAgg,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setGroupData(res.data);
            })
            .catch(() => {})
            .finally(() => {
                if (isMounted) setGroupLoading(false);
            });

        return () => { isMounted = false; };
    }, [datasetId, hasGroupPair, groupCol, groupMetric, groupAgg, subTab, activeFilters, cleaningSteps]);

    // Fetch Cross Tabulation (only if 2 categories possible)
    useEffect(() => {
        if (!datasetId || !hasCrossTab || !crossRow || !crossCol || subTab !== "crosstab") return;
        let isMounted = true;
        setCrossLoading(true);

        queryDatasetExploration(datasetId, {
            query_type: "cross_tab",
            x_column: crossRow,
            y_column: crossCol,
            row_column: crossRow,
            col_column: crossCol,
            filters: activeFilters,
            cleaning_steps: cleaningSteps
        })
            .then((res) => {
                if (isMounted) setCrossData(res.data);
            })
            .catch(() => {})
            .finally(() => {
                if (isMounted) setCrossLoading(false);
            });

        return () => { isMounted = false; };
    }, [datasetId, hasCrossTab, crossRow, crossCol, subTab, activeFilters, cleaningSteps]);

    // Correlation Matrix from EDA
    const correlationMatrix = useMemo(() => {
        return advancedEda?.correlations || null;
    }, [advancedEda]);

    // Resolved scatter points (backend returns `data_points`; guard legacy `points`)
    const scatterPoints = useMemo(
        () => scatterData?.data_points || scatterData?.points || [],
        [scatterData]
    );

    const groupColorMap = useMemo(() => {
        const groups = Array.from(new Set(scatterPoints.map((p) => (p.group != null ? String(p.group) : null)).filter(Boolean)));
        return new Map(groups.map((g, i) => [g, activeTokens.categorical[i % activeTokens.categorical.length]]));
    }, [scatterPoints, activeTokens]);

    const regressionSegment = useMemo(() => {
        const s = scatterData?.summary;
        if (!s || s.slope == null || s.intercept == null || s.x_min == null || s.x_max == null) return null;
        return [
            { x: s.x_min, y: s.slope * s.x_min + s.intercept },
            { x: s.x_max, y: s.slope * s.x_max + s.intercept }
        ];
    }, [scatterData]);

    return (
        <div className="space-y-4">
            {/* Sub-navigation & Caveat Header */}
            <div className="p-3.5 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] shadow-xs space-y-2">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        {[
                            { id: "scatter", label: "Bivariate Scatter Plot" },
                            { id: "correlation", label: "Correlation Heatmap" },
                            { id: "group", label: "Group Comparison" },
                            { id: "crosstab", label: "Cross-Tabulation" }
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setSubTab(tab.id)}
                                className={`px-3 py-1.5 rounded-[var(--radius-md)] font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                                    subTab === tab.id
                                        ? "bg-[var(--accent)] text-white"
                                        : "bg-[var(--surface-raised)] text-[var(--text-muted)] hover:text-[var(--text)]"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    {/* Statistical caveat notice */}
                    <div className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)] font-mono shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "var(--chart-1)" }} />
                        <span>Correlation never implies causation.</span>
                    </div>
                </div>
            </div>

            {/* Sub-tab 1: Bivariate Scatter */}
            {subTab === "scatter" && (
                hasBivariate ? (
                    <div className="space-y-3">
                        {/* Compact Controls Toolbar */}
                        <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-xs">
                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">X-Axis:</span>
                                <GlassSelect
                                    value={scatterX}
                                    onChange={(e) => setScatterX(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    {numericCols.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </GlassSelect>
                            </div>

                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">Y-Axis:</span>
                                <GlassSelect
                                    value={scatterY}
                                    onChange={(e) => setScatterY(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    {numericCols.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </GlassSelect>
                            </div>

                            {categoricalCols.length > 0 && (
                                <div className="flex items-center gap-1.5">
                                    <span className="text-neutral-400">Group By:</span>
                                    <GlassSelect
                                        value={scatterGroup}
                                        onChange={(e) => setScatterGroup(e.target.value)}
                                        className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                    >
                                        <option value="">None (Unified)</option>
                                        {categoricalCols.map((c) => (
                                            <option key={c} value={c}>{c}</option>
                                        ))}
                                    </GlassSelect>
                                </div>
                            )}

                            {numericCols.length > 2 && (
                                <div className="flex items-center gap-1.5">
                                    <span className="text-neutral-400">Size By:</span>
                                    <GlassSelect
                                        value={scatterSize}
                                        onChange={(e) => setScatterSize(e.target.value)}
                                        className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                    >
                                        <option value="">Uniform</option>
                                        {numericCols.filter((c) => c !== scatterX && c !== scatterY).map((c) => (
                                            <option key={c} value={c}>{c}</option>
                                        ))}
                                    </GlassSelect>
                                </div>
                            )}
                        </div>

                        {scatterData?.summary?.sampling_notice && (
                            <div className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] text-xs font-mono text-[var(--text-muted)]">
                                {scatterData.summary.sampling_notice}
                            </div>
                        )}

                        {/* Chart Container wrapped in HyperChartCard */}
                        <HyperChartCard
                            title={`Bivariate Scatter: ${scatterX} vs ${scatterY}`}
                            subtitle={`r = ${scatterData?.summary?.correlation != null ? scatterData.summary.correlation.toFixed(3) : scatterData?.correlation != null ? scatterData.correlation.toFixed(3) : "--"}${scatterData?.summary?.r_squared != null ? ` · R² = ${scatterData.summary.r_squared.toFixed(3)}` : ""}`}
                            badge="SCATTER PLOT"
                            data={scatterData?.data_points || scatterData?.points}
                            loading={scatterLoading}
                            onInspectCalculation={onOpenCalculation ? () => onOpenCalculation({
                                title: `Scatter: ${scatterX} vs ${scatterY}`,
                                queryType: "scatter",
                                xColumn: scatterX,
                                yColumn: scatterY,
                                groupColumn: scatterGroup || undefined,
                                filters: activeFilters,
                                cleaningSteps,
                                rowsBefore: profile?.total_rows,
                                rowsAfter: filteredRowCount ?? profile?.total_rows
                            }) : undefined}
                        >
                            {scatterError ? (
                                <div className="py-8 text-center text-xs text-[var(--danger)]">{scatterError}</div>
                            ) : (
                                <div className="w-full space-y-2">
                                    <div className="w-full min-h-[340px]" style={{ height: 340 }}>
                                        <ResponsiveContainer width="100%" height={340}>
                                            <ScatterChart margin={{ top: 14, right: 20, bottom: 24, left: 10 }}>
                                                <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" />
                                                <XAxis
                                                    type="number"
                                                    dataKey="x"
                                                    name={scatterX}
                                                    tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                                                    tickLine={false}
                                                    axisLine={{ stroke: "var(--border)" }}
                                                    tickFormatter={(v) => formatCompactNumber(v)}
                                                    domain={["auto", "auto"]}
                                                />
                                                <YAxis
                                                    type="number"
                                                    dataKey="y"
                                                    name={scatterY}
                                                    tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                                                    tickLine={false}
                                                    axisLine={{ stroke: "var(--border)" }}
                                                    tickFormatter={(v) => formatCompactNumber(v)}
                                                    width={56}
                                                    domain={["auto", "auto"]}
                                                />
                                                {scatterSize && (
                                                    <ZAxis type="number" dataKey="size" name={scatterSize} range={[36, 260]} />
                                                )}
                                                <Tooltip
                                                    cursor={{ strokeDasharray: "3 3", stroke: "var(--border-strong)" }}
                                                    content={({ active, payload }) => {
                                                        if (!active || !payload?.length) return null;
                                                        const pt = payload[0]?.payload;
                                                        if (!pt) return null;
                                                        return (
                                                            <div style={CHART_SURFACE.tooltipContainer} className="text-xs font-mono space-y-1 min-w-[180px]">
                                                                {pt.group != null && (
                                                                    <div className="font-semibold text-[var(--text)] border-b border-[var(--border)] pb-1 mb-1 truncate">
                                                                        {scatterGroup}: {String(pt.group)}
                                                                    </div>
                                                                )}
                                                                <div className="flex justify-between gap-3">
                                                                    <span className="text-[var(--text-muted)]">{scatterX}:</span>
                                                                    <span className="font-semibold text-[var(--text)]">{formatValueWithContext(pt.x, scatterX)}</span>
                                                                </div>
                                                                <div className="flex justify-between gap-3">
                                                                    <span className="text-[var(--text-muted)]">{scatterY}:</span>
                                                                    <span className="font-semibold text-[var(--text)]">{formatValueWithContext(pt.y, scatterY)}</span>
                                                                </div>
                                                                {pt.size != null && scatterSize && (
                                                                    <div className="flex justify-between gap-3">
                                                                        <span className="text-[var(--text-muted)]">{scatterSize}:</span>
                                                                        <span className="font-semibold text-[var(--text)]">{formatValueWithContext(pt.size, scatterSize)}</span>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    }}
                                                />
                                                {regressionSegment && (
                                                    <ReferenceLine
                                                        segment={regressionSegment}
                                                        stroke={activeTokens.categorical[2] || "var(--chart-3)"}
                                                        strokeWidth={2}
                                                        strokeDasharray="5 4"
                                                        ifOverflow="extendDomain"
                                                    />
                                                )}
                                                <Scatter
                                                    name={`${scatterX} vs ${scatterY}`}
                                                    data={scatterPoints}
                                                    fill={activeTokens.categorical[0]}
                                                    fillOpacity={0.82}
                                                    isAnimationActive={false}
                                                    onClick={(pt) => {
                                                        if (scatterGroup && pt?.group != null && onApplyFilter) {
                                                            onApplyFilter(scatterGroup, [String(pt.group)]);
                                                        }
                                                    }}
                                                >
                                                    {scatterPoints.map((entry, index) => {
                                                        const grp = entry.group != null ? String(entry.group) : null;
                                                        const col = grp ? groupColorMap.get(grp) || activeTokens.categorical[0] : activeTokens.categorical[0];
                                                        return (
                                                            <Cell
                                                                key={`pt-${index}`}
                                                                fill={col}
                                                                fillOpacity={0.82}
                                                                stroke="var(--surface)"
                                                                strokeWidth={0.75}
                                                            />
                                                        );
                                                    })}
                                                </Scatter>
                                            </ScatterChart>
                                        </ResponsiveContainer>
                                    </div>
                                    {groupColorMap.size > 0 && groupColorMap.size <= 10 && (
                                        <div className="flex flex-wrap items-center gap-3 pt-1 px-1 text-[11px] font-mono text-[var(--text-muted)]">
                                            <span className="text-[var(--text-faint)]">{scatterGroup}:</span>
                                            {Array.from(groupColorMap.entries()).map(([grp, hex]) => (
                                                <button
                                                    key={grp}
                                                    type="button"
                                                    onClick={() => onApplyFilter?.(scatterGroup, [grp])}
                                                    className="inline-flex items-center gap-1.5 hover:text-[var(--text)] cursor-pointer"
                                                >
                                                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: hex }} />
                                                    <span>{grp}</span>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </HyperChartCard>
                    </div>
                ) : (
                    <div className="p-6 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-center max-w-lg mx-auto space-y-2">
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Insufficient Continuous Dimensions
                        </h3>
                        <p className="text-xs text-neutral-500">
                            Bivariate scatter plots require at least two quantitative numeric features.
                        </p>
                    </div>
                )
            )}

            {/* Sub-tab 2: Correlation Heatmap & Unified Association Matrix */}
            {subTab === "correlation" && (
                (assocData?.summary?.matrix?.length >= 2 || (hasBivariate && correlationMatrix?.columns?.length >= 2)) ? (
                    <div className="space-y-4">
                        <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] shadow-xs">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                                <div>
                                    <h3 className="text-xs font-semibold text-neutral-900 dark:text-white">
                                        {corrMethod === "spearman" ? "Spearman" : "Pearson"} & Association Matrix
                                    </h3>
                                    <p className="text-[11px] text-neutral-500">
                                        Numeric (r / ρ), Categorical (Cramér&apos;s V), Mixed (Eta). Click any cell to inspect.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                    <input
                                        type="text"
                                        value={assocSearch}
                                        onChange={(e) => setAssocSearch(e.target.value)}
                                        placeholder="Filter columns..."
                                        className="h-7 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-transparent text-xs"
                                    />
                                    <GlassSelect
                                        value={corrMethod}
                                        onChange={(e) => setCorrMethod(e.target.value)}
                                        aria-label="Correlation method"
                                        className="h-7 px-2 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] text-xs font-mono"
                                    >
                                        <option value="pearson">Pearson r</option>
                                        <option value="spearman">Spearman ρ</option>
                                    </GlassSelect>
                                    {assocLoading && <span className="text-xs font-mono text-cyan-400">Updating...</span>}
                                </div>
                            </div>

                            {(() => {
                                const matrixCols = assocData?.summary?.columns || correlationMatrix?.columns || [];
                                const matrixRows = assocData?.summary?.matrix || correlationMatrix?.matrix || [];
                                const visibleIndices = matrixCols
                                    .map((c, idx) => ({ c, idx }))
                                    .filter(({ c }) => !assocSearch || c.toLowerCase().includes(assocSearch.toLowerCase()));

                                return (
                                    <div className="overflow-x-auto">
                                        <table className="border-collapse text-xs font-mono">
                                            <thead>
                                                <tr>
                                                    <th className="p-1.5 text-left text-[var(--text-muted)]">Feature</th>
                                                    {visibleIndices.map(({ c }) => (
                                                        <th key={c} className="p-1.5 text-center text-[var(--text)] max-w-[85px] truncate text-[10px]" title={c}>
                                                            {c}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {visibleIndices.map(({ c: rowCol, idx: i }) => (
                                                    <tr key={rowCol}>
                                                        <td className="p-1.5 font-medium text-[var(--text)] max-w-[110px] truncate text-[10px]" title={rowCol}>
                                                            {rowCol}
                                                        </td>
                                                        {visibleIndices.map(({ c: colCol, idx: j }) => {
                                                            const val = matrixRows[i]?.[j];
                                                            return (
                                                                <td
                                                                    key={colCol}
                                                                    style={{ backgroundColor: getDivergingCellBg(val, activeTokens.diverging?.[2], activeTokens.diverging?.[0]) }}
                                                                    onClick={() => {
                                                                        if (i === j) return;
                                                                        if (numericCols.includes(rowCol) && numericCols.includes(colCol)) {
                                                                            setScatterX(rowCol);
                                                                            setScatterY(colCol);
                                                                            setSubTab("scatter");
                                                                        } else if (categoricalCols.includes(rowCol) && categoricalCols.includes(colCol)) {
                                                                            setCrossRow(rowCol);
                                                                            setCrossCol(colCol);
                                                                            setSubTab("crosstab");
                                                                        } else {
                                                                            const cat = categoricalCols.includes(rowCol) ? rowCol : colCol;
                                                                            const num = numericCols.includes(rowCol) ? rowCol : colCol;
                                                                            if (cat && num) {
                                                                                setGroupCol(cat);
                                                                                setGroupMetric(num);
                                                                                setSubTab("group");
                                                                            }
                                                                        }
                                                                    }}
                                                                    className="p-1.5 text-center font-bold text-[var(--text)] rounded-xs text-[10px] cursor-pointer hover:ring-1 hover:ring-[var(--accent)]"
                                                                    title={`${rowCol} vs ${colCol}: ${val != null ? val.toFixed(3) : "--"} (click to inspect)`}
                                                                >
                                                                    {val != null ? val.toFixed(2) : "--"}
                                                                </td>
                                                            );
                                                        })}
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                );
                            })()}
                        </div>

                        {/* Top Relationships List */}
                        {assocData?.summary?.top_relationships?.length > 0 && (
                            <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14]">
                                <h4 className="text-xs font-semibold text-neutral-900 dark:text-white mb-2">
                                    Top Relationships (Click to Inspect)
                                </h4>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                    {assocData.summary.top_relationships.slice(0, 9).map((rel, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                if (numericCols.includes(rel.col_a) && numericCols.includes(rel.col_b)) {
                                                    setScatterX(rel.col_a);
                                                    setScatterY(rel.col_b);
                                                    setSubTab("scatter");
                                                } else if (categoricalCols.includes(rel.col_a) && categoricalCols.includes(rel.col_b)) {
                                                    setCrossRow(rel.col_a);
                                                    setCrossCol(rel.col_b);
                                                    setSubTab("crosstab");
                                                }
                                            }}
                                            className="p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-left hover:border-cyan-500/60 transition cursor-pointer"
                                        >
                                            <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                                {rel.col_a} ↔ {rel.col_b}
                                            </div>
                                            <div className="text-[11px] font-mono text-neutral-500 mt-0.5">
                                                {rel.metric}: <span className="text-cyan-400 font-semibold">{rel.strength?.toFixed(3)}</span>
                                            </div>
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="p-6 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-center max-w-lg mx-auto space-y-2">
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Insufficient Numeric Columns for Correlation
                        </h3>
                        <p className="text-xs text-neutral-500">
                            A correlation matrix requires at least two quantitative numeric features.
                        </p>
                    </div>
                )
            )}

            {/* Sub-tab 3: Group Comparison */}
            {subTab === "group" && (
                hasGroupPair ? (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-xs">
                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">Cohort:</span>
                                <GlassSelect
                                    value={groupCol}
                                    onChange={(e) => setGroupCol(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    {categoricalCols.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </GlassSelect>
                            </div>

                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">Metric:</span>
                                <GlassSelect
                                    value={groupMetric}
                                    onChange={(e) => setGroupMetric(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    {numericCols.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </GlassSelect>
                            </div>

                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">Aggregation:</span>
                                <GlassSelect
                                    value={groupAgg}
                                    onChange={(e) => setGroupAgg(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    <option value="mean">Mean (Average)</option>
                                    <option value="median">Median</option>
                                    <option value="sum">Sum (Cumulative)</option>
                                    <option value="min">Min</option>
                                    <option value="max">Max</option>
                                </GlassSelect>
                            </div>
                        </div>

                        <HyperChartCard
                            title={`Group Comparison: ${groupMetric} across ${groupCol}`}
                            subtitle={`Aggregated via ${groupAgg.toUpperCase()} function`}
                            badge="GROUP COMPARISON"
                            data={groupData?.data_points}
                            loading={groupLoading}
                        >
                            <GradientBarChart
                                data={(groupData?.data_points || []).map((d) => ({
                                    name: d.category || d.name,
                                    value: d.value,
                                    count: d.count,
                                    share_pct: d.share_pct
                                }))}
                                xKey="name"
                                yKey="value"
                                metricName={groupMetric}
                                layout="auto"
                                showValuesOnTop={true}
                                height={320}
                                onBarClick={(entry) => onApplyFilter && onApplyFilter(groupCol, [entry.name || entry.category])}
                            />
                        </HyperChartCard>
                    </div>
                ) : (
                    <div className="p-6 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-center max-w-lg mx-auto space-y-2">
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Group Comparison Requires Both Categorical and Numeric Features
                        </h3>
                        <p className="text-xs text-neutral-500">
                            To evaluate aggregated metrics segmented across cohorts, the dataset must have at least one categorical dimension and one numeric metric.
                        </p>
                    </div>
                )
            )}

            {/* Sub-tab 4: Cross Tabulation */}
            {subTab === "crosstab" && (
                hasCrossTab ? (
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2.5 p-3 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-xs">
                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">Row Dimension:</span>
                                <GlassSelect
                                    value={crossRow}
                                    onChange={(e) => setCrossRow(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    {categoricalCols.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </GlassSelect>
                            </div>

                            <div className="flex items-center gap-1.5">
                                <span className="text-neutral-400">Column Dimension:</span>
                                <GlassSelect
                                    value={crossCol}
                                    onChange={(e) => setCrossCol(e.target.value)}
                                    className="rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-[#12141D] px-2 py-0.5 text-xs text-neutral-900 dark:text-white font-mono cursor-pointer"
                                >
                                    {categoricalCols.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </GlassSelect>
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] shadow-xs">
                            <div className="flex items-center justify-between mb-3">
                                <div>
                                    <h3 className="text-xs font-semibold text-neutral-900 dark:text-white">
                                        Contingency Matrix: {crossRow} &times; {crossCol}
                                    </h3>
                                    <p className="text-[11px] text-neutral-500">
                                        Bivariate co-occurrence counts across discrete categorical intersections
                                    </p>
                                </div>
                            </div>

                            {(() => {
                                const ctCols = crossData?.summary?.cols || crossData?.summary?.columns || crossData?.columns || [];
                                const ctRows = crossData?.summary?.rows || crossData?.rows || [];
                                const ctMatrix = crossData?.summary?.matrix || crossData?.matrix || [];
                                const maxCell = ctMatrix.reduce((mx, row) => Math.max(mx, ...row.map((v) => Number(v) || 0)), 1);

                                if (ctCols.length > 0 && ctRows.length > 0) {
                                    return (
                                        <div className="overflow-x-auto">
                                            <table className="w-full border-collapse text-xs font-mono">
                                                <thead>
                                                    <tr className="border-b border-[var(--border)] bg-[var(--surface-raised)] text-[10px]">
                                                        <th className="p-2 text-left text-[var(--text-muted)] font-sans">{crossRow} \ {crossCol}</th>
                                                        {ctCols.map((c) => (
                                                            <th key={c} className="p-2 text-center text-[var(--text)]">{c}</th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-[var(--border)]">
                                                    {ctRows.map((rowName, i) => (
                                                        <tr key={rowName} className="hover:bg-[var(--surface-hover)] text-[11px]">
                                                            <td className="p-2 font-semibold text-[var(--text)]">{rowName}</td>
                                                            {(ctMatrix[i] || []).map((cnt, j) => {
                                                                const pct = Math.round(((Number(cnt) || 0) / maxCell) * 32);
                                                                return (
                                                                    <td
                                                                        key={j}
                                                                        style={{ backgroundColor: pct > 0 ? `color-mix(in srgb, ${activeTokens.categorical[0]} ${pct}%, transparent)` : undefined }}
                                                                        className="p-2 text-center text-[var(--text)] tabular-nums"
                                                                    >
                                                                        {Number(cnt || 0).toLocaleString()}
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    );
                                }
                                return (
                                    <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                                        {crossLoading ? "Calculating contingency matrix..." : "No cross-tabulation data available."}
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                ) : (
                    <div className="p-6 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] text-center max-w-lg mx-auto space-y-2">
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Cross-Tabulation Requires at Least Two Categorical Dimensions
                        </h3>
                        <p className="text-xs text-neutral-500">
                            A contingency matrix calculates co-occurrence intersections between two discrete categorical features.
                        </p>
                    </div>
                )
            )}
        </div>
    );
}
