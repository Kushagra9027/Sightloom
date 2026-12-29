import React, { useState } from "react";
import { usePalette } from "../../../context/PaletteContext";
import { useTheme } from "../../../context/ThemeContext";
import { formatCompactNumber } from "./chartTheme";
import { formatCategoryLabel } from "./labelIntelligence";

export default function SegmentedPillMeters({
    items = [],
    segments = 6,
    onItemClick,
    activeItemName = null
}) {
    const { activeTokens } = usePalette();
    const { reduceEffects } = useTheme();
    const [hoveredIdx, setHoveredIdx] = useState(null);

    if (!items.length) {
        return <div className="h-32 flex items-center justify-center text-xs text-[var(--text-muted)]">No ranked items.</div>;
    }

    const maxVal = Math.max(...items.map((d) => Number(d.value ?? d.count ?? 0)), 1);
    const total = items.reduce((a, d) => a + Number(d.value ?? d.count ?? 0), 0) || 1;

    return (
        <div className="space-y-2.5 w-full">
            {items.slice(0, 12).map((item, idx) => {
                const label = String(item.label ?? item.name ?? item.category ?? "");
                const val = Number(item.value ?? item.count ?? 0);
                const pct = item.share_pct != null ? Number(item.share_pct) : (val / total) * 100;
                const filledCount = Math.max(1, Math.round((val / maxVal) * segments));
                const fallbackHex = activeTokens.categorical[idx % activeTokens.categorical.length];
                const color = item.color && !String(item.color).startsWith("var(") ? item.color : fallbackHex;
                const isSel = activeItemName && activeItemName === label;
                const dimmed = hoveredIdx != null && hoveredIdx !== idx;

                return (
                    <div
                        key={label + idx}
                        role="button"
                        tabIndex={0}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        onClick={() => onItemClick?.({ ...item, label, name: label })}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                onItemClick?.({ ...item, label, name: label });
                            }
                        }}
                        className={`grid grid-cols-[minmax(0,1fr)_120px_108px] items-center gap-3 px-2.5 py-2 rounded-lg cursor-pointer transition-opacity ${
                            isSel ? "bg-[var(--accent-subtle)]" : "hover:bg-[var(--surface-raised)]"
                        }`}
                        style={{ opacity: dimmed ? 0.48 : 1 }}
                        title={`${label}: ${formatCompactNumber(val)} (${pct.toFixed(1)}%)`}
                    >
                        <span className="text-xs font-sans text-[var(--text)] truncate min-w-0">
                            {formatCategoryLabel(label, 24)}
                        </span>

                        <div className="flex items-center gap-1 w-[120px] shrink-0">
                            {Array.from({ length: segments }).map((_, sIdx) => {
                                const filled = sIdx < filledCount;
                                return (
                                    <span
                                        key={sIdx}
                                        className="flex-1 h-2 rounded-[3px] transition-all duration-300"
                                        style={{
                                            backgroundColor: filled ? color : "var(--surface-raised)",
                                            boxShadow: filled && !reduceEffects ? `0 0 6px ${color}55` : undefined
                                        }}
                                    />
                                );
                            })}
                        </div>

                        <div className="flex items-center gap-2 w-[108px] shrink-0 font-mono tabular-nums text-xs justify-end">
                            <span className="font-semibold text-[var(--text)]">{formatCompactNumber(val)}</span>
                            <span className="text-[var(--text-muted)] w-12 text-right">{pct.toFixed(1)}%</span>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
