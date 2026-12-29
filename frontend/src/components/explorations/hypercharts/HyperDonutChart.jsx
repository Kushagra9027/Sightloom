import React, { useState, useMemo, useCallback, useRef, useEffect } from "react";
import { ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { CHART_PALETTE, formatCompactNumber, formatValueWithContext } from "./chartTheme";
import { formatCategoryLabel, copyCategoryToClipboard } from "./labelIntelligence";
import { Button, Chip } from "../../ui";

/**
 * HyperDonutChart (V4 Clean Ring Chart)
 * - Thickness ~28% of outer radius (75 -> 104) with 1.5px card-surface gaps.
 * - Zero wave fill, zero dashed inner ring, zero glow filters.
 * - Center label shows total or hovered/selected slice.
 */
export default function HyperDonutChart({
    data = [],
    totalObservations = 0,
    metricName = "",
    onSliceClick,
    activeCategory = null,
    height = 240,
    className = ""
}) {
    const [hoveredIndex, setHoveredIndex] = useState(null);
    const [copiedCategory, setCopiedCategory] = useState(null);
    const [ringWidth, setRingWidth] = useState(280);
    const ringRef = useRef(null);

    useEffect(() => {
        const el = ringRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect?.width;
            if (w && Math.abs(w - ringWidth) > 4) setRingWidth(Math.round(w));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [ringWidth]);

    const outerRadius = Math.max(68, Math.min(104, Math.floor((Math.min(ringWidth, height || 240) - 16) / 2)));
    const innerRadius = Math.round(outerRadius * 0.72);

    const displayedTotal = useMemo(() => {
        if (!data?.length) return 0;
        return data.reduce((acc, d) => acc + (Number(d.value ?? d.count ?? 0) || 0), 0);
    }, [data]);

    const activeItem = useMemo(() => {
        if (hoveredIndex != null && data[hoveredIndex]) return data[hoveredIndex];
        if (activeCategory) return data.find((d) => d.name === activeCategory) || null;
        return null;
    }, [hoveredIndex, activeCategory, data]);

    const handleCopy = useCallback(async (e, name) => {
        e.stopPropagation();
        const ok = await copyCategoryToClipboard(name);
        if (ok) {
            setCopiedCategory(name);
            setTimeout(() => setCopiedCategory(null), 2000);
        }
    }, []);

    if (!data?.length) {
        return (
            <div className="flex h-48 items-center justify-center text-xs text-[var(--text-muted)] font-sans">
                No composition data available.
            </div>
        );
    }

    const baselineTotal = totalObservations || displayedTotal;

    return (
        <div className={`flex flex-col items-center select-none w-full ${className}`}>
            {activeCategory && (
                <div className="w-full flex items-center justify-between mb-2">
                    <Chip active onRemove={() => onSliceClick?.(activeCategory)}>
                        Filter: {activeCategory}
                    </Chip>
                </div>
            )}

            {/* Donut Ring + Center Label */}
            <div
                ref={ringRef}
                className="relative w-full flex items-center justify-center mx-auto overflow-hidden"
                style={{ height: height || 240, maxHeight: height || 240 }}
            >
                <ResponsiveContainer width="100%" height="100%">
                    <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                        <Pie
                            data={data}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={75}
                            outerRadius={104}
                            paddingAngle={1.5}
                            isAnimationActive={true}
                            animationDuration={320}
                            onMouseEnter={(_, idx) => setHoveredIndex(idx)}
                            onMouseLeave={() => setHoveredIndex(null)}
                            onClick={(entry) => onSliceClick?.(entry.name)}
                            cursor="pointer"
                        >
                            {data.map((entry, index) => {
                                const isHov = hoveredIndex === index;
                                const color = entry.color || CHART_PALETTE.series[index % CHART_PALETTE.series.length];
                                return (
                                    <Cell
                                        key={`cell-${index}`}
                                        fill={color}
                                        stroke="var(--surface)"
                                        strokeWidth={1.5}
                                        opacity={hoveredIndex != null && !isHov ? 0.55 : 1}
                                        style={{ transition: "opacity 150ms ease" }}
                                    />
                                );
                            })}
                        </Pie>
                    </PieChart>
                </ResponsiveContainer>

                {/* Center label */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                    {activeItem ? (
                        <>
                            <span className="text-xs font-sans font-medium text-[var(--text-muted)] max-w-[100px] truncate">
                                {formatCategoryLabel(activeItem.name, 14)}
                            </span>
                            <span className="text-xl font-semibold font-mono tabular-nums text-[var(--text)] mt-0.5">
                                {Number(activeItem.share_pct).toFixed(1)}%
                            </span>
                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                                {formatCompactNumber(activeItem.value ?? activeItem.count)}
                            </span>
                        </>
                    ) : (
                        <>
                            <span className="text-xl font-semibold font-mono tabular-nums text-[var(--text)]">
                                {formatCompactNumber(baselineTotal)}
                            </span>
                            <span className="text-[11px] font-sans text-[var(--text-muted)] mt-0.5">
                                Total
                            </span>
                        </>
                    )}
                </div>
            </div>

            {/* Dedicated Segment Inspector (outside ring) */}
            <div className="w-full mt-2">
                {activeItem ? (
                    <div className="px-3 py-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                            <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: activeItem.color || CHART_PALETTE.series[0] }}
                            />
                            <span className="font-sans font-medium text-[var(--text)] truncate max-w-[140px]" title={activeItem.name}>
                                {activeItem.name}
                            </span>
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => handleCopy(e, activeItem.name)}
                                className="h-[22px] px-1.5 text-[11px]"
                            >
                                {copiedCategory === activeItem.name ? "Copied" : "Copy"}
                            </Button>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                            <span className="font-semibold text-[var(--text)]">
                                {formatValueWithContext(activeItem.value ?? activeItem.count, metricName)}
                            </span>
                            <span className="text-[var(--text-muted)]">
                                {Number(activeItem.share_pct).toFixed(1)}%
                            </span>
                        </div>
                    </div>
                ) : (
                    <div className="px-3 py-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] flex items-center justify-between text-xs font-sans text-[var(--text-muted)]">
                        <span>Hover a slice or legend item to inspect</span>
                        <span className="font-mono tabular-nums text-[var(--text)]">
                            {formatCompactNumber(baselineTotal)}
                        </span>
                    </div>
                )}
            </div>

            {/* Clean Interactive Legend */}
            <div className="w-full mt-3 space-y-1">
                {data.slice(0, 7).map((d, index) => {
                    const isHov = hoveredIndex === index;
                    const isSel = activeCategory === d.name;
                    const itemColor = d.color || CHART_PALETTE.series[index % CHART_PALETTE.series.length];
                    const pct = Number(d.share_pct) || 0;

                    return (
                        <div
                            key={d.name}
                            onMouseEnter={() => setHoveredIndex(index)}
                            onMouseLeave={() => setHoveredIndex(null)}
                            onClick={() => onSliceClick?.(d.name)}
                            className={`flex items-center gap-2 px-2 py-1 rounded-[var(--radius-sm)] cursor-pointer transition-colors ${
                                isHov || isSel
                                    ? "bg-[var(--surface-hover)]"
                                    : "hover:bg-[var(--surface-raised)]"
                            }`}
                            title={`Filter by ${d.name}`}
                        >
                            <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: itemColor }}
                            />
                            <span className="flex-1 text-xs font-sans text-[var(--text)] truncate">
                                {d.name}
                            </span>
                            <div className="w-14 h-1.5 bg-[var(--surface-raised)] rounded-[var(--radius-sm)] overflow-hidden shrink-0">
                                <div
                                    className="h-full rounded-[var(--radius-sm)]"
                                    style={{
                                        width: `${Math.min(100, pct)}%`,
                                        backgroundColor: itemColor
                                    }}
                                />
                            </div>
                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0 min-w-[44px] text-right">
                                {pct.toFixed(1)}%
                            </span>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
