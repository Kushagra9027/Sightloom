import React, { useMemo, useState, useCallback } from "react";
import {
    ResponsiveContainer,
    ComposedChart,
    Bar,
    Line,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ReferenceLine,
    Cell
} from "recharts";
import { CHART_SURFACE, formatCompactNumber } from "./chartTheme";
import { formatCategoryLabel, copyCategoryToClipboard } from "./labelIntelligence";

/**
 * ParetoHyperChart (V4 Token-Driven Dual-Axis 80/20 Chart)
 * Solid bars (`var(--chart-1)` drivers, `var(--text-faint)` tail), solid `var(--chart-2)` cumulative line,
 * `1px` dashed 80% cutoff line, zero gradients or glows.
 */
export default function ParetoHyperChart({
    data = [],
    onBarClick,
    height = 280,
    className = ""
}) {
    const [copiedLabel, setCopiedLabel] = useState(null);
    const [hoveredIndex, setHoveredIndex] = useState(null);

    const paretoSummary = useMemo(() => {
        if (!data?.length) return null;
        const total = data.reduce((acc, d) => acc + (d.count || 0), 0);
        if (!total) return null;
        const topDrivers = data.filter((d) => d.cum_pct <= 80 || d.is_above_80);
        const topCount = Math.max(1, topDrivers.length);
        const pctOfCategories = ((topCount / data.length) * 100).toFixed(1);
        const actualVolumePct = topDrivers[topDrivers.length - 1]?.cum_pct ?? 80;
        return { topCount, totalCategories: data.length, pctOfCategories, actualVolumePct };
    }, [data]);

    const handleCopy = useCallback(async (e, label) => {
        e.stopPropagation();
        const ok = await copyCategoryToClipboard(label);
        if (ok) {
            setCopiedLabel(label);
            setTimeout(() => setCopiedLabel(null), 2000);
        }
    }, []);

    if (!data?.length) {
        return (
            <div className="flex h-48 items-center justify-center text-xs text-[var(--text-muted)] font-sans">
                No observations available.
            </div>
        );
    }

    const chartHeight = typeof height === "number" ? Math.max(280, height) : 280;

    const CustomTooltip = ({ active, payload }) => {
        if (!active || !payload?.length) return null;
        const entry = payload[0]?.payload || {};
        const count = entry.count;
        const cumPct = entry.cum_pct;
        const sharePct = entry.share_pct;
        const isDriver = cumPct <= 80 || entry.is_above_80;
        const fullLabel = String(entry.name ?? "");

        return (
            <div style={{ ...CHART_SURFACE.tooltipContainer, minWidth: 205 }}>
                <div className="flex items-center justify-between gap-2 pb-1.5 mb-1.5 border-b border-[var(--border)]">
                    <span className="font-sans text-xs font-semibold text-[var(--text)] truncate max-w-[145px]" title={fullLabel}>
                        {fullLabel}
                    </span>
                    <button
                        type="button"
                        onClick={(e) => handleCopy(e, fullLabel)}
                        className="text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] cursor-pointer font-sans"
                    >
                        {copiedLabel === fullLabel ? "Copied" : "Copy"}
                    </button>
                </div>
                <div className="space-y-1 text-xs">
                    <div className="flex justify-between gap-4">
                        <span className="text-[var(--text-muted)]">Count</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text)]">{count?.toLocaleString()}</span>
                    </div>
                    {sharePct != null && (
                        <div className="flex justify-between gap-4">
                            <span className="text-[var(--text-muted)]">Share</span>
                            <span className="font-mono tabular-nums text-[var(--text)]">{Number(sharePct).toFixed(1)}%</span>
                        </div>
                    )}
                    <div className="flex justify-between gap-4">
                        <span className="text-[var(--text-muted)]">Cumulative</span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--text)]">{Number(cumPct).toFixed(1)}%</span>
                    </div>
                    <div className="pt-1 border-t border-[var(--border)] flex justify-between text-[11px]">
                        <span className="text-[var(--text-muted)]">Group</span>
                        <span className="font-medium text-[var(--text)]">
                            {isDriver ? "Top 80%" : "Remaining 20%"}
                        </span>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <div className={`flex flex-col h-full w-full ${className}`}>
            {paretoSummary && (
                <div className="mb-2.5 px-3 py-1.5 rounded-[var(--radius-md)] bg-[var(--surface-raised)] border border-[var(--border)] flex items-center justify-between text-xs font-sans text-[var(--text-muted)]">
                    <span>
                        Top <strong className="font-mono tabular-nums text-[var(--text)]">{paretoSummary.topCount}</strong> of{" "}
                        <span className="font-mono tabular-nums">{paretoSummary.totalCategories}</span> ({paretoSummary.pctOfCategories}%) account for{" "}
                        <strong className="font-mono tabular-nums text-[var(--text)]">{paretoSummary.actualVolumePct}%</strong> of rows
                    </span>
                </div>
            )}

            <div style={{ width: "100%", height: chartHeight, minHeight: chartHeight }}>
                <ResponsiveContainer width="100%" height={chartHeight}>
                    <ComposedChart data={data} margin={{ top: 14, right: 36, left: -4, bottom: 28 }}>
                        <CartesianGrid strokeDasharray="2 4" stroke="var(--chart-grid)" vertical={false} />

                        <XAxis
                            dataKey="name"
                            tickLine={false}
                            axisLine={false}
                            interval={0}
                            height={34}
                            tick={(props) => {
                                const { x, y, payload } = props;
                                const text = String(payload.value ?? "");
                                return (
                                    <g transform={`translate(${x},${y})`}>
                                        <text
                                            x={0}
                                            y={10}
                                            dy={4}
                                            textAnchor="end"
                                            transform="rotate(-28)"
                                            fill="var(--text-muted)"
                                            fontSize={11}
                                            fontFamily="var(--font-sans)"
                                        >
                                            <title>{text}</title>
                                            {formatCategoryLabel(text, 11)}
                                        </text>
                                    </g>
                                );
                            }}
                        />

                        <YAxis
                            yAxisId="left"
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                            tickFormatter={formatCompactNumber}
                        />
                        <YAxis
                            yAxisId="right"
                            orientation="right"
                            domain={[0, 100]}
                            tickLine={false}
                            axisLine={false}
                            tick={{ fill: "var(--text-muted)", fontSize: 11, fontFamily: "var(--font-mono)" }}
                            tickFormatter={(v) => `${v}%`}
                        />

                        <Tooltip content={<CustomTooltip />} cursor={{ fill: "var(--surface-hover)", opacity: 0.45 }} />

                        <Bar
                            yAxisId="left"
                            dataKey="count"
                            radius={[3, 3, 0, 0]}
                            isAnimationActive={true}
                            animationDuration={350}
                            maxBarSize={52}
                            onClick={(entry) => onBarClick?.(entry.name)}
                            cursor="pointer"
                            onMouseEnter={(_, i) => setHoveredIndex(i)}
                            onMouseLeave={() => setHoveredIndex(null)}
                        >
                            {data.map((entry, index) => {
                                const isDriver = entry.cum_pct <= 80 || entry.is_above_80;
                                const isHov = hoveredIndex === index;
                                return (
                                    <Cell
                                        key={`pareto-${index}`}
                                        fill={isDriver ? "var(--chart-1)" : "var(--text-faint)"}
                                        opacity={isHov ? 0.85 : isDriver ? 1 : 0.45}
                                        style={{ transition: "opacity 150ms ease" }}
                                    />
                                );
                            })}
                        </Bar>

                        <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="cum_pct"
                            stroke="var(--chart-3)"
                            strokeWidth={2}
                            isAnimationActive={true}
                            animationDuration={450}
                            dot={{ r: 3, stroke: "var(--chart-3)", fill: "var(--surface)", strokeWidth: 1.5 }}
                            activeDot={{ r: 5, stroke: "var(--chart-3)", fill: "var(--surface)", strokeWidth: 2 }}
                        />

                        <ReferenceLine
                            yAxisId="right"
                            y={80}
                            stroke="var(--danger)"
                            strokeDasharray="4 4"
                            strokeWidth={1}
                            label={{
                                value: "80% Pareto Cutoff",
                                fill: "var(--danger)",
                                fontSize: 11,
                                fontFamily: "var(--font-sans)",
                                position: "insideTopRight"
                            }}
                        />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}
