import React from "react";
import { formatValueWithContext } from "./chartTheme";

/**
 * SegmentedBarTrack (V4 Clean Proportional List)
 * Displays label, thin proportional bar, and right-aligned tabular value + percentage.
 * Zero dot grids or glowing pills.
 */
export default function SegmentedBarTrack({
    items = [],
    activeColor = "var(--chart-1)",
    metricName = "",
    onItemClick,
    className = ""
}) {
    if (!items || items.length === 0) {
        return (
            <div className="flex h-36 items-center justify-center text-xs text-[var(--text-muted)] font-sans">
                No observations available.
            </div>
        );
    }

    const maxVal = Math.max(...items.map((i) => Number(i.value) || 0), 1);

    return (
        <div className={`space-y-3 w-full select-none ${className}`}>
            {items.map((item, idx) => {
                const val = Number(item.value) || 0;
                const itemMax = Number(item.max) || maxVal;
                const ratio = Math.max(0, Math.min(1, val / (itemMax || 1)));
                const pct = Math.round(ratio * 1000) / 10;

                return (
                    <div
                        key={idx}
                        onClick={() => onItemClick?.(item)}
                        className={`space-y-1 ${onItemClick ? "cursor-pointer group" : ""}`}
                    >
                        <div className="flex items-center justify-between gap-3 text-xs">
                            <span
                                className={`font-sans truncate text-[var(--text)] ${
                                    item.label === "Missing" ? "italic text-[var(--text-muted)]" : ""
                                } ${onItemClick ? "group-hover:text-[var(--accent)]" : ""}`}
                                title={item.label}
                            >
                                {item.label}
                            </span>
                            <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                                <span className="font-medium text-[var(--text)]">
                                    {item.formattedValue ||
                                        (metricName
                                            ? formatValueWithContext(val, metricName)
                                            : val.toLocaleString())}
                                </span>
                                <span className="text-[var(--text-muted)] min-w-[42px] text-right">
                                    {pct.toFixed(1)}%
                                </span>
                            </div>
                        </div>
                        <div className="w-full h-1.5 rounded-[var(--radius-sm)] bg-[var(--surface-raised)] overflow-hidden">
                            <div
                                className="h-full rounded-[var(--radius-sm)] transition-all duration-300"
                                style={{
                                    width: `${Math.max(2, pct)}%`,
                                    backgroundColor: item.color || activeColor
                                }}
                            />
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
