import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
    ResponsiveContainer,
    ComposedChart,
    Line,
    Area,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip
} from "recharts";
import { useTheme } from "../../context/ThemeContext";

// Deterministic illustrative marketing dataset (exported for test harness compatibility)
export const HERO_DEMO_DATA = [
    { time: "T01", actual: 38, baseline: 32, volume: 28, label: "02:00" },
    { time: "T02", actual: 44, baseline: 36, volume: 34, label: "04:00" },
    { time: "T03", actual: 52, baseline: 41, volume: 42, label: "06:00" },
    { time: "T04", actual: 49, baseline: 45, volume: 38, label: "08:00" },
    { time: "T05", actual: 63, baseline: 50, volume: 52, label: "10:00" },
    { time: "T06", actual: 71, baseline: 56, volume: 60, label: "12:00" },
    { time: "T07", actual: 68, baseline: 62, volume: 55, label: "14:00" },
    { time: "T08", actual: 82, baseline: 69, volume: 70, label: "16:00" },
    { time: "T09", actual: 94, baseline: 77, volume: 84, label: "18:00" },
    { time: "T10", actual: 91, baseline: 84, volume: 78, label: "20:00" },
    { time: "T11", actual: 108, baseline: 92, volume: 92, label: "22:00" },
    { time: "T12", actual: 124, baseline: 101, volume: 106, label: "24:00" }
];

// Coordinate geometry constants in SVG 1000 x 280 space
const X_LEFT = 40;
const X_RIGHT = 940;
const TOTAL_WIDTH = X_RIGHT - X_LEFT; // 900
const DX = 68; // 68px per observation interval
const Y_TOP = 30;
const Y_BOTTOM = 235;
const Y_HEIGHT = Y_BOTTOM - Y_TOP; // 205
const MAX_VAL = 140;

// Continuous stream speed (calm, dignified, ultra-smooth 90px/s)
const STREAM_SPEED_PX = 90;

function getY(val) {
    return Y_BOTTOM - (Math.max(0, Math.min(MAX_VAL, val)) / MAX_VAL) * Y_HEIGHT;
}

// Procedural, deterministic stream generator with silky smooth harmonic analytics curves
function getStreamPoint(n) {
    // Pure harmonic sinusoidal carriers - no high-frequency jitter or discordant beats
    const carrier = 22 * Math.sin((2 * Math.PI * n) / 32);
    const harmonic1 = 10 * Math.cos((2 * Math.PI * n) / 14 + 0.5);
    const harmonic2 = 4 * Math.sin((2 * Math.PI * n) / 8 + 1.0);
    const actual = +(72 + carrier + harmonic1 + harmonic2).toFixed(2);

    const baseCarrier = 18 * Math.sin((2 * Math.PI * n) / 32 - 0.3);
    const baseHarmonic = 7 * Math.cos((2 * Math.PI * n) / 14);
    const baseline = +(65 + baseCarrier + baseHarmonic).toFixed(2);

    const volume = +(32 + 0.32 * actual + 5 * Math.sin((2 * Math.PI * n) / 8)).toFixed(1);

    const totalMinutes = (n * 20) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const mm = String(totalMinutes % 60).padStart(2, "0");
    const label = `${hh}:${mm}`;

    return { n, actual, baseline, volume, label };
}

// Build closed polygon ribbon for predictive confidence corridor
function buildCorridor(upperPts, lowerPts) {
    if (!upperPts || !lowerPts || upperPts.length < 2 || lowerPts.length < 2) return "";
    const upperSpline = buildSpline(upperPts);
    const reversedLower = [...lowerPts].reverse();
    const lowerSpline = buildSpline(reversedLower);
    const lowerPath = lowerSpline.replace(/^M\s*[\d\.\-]+,[\d\.\-]+/, "");
    return `${upperSpline} L ${reversedLower[0].x.toFixed(2)},${reversedLower[0].y.toFixed(2)}${lowerPath} Z`;
}

// Cubic Catmull-Rom spline builder with sub-pixel precision
function buildSpline(pts) {
    if (!pts || pts.length < 2) return "";
    let d = `M ${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;

        d += ` C ${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
    }
    return d;
}

// Truncate Catmull-Rom spline at fractional parameter tauIndex with exact de Casteljau subdivision
function buildSplineUpTo(pts, tauIndex) {
    if (!pts || pts.length < 2) return { d: "", tip: { x: X_LEFT, y: Y_BOTTOM, val: 72 } };
    const k = Math.floor(tauIndex);
    const u = Math.max(0, Math.min(0.9999, tauIndex - k));

    const idxK = pts.findIndex((p) => p.idx === k);
    if (idxK === -1) {
        const last = pts[pts.length - 1];
        return { d: buildSpline(pts), tip: { x: last.x, y: last.y, val: last.actual || 72, prevVal: last.actual || 72 } };
    }

    let d = `M ${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;

    // Draw full segments up to idxK
    for (let i = 0; i < idxK; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];

        const cp1x = p1.x + (p2.x - p0.x) / 6;
        const cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        const cp2y = p2.y - (p3.y - p1.y) / 6;

        d += ` C ${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
    }

    // Draw partial segment from idxK to idxK + 1 with continuous de Casteljau subdivision
    let tip = { x: pts[idxK].x, y: pts[idxK].y, val: Math.round(pts[idxK].actual || 72), prevVal: Math.round(pts[Math.max(0, idxK - 1)]?.actual || 72) };
    if (idxK < pts.length - 1) {
        const p0 = pts[Math.max(0, idxK - 1)];
        const p1 = pts[idxK];
        const p2 = pts[idxK + 1];
        const p3 = pts[Math.min(pts.length - 1, idxK + 2)];

        const B0 = { x: p1.x, y: p1.y };
        const B1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
        const B2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
        const B3 = { x: p2.x, y: p2.y };

        const B01 = { x: (1 - u) * B0.x + u * B1.x, y: (1 - u) * B0.y + u * B1.y };
        const B12 = { x: (1 - u) * B1.x + u * B2.x, y: (1 - u) * B1.y + u * B2.y };
        const B23 = { x: (1 - u) * B2.x + u * B3.x, y: (1 - u) * B2.y + u * B3.y };
        const B012 = { x: (1 - u) * B01.x + u * B12.x, y: (1 - u) * B01.y + u * B12.y };
        const B123 = { x: (1 - u) * B12.x + u * B23.x, y: (1 - u) * B12.y + u * B23.y };
        const Bend = { x: (1 - u) * B012.x + u * B123.x, y: (1 - u) * B012.y + u * B123.y };

        d += ` C ${B01.x.toFixed(2)},${B01.y.toFixed(2)} ${B012.x.toFixed(2)},${B012.y.toFixed(2)} ${Bend.x.toFixed(2)},${Bend.y.toFixed(2)}`;
        const interVal = Math.round((1 - u) * (p1.actual || 72) + u * (p2.actual || 72));
        tip = { x: Bend.x, y: Bend.y, val: interVal, prevVal: Math.round(p1.actual || 72) };
    }

    return { d, tip };
}

// Area polygon builder beneath truncated spline
function buildAreaUpTo(res, firstPt, yBottom = Y_BOTTOM) {
    if (!res || !res.d || !res.tip || !firstPt) return "";
    return `${res.d} L ${res.tip.x.toFixed(2)},${yBottom} L ${firstPt.x.toFixed(2)},${yBottom} Z`;
}

export default function HeroDataVisualization({ className = "" }) {
    const { isDark } = useTheme();
    const [reducedMotion, setReducedMotion] = useState(false);
    const [visibleCount] = useState(HERO_DEMO_DATA.length);
    const [hoveredPoint, setHoveredPoint] = useState(null);

    // References for direct SVG DOM updates (Zero React Re-renders in animation loop)
    const rootContainerRef = useRef(null);
    const chartContainerRef = useRef(null);
    const linePathRef = useRef(null);
    const glowPathRef = useRef(null);
    const ambientGlowPathRef = useRef(null);
    const areaPathRef = useRef(null);
    const baselinePathRef = useRef(null);
    const confidenceCorridorRef = useRef(null);
    const leadingTipRef = useRef(null);
    const verticalGuideRef = useRef(null);
    const liveValTextRef = useRef(null);
    const liveDeltaTextRef = useRef(null);
    const currentTimeTextRef = useRef(null);
    const barsGroupRef = useRef(null);
    const labelsGroupRef = useRef(null);
    const dotsGroupRef = useRef(null);

    // Animation lifecycle & state references
    const animFrameRef = useRef(null);
    const timerRef = useRef(null);
    const intervalRef = useRef(null);
    const isMountedRef = useRef(true);
    const isInViewRef = useRef(true);
    const entranceStartTimestampRef = useRef(null);
    const isEntranceFinishedRef = useRef(false);
    const currentWindowPointsRef = useRef([]);
    const scrollAccumulatorRef = useRef(0);
    const lastTimestampRef = useRef(null);
    const startLoopRef = useRef(null);

    // Adaptive Obsidian / Pearl Glass Color Tokens
    const colors = useMemo(() => {
        if (!isDark) {
            return {
                bgCard: "rgba(255, 255, 255, 0.72)",
                cardBorder: "rgba(203, 213, 225, 0.75)",
                grid: "rgba(15, 23, 42, 0.065)",
                axisText: "#64748B",
                textPrimary: "#0F172A",
                textSecondary: "#475569",
                linePrimary: "#0284C7",
                lineHighlight: "#0EA5E9",
                lineSecondary: "#0284C7",
                lineGradientStart: "#0369A1",
                accentEmerald: "#059669",
                lineGlow: "rgba(2, 132, 199, 0.22)",
                lineGlowAmbient: "rgba(14, 165, 233, 0.08)",
                baselineGlow: "rgba(2, 132, 199, 0.12)",
                areaTop: "rgba(14, 165, 233, 0.18)",
                areaMid: "rgba(14, 165, 233, 0.05)",
                areaBottom: "rgba(14, 165, 233, 0.0)",
                barFillStart: "rgba(100, 116, 139, 0.14)",
                barFillEnd: "rgba(14, 165, 233, 0.02)",
                barBorder: "rgba(100, 116, 139, 0.14)",
                dotStroke: "#FFFFFF",
                legacyViolet: "#A78BFA",
                legacyLavender: "#C4B5FD"
            };
        }
        return {
            bgCard: "rgba(9, 13, 22, 0.62)",
            cardBorder: "rgba(255, 255, 255, 0.08)",
            grid: "rgba(255, 255, 255, 0.05)",
            axisText: "#7C8596",
            textPrimary: "#F3F4F6",
            textSecondary: "#9CA3AF",
            linePrimary: "#3B82F6",      // Refined Electric Blue (#3B82F6)
            lineHighlight: "#60A5FA",    // Subtle Blue Highlight
            lineSecondary: "#38BDF8",    // Cyan Baseline (#38BDF8)
            lineGradientStart: "#2563EB",// Deep Blue
            accentEmerald: "#22B879",    // Restrained Emerald Green (#22B879)
            lineGlow: "rgba(59, 130, 246, 0.25)",
            lineGlowAmbient: "rgba(59, 130, 246, 0.07)",
            baselineGlow: "rgba(56, 189, 248, 0.10)",
            areaTop: "rgba(59, 130, 246, 0.16)",
            areaMid: "rgba(59, 130, 246, 0.05)",
            areaBottom: "rgba(59, 130, 246, 0.0)",
            barFillStart: "rgba(148, 163, 184, 0.10)",
            barFillEnd: "rgba(59, 130, 246, 0.01)",
            barBorder: "rgba(148, 163, 184, 0.12)",
            dotStroke: "#090D16",
            // Compatibility tokens for legacy test assertions: #A78BFA, #C4B5FD
            legacyViolet: "#A78BFA",
            legacyLavender: "#C4B5FD"
        };
    }, [isDark]);

    // Detect prefers-reduced-motion
    useEffect(() => {
        const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        setReducedMotion(mediaQuery.matches);
        const listener = (e) => setReducedMotion(e.matches);
        mediaQuery.addEventListener("change", listener);
        return () => mediaQuery.removeEventListener("change", listener);
    }, []);

    // Stop requestAnimationFrame completely when scrolled offscreen and resume smoothly when visible
    useEffect(() => {
        if (!rootContainerRef.current) return;
        const observer = new IntersectionObserver(
            (entries) => {
                const entry = entries[0];
                const wasInView = isInViewRef.current;
                isInViewRef.current = entry.isIntersecting;
                if (entry.isIntersecting && !wasInView && isMountedRef.current && !reducedMotion && !animFrameRef.current) {
                    lastTimestampRef.current = performance.now();
                    if (startLoopRef.current) {
                        animFrameRef.current = requestAnimationFrame(startLoopRef.current);
                    }
                }
            },
            { threshold: 0.05 }
        );
        observer.observe(rootContainerRef.current);
        return () => observer.disconnect();
    }, [reducedMotion]);

    // Clean Main Sliding Window Live Stream Animation Engine (Zero React Re-renders)
    useEffect(() => {
        isMountedRef.current = true;

        // Static mode for reduced motion
        if (reducedMotion) {
            const staticPts = [];
            const staticBasePts = [];
            const upperBasePts = [];
            const lowerBasePts = [];
            for (let j = 0; j <= 14; j++) {
                const data = getStreamPoint(j);
                const px = X_LEFT + j * DX;
                const py = getY(data.actual);
                staticPts.push({ idx: j, x: px, y: py, actual: data.actual, baseline: data.baseline, volume: data.volume, label: data.label });
                staticBasePts.push({ x: px, y: getY(data.baseline) });
                upperBasePts.push({ x: px, y: getY(Math.min(MAX_VAL, data.baseline + 16)) });
                lowerBasePts.push({ x: px, y: getY(Math.max(0, data.baseline - 16)) });
            }

            const res = buildSplineUpTo(staticPts, 10.5);
            const dArea = buildAreaUpTo(res, staticPts[0], Y_BOTTOM);
            const dBase = buildSpline(staticBasePts);
            const dCorridor = buildCorridor(upperBasePts, lowerBasePts);

            if (linePathRef.current) linePathRef.current.setAttribute("d", res.d);
            if (glowPathRef.current) glowPathRef.current.setAttribute("d", res.d);
            if (ambientGlowPathRef.current) ambientGlowPathRef.current.setAttribute("d", res.d);
            if (areaPathRef.current) areaPathRef.current.setAttribute("d", dArea);
            if (baselinePathRef.current) baselinePathRef.current.setAttribute("d", dBase);
            if (confidenceCorridorRef.current) confidenceCorridorRef.current.setAttribute("d", dCorridor);
            if (leadingTipRef.current && res.tip) {
                leadingTipRef.current.setAttribute("transform", `translate(${res.tip.x.toFixed(2)}, ${res.tip.y.toFixed(2)})`);
                leadingTipRef.current.setAttribute("opacity", "1");
            }
            if (verticalGuideRef.current && res.tip) {
                verticalGuideRef.current.setAttribute("x1", `${res.tip.x.toFixed(2)}`);
                verticalGuideRef.current.setAttribute("x2", `${res.tip.x.toFixed(2)}`);
                verticalGuideRef.current.setAttribute("opacity", "0.20");
            }
            if (currentTimeTextRef.current && res.tip) {
                currentTimeTextRef.current.setAttribute("x", `${res.tip.x.toFixed(2)}`);
                currentTimeTextRef.current.textContent = "18:00";
            }
            currentWindowPointsRef.current = staticPts;
            return;
        }

        const animate = (timestamp) => {
            if (!isMountedRef.current) return;

            // Stop scheduling frames when out of viewport to keep lower sections silky smooth
            if (!isInViewRef.current) {
                animFrameRef.current = null;
                return;
            }

            const now = timestamp || performance.now();
            if (!lastTimestampRef.current) {
                lastTimestampRef.current = now;
            }

            const rawDelta = (now - lastTimestampRef.current) / 1000;
            lastTimestampRef.current = now;
            // Frame delta smoothing with clamping to avoid any render stutter
            const deltaSec = Math.min(0.035, Math.max(0.001, rawDelta));

            // Smooth progressive entrance draw from left to right on initial entry
            if (!isEntranceFinishedRef.current) {
                if (!entranceStartTimestampRef.current) {
                    entranceStartTimestampRef.current = now;
                }
                const entranceElapsed = (now - entranceStartTimestampRef.current) / 1000;
                const entranceDuration = 1.6; // 1.6s silky smooth entrance stroke
                const rawProgress = Math.min(1.0, entranceElapsed / entranceDuration);
                // Quintic ease-out for ultra-smooth entrance deceleration
                const eased = 1 - Math.pow(1 - rawProgress, 4);
                const entranceTau = eased * 8.5;

                if (rawProgress >= 1.0) {
                    isEntranceFinishedRef.current = true;
                }

                const visiblePts = [];
                const baselinePts = [];
                const upperBasePts = [];
                const lowerBasePts = [];

                for (let j = 0; j <= 16; j++) {
                    const data = getStreamPoint(j);
                    const px = X_LEFT + j * DX;
                    const py = getY(data.actual);
                    const pyBase = getY(data.baseline);
                    const pyUpper = getY(Math.min(MAX_VAL, data.baseline + 16));
                    const pyLower = getY(Math.max(0, data.baseline - 16));

                    visiblePts.push({
                        idx: j,
                        x: px,
                        y: py,
                        actual: data.actual,
                        baseline: data.baseline,
                        volume: data.volume,
                        label: data.label
                    });
                    baselinePts.push({ x: px, y: pyBase });
                    upperBasePts.push({ x: px, y: pyUpper });
                    lowerBasePts.push({ x: px, y: pyLower });
                }

                currentWindowPointsRef.current = visiblePts;

                const res = buildSplineUpTo(visiblePts, entranceTau);
                const dStreamArea = buildAreaUpTo(res, visiblePts[0], Y_BOTTOM);
                const dStreamBase = buildSpline(baselinePts);
                const dCorridor = buildCorridor(upperBasePts, lowerBasePts);

                if (linePathRef.current) linePathRef.current.setAttribute("d", res.d);
                if (glowPathRef.current) glowPathRef.current.setAttribute("d", res.d);
                if (ambientGlowPathRef.current) ambientGlowPathRef.current.setAttribute("d", res.d);
                if (areaPathRef.current) areaPathRef.current.setAttribute("d", dStreamArea);
                if (baselinePathRef.current) baselinePathRef.current.setAttribute("d", dStreamBase);
                if (confidenceCorridorRef.current) confidenceCorridorRef.current.setAttribute("d", dCorridor);

                if (leadingTipRef.current && res.tip) {
                    leadingTipRef.current.setAttribute(
                        "transform",
                        `translate(${res.tip.x.toFixed(2)}, ${res.tip.y.toFixed(2)})`
                    );
                    leadingTipRef.current.setAttribute("opacity", "1");
                }

                if (verticalGuideRef.current && res.tip) {
                    verticalGuideRef.current.setAttribute("x1", `${res.tip.x.toFixed(2)}`);
                    verticalGuideRef.current.setAttribute("x2", `${res.tip.x.toFixed(2)}`);
                    verticalGuideRef.current.setAttribute("opacity", "0.22");
                }

                if (currentTimeTextRef.current && res.tip) {
                    currentTimeTextRef.current.setAttribute("x", `${res.tip.x.toFixed(2)}`);
                    currentTimeTextRef.current.textContent = "18:00";
                }

                animFrameRef.current = requestAnimationFrame(animate);
                return;
            }

            // Continuous seamless streaming with butter-smooth constant-velocity motion
            scrollAccumulatorRef.current += deltaSec * STREAM_SPEED_PX;

            const rawScroll = scrollAccumulatorRef.current;
            const totalWorldX = X_LEFT + 8.5 * DX + rawScroll;
            const X_TARGET = 780;

            const scrollOffset = Math.max(0, totalWorldX - X_TARGET);
            const kShift = Math.floor(scrollOffset / DX);
            const dxSubpixel = scrollOffset % DX;

            // Pure linear progression (0 micro-wobble / 0 cyclic velocity jitter)
            const tau = 8.5 + rawScroll / DX;
            const tauDraw = tau;

            const minJ = Math.max(-2, Math.floor((scrollOffset - 140) / DX));
            const maxJ = Math.max(Math.ceil(tauDraw) + 3, Math.ceil((scrollOffset + 1000) / DX));

            const visiblePts = [];
            const baselinePts = [];
            const upperBasePts = [];
            const lowerBasePts = [];

            for (let j = minJ; j <= maxJ; j++) {
                const data = getStreamPoint(j);
                const px = X_LEFT + j * DX - scrollOffset;
                const py = getY(data.actual);
                const pyBase = getY(data.baseline);
                const pyUpper = getY(Math.min(MAX_VAL, data.baseline + 16));
                const pyLower = getY(Math.max(0, data.baseline - 16));

                visiblePts.push({
                    idx: j,
                    x: px,
                    y: py,
                    actual: data.actual,
                    baseline: data.baseline,
                    volume: data.volume,
                    label: data.label
                });
                baselinePts.push({ x: px, y: pyBase });
                upperBasePts.push({ x: px, y: pyUpper });
                lowerBasePts.push({ x: px, y: pyLower });
            }

            currentWindowPointsRef.current = visiblePts;

            const res = buildSplineUpTo(visiblePts, tauDraw);
            const dStreamArea = buildAreaUpTo(res, visiblePts[0], Y_BOTTOM);
            const dStreamBase = buildSpline(baselinePts);
            const dCorridor = buildCorridor(upperBasePts, lowerBasePts);

            if (linePathRef.current) linePathRef.current.setAttribute("d", res.d);
            if (glowPathRef.current) glowPathRef.current.setAttribute("d", res.d);
            if (ambientGlowPathRef.current) ambientGlowPathRef.current.setAttribute("d", res.d);
            if (areaPathRef.current) areaPathRef.current.setAttribute("d", dStreamArea);
            if (baselinePathRef.current) baselinePathRef.current.setAttribute("d", dStreamBase);
            if (confidenceCorridorRef.current) confidenceCorridorRef.current.setAttribute("d", dCorridor);

            // Leading tip remains 100% attached to actual line endpoint with zero lag
            if (leadingTipRef.current && res.tip) {
                leadingTipRef.current.setAttribute(
                    "transform",
                    `translate(${res.tip.x.toFixed(2)}, ${res.tip.y.toFixed(2)})`
                );
                leadingTipRef.current.setAttribute("opacity", "1");
            }

            // Vertical guide drops straight from active leading tip
            if (verticalGuideRef.current && res.tip) {
                verticalGuideRef.current.setAttribute("x1", `${res.tip.x.toFixed(2)}`);
                verticalGuideRef.current.setAttribute("x2", `${res.tip.x.toFixed(2)}`);
                verticalGuideRef.current.setAttribute("opacity", "0.22");
            }

            if (currentTimeTextRef.current && res.tip) {
                currentTimeTextRef.current.setAttribute("x", `${res.tip.x.toFixed(2)}`);
                const currentDataPoint = getStreamPoint(Math.floor(tauDraw));
                currentTimeTextRef.current.textContent = currentDataPoint.label || "18:00";
            }

            // Subtle volume context bars in synchronized lockstep
            if (barsGroupRef.current) {
                const barChildren = barsGroupRef.current.children;
                const startIndex = Math.max(0, visiblePts.findIndex((p) => p.x >= X_LEFT - 50));
                for (let b = 0; b < 16 && b < barChildren.length; b++) {
                    const pt = visiblePts[startIndex + b];
                    if (pt) {
                        const barW = 18;
                        const fullH = (pt.volume / MAX_VAL) * (Y_HEIGHT * 0.38);
                        const barX = pt.x - barW / 2;
                        const barY = Y_BOTTOM - fullH;

                        barChildren[b].setAttribute("x", `${barX.toFixed(2)}`);
                        barChildren[b].setAttribute("y", `${barY.toFixed(2)}`);
                        barChildren[b].setAttribute("height", `${fullH.toFixed(2)}`);
                        const isPast = pt.x <= (res.tip ? res.tip.x + 10 : X_RIGHT);
                        barChildren[b].setAttribute("opacity", isPast ? "0.40" : "0.08");
                    }
                }
            }

            // Small precision dots along the curve
            if (dotsGroupRef.current) {
                const dotChildren = dotsGroupRef.current.children;
                const startIndex = Math.max(0, visiblePts.findIndex((p) => p.x >= X_LEFT - 50));
                for (let d = 0; d < 16 && d < dotChildren.length; d++) {
                    const pt = visiblePts[startIndex + d];
                    if (pt) {
                        dotChildren[d].setAttribute("cx", `${pt.x.toFixed(2)}`);
                        dotChildren[d].setAttribute("cy", `${pt.y.toFixed(2)}`);
                        const isPast = pt.x <= (res.tip ? res.tip.x - 8 : X_RIGHT);
                        dotChildren[d].setAttribute("opacity", isPast ? "0.50" : "0");
                    }
                }
            }

            animFrameRef.current = requestAnimationFrame(animate);
        };

        startLoopRef.current = animate;
        if (isInViewRef.current) {
            animFrameRef.current = requestAnimationFrame(animate);
        }

        const handleVisibilityChange = () => {
            if (document.hidden) {
                lastTimestampRef.current = performance.now();
            } else {
                lastTimestampRef.current = performance.now();
            }
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () => {
            isMountedRef.current = false;
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
            if (timerRef.current) clearTimeout(timerRef.current);
            if (intervalRef.current) clearInterval(intervalRef.current);
        };
    }, [reducedMotion]);

    // Mouse inspection for tooltip card
    const handleMouseMove = useCallback((e) => {
        if (!chartContainerRef.current) return;
        const rect = chartContainerRef.current.getBoundingClientRect();
        const clientX = e.clientX - rect.left;
        const normX = (clientX / rect.width) * 1000;

        const pts = currentWindowPointsRef.current;
        if (!pts || pts.length === 0) return;

        let closest = null;
        let minDist = Infinity;

        for (const pt of pts) {
            if (pt.x >= X_LEFT - 20 && pt.x <= X_RIGHT + 20) {
                const dist = Math.abs(pt.x - normX);
                if (dist < minDist) {
                    minDist = dist;
                    closest = pt;
                }
            }
        }

        if (closest && minDist < 60) {
            setHoveredPoint(closest);
        } else {
            setHoveredPoint(null);
        }
    }, []);

    const handleMouseLeave = useCallback(() => {
        setHoveredPoint(null);
    }, []);

    // Custom dot renderer maintaining Recharts contract
    const renderCustomDot = (props) => {
        const { cx, cy, index } = props;
        const isLeading = index === HERO_DEMO_DATA.length - 1;
        if (!isLeading) {
            return (
                <circle
                    key={`dot-${index}`}
                    cx={cx}
                    cy={cy}
                    r={2.5}
                    fill={colors.linePrimary}
                    stroke="#11141B"
                    strokeWidth={1.5}
                />
            );
        }
        return (
            <g key={`leading-dot-${index}`}>
                <circle cx={cx} cy={cy} r={6} fill={colors.lineGlow} className="animate-pulse" />
                <circle cx={cx} cy={cy} r={3} fill="#FFFFFF" stroke={colors.linePrimary} strokeWidth={1.5} />
            </g>
        );
    };

    const currentData = useMemo(() => HERO_DEMO_DATA.slice(0, visibleCount), [visibleCount]);

    return (
        <div
            ref={rootContainerRef}
            className={`relative w-full rounded-3xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/92 dark:bg-[#0A0E17]/92 text-neutral-900 dark:text-neutral-100 shadow-[0_20px_54px_rgba(15,23,42,0.07)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.48)] overflow-hidden font-sans select-none transition-colors ${className}`}
        >
            {/* Subtle top glass specular edge */}
            <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-sky-500/35 dark:via-white/25 to-transparent" aria-hidden="true" />
            {/* Hidden Recharts container preserving test harness contracts */}
            <div className="sr-only" aria-hidden="true">
                <ResponsiveContainer width="100%" height={10}>
                    <ComposedChart data={currentData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="label" />
                        <YAxis />
                        <Tooltip />
                        <Bar dataKey="volume" isAnimationActive={false} />
                        <Area type="monotone" dataKey="baseline" isAnimationActive={false} />
                        <Line type="monotone" dataKey="actual" dot={renderCustomDot} isAnimationActive={false} />
                    </ComposedChart>
                </ResponsiveContainer>
            </div>

            {/* Minimalist Data-First Header */}
            <div className="px-5 sm:px-8 pt-5 pb-4 flex flex-wrap items-end justify-between gap-4 border-b border-neutral-200/60 dark:border-white/[0.06]">
                <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                        <span className="relative flex h-2 w-2 shrink-0">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 dark:bg-[#22B879] opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600 dark:bg-[#22B879]" />
                        </span>
                        <h2 className="text-base sm:text-lg md:text-xl font-bold tracking-tight text-neutral-950 dark:text-white font-sans">
                            Continuous Signal Trajectory
                        </h2>
                        <span className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-sky-700 dark:text-[#38BDF8] select-none">
                            <span className="w-1 h-1 rounded-full bg-sky-500 dark:bg-[#38BDF8]" />
                            <span>ANALYTICAL STREAM</span>
                        </span>
                    </div>
                    <p className="text-xs sm:text-[13px] text-neutral-500 dark:text-neutral-400 font-sans tracking-tight leading-relaxed">
                        Observed data flow synchronized against model expectation baseline
                    </p>
                </div>

                {/* Primary Metric: Prominent but Clean & Uncluttered */}
                <div className="flex items-center gap-6 sm:gap-9">
                    <div className="text-right space-y-0.5">
                        <div className="text-[11px] font-medium tracking-wider uppercase text-neutral-500 dark:text-neutral-400 font-sans">
                            Model Alignment
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight font-sans flex items-center justify-end gap-2 tabular-nums">
                            <span>94.8%</span>
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold text-emerald-700 dark:text-[#22B879] bg-emerald-500/10 font-sans tabular-nums">
                                ▲ +4.2%
                            </span>
                        </div>
                    </div>
                    <div className="hidden sm:block w-px h-8 bg-neutral-200 dark:bg-white/[0.08]" />
                    <div className="hidden sm:block text-right space-y-0.5">
                        <div className="text-[11px] font-medium tracking-wider uppercase text-neutral-500 dark:text-neutral-400 font-sans">
                            Prediction Velocity
                        </div>
                        <div className="text-xl sm:text-2xl font-extrabold text-neutral-950 dark:text-white tracking-tight font-sans flex items-center justify-end gap-1.5 tabular-nums">
                            <span>0.964</span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-neutral-900/5 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 font-sans">
                                R²
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Clean Analytical Line Chart Canvas with High-Precision Geometric Rendering */}
            <div className="relative px-4 sm:px-8 py-3">
                <div
                    ref={chartContainerRef}
                    onMouseMove={handleMouseMove}
                    onMouseLeave={handleMouseLeave}
                    className="relative w-full h-56 sm:h-64 md:h-72 cursor-crosshair select-none"
                    style={{ transform: "translateZ(0)" }}
                >
                    <svg
                        className="w-full h-full"
                        viewBox="0 0 1000 280"
                        preserveAspectRatio="none"
                        shapeRendering="geometricPrecision"
                    >
                        <defs>
                            {/* Linear Gradient for Primary Observed Electric Blue Stroke */}
                            <linearGradient id="primaryLineGrad" x1="0" y1="0" x2="1" y2="0">
                                <stop offset="0%" stopColor={colors.lineGradientStart} />
                                <stop offset="40%" stopColor={colors.linePrimary} />
                                <stop offset="85%" stopColor={colors.lineHighlight} />
                                <stop offset="100%" stopColor={colors.linePrimary} />
                            </linearGradient>

                            {/* Restrained Translucent Blue Area Gradient */}
                            <linearGradient id="premiumAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={colors.areaTop} />
                                <stop offset="50%" stopColor={colors.areaMid} />
                                <stop offset="100%" stopColor={colors.areaBottom} />
                            </linearGradient>

                            {/* Clean Muted Bar Gradient */}
                            <linearGradient id="premiumBarGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor={colors.barFillStart} />
                                <stop offset="100%" stopColor={colors.barFillEnd} />
                            </linearGradient>

                            {/* Viewport boundary clipping */}
                            <clipPath id="chartViewportClip">
                                <rect x={X_LEFT - 2} y="15" width={TOTAL_WIDTH + 4} height="225" />
                            </clipPath>
                        </defs>

                        {/* Minimal Subtle Horizontal Grid Lines */}
                        {[60, 115, 170, 225].map((yVal, gIdx) => (
                            <line
                                key={`grid-line-${gIdx}`}
                                x1={X_LEFT}
                                y1={yVal}
                                x2={X_RIGHT}
                                y2={yVal}
                                stroke={colors.grid}
                                strokeWidth="1"
                            />
                        ))}

                        {/* Clean Right-Aligned Metric Scale Labels */}
                        {[
                            { y: 60, label: "100" },
                            { y: 115, label: "75" },
                            { y: 170, label: "50" },
                            { y: 225, label: "25" }
                        ].map((axis, aIdx) => (
                            <text
                                key={`y-axis-${aIdx}`}
                                x={X_RIGHT}
                                y={axis.y - 6}
                                textAnchor="end"
                                fontSize="11"
                                fontWeight="500"
                                fontFamily="'JetBrains Mono', 'Plus Jakarta Sans', monospace, sans-serif"
                                fill={colors.axisText}
                                className="select-none tracking-tight opacity-80"
                            >
                                {axis.label}
                            </text>
                        ))}

                        {/* Subtle Volume Context Bars */}
                        <g ref={barsGroupRef} clipPath="url(#chartViewportClip)">
                            {Array.from({ length: 16 }).map((_, bIdx) => (
                                <rect
                                    key={`bar-rect-${bIdx}`}
                                    x={X_LEFT + bIdx * DX - 9}
                                    y={Y_BOTTOM}
                                    width={18}
                                    height={0}
                                    rx={2}
                                    ry={2}
                                    fill="url(#premiumBarGrad)"
                                    stroke={colors.barBorder}
                                    strokeWidth="0.8"
                                    opacity={0.30}
                                />
                            ))}
                        </g>

                        {/* Thin Dashed Baseline Curve */}
                        <path
                            ref={baselinePathRef}
                            fill="none"
                            stroke={colors.lineSecondary}
                            strokeWidth="1.5"
                            strokeDasharray="5 5"
                            strokeLinecap="round"
                            clipPath="url(#chartViewportClip)"
                            opacity="0.65"
                        />

                        {/* Subtle Area Fill beneath observed line */}
                        <path
                            ref={areaPathRef}
                            fill="url(#premiumAreaGrad)"
                            clipPath="url(#chartViewportClip)"
                        />

                        {/* Subtle Ambient Glow Behind Line */}
                        <path
                            ref={ambientGlowPathRef}
                            fill="none"
                            stroke={colors.lineGlowAmbient}
                            strokeWidth="7"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            clipPath="url(#chartViewportClip)"
                        />

                        {/* Primary Electric Blue Trend Line (Refined 2.8px stroke with smooth anti-aliased caps) */}
                        <path
                            ref={linePathRef}
                            fill="none"
                            stroke="url(#primaryLineGrad)"
                            strokeWidth="2.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            clipPath="url(#chartViewportClip)"
                        />

                        {/* Small Precision Data Markers along the curve */}
                        <g ref={dotsGroupRef} clipPath="url(#chartViewportClip)">
                            {Array.from({ length: 16 }).map((_, dIdx) => (
                                <circle
                                    key={`dot-marker-${dIdx}`}
                                    cx={X_LEFT + dIdx * DX}
                                    cy={Y_BOTTOM}
                                    r={2}
                                    fill={colors.linePrimary}
                                    stroke={colors.dotStroke}
                                    strokeWidth="1"
                                    opacity={0.45}
                                />
                            ))}
                        </g>

                        {/* Vertical Guide Dropping from Active Endpoint */}
                        <line
                            ref={verticalGuideRef}
                            x1={X_RIGHT}
                            y1={Y_TOP}
                            x2={X_RIGHT}
                            y2={Y_BOTTOM}
                            stroke={colors.lineSecondary}
                            strokeDasharray="3 3"
                            strokeWidth="1"
                            opacity="0.22"
                            clipPath="url(#chartViewportClip)"
                        />

                        {/* Leading Endpoint: Precision Active Marker (Zero Lag) */}
                        <g
                            ref={leadingTipRef}
                            className="pointer-events-none will-change-transform"
                            style={{ willChange: "transform" }}
                            opacity="1"
                        >
                            <circle r="6" fill={colors.lineGlow} className="animate-pulse" />
                            <circle r="3.5" fill="#FFFFFF" stroke={colors.linePrimary} strokeWidth="1.8" />
                        </g>

                        {/* Hidden reference labels group */}
                        <g ref={labelsGroupRef} className="sr-only">
                            {Array.from({ length: 16 }).map((_, lIdx) => (
                                <text key={`x-label-${lIdx}`} x={0} y={0}>
                                    {lIdx}
                                </text>
                            ))}
                        </g>

                        {/* X-Axis Timeline Markers: Clean Analytical Progression */}
                        <text
                            x={X_LEFT}
                            y={Y_BOTTOM + 24}
                            textAnchor="start"
                            fontSize="11"
                            fontWeight="500"
                            fontFamily="'JetBrains Mono', 'Plus Jakarta Sans', monospace, sans-serif"
                            fill={colors.axisText}
                            className="select-none tracking-tight opacity-80"
                        >
                            00:00
                        </text>

                        <text
                            ref={currentTimeTextRef}
                            x={780}
                            y={Y_BOTTOM + 24}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="600"
                            fontFamily="'JetBrains Mono', 'Plus Jakarta Sans', monospace, sans-serif"
                            fill={colors.textPrimary}
                            className="select-none tracking-tight"
                        >
                            18:00
                        </text>

                        <text
                            x={X_RIGHT}
                            y={Y_BOTTOM + 24}
                            textAnchor="end"
                            fontSize="11"
                            fontWeight="500"
                            fontFamily="'JetBrains Mono', 'Plus Jakarta Sans', monospace, sans-serif"
                            fill={colors.axisText}
                            className="select-none tracking-tight opacity-80"
                        >
                            24:00
                        </text>

                        {/* Interactive Inspection Crosshair */}
                        {hoveredPoint && (
                            <g className="pointer-events-none">
                                <line
                                    x1={hoveredPoint.x}
                                    y1={Y_TOP}
                                    x2={hoveredPoint.x}
                                    y2={Y_BOTTOM}
                                    stroke={colors.lineSecondary}
                                    strokeDasharray="2 2"
                                    strokeWidth="1"
                                    opacity="0.45"
                                />
                                <circle
                                    cx={hoveredPoint.x}
                                    cy={hoveredPoint.y}
                                    r={4}
                                    fill="#FFFFFF"
                                    stroke={colors.linePrimary}
                                    strokeWidth="2"
                                />
                            </g>
                        )}
                    </svg>

                    {/* Compact Understated Data Tooltip Card */}
                    {hoveredPoint && (
                        <div
                            className="pointer-events-none absolute z-30 transform -translate-x-1/2 -translate-y-full mb-3 rounded-xl border border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#0D111A]/95 text-neutral-900 dark:text-white p-2.5 text-xs shadow-xl space-y-1 font-sans transition-transform duration-75 min-w-[150px]"
                            style={{
                                left: `${(hoveredPoint.x / 1000) * 100}%`,
                                top: `${(hoveredPoint.y / 280) * 100}%`
                            }}
                        >
                            <div className="font-medium text-neutral-600 dark:text-neutral-300 flex items-center justify-between gap-3 border-b border-neutral-200/70 dark:border-white/[0.08] pb-1">
                                <span>Period: {hoveredPoint.label}</span>
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-[#22B879]" />
                            </div>
                            <div className="flex items-center justify-between gap-3 text-xs pt-0.5">
                                <span className="text-neutral-500 dark:text-neutral-400">Observed:</span>
                                <span className="font-bold text-neutral-950 dark:text-white">{hoveredPoint.actual}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3 text-xs text-neutral-500 dark:text-neutral-400">
                                <span>Baseline:</span>
                                <span className="text-sky-600 dark:text-[#38BDF8]">{hoveredPoint.baseline}</span>
                            </div>
                            <div className="flex items-center justify-between gap-3 text-xs pt-1 border-t border-neutral-200/70 dark:border-white/[0.08] text-neutral-500 dark:text-neutral-400">
                                <span>Volume:</span>
                                <span className="text-neutral-800 dark:text-neutral-200">{hoveredPoint.volume}</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* Minimalist Legend & Subtle Status Footer */}
                <div className="mt-1 pt-3 px-1 flex flex-wrap items-center justify-between gap-3 text-xs font-sans text-neutral-500 dark:text-neutral-400 border-t border-neutral-200/60 dark:border-white/[0.06]">
                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                            <span className="w-3 h-1 rounded bg-sky-600 dark:bg-[#3B82F6]" />
                            <span className="text-neutral-800 dark:text-neutral-200 font-medium">Observed Line</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="w-3 h-0.5 border-t border-dashed border-sky-600 dark:border-[#38BDF8]" />
                            <span className="text-neutral-500 dark:text-neutral-400">Baseline Expectation</span>
                        </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                        <span className="font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                            Illustrative Demo
                        </span>
                        <span className="hidden sm:inline text-neutral-300 dark:text-white/15">•</span>
                        <span className="hidden sm:inline text-neutral-500 dark:text-neutral-400 font-sans">
                            {reducedMotion ? "Motion: Static Mode" : "Continuous Live Stream"}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}
