import React, { useState, useMemo, useEffect, useRef, useId } from "react";
import { pie as d3Pie, arc as d3Arc } from "d3-shape";
import { usePalette } from "../../../context/PaletteContext";
import { useTheme } from "../../../context/ThemeContext";
import { formatCompactNumber } from "./chartTheme";
import { formatCategoryLabel } from "./labelIntelligence";

/**
 * LiquidDonutChart (Sightloom Signature Hyper Chart)
 * - d3-shape ring (~28% radius thickness, rounded slice ends, 2px gap).
 * - At most 6 slices + "Other" (expandable toggle).
 * - Circular liquid-filled center lens with 2 layered SVG sine-wave paths,
 *   meniscus highlight, spring level settling, and off-screen/hidden/reduced-motion pause.
 * - Handles 1 slice, 2 slices, negative/zero-sum datasets, and long labels.
 */
export default function LiquidDonutChart({
    data = [],
    totalObservations = 0,
    metricName = "",
    onSliceClick,
    activeCategory = null,
    height = 240,
    className = ""
}) {
    const uid = useId().replace(/:/g, "");
    const { activeTokens } = usePalette();
    const { reduceEffects } = useTheme();

    const [hoveredIdx, setHoveredIdx] = useState(null);
    const [expandOther, setExpandOther] = useState(false);
    const [isVisible, setIsVisible] = useState(true);
    const [phase, setPhase] = useState(0);

    const containerRef = useRef(null);
    const [ringBoxWidth, setRingBoxWidth] = useState(260);
    const springLevelRef = useRef(100);
    const [renderedLevel, setRenderedLevel] = useState(100);

    // Check negative / zero-sum edge case
    const hasNegativeOrZero = useMemo(() => {
        if (!data?.length) return true;
        const vals = data.map((d) => Number(d.value ?? d.count ?? 0));
        const sum = vals.reduce((a, b) => a + b, 0);
        return sum <= 0 || vals.some((v) => v < 0);
    }, [data]);

    // Collapse >6 slices into "Other" unless expanded
    const { slices, hasOther } = useMemo(() => {
        if (!data?.length) return { slices: [], hasOther: false };
        const clean = data
            .map((d, idx) => ({
                name: String(d.name ?? d.category ?? `Item ${idx + 1}`),
                value: Math.max(0, Number(d.value ?? d.count ?? 0)),
                share_pct: Number(d.share_pct ?? 0)
            }))
            .filter((d) => d.value > 0);

        const total = clean.reduce((a, b) => a + b.value, 0) || 1;
        const normalized = clean.map((d) => ({
            ...d,
            share_pct: d.share_pct > 0 ? d.share_pct : Number(((d.value / total) * 100).toFixed(1))
        }));

        if (expandOther || normalized.length <= 6) {
            return { slices: normalized, hasOther: normalized.length > 6 };
        }
        const top6 = normalized.slice(0, 6);
        const rest = normalized.slice(6);
        const restSum = rest.reduce((a, b) => a + b.value, 0);
        top6.push({
            name: `Other (${rest.length})`,
            value: restSum,
            share_pct: Number(((restSum / total) * 100).toFixed(1)),
            isOtherBucket: true
        });
        return { slices: top6, hasOther: true };
    }, [data, expandOther]);

    const displayedTotal = useMemo(
        () => slices.reduce((acc, s) => acc + s.value, 0),
        [slices]
    );
    const baselineTotal = totalObservations || displayedTotal;

    const activeSlice = useMemo(() => {
        if (hoveredIdx != null && slices[hoveredIdx]) return { ...slices[hoveredIdx], idx: hoveredIdx };
        if (activeCategory) {
            const foundIdx = slices.findIndex((s) => s.name === activeCategory);
            if (foundIdx >= 0) return { ...slices[foundIdx], idx: foundIdx };
        }
        return null;
    }, [hoveredIdx, activeCategory, slices]);

    const targetLevel = activeSlice ? Math.max(8, Math.min(96, activeSlice.share_pct)) : 74;
    const activeColor = activeSlice
        ? activeTokens.categorical[activeSlice.idx % activeTokens.categorical.length]
        : activeTokens.categorical[0];

    // Observe container size & off-screen visibility
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        let ro;
        if (typeof ResizeObserver !== "undefined") {
            ro = new ResizeObserver((entries) => {
                const w = entries[0]?.contentRect?.width;
                if (w && Math.abs(w - ringBoxWidth) > 4) setRingBoxWidth(Math.round(w));
            });
            ro.observe(el);
        }
        let io;
        if (typeof IntersectionObserver !== "undefined") {
            io = new IntersectionObserver(
                (entries) => setIsVisible(Boolean(entries[0]?.isIntersecting)),
                { threshold: 0.05 }
            );
            io.observe(el);
        }
        return () => {
            ro?.disconnect();
            io?.disconnect();
        };
    }, [ringBoxWidth]);

    // Continuous 2-wave ambient motion + spring level settling (paused off-screen/hidden/reduced-motion)
    useEffect(() => {
        if (reduceEffects || !isVisible || (typeof document !== "undefined" && document.hidden)) {
            setRenderedLevel(targetLevel);
            return;
        }
        let rafId = null;
        let lastTime = performance.now();
        const tick = (now) => {
            const dt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;
            setPhase((p) => (p + dt * 1.1) % (Math.PI * 200));
            const diff = targetLevel - springLevelRef.current;
            if (Math.abs(diff) > 0.15) {
                springLevelRef.current += diff * Math.min(1, dt * 8.5);
                setRenderedLevel(springLevelRef.current);
            } else if (springLevelRef.current !== targetLevel) {
                springLevelRef.current = targetLevel;
                setRenderedLevel(targetLevel);
            }
            rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
        return () => {
            if (rafId) cancelAnimationFrame(rafId);
        };
    }, [reduceEffects, isVisible, targetLevel]);

    if (!data?.length) {
        return (
            <div className="flex h-48 items-center justify-center text-xs text-[var(--text-muted)]">
                No composition data available.
            </div>
        );
    }

    // Fallback bar mode if negative or zero sum
    if (hasNegativeOrZero) {
        const maxAbs = Math.max(...data.map((d) => Math.abs(Number(d.value ?? 0))), 1);
        return (
            <div className={`space-y-2 w-full ${className}`}>
                <div className="text-[11px] font-mono text-[var(--text-muted)] px-2 py-1 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                    Donut needs positive values — showing ranked bars.
                </div>
                {data.slice(0, 8).map((d, idx) => {
                    const val = Number(d.value ?? 0);
                    const pct = Math.min(100, (Math.abs(val) / maxAbs) * 100);
                    return (
                        <div key={idx} className="flex items-center gap-2 text-xs">
                            <span className="w-28 truncate text-[var(--text)]" title={d.name}>{d.name}</span>
                            <div className="flex-1 h-2 rounded-full bg-[var(--surface-raised)] overflow-hidden">
                                <div
                                    className="h-full rounded-full"
                                    style={{
                                        width: `${pct}%`,
                                        backgroundColor: val >= 0 ? activeTokens.positive : activeTokens.negative
                                    }}
                                />
                            </div>
                            <span className="font-mono tabular-nums text-[var(--text-muted)]">{formatCompactNumber(val)}</span>
                        </div>
                    );
                })}
            </div>
        );
    }

    const size = Math.max(180, Math.min(250, Math.min(ringBoxWidth, height || 240)));
    const outerR = Math.floor(size / 2) - 10;
    const innerR = Math.round(outerR * 0.72);
    const wellR = innerR - 6;

    const pieGen = d3Pie()
        .value((d) => d.value)
        .sort(null)
        .padAngle(slices.length > 1 ? 0.032 : 0);

    const arcs = pieGen(slices);
    const arcGen = d3Arc().innerRadius(innerR).outerRadius(outerR).cornerRadius(5);
    const activeArcGen = d3Arc().innerRadius(innerR).outerRadius(outerR + 6).cornerRadius(5);

    // Liquid wave SVG paths inside wellR circle
    const wellSize = wellR * 2;
    const fillY = wellSize * (1 - renderedLevel / 100);
    const amp1 = reduceEffects ? 0 : activeSlice ? 4.2 : 2.8;
    const amp2 = reduceEffects ? 0 : activeSlice ? 3.0 : 2.0;

    const buildWavePath = (amp, freq, offset) => {
        if (reduceEffects) {
            return `M 0 ${fillY} L ${wellSize} ${fillY} L ${wellSize} ${wellSize} L 0 ${wellSize} Z`;
        }
        const pts = [];
        for (let x = 0; x <= wellSize; x += 6) {
            const y = fillY + Math.sin((x / wellSize) * Math.PI * freq + offset) * amp;
            pts.push(`${x === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`);
        }
        pts.push(`L ${wellSize} ${wellSize} L 0 ${wellSize} Z`);
        return pts.join(" ");
    };

    const wavePath1 = buildWavePath(amp1, 2.2, phase);
    const wavePath2 = buildWavePath(amp2, 3.1, -phase * 0.75 + 1.4);

    return (
        <div ref={containerRef} className={`flex flex-col items-center select-none w-full ${className}`}>
            {/* Donut SVG + Liquid Lens */}
            <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Donut chart for ${metricName || "composition"}`}>
                    <defs>
                        <clipPath id={`liquid-clip-${uid}`}>
                            <circle cx={wellR} cy={wellR} r={wellR} />
                        </clipPath>
                        <linearGradient id={`liquid-grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={activeColor} stopOpacity="0.65" />
                            <stop offset="100%" stopColor={activeColor} stopOpacity="0.22" />
                        </linearGradient>
                        {!reduceEffects && (
                            <filter id={`donut-glow-${uid}`} x="-25%" y="-25%" width="150%" height="150%">
                                <feGaussianBlur stdDeviation={activeTokens.glow.blur * 0.75} result="blur" />
                                <feMerge>
                                    <feMergeNode in="blur" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        )}
                    </defs>

                    {/* Center Liquid Well */}
                    <g transform={`translate(${size / 2 - wellR}, ${size / 2 - wellR})`}>
                        <circle
                            cx={wellR}
                            cy={wellR}
                            r={wellR}
                            fill="var(--surface-raised)"
                            stroke="var(--border-strong)"
                            strokeWidth="1"
                        />
                        <g clipPath={`url(#liquid-clip-${uid})`}>
                            <path d={wavePath2} fill={activeColor} opacity="0.24" />
                            <path d={wavePath1} fill={`url(#liquid-grad-${uid})`} />
                        </g>
                    </g>

                    {/* Ring Slices */}
                    <g transform={`translate(${size / 2}, ${size / 2})`}>
                        {arcs.map((a, idx) => {
                            const isActive = activeSlice?.idx === idx;
                            const color = activeTokens.categorical[idx % activeTokens.categorical.length];
                            const dPath = isActive ? activeArcGen(a) : arcGen(a);
                            const dimmed = activeSlice && !isActive;
                            return (
                                <path
                                    key={a.data.name}
                                    d={dPath}
                                    fill={color}
                                    opacity={dimmed ? 0.45 : 1}
                                    filter={isActive && !reduceEffects ? `url(#donut-glow-${uid})` : undefined}
                                    style={{
                                        cursor: onSliceClick && !a.data.isOtherBucket ? "pointer" : "default",
                                        transition: "opacity 180ms ease, transform 200ms ease"
                                    }}
                                    onMouseEnter={() => setHoveredIdx(idx)}
                                    onMouseLeave={() => setHoveredIdx(null)}
                                    onClick={() => {
                                        if (!a.data.isOtherBucket) onSliceClick?.(a.data.name);
                                    }}
                                >
                                    <title>{`${a.data.name}: ${formatCompactNumber(a.data.value)} (${a.data.share_pct}%)`}</title>
                                </path>
                            );
                        })}
                    </g>
                </svg>

                {/* Center Mono Telemetry */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none px-4 text-center">
                    {activeSlice ? (
                        <>
                            <span
                                className="text-[11px] font-sans font-medium text-[var(--text)] max-w-[96px] truncate"
                                title={activeSlice.name}
                            >
                                {formatCategoryLabel(activeSlice.name, 14)}
                            </span>
                            <span className="text-lg font-semibold font-mono tabular-nums text-[var(--text)] mt-0.5">
                                {formatCompactNumber(activeSlice.value)}
                            </span>
                            <span
                                className="mt-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold"
                                style={{ backgroundColor: "var(--surface-ink)", color: activeColor, border: "1px solid var(--border)" }}
                            >
                                {activeSlice.share_pct.toFixed(1)}%
                            </span>
                        </>
                    ) : (
                        <>
                            <span className="text-lg font-semibold font-mono tabular-nums text-[var(--text)]">
                                {formatCompactNumber(baselineTotal)}
                            </span>
                            <span className="text-[11px] font-sans text-[var(--text-muted)]">Total</span>
                        </>
                    )}
                </div>
            </div>

            {/* Interactive Legend */}
            <div className="w-full mt-3 space-y-1">
                {slices.map((s, idx) => {
                    const isActive = activeSlice?.idx === idx;
                    const color = activeTokens.categorical[idx % activeTokens.categorical.length];
                    return (
                        <div
                            key={s.name}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            onClick={() => {
                                if (s.isOtherBucket) setExpandOther(true);
                                else onSliceClick?.(s.name);
                            }}
                            className={`flex items-center gap-2 px-2 py-1 rounded-md cursor-pointer transition-colors ${
                                isActive ? "bg-[var(--surface-hover)]" : "hover:bg-[var(--surface-raised)]"
                            }`}
                            title={s.name}
                        >
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                            <span className="flex-1 text-xs font-sans text-[var(--text)] truncate">
                                {formatCategoryLabel(s.name, 22)}
                            </span>
                            <div className="w-12 h-1.5 rounded-full bg-[var(--surface-raised)] overflow-hidden shrink-0">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, s.share_pct)}%`, backgroundColor: color }} />
                            </div>
                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0 min-w-[44px] text-right">
                                {s.share_pct.toFixed(1)}%
                            </span>
                        </div>
                    );
                })}
                {hasOther && (
                    <button
                        type="button"
                        onClick={() => setExpandOther((v) => !v)}
                        className="text-[11px] font-medium text-[var(--accent)] hover:underline px-2 pt-1 cursor-pointer"
                    >
                        {expandOther ? "Collapse Other" : "Expand all slices"}
                    </button>
                )}
            </div>
        </div>
    );
}
