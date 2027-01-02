import React, { useMemo, useState, useCallback, useRef, useEffect, useId } from "react";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    CartesianGrid,
    Cell
} from "recharts";
import { CHART_SURFACE, formatCompactNumber, formatValueWithContext } from "./chartTheme";
import { usePalette } from "../../../context/PaletteContext";
import { getPaletteTokens } from "../../../theme/palettes";
import {
    formatCategoryLabel,
    calculateAxisMargins,
    copyCategoryToClipboard,
    getNiceTickCount
} from "./labelIntelligence";
import { SegmentedControl } from "../../ui";

/**
 * GradientBarChart (V5 Palette-Reactive Gradient Bar Chart)
 * - Driven dynamically by active PaletteContext tokens (and optional variant override).
 * - Safe sqrt/log visual scaling for skewed distributions while preserving exact values in labels & tooltips.
 */
export default function GradientBarChart({
    data = [],
    xKey = "name",
    yKey = "value",
    metricName = "",
    variant = "",
    layout = "auto",
    showValuesOnTop = true,
    barRadius = null,
    height = 360,
    onBarClick,
    activeItemName = null,
    className = ""
}) {
    const { activePalette, allPalettes, effectiveChartTheme } = usePalette();
    const resolvedTokens = useMemo(() => {
        const pal = variant ? allPalettes.find((p) => p.id === variant) || activePalette : activePalette;
        return getPaletteTokens(pal, effectiveChartTheme);
    }, [variant, allPalettes, activePalette, effectiveChartTheme]);
    const barStartColor = resolvedTokens.sequential?.[1] || resolvedTokens.categorical?.[0] || "var(--seq-2)";
    const barMidColor = resolvedTokens.categorical?.[0] || "var(--chart-1)";
    const barEndColor = resolvedTokens.sequential?.[4] || resolvedTokens.categorical?.[1] || "var(--seq-5)";
    const [copiedLabel, setCopiedLabel] = useState(null);
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const [scaleMode, setScaleMode] = useState(null);
    const [containerWidth, setContainerWidth] = useState(680);
    const containerRef = useRef(null);
    const hoverRafRef = useRef(null);

    useEffect(() => {
        const el = containerRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect?.width;
            if (w && Math.abs(w - containerWidth) > 4) setContainerWidth(Math.round(w));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [containerWidth]);

    const scheduleHover = useCallback((idx) => {
        if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
        hoverRafRef.current = requestAnimationFrame(() => setHoveredIndex(idx));
    }, []);

    const resolvedLayout = useMemo(() => {
        if (layout === "horizontal" || layout === "vertical") return layout;
        if (!data?.length) return "horizontal";
        const labels = data.map((d) => String(d[xKey] ?? ""));
        const maxLen = Math.max(...labels.map((l) => l.length), 0);
        const avgLen = labels.reduce((acc, l) => acc + l.length, 0) / labels.length;
        if (maxLen > 16 || (avgLen > 11 && data.length > 5) || data.length > 8) {
            return "vertical";
        }
        return "horizontal";
    }, [layout, data, xKey]);

    const isHorizontalBars = resolvedLayout === "vertical";

    const { autoScale, skewRatio } = useMemo(() => {
        if (!data?.length) return { autoScale: "linear", skewRatio: 1 };
        const vals = data
            .map((d) => Number(d[yKey] ?? 0))
            .filter((v) => v > 0)
            .sort((a, b) => a - b);
        if (vals.length < 2) return { autoScale: "linear", skewRatio: 1 };
        const maxVal = vals[vals.length - 1];
        const minPositive = vals[0] || 1;
        const ratio = maxVal / Math.max(minPositive, 1);
        const auto = ratio >= 15 ? "sqrt" : "linear";
        return { autoScale: auto, skewRatio: ratio };
    }, [data, yKey]);

    const effectiveScale = scaleMode || autoScale;

    const chartData = useMemo(() => {
        if (!data?.length) return [];
        return data.map((entry) => {
            const raw = Number(entry[yKey] ?? 0);
            const safeRaw = Number.isFinite(raw) ? Math.max(0, raw) : 0;
            let plotVal = safeRaw;
            if (effectiveScale === "sqrt") plotVal = Math.sqrt(safeRaw);
            else if (effectiveScale === "log") plotVal = Math.log10(safeRaw + 1);
            return {
                ...entry,
                _rawValue: raw,
                _plotValue: plotVal
            };
        });
    }, [data, yKey, effectiveScale]);

    const inverseTransform = useCallback(
        (plotVal) => {
            const v = Number(plotVal ?? 0);
            if (effectiveScale === "sqrt") return v * v;
            if (effectiveScale === "log") return Math.max(0, Math.pow(10, v) - 1);
            return v;
        },
        [effectiveScale]
    );

    const axisConfig = useMemo(
        () => calculateAxisMargins({ data, key: xKey, layout: resolvedLayout, containerWidth }),
        [data, xKey, resolvedLayout, containerWidth]
    );
    const niceTickCount = useMemo(() => getNiceTickCount(containerWidth), [containerWidth]);

    const { computedBarGap, computedMaxBarSize } = useMemo(() => {
        const count = data.length;
        if (isHorizontalBars) return { computedBarGap: "14%", computedMaxBarSize: 28 };
        if (count <= 3) return { computedBarGap: "28%", computedMaxBarSize: 72 };
        if (count <= 5) return { computedBarGap: "20%", computedMaxBarSize: 60 };
        if (count <= 8) return { computedBarGap: "14%", computedMaxBarSize: 52 };
        if (count <= 12) return { computedBarGap: "10%", computedMaxBarSize: 44 };
        if (count <= 20) return { computedBarGap: "8%", computedMaxBarSize: 36 };
        return { computedBarGap: "6%", computedMaxBarSize: 28 };
    }, [data.length, isHorizontalBars]);

    const numericBaseHeight = typeof height === "number" && height > 200 ? height : 360;
    const resolvedChartHeight = useMemo(() => {
        if (isHorizontalBars) {
            return Math.max(260, Math.min(860, data.length * 38 + 48));
        }
        const extraBottom = axisConfig.margin?.bottom > 40 ? axisConfig.margin.bottom - 28 : 0;
        return Math.max(320, numericBaseHeight + extraBottom);
    }, [isHorizontalBars, data.length, numericBaseHeight, axisConfig.margin]);

    const computedRadius = barRadius || (isHorizontalBars ? [0, 3, 3, 0] : [3, 3, 0, 0]);
    const showSafeLabels = showValuesOnTop && data.length <= 18;
    const uid = useId().replace(/:/g, "");
    const gradId = useMemo(() => {
        const key = `${barStartColor}-${barMidColor}-${barEndColor}-${isHorizontalBars ? "h" : "v"}`.replace(/[^a-zA-Z0-9_-]/g, "");
        return `hyper-bar-grad-${uid}-${key}`;
    }, [uid, barStartColor, barMidColor, barEndColor, isHorizontalBars]);

    const handleCopy = useCallback(async (e, label) => {
        e.stopPropagation();
        const ok = await copyCategoryToClipboard(label);
        if (ok) {
            setCopiedLabel(label);
            setTimeout(() => setCopiedLabel(null), 2000);
        }
    }, []);

    const renderBarLabel = (props) => {
        const { x, y, width, index } = props;
        const entry = chartData[index];
        const rawVal = entry ? entry._rawValue : props.value;
        if (rawVal == null) return null;
        return (
            <text
                x={x + width / 2}
                y={Math.max(12, y - 6)}
                textAnchor="middle"
                fill="var(--text-muted)"
                fontSize={11}
                fontFamily="var(--font-mono)"
                fontWeight="500"
                style={{ fontVariantNumeric: "tabular-nums" }}
            >
                {formatCompactNumber(rawVal)}
            </text>
        );
    };

    const renderRightLabel = (props) => {
        const { x, y, width, height: bh, index } = props;
        const entry = chartData[index];
        const rawVal = entry ? entry._rawValue : props.value;
        if (rawVal == null) return null;
        return (
            <text
                x={x + width + 8}
                y={y + bh / 2 + 4}
                textAnchor="start"
                fill="var(--text-muted)"
                fontSize={11}
                fontFamily="var(--font-mono)"
                fontWeight="500"
                style={{ fontVariantNumeric: "tabular-nums" }}
            >
                {formatCompactNumber(rawVal)}
            </text>
        );
    };

    const CustomXTick = ({ x, y, payload }) => {
        const full = String(payload.value ?? "");
        const disp = formatCategoryLabel(full, axisConfig.truncateLength);
        return (
            <g transform={`translate(${x},${y})`}>
                <text
                    x={0}
                    y={axisConfig.dy || 8}
                    dx={axisConfig.dx || 0}
                    textAnchor={axisConfig.textAnchor}
                    transform={`rotate(${axisConfig.angle})`}
                    fill="var(--text-muted)"
                    fontSize={11}
                    fontFamily="var(--font-sans)"
                >
                    <title>{full}</title>
                    {disp}
                </text>
            </g>
        );
    };

    const CustomYTick = ({ x, y, payload }) => {
        const full = String(payload.value ?? "");
        const disp = formatCategoryLabel(full, axisConfig.truncateLength || 22);
        return (
            <g transform={`translate(${x},${y})`}>
                <text
                    x={-8}
                    y={4}
                    textAnchor="end"
                    fill="var(--text-muted)"
                    fontSize={11}
                    fontFamily="var(--font-sans)"
                    style={{ cursor: "pointer" }}
                >
                    <title>{full}</title>
                    {disp}
                </text>
            </g>
        );
    };

    const CustomTooltip = ({ active, payload, label }) => {
        if (!active || !payload?.length) return null;
        const entry = payload[0]?.payload || {};
        const val = entry._rawValue ?? entry[yKey] ?? payload[0]?.value;
        const sharePct = entry.share_pct ?? entry.count_share_pct;
        const count = entry.count;
        const fullLabel = String(entry[xKey] ?? label ?? "");

        return (
            <div style={{ ...CHART_SURFACE.tooltipContainer, minWidth: 200 }}>
                <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--border)]">
                    <span className="font-sans text-xs font-semibold text-[var(--text)] truncate max-w-[150px]" title={fullLabel}>
                        {fullLabel}
                    </span>
                    <button
                        type="button"
                        onClick={(e) => handleCopy(e, fullLabel)}
                        className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)] border border-[var(--border)] cursor-pointer font-sans"
                    >
                        {copiedLabel === fullLabel ? "Copied" : "Copy"}
                    </button>
                </div>
                <div className="space-y-1 text-xs">
                    <div className="flex justify-between gap-4">
                        <span className="text-[var(--text-muted)]">{metricName || "Value"}</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text)]">
                            {formatValueWithContext(val, metricName)}
                        </span>
                    </div>
                    {count != null && count !== val && (
                        <div className="flex justify-between gap-4">
                            <span className="text-[var(--text-muted)]">Rows</span>
                            <span className="font-mono tabular-nums text-[var(--text)]">
                                {Number(count).toLocaleString()}
                            </span>
                        </div>
                    )}
                    {sharePct != null && (
                        <div className="flex justify-between gap-4">
                            <span className="text-[var(--text-muted)]">Share</span>
                            <span className="font-mono tabular-nums text-[var(--text)]">{Number(sharePct).toFixed(1)}%</span>
                        </div>
                    )}
                </div>
            </div>
        );
    };

    if (!data?.length) {
        return (
            <div className="flex h-48 items-center justify-center text-xs text-[var(--text-muted)] font-sans">
                No observations available.
            </div>
        );
    }

    return (
        <div ref={containerRef} className={`w-full flex flex-col ${className}`}>
            {!isHorizontalBars && (
                <div className="flex items-center justify-between gap-2 mb-2 shrink-0">
                    <div className="text-xs font-sans text-[var(--text-muted)]">
                        {effectiveScale !== "linear"
                            ? `${effectiveScale === "sqrt" ? "Square-root" : "Log"} visual scale (exact values shown)`
                            : skewRatio >= 15
                                ? "Skewed range — switch to √ for small values"
                                : ""}
                    </div>
                    <SegmentedControl
                        size="sm"
                        value={effectiveScale}
                        onChange={(v) => setScaleMode(v)}
                        options={[
                            { value: "linear", label: "Linear" },
                            { value: "sqrt", label: "√" },
                            { value: "log", label: "Log" }
                        ]}
                    />
                </div>
            )}

            <div style={{ width: "100%", height: resolvedChartHeight, minHeight: resolvedChartHeight }}>
                <ResponsiveContainer width="100%" height={resolvedChartHeight}>
                    <BarChart
                        data={chartData}
                        layout={resolvedLayout}
                        barCategoryGap={computedBarGap}
                        margin={
                            isHorizontalBars
                                ? { top: 8, right: 72, left: 6, bottom: 8 }
                                : {
                                    top: 24,
                                    right: axisConfig.margin?.right ?? 12,
                                    left: axisConfig.margin?.left ?? 2,
                                    bottom: axisConfig.margin?.bottom ?? 26
                                }
                        }
                    >
                        <defs>
                            <linearGradient
                                id={gradId}
                                x1="0"
                                y1={isHorizontalBars ? "0" : "1"}
                                x2={isHorizontalBars ? "1" : "0"}
                                y2="0"
                            >
                                <stop offset="0%" stopColor={barStartColor} />
                                <stop offset="65%" stopColor={barMidColor} />
                                <stop offset="100%" stopColor={barEndColor} />
                            </linearGradient>
                        </defs>
                        <CartesianGrid
                            strokeDasharray="2 4"
                            stroke="var(--chart-grid)"
                            vertical={isHorizontalBars}
                            horizontal={!isHorizontalBars}
                        />

                        {isHorizontalBars ? (
                            <>
                                <XAxis
                                    type="number"
                                    tickCount={niceTickCount}
                                    tickLine={false}
                                    axisLine={false}
                                    tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                                    tickFormatter={(v) => formatCompactNumber(inverseTransform(v))}
                                />
                                <YAxis
                                    dataKey={xKey}
                                    type="category"
                                    tickLine={false}
                                    axisLine={false}
                                    interval={0}
                                    width={axisConfig.yAxisWidth || 135}
                                    tick={<CustomYTick />}
                                />
                            </>
                        ) : (
                            <>
                                <XAxis
                                    dataKey={xKey}
                                    type="category"
                                    tickLine={false}
                                    axisLine={false}
                                    interval={0}
                                    tick={<CustomXTick />}
                                    height={axisConfig.margin?.bottom ?? 30}
                                />
                                <YAxis
                                    type="number"
                                    tickCount={niceTickCount}
                                    tickLine={false}
                                    axisLine={false}
                                    tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                                    tickFormatter={(v) => formatCompactNumber(inverseTransform(v))}
                                    width={64}
                                />
                            </>
                        )}

                        <Tooltip content={<CustomTooltip />} cursor={{ fill: "var(--surface-hover)", opacity: 0.45 }} />

                        <Bar
                            key={gradId}
                            dataKey="_plotValue"
                            fill={`url(#${gradId})`}
                            background={{ fill: "var(--surface-raised)", opacity: 0.35, radius: 4 }}
                            radius={computedRadius}
                            maxBarSize={computedMaxBarSize}
                            minPointSize={4}
                            isAnimationActive={true}
                            animationDuration={320}
                            label={showSafeLabels ? (isHorizontalBars ? renderRightLabel : renderBarLabel) : false}
                            onClick={(entry) => onBarClick?.(entry)}
                            onMouseEnter={(_, i) => scheduleHover(i)}
                            onMouseLeave={() => scheduleHover(null)}
                        >
                            {chartData.map((entry, index) => {
                                const isSel = activeItemName && entry[xKey] === activeItemName;
                                const isHov = hoveredIndex === index;
                                const dimmed = hoveredIndex != null && !isHov;
                                return (
                                    <Cell
                                        key={`cell-${index}-${gradId}`}
                                        fill={isSel ? "var(--accent-hover)" : `url(#${gradId})`}
                                        opacity={dimmed ? 0.48 : 1}
                                        style={{
                                            cursor: onBarClick ? "pointer" : "default",
                                            transition: "opacity 150ms ease"
                                        }}
                                    />
                                );
                            })}
                        </Bar>
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
