import React, { useMemo, useState } from "react";
import { usePalette } from "../../../context/PaletteContext";
import { formatCompactNumber } from "./chartTheme";

export default function HexHeatmapChart({
    points = [],
    xLabel = "X",
    yLabel = "Y",
    cols = 12,
    rows = 8,
    height = 260,
    onBinClick
}) {
    const { activeTokens } = usePalette();
    const [hoveredBin, setHoveredBin] = useState(null);

    const { bins, maxCount } = useMemo(() => {
        if (!points?.length) return { bins: [], maxCount: 1 };
        const xs = points.map((p) => Number(p.x)).filter(Number.isFinite);
        const ys = points.map((p) => Number(p.y)).filter(Number.isFinite);
        if (!xs.length || !ys.length) return { bins: [], maxCount: 1 };

        const xMin = Math.min(...xs);
        const xMax = Math.max(...xs) || xMin + 1;
        const yMin = Math.min(...ys);
        const yMax = Math.max(...ys) || yMin + 1;
        const xSpan = xMax - xMin || 1;
        const ySpan = yMax - yMin || 1;

        const grid = new Map();
        points.forEach((p) => {
            const xi = Math.min(cols - 1, Math.max(0, Math.floor(((Number(p.x) - xMin) / xSpan) * cols)));
            const yi = Math.min(rows - 1, Math.max(0, Math.floor(((Number(p.y) - yMin) / ySpan) * rows)));
            const key = `${xi}:${yi}`;
            grid.set(key, (grid.get(key) || 0) + 1);
        });

        const out = [];
        let maxC = 1;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                const count = grid.get(`${c}:${r}`) || 0;
                if (count > maxC) maxC = count;
                out.push({
                    r,
                    c,
                    count,
                    xRange: [xMin + (c / cols) * xSpan, xMin + ((c + 1) / cols) * xSpan],
                    yRange: [yMin + (r / rows) * ySpan, yMin + ((r + 1) / rows) * ySpan]
                });
            }
        }
        return { bins: out, maxCount: maxC };
    }, [points, cols, rows]);

    if (!bins.length) {
        return <div className="h-48 flex items-center justify-center text-xs text-[var(--text-muted)]">No numeric pairs for hex density.</div>;
    }

    const rHex = 15;
    const dx = rHex * 1.78;
    const dy = rHex * 1.54;
    const svgW = Math.round(cols * dx + dx);
    const svgH = Math.max(height, Math.round(rows * dy + rHex * 2));

    const hexPoints = (cx, cy, rad) => {
        const pts = [];
        for (let i = 0; i < 6; i++) {
            const ang = (Math.PI / 180) * (60 * i - 30);
            pts.push(`${(cx + rad * Math.cos(ang)).toFixed(1)},${(cy + rad * Math.sin(ang)).toFixed(1)}`);
        }
        return pts.join(" ");
    };

    const pickColor = (count) => {
        if (count === 0) return "var(--surface-raised)";
        const ratio = count / maxCount;
        const idx = Math.min(4, Math.floor(ratio * 4.99));
        return activeTokens.sequential[idx];
    };

    return (
        <div className="w-full space-y-2">
            <div className="w-full overflow-x-auto flex justify-center">
                <svg width={svgW} height={svgH} role="img" aria-label={`Hexbin density for ${xLabel} vs ${yLabel}`}>
                    {bins.map((b, idx) => {
                        const cx = b.c * dx + (b.r % 2 === 1 ? dx / 2 : 0) + rHex + 4;
                        const cy = svgH - (b.r * dy + rHex + 8);
                        return (
                            <polygon
                                key={idx}
                                points={hexPoints(cx, cy, rHex - 1)}
                                fill={pickColor(b.count)}
                                stroke="var(--surface-ink)"
                                strokeWidth={1.2}
                                opacity={b.count === 0 ? 0.35 : 0.95}
                                style={{ cursor: b.count > 0 && onBinClick ? "pointer" : "default", transition: "opacity 150ms ease" }}
                                onMouseEnter={() => setHoveredBin(b)}
                                onMouseLeave={() => setHoveredBin(null)}
                                onClick={() => b.count > 0 && onBinClick?.(b)}
                            />
                        );
                    })}
                </svg>
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)] px-1">
                <span>
                    {hoveredBin
                        ? `${hoveredBin.count} obs · ${xLabel} [${formatCompactNumber(hoveredBin.xRange[0])}–${formatCompactNumber(hoveredBin.xRange[1])}]`
                        : `${points.length.toLocaleString()} observations · Hover hex bin to inspect`}
                </span>
                <span>Max density: {maxCount}</span>
            </div>
        </div>
    );
}
