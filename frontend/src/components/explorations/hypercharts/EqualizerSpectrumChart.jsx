import React, { useState, useMemo, useRef, useEffect, useId } from "react";
import { usePalette } from "../../../context/PaletteContext";
import { useTheme } from "../../../context/ThemeContext";
import { formatCompactNumber } from "./chartTheme";

export default function EqualizerSpectrumChart({
    data = [],
    xKey = "name",
    yKey = "value",
    height = 220,
    onBarClick,
    activeItemName = null
}) {
    const { activeTokens } = usePalette();
    const { reduceEffects } = useTheme();
    const [hoveredIdx, setHoveredIdx] = useState(null);
    const [containerWidth, setContainerWidth] = useState(600);
    const [tickPhase, setTickPhase] = useState(0);
    const boxRef = useRef(null);
    const eqUid = useId().replace(/:/g, "");

    useEffect(() => {
        const el = boxRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const ro = new ResizeObserver((entries) => {
            const w = entries[0]?.contentRect?.width;
            if (w && Math.abs(w - containerWidth) > 4) setContainerWidth(Math.round(w));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [containerWidth]);

    useEffect(() => {
        if (reduceEffects) return;
        let raf = null;
        let last = performance.now();
        const step = (now) => {
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            setTickPhase((p) => (p + dt * 2.2) % (Math.PI * 100));
            raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => { if (raf) cancelAnimationFrame(raf); };
    }, [reduceEffects]);

    const items = useMemo(() => data.slice(0, 120), [data]);
    const maxVal = useMemo(() => Math.max(...items.map((d) => Number(d[yKey] ?? 0)), 1), [items, yKey]);

    if (!items.length) {
        return <div className="h-44 flex items-center justify-center text-xs text-[var(--text-muted)]">No series data.</div>;
    }

    const n = items.length;
    const colW = Math.max(3, Math.min(12, Math.floor((containerWidth - 16) / Math.max(n * 1.45, 1))));
    const gap = Math.max(2, Math.floor(colW * 0.45));
    const svgW = Math.max(containerWidth, n * (colW + gap));
    const eqGradId = `eq-grad-${eqUid}-${activeTokens.sequential[1]}-${activeTokens.sequential[3]}-${activeTokens.sequential[4]}`.replace(/[^a-zA-Z0-9_-]/g, "");

    return (
        <div ref={boxRef} className="w-full overflow-x-auto no-scrollbar">
            <svg width={svgW} height={height} className="block" role="img" aria-label="Equalizer spectrum chart">
                <defs>
                    <linearGradient id={eqGradId} x1="0" y1="1" x2="0" y2="0">
                        <stop offset="0%" stopColor={activeTokens.sequential[1]} />
                        <stop offset="55%" stopColor={activeTokens.sequential[3]} />
                        <stop offset="100%" stopColor={activeTokens.sequential[4]} />
                    </linearGradient>
                </defs>
                {items.map((d, i) => {
                    const val = Math.max(0, Number(d[yKey] ?? 0));
                    const baseRatio = val / maxVal;
                    const breath = reduceEffects ? 0 : Math.sin(tickPhase + i * 0.35) * 0.025;
                    const neighborBoost = hoveredIdx != null && Math.abs(hoveredIdx - i) <= 1 ? (hoveredIdx === i ? 0.08 : 0.04) : 0;
                    const ratio = Math.max(0.04, Math.min(1, baseRatio + breath + neighborBoost));
                    const barH = Math.round(ratio * (height - 28));
                    const x = i * (colW + gap) + 4;
                    const y = height - 18 - barH;
                    const isSel = activeItemName && String(d[xKey]) === String(activeItemName);
                    const dimmed = hoveredIdx != null && Math.abs(hoveredIdx - i) > 1;

                    return (
                        <g
                            key={i}
                            style={{ cursor: onBarClick ? "pointer" : "default" }}
                            onMouseEnter={() => setHoveredIdx(i)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            onClick={() => onBarClick?.(d)}
                        >
                            {/* Ghost track */}
                            <rect x={x} y={10} width={colW} height={height - 28} rx={2} fill="var(--surface-raised)" opacity={0.45} />
                            {/* Glowing spectrum column */}
                            <rect
                                x={x}
                                y={y}
                                width={colW}
                                height={barH}
                                rx={2}
                                fill={isSel ? activeTokens.categorical[3] : `url(#${eqGradId})`}
                                opacity={dimmed ? 0.45 : 1}
                                style={{
                                    filter: !reduceEffects && hoveredIdx === i ? `drop-shadow(0 0 6px ${activeTokens.categorical[1]})` : undefined,
                                    transition: "opacity 140ms ease"
                                }}
                            >
                                <title>{`${d[xKey]}: ${formatCompactNumber(val)}`}</title>
                            </rect>
                        </g>
                    );
                })}
            </svg>
        </div>
    );
}
