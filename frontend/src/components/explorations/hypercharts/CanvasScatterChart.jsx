import React, { useRef, useEffect, useState, useMemo } from "react";
import { scaleLinear } from "d3-scale";
import { usePalette } from "../../../context/PaletteContext";
import { formatCompactNumber } from "./chartTheme";

export default function CanvasScatterChart({
    points = [],
    xLabel = "X",
    yLabel = "Y",
    regression = null,
    height = 300,
    totalValidPairs = null,
    onPointClick
}) {
    const { activeTokens } = usePalette();
    const canvasRef = useRef(null);
    const wrapRef = useRef(null);
    const [width, setWidth] = useState(640);
    const [hoveredPt, setHoveredPt] = useState(null);

    useEffect(() => {
        const el = wrapRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect?.width;
            if (w && Math.abs(w - width) > 4) setWidth(Math.round(w));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [width]);

    const { xScale, yScale, groupMap } = useMemo(() => {
        const pad = { l: 48, r: 16, t: 16, b: 32 };
        const xs = points.map((p) => Number(p.x)).filter(Number.isFinite);
        const ys = points.map((p) => Number(p.y)).filter(Number.isFinite);
        const xMin = xs.length ? Math.min(...xs) : 0;
        const xMax = xs.length ? Math.max(...xs) : 1;
        const yMin = ys.length ? Math.min(...ys) : 0;
        const yMax = ys.length ? Math.max(...ys) : 1;

        const xSc = scaleLinear().domain([xMin, xMax === xMin ? xMin + 1 : xMax]).nice().range([pad.l, width - pad.r]);
        const ySc = scaleLinear().domain([yMin, yMax === yMin ? yMin + 1 : yMax]).nice().range([height - pad.b, pad.t]);

        const groups = Array.from(new Set(points.map((p) => p.group).filter(Boolean)));
        const gMap = new Map(groups.map((g, i) => [g, activeTokens.categorical[i % activeTokens.categorical.length]]));
        return { xScale: xSc, yScale: ySc, groupMap: gMap };
    }, [points, width, height, activeTokens]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = width * dpr;
        canvas.height = height * dpr;
        const ctx = canvas.getContext("2d");
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        // Draw points
        points.forEach((p) => {
            const cx = xScale(Number(p.x));
            const cy = yScale(Number(p.y));
            const col = p.group ? groupMap.get(p.group) || activeTokens.categorical[0] : activeTokens.categorical[0];
            ctx.beginPath();
            ctx.arc(cx, cy, hoveredPt === p ? 5 : 3, 0, Math.PI * 2);
            ctx.fillStyle = col;
            ctx.globalAlpha = hoveredPt && hoveredPt !== p ? 0.35 : 0.85;
            ctx.fill();
        });
        ctx.globalAlpha = 1;

        // Optional OLS regression line
        if (regression?.slope != null && regression?.intercept != null) {
            const [x0, x1] = xScale.domain();
            ctx.beginPath();
            ctx.moveTo(xScale(x0), yScale(regression.slope * x0 + regression.intercept));
            ctx.lineTo(xScale(x1), yScale(regression.slope * x1 + regression.intercept));
            ctx.strokeStyle = activeTokens.categorical[2] || "#34D399";
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 4]);
            ctx.stroke();
            ctx.setLineDash([]);
        }
    }, [points, width, height, xScale, yScale, groupMap, activeTokens, regression, hoveredPt]);

    const handleMouseMove = (e) => {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect || !points.length) return;
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;
        let best = null;
        let bestDist = 225; // 15px radius squared
        for (let i = 0; i < points.length; i++) {
            const dx = xScale(Number(points[i].x)) - mx;
            const dy = yScale(Number(points[i].y)) - my;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestDist) {
                bestDist = d2;
                best = points[i];
            }
        }
        setHoveredPt(best);
    };

    return (
        <div ref={wrapRef} className="w-full space-y-1.5">
            <div className="relative w-full" style={{ height }}>
                <canvas
                    ref={canvasRef}
                    style={{ width: "100%", height }}
                    onMouseMove={handleMouseMove}
                    onMouseLeave={() => setHoveredPt(null)}
                    onClick={() => hoveredPt && onPointClick?.(hoveredPt)}
                    className="block cursor-crosshair"
                />
                {hoveredPt && (
                    <div
                        className="pointer-events-none absolute top-2 right-2 px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-ink)] text-xs font-mono"
                    >
                        <div>{xLabel}: {formatCompactNumber(hoveredPt.x)}</div>
                        <div>{yLabel}: {formatCompactNumber(hoveredPt.y)}</div>
                        {hoveredPt.group && <div className="text-[var(--text-muted)]">{hoveredPt.group}</div>}
                    </div>
                )}
            </div>
            {totalValidPairs != null && totalValidPairs > points.length && (
                <div className="text-[11px] font-mono text-[var(--text-muted)]">
                    Showing {points.length.toLocaleString()} of {totalValidPairs.toLocaleString()} points
                </div>
            )}
        </div>
    );
}
