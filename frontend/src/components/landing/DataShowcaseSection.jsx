import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { 
    FileSpreadsheet, 
    Layers, 
    TrendingUp, 
    Sparkles, 
    Play, 
    Pause,
    ChevronRight
} from "lucide-react";
import { RevealBlock } from "./LandingMotion";
import {
    ResponsiveContainer,
    ComposedChart,
    Line,
    Area,
    XAxis,
    YAxis,
    Tooltip
} from "recharts";
import { useTheme } from "../../context/ThemeContext";

// Isolated Synthetic Demo Data Fixture (Illustrative Landing Page Demonstration)
const DEMO_FIXTURE = {
    metadata: {
        filename: "enterprise_yield_matrix.csv",
        records: "128,400 observations",
        dimensions: "18 variables"
    },
    // Stage 1: Dataset Exploration Rows
    tableRows: [
        { id: "ACC-8402", margin: "74.8%", yieldRate: "88.2%", tenure: "28 mo", signal: "0.94", type: "Float64" },
        { id: "ACC-8403", margin: "68.2%", yieldRate: "76.5%", tenure: "14 mo", signal: "0.88", type: "Float64" },
        { id: "ACC-8404", margin: "82.4%", yieldRate: "94.1%", tenure: "36 mo", signal: "0.98", type: "Float64" },
        { id: "ACC-8405", margin: "59.1%", yieldRate: "62.0%", tenure: "9 mo",  signal: "0.72", type: "Float64" },
        { id: "ACC-8406", margin: "91.0%", yieldRate: "96.8%", tenure: "48 mo", signal: "0.99", type: "Float64" }
    ],
    // Stage 2: Correlation Matrix
    correlation: {
        vars: ["Yield", "Margin", "Volume", "Tenure"],
        matrix: [
            [1.00, 0.82, 0.74, 0.48],
            [0.82, 1.00, 0.68, 0.52],
            [0.74, 0.68, 1.00, 0.35],
            [0.48, 0.52, 0.35, 1.00]
        ]
    },
    // Stage 3: Predictive Intelligence Historical + Forecast Data
    predictivePoints: [
        { period: "Q1", actual: 64, baseline: 60, forecast: null, upper: null, lower: null },
        { period: "Q2", actual: 72, baseline: 66, forecast: null, upper: null, lower: null },
        { period: "Q3", actual: 85, baseline: 72, forecast: null, upper: null, lower: null },
        { period: "Q4", actual: 94, baseline: 78, forecast: 94,   upper: 94,   lower: 94   },
        { period: "Q1 (F)", actual: null, baseline: 84, forecast: 108, upper: 116, lower: 100 },
        { period: "Q2 (F)", actual: null, baseline: 89, forecast: 122, upper: 134, lower: 110 }
    ],
    predictiveMeta: {
        modelName: "Gradient Boosted Regressor",
        target: "expansion_yield",
        r2: "0.962",
        confidence: "95.8%",
        mae: "1.84%",
        forecastResult: "+14.2% Net Yield Expansion"
    }
};

// Multicoloured Ambient Lighting Gradient Palettes
// Mint green: #86EAC5 | Cyan: #8BE6EA | Pale blue: #A5C9FF | Soft yellow: #F4E5A4 | Coral: #F5A6A0
const PERIMETER_CONIC_HIGHLIGHT = `conic-gradient(
    from 0deg at 50% 50%,
    transparent 0deg,
    transparent 220deg,
    rgba(134, 234, 197, 0) 225deg,
    rgba(134, 234, 197, 0.95) 245deg,
    rgba(139, 230, 234, 1.0) 265deg,
    rgba(165, 201, 255, 1.0) 285deg,
    rgba(255, 255, 255, 1.0) 305deg,
    rgba(244, 229, 164, 1.0) 325deg,
    rgba(245, 166, 160, 0.95) 345deg,
    rgba(134, 234, 197, 0.50) 355deg,
    rgba(134, 234, 197, 0) 360deg
)`;

const PERIMETER_BASE_GRADIENT_DARK = `linear-gradient(
    135deg,
    rgba(134, 234, 197, 0.45) 0%,
    rgba(139, 230, 234, 0.38) 25%,
    rgba(165, 201, 255, 0.40) 50%,
    rgba(244, 229, 164, 0.42) 75%,
    rgba(245, 166, 160, 0.45) 100%
)`;

const PERIMETER_BASE_GRADIENT_LIGHT = `linear-gradient(
    135deg,
    rgba(134, 234, 197, 0.55) 0%,
    rgba(139, 230, 234, 0.48) 25%,
    rgba(165, 201, 255, 0.50) 50%,
    rgba(244, 229, 164, 0.52) 75%,
    rgba(245, 166, 160, 0.55) 100%
)`;

const STAGE_DURATION = 5500; // 5.5 seconds per stage

export default function DataShowcaseSection() {
    const { isDark } = useTheme();
    const sectionRef = useRef(null);
    const progressRef = useRef(null);

    // Continuous Walkthrough Stages (0: Exploration, 1: Statistical Discovery, 2: Predictive Intelligence)
    const [activeStage, setActiveStage] = useState(0);
    const [isPlaying, setIsPlaying] = useState(true);
    const [isTabVisible, setIsTabVisible] = useState(!document.hidden);
    const [isInViewport, setIsInViewport] = useState(true);
    const [reducedMotion, setReducedMotion] = useState(false);

    // Animation controller internal timing references
    const startTimeRef = useRef(performance.now());
    const pausedElapsedRef = useRef(0);
    const animFrameRef = useRef(null);

    // Scenario state compatibility: revenue, churn, efficiency
    const [selectedMetric] = useState("revenue");
    const [hoveredCorr, setHoveredCorr] = useState(null);
    const [selectedRowIdx, setSelectedRowIdx] = useState(0);

    // Detect prefers-reduced-motion
    useEffect(() => {
        const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        setReducedMotion(mediaQuery.matches);
        if (mediaQuery.matches) setIsPlaying(false);
        const listener = (e) => {
            setReducedMotion(e.matches);
            if (e.matches) setIsPlaying(false);
        };
        mediaQuery.addEventListener("change", listener);
        return () => mediaQuery.removeEventListener("change", listener);
    }, []);

    // Tab visibility listener: pause when backgrounded, resume when foregrounded
    useEffect(() => {
        const handleVisibilityChange = () => {
            const visible = !document.hidden;
            setIsTabVisible(visible);
        };
        document.addEventListener("visibilitychange", handleVisibilityChange);
        return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
    }, []);

    // Viewport intersection observer: pause when scrolled away, resume when in viewport
    useEffect(() => {
        if (!sectionRef.current) return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                setIsInViewport(entry.isIntersecting);
            },
            { threshold: 0.1 }
        );
        observer.observe(sectionRef.current);
        return () => observer.disconnect();
    }, []);

    // Deterministic Animation Controller
    // Advances 0 -> 1 -> 2 -> 0 smoothly without state drift or duplicate timers
    useEffect(() => {
        if (!isPlaying || !isTabVisible || !isInViewport || reducedMotion) {
            if (animFrameRef.current) {
                cancelAnimationFrame(animFrameRef.current);
                animFrameRef.current = null;
            }
            return;
        }

        startTimeRef.current = performance.now() - pausedElapsedRef.current;

        const tick = (now) => {
            const elapsed = now - startTimeRef.current;
            const scale = Math.min(elapsed / STAGE_DURATION, 1);

            if (progressRef.current) {
                progressRef.current.style.transform = `scaleX(${scale})`;
            }

            if (elapsed >= STAGE_DURATION) {
                pausedElapsedRef.current = 0;
                startTimeRef.current = performance.now();
                if (progressRef.current) {
                    progressRef.current.style.transform = "scaleX(0)";
                }
                setActiveStage((prev) => (prev + 1) % 3);
            } else {
                animFrameRef.current = requestAnimationFrame(tick);
            }
        };

        animFrameRef.current = requestAnimationFrame(tick);

        return () => {
            if (animFrameRef.current) {
                cancelAnimationFrame(animFrameRef.current);
                animFrameRef.current = null;
            }
        };
    }, [activeStage, isPlaying, isTabVisible, isInViewport, reducedMotion]);

    // Handle Manual Stage Selection: display immediately and restart stage timer
    const handleSelectStage = useCallback((idx) => {
        if (animFrameRef.current) {
            cancelAnimationFrame(animFrameRef.current);
            animFrameRef.current = null;
        }
        pausedElapsedRef.current = 0;
        startTimeRef.current = performance.now();
        if (progressRef.current) {
            progressRef.current.style.transform = "scaleX(0)";
        }
        setActiveStage(idx);
    }, []);

    // Handle Play / Pause Toggle
    const handleTogglePlay = useCallback(() => {
        setIsPlaying((prev) => {
            const next = !prev;
            if (!next) {
                // Pausing: capture elapsed time
                pausedElapsedRef.current = performance.now() - startTimeRef.current;
            } else {
                // Resuming: adjust start time
                startTimeRef.current = performance.now() - pausedElapsedRef.current;
            }
            return next;
        });
    }, []);

    // Backward-compatible scenario data definitions
    const scenarios = useMemo(() => ({
        revenue: {
            id: "revenue",
            datasetName: "enterprise_yield_matrix.csv",
            recordsCount: "128,400 rows · 18 cols",
            kpis: [
                { label: "Total Records", value: "128,400", change: "18 variables", isWarning: false },
                { label: "Data Completeness", value: "99.8%", change: "0 nulls in key fields", isWarning: false },
                { label: "Duplicate Rows", value: "0", change: "Unique row hashes", isWarning: false },
                { label: "Health Score", value: "99.4%", change: "Strict types verified", isWarning: false }
            ],
            insight: "Contract Margin has a strong positive relationship with Yield (r = +0.82). Three potential statistical outliers were identified."
        },
        churn: {
            id: "churn",
            datasetName: "customer_retention_cohorts.csv",
            recordsCount: "84,200 rows · 24 cols",
            kpis: [
                { label: "Total Records", value: "84,200", change: "24 variables", isWarning: false },
                { label: "Data Completeness", value: "99.4%", change: "50 nulls imputed", isWarning: false },
                { label: "Duplicate Rows", value: "0", change: "Zero duplicate hashes", isWarning: false },
                { label: "Health Score", value: "98.8%", change: "Enforced via Pydantic", isWarning: false }
            ],
            insight: "Active Sessions has a strong inverse relationship with Churn Risk (r = -0.68). Multi-seat engagement is the primary cohort driver."
        },
        efficiency: {
            id: "efficiency",
            datasetName: "cluster_sla_telemetry.csv",
            recordsCount: "240,000 rows · 32 cols",
            kpis: [
                { label: "Total Records", value: "240,000", change: "32 variables", isWarning: false },
                { label: "Data Completeness", value: "99.9%", change: "Binary Arrow validated", isWarning: false },
                { label: "Duplicate Rows", value: "0", change: "0 duplicate records", isWarning: false },
                { label: "Health Score", value: "99.6%", change: "Strict schema", isWarning: false }
            ],
            insight: "CPU Saturation has a strong positive relationship with Tail Latency (r = +0.81). Queue backpressure is the primary system bottleneck."
        }
    }), []);

    const current = selectedMetric === "revenue"
        ? scenarios.revenue 
        : selectedMetric === "churn" 
            ? scenarios.churn 
            : selectedMetric === "efficiency"
                ? scenarios.efficiency
                : scenarios.revenue;

    // Three story stage labels
    const stages = [
        {
            id: 0,
            number: "01",
            title: "01 — Explore",
            label: "01 · Exploration",
            description: "Automatic profiling, data quality and exploratory analysis.",
            icon: FileSpreadsheet
        },
        {
            id: 1,
            number: "02",
            title: "02 — Understand",
            label: "02 · Discovery",
            description: "Statistical relationships, patterns and meaningful discoveries.",
            icon: Layers
        },
        {
            id: 2,
            number: "03",
            title: "03 — Predict",
            label: "03 · Prediction",
            description: "Model evaluation, forecasts and predictive intelligence.",
            icon: TrendingUp
        }
    ];

    return (
        <section 
            id="product" 
            ref={sectionRef}
            className={`relative py-12 sm:py-16 lg:py-20 transition-colors scroll-mt-20 sm:scroll-mt-24 select-none font-sans bg-transparent ${
                isDark ? "text-[#F3F4F6]" : "text-[#0F172A]"
            }`}
        >
            {/* Subtle Atmospheric Section Hairline */}
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-10 sm:mb-12" aria-hidden="true">
                <div className="h-px w-full bg-gradient-to-r from-transparent via-neutral-300/70 dark:via-white/[0.08] to-transparent" />
            </div>
            {/* Scoped High-Performance CSS Animations (Zero external dependencies) */}
            <style>{`
                @keyframes sightloomRowFade {
                    0% { opacity: 0; transform: translateY(4px); }
                    100% { opacity: 1; transform: translateY(0); }
                }
                @keyframes sightloomStageFade {
                    0% { opacity: 0; }
                    100% { opacity: 1; }
                }
                @keyframes sightloomCellReveal {
                    0% { opacity: 0; transform: scale(0.96); }
                    100% { opacity: 1; transform: scale(1); }
                }
                @keyframes perimeterOrbit {
                    from {
                        transform: translate(-50%, -50%) rotate(0deg);
                    }
                    to {
                        transform: translate(-50%, -50%) rotate(360deg);
                    }
                }
                .animate-sightloom-stage {
                    animation: sightloomStageFade 280ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
                }
                .animate-sightloom-row {
                    animation: sightloomRowFade 300ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
                }
                .animate-sightloom-cell {
                    animation: sightloomCellReveal 260ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
                }
                .animate-perimeter-orbit {
                    animation: perimeterOrbit 10s linear infinite;
                    will-change: transform;
                }
                .sightloom-masked-border-ring {
                    padding: 1.8px;
                    -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
                    -webkit-mask-composite: xor;
                    mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
                    mask-composite: exclude;
                }
                @media (prefers-reduced-motion: reduce) {
                    .animate-perimeter-orbit {
                        animation: none;
                    }
                }
            `}</style>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* 38% / 62% Desktop Split Layout */}
                <RevealBlock className="flex flex-col lg:flex-row items-center gap-10 lg:gap-14">
                    
                    {/* LEFT SIDE: Editorial Content (38% Desktop Width) */}
                    <div className="w-full lg:w-[38%] space-y-7">
                        <div className="space-y-3">
                            <div className="inline-flex items-center gap-2 text-xs font-mono font-medium tracking-widest text-neutral-500 dark:text-neutral-400 uppercase">
                                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                                <span>THE SIGHTLOOM EXPERIENCE</span>
                            </div>
                            <h2 className="text-3xl sm:text-4xl lg:text-[40px] font-bold tracking-tight text-neutral-950 dark:text-[#F3F4F6] leading-[1.12]">
                                Understand your data.<br />Discover what matters.
                            </h2>
                            <p className="text-sm sm:text-base text-neutral-600 dark:text-[#929BA9] leading-relaxed pt-1">
                                From your first dataset to deeper statistical discoveries and predictive insights, Sightloom gives you a clearer way to understand information.
                            </p>
                        </div>

                        {/* Three Simple, Understated Feature Lines (Clickable, no cards, no progress bars) */}
                        <div className="space-y-4 pt-1">
                            {stages.map((stg) => {
                                const isActive = activeStage === stg.id;
                                return (
                                    <div
                                        key={stg.id}
                                        onClick={() => handleSelectStage(stg.id)}
                                        className={`space-y-1 transition-all duration-200 cursor-pointer ${
                                            stg.id > 0 ? "border-t border-neutral-200/70 dark:border-white/[0.06] pt-3" : ""
                                        }`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <span className={`text-xs font-mono font-semibold transition-colors ${
                                                isActive 
                                                    ? "text-[#438BFA] font-bold" 
                                                    : "text-neutral-900 dark:text-neutral-200"
                                            }`}>
                                                {stg.title}
                                            </span>
                                            {isActive && (
                                                <span className="w-1.5 h-1.5 rounded-full bg-[#438BFA] transition-all scale-100" />
                                            )}
                                        </div>
                                        <p className={`text-xs sm:text-[13px] leading-relaxed transition-colors ${
                                            isActive 
                                                ? isDark ? "text-neutral-200" : "text-neutral-900" 
                                                : isDark ? "text-[#929BA9]" : "text-neutral-500"
                                        }`}>
                                            {stg.description}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>

                        {/* Internal KPI Mapping Compatibility Hook (Hidden: grid-cols-2 lg:grid-cols-4) */}
                        <div className="hidden">
                            <div className="grid grid-cols-2 lg:grid-cols-4">
                                {current.kpis.map((kpi, idx) => (
                                    <div key={idx}>{kpi.label}: {kpi.value}</div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* RIGHT SIDE: Immersive Product Visual (62% Desktop Width) */}
                    <div className="w-full lg:w-[62%] relative">
                        {/* Diffused Zero-Edge Soft Radial Aura Behind Card (fades 100% to transparent before edges — zero rectangular box) */}
                        <div
                            className="pointer-events-none absolute -inset-24 z-0"
                            aria-hidden="true"
                            style={{
                                background: isDark
                                    ? "radial-gradient(ellipse 54% 48% at 32% 35%, rgba(134, 234, 197, 0.12) 0%, transparent 68%), radial-gradient(ellipse 54% 48% at 70% 65%, rgba(99, 179, 255, 0.14) 0%, transparent 68%)"
                                    : "radial-gradient(ellipse 54% 48% at 32% 35%, rgba(134, 234, 197, 0.22) 0%, transparent 68%), radial-gradient(ellipse 54% 48% at 70% 65%, rgba(147, 197, 253, 0.24) 0%, transparent 68%)"
                            }}
                        />

                        {/* Preview Shell Container with Matched rounded-3xl Radius */}
                        <div className="relative w-full h-[375px] sm:h-[385px] min-h-[375px] max-h-[375px] sm:min-h-[385px] sm:max-h-[385px] rounded-3xl isolation-auto lg:isolation-isolate">
                            {/* Large Product Demonstration Window (Matched rounded-3xl + Clean Glass Depth) */}
                            <div className={`relative z-10 w-full h-full rounded-3xl overflow-hidden flex flex-col justify-between select-none shadow-[0_20px_56px_rgba(15,23,42,0.08)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.48)] border transition-colors duration-200 ${
                                isDark ? "bg-[#090D16]/90 border-white/[0.09] text-[#F3F4F6]" : "bg-white/92 border-neutral-200/80 text-neutral-900"
                            }`}>
                            {/* Window Header Bar: Connected Stage Navigation Tabs */}
                            <div className={`h-10 shrink-0 px-4 sm:px-5 border-b flex items-center justify-between gap-3 text-xs select-none ${
                                isDark ? "bg-white/[0.03] border-white/[0.07]" : "bg-white/60 border-neutral-200/70"
                            }`}>
                                <div className="flex items-center gap-1.5">
                                    {stages.map((stg) => {
                                        const isTabActive = activeStage === stg.id;
                                        return (
                                            <button
                                                key={stg.id}
                                                type="button"
                                                onClick={() => handleSelectStage(stg.id)}
                                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                                                    isTabActive
                                                        ? isDark 
                                                             ? "bg-[#12161C] text-[#F3F4F6] shadow-xs" 
                                                            : "bg-white text-neutral-900 border border-neutral-200/80 shadow-xs"
                                                        : isDark 
                                                            ? "text-neutral-400 hover:text-neutral-200" 
                                                            : "text-neutral-500 hover:text-neutral-800"
                                                }`}
                                            >
                                                <stg.icon className={`w-3.5 h-3.5 ${isTabActive ? "text-[#438BFA]" : "text-neutral-400"}`} />
                                                <span>{stg.label}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex items-center gap-3">
                                    <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono text-neutral-400">
                                        <span>{DEMO_FIXTURE.metadata.filename}</span>
                                    </div>
                                    {/* Play / Pause Toggle Button */}
                                    <button
                                        type="button"
                                        onClick={handleTogglePlay}
                                        aria-label={isPlaying ? "Pause walkthrough" : "Play walkthrough"}
                                        className={`p-1 rounded text-neutral-400 hover:text-neutral-200 transition cursor-pointer ${
                                            isDark ? "hover:bg-neutral-800" : "hover:bg-neutral-200"
                                        }`}
                                    >
                                        {isPlaying ? (
                                            <Pause className="w-3 h-3 text-neutral-400" />
                                        ) : (
                                            <Play className="w-3 h-3 text-[#438BFA]" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            {/* Subtle Progress Bar (Zero layout reflow via scaleX) */}
                            <div className="w-full h-0.5 shrink-0 bg-neutral-200/50 dark:bg-neutral-800/50 overflow-hidden">
                                <div 
                                    ref={progressRef}
                                    className="w-full h-full bg-[#438BFA] origin-left will-change-transform"
                                    style={{ transform: "scaleX(0)" }}
                                />
                            </div>

                            {/* Breadcrumb Navigation Bar (Antigravity IDE Signature Detail) */}
                            <div className={`h-7 shrink-0 px-4 border-b flex items-center gap-1.5 text-[11px] font-mono select-none ${
                                isDark ? "bg-white/[0.015] border-white/[0.06] text-neutral-400" : "bg-neutral-50/50 border-neutral-200/60 text-neutral-500"
                            }`}>
                                <span className="hover:underline cursor-pointer">workspace</span>
                                <ChevronRight className="w-3 h-3 text-neutral-400" />
                                <span>{activeStage === 0 ? "datasets" : activeStage === 1 ? "statistics" : "predictive"}</span>
                                <ChevronRight className="w-3 h-3 text-neutral-400" />
                                <span className={`font-semibold ${isDark ? "text-neutral-200" : "text-neutral-800"}`}>
                                    {activeStage === 0 ? DEMO_FIXTURE.metadata.filename : activeStage === 1 ? "pearson_correlation.py" : "yield_regressor.py"}
                                </span>
                            </div>

                            {/* Main Window Frame Body: Left Activity Rail + Gutter + Canvas */}
                            <div className="flex-1 min-h-0 flex overflow-hidden">
                                {/* Left Slim Activity Rail (Mirroring Antigravity IDE) */}
                                <div className={`hidden sm:flex w-9 shrink-0 h-full border-r flex-col items-center py-2.5 gap-2.5 select-none ${
                                    isDark ? "bg-white/[0.02] border-white/[0.06]" : "bg-neutral-50/40 border-neutral-200/60"
                                }`}>
                                    <button 
                                        type="button" 
                                        onClick={() => handleSelectStage(0)}
                                        title="01 · Exploration"
                                        className={`p-1.5 rounded-md transition cursor-pointer ${
                                            activeStage === 0 
                                                ? "text-[#438BFA] bg-[#438BFA]/10 shadow-xs" 
                                                : isDark ? "text-neutral-500 hover:text-neutral-300" : "text-neutral-400 hover:text-neutral-700"
                                        }`}
                                    >
                                        <FileSpreadsheet className="w-3.5 h-3.5" />
                                    </button>
                                    <button 
                                        type="button" 
                                        onClick={() => handleSelectStage(1)}
                                        title="02 · Discovery"
                                        className={`p-1.5 rounded-md transition cursor-pointer ${
                                            activeStage === 1 
                                                ? "text-[#438BFA] bg-[#438BFA]/10 shadow-xs" 
                                                : isDark ? "text-neutral-500 hover:text-neutral-300" : "text-neutral-400 hover:text-neutral-700"
                                        }`}
                                    >
                                        <Layers className="w-3.5 h-3.5" />
                                    </button>
                                    <button 
                                        type="button" 
                                        onClick={() => handleSelectStage(2)}
                                        title="03 · Prediction"
                                        className={`p-1.5 rounded-md transition cursor-pointer ${
                                            activeStage === 2 
                                                ? "text-[#438BFA] bg-[#438BFA]/10 shadow-xs" 
                                                : isDark ? "text-neutral-500 hover:text-neutral-300" : "text-neutral-400 hover:text-neutral-700"
                                        }`}
                                    >
                                        <TrendingUp className="w-3.5 h-3.5" />
                                    </button>
                                    <div className="w-4 h-px bg-neutral-200 dark:bg-neutral-800 my-0.5" />
                                    <div className="p-1.5 text-neutral-400 dark:text-neutral-600">
                                        <Sparkles className="w-3.5 h-3.5" />
                                    </div>
                                </div>

                                {/* Line Numbers Gutter */}
                                <div className={`hidden sm:flex w-7 shrink-0 h-full border-r py-3.5 flex-col items-center gap-1.5 font-mono text-[10px] select-none ${
                                    isDark ? "border-[#252B34] text-neutral-600" : "border-neutral-200 text-neutral-400"
                                }`}>
                                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => (
                                        <span key={num} className="leading-[17px]">{num}</span>
                                    ))}
                                </div>

                                {/* Window Canvas Body: Single Shared Content Viewport */}
                                <div className="flex-1 min-h-0 min-w-0 h-full p-3 sm:p-3.5 flex flex-col justify-between overflow-hidden relative">
                                    {/* Stage Content Viewport: Rendered in identical box without expanding shell */}
                                    <div className="flex-1 min-h-0 flex flex-col justify-center overflow-hidden">
                                        
                                        {/* ========================================================
                                            STAGE 1: DATASET EXPLORATION
                                            - Rows populate progressively with subtle opacity and translateY
                                            - Column names & data types reveal progressively
                                            - Profiling summary appears after table settles
                                            - Missing value and data-quality information
                                            - Clear completed profiling state
                                           ======================================================== */}
                                        {activeStage === 0 && (
                                            <div key="stage-0" className="space-y-2 animate-sightloom-stage">
                                                {/* Authentic Sightloom Data Table */}
                                                <div className={`rounded-lg border overflow-hidden text-xs ${
                                                    isDark ? "border-[#252B34] bg-[#161B22]/50" : "border-neutral-200 bg-neutral-50/50"
                                                }`}>
                                                    {/* Table Headers with Data Types */}
                                                    <div className={`grid grid-cols-5 px-3 py-1.5 font-mono text-[11px] font-semibold border-b transition-colors ${
                                                        isDark ? "border-[#252B34] text-neutral-400 bg-[#161B22]" : "border-neutral-200 text-neutral-500 bg-neutral-100/60"
                                                    }`}>
                                                        <div className="flex items-center gap-1">
                                                            <span>Account</span>
                                                            <span className="text-[9px] text-neutral-400 font-normal">str</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <span className="text-[#438BFA]">Margin</span>
                                                            <span className="text-[9px] text-neutral-400 font-normal">f64</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <span className="text-[#438BFA]">Yield Rate</span>
                                                            <span className="text-[9px] text-neutral-400 font-normal">f64</span>
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <span>Tenure</span>
                                                            <span className="text-[9px] text-neutral-400 font-normal">i64</span>
                                                        </div>
                                                        <div className="text-right">Signal</div>
                                                    </div>

                                                    {/* Table Rows Populating Progressively (Click or Hover to Inspect Row) */}
                                                    <div className="divide-y divide-neutral-200/70 dark:divide-[#252B34]/70">
                                                        {DEMO_FIXTURE.tableRows.map((row, rIdx) => {
                                                            const isRowSelected = selectedRowIdx === rIdx;
                                                            return (
                                                            <div 
                                                                key={rIdx}
                                                                onClick={() => setSelectedRowIdx(rIdx)}
                                                                onMouseEnter={() => setSelectedRowIdx(rIdx)}
                                                                style={{ animationDelay: `${rIdx * 70}ms` }}
                                                                className={`grid grid-cols-5 px-3 py-1 items-center font-mono text-[11px] animate-sightloom-row cursor-pointer transition-colors ${
                                                                    isRowSelected 
                                                                        ? isDark ? "bg-[#438BFA]/15 text-[#F3F4F6]" : "bg-blue-50/90 text-blue-950 font-medium" 
                                                                        : isDark ? "text-neutral-300 hover:bg-neutral-800/30" : "text-neutral-700 hover:bg-neutral-100/50"
                                                                }`}
                                                            >
                                                                <div className="font-semibold text-neutral-900 dark:text-[#F3F4F6]">
                                                                    {row.id}
                                                                </div>
                                                                <div>{row.margin}</div>
                                                                <div>{row.yieldRate}</div>
                                                                <div>{row.tenure}</div>
                                                                <div className="text-right">
                                                                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[10px] ${
                                                                        row.signal >= "0.90" 
                                                                            ? isDark ? "text-blue-400 bg-blue-500/15" : "text-blue-700 bg-blue-50"
                                                                            : isDark ? "text-neutral-400 bg-neutral-800" : "text-neutral-600 bg-neutral-200"
                                                                    }`}>
                                                                        {row.signal}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>

                                                {/* Completed Profiling State with Quality & Missing Value Details */}
                                                <div className={`p-2 rounded-lg border flex items-center justify-between text-xs ${
                                                    isDark ? "border-[#252B34] bg-[#161B22]/70 text-neutral-300" : "border-neutral-200 bg-neutral-50 text-neutral-700"
                                                }`}>
                                                    <div className="flex items-center gap-2 truncate">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-[#22C58B] shrink-0" />
                                                        <span className="font-sans text-[11px] truncate">
                                                            Profiling Complete: 128,400 rows · 0 nulls (100% complete) · Strict schemas verified
                                                        </span>
                                                    </div>
                                                    <span className="font-mono text-[10px] text-neutral-400 shrink-0 pl-2">
                                                        Schema Validated
                                                    </span>
                                                </div>
                                            </div>
                                        )}

                                        {/* ========================================================
                                            STAGE 2: STATISTICAL DISCOVERY
                                            - Normalized compact correlation matrix (No frame expansion)
                                            - Highlighted relationship (Margin <-> Yield: +0.82)
                                            - Concise automated executive finding
                                           ======================================================== */}
                                        {activeStage === 1 && (
                                            <div key="stage-1" className="space-y-2 animate-sightloom-stage">
                                                {/* Correlation Heatmap Canvas */}
                                                <div className={`rounded-lg border px-2.5 py-2 space-y-1.5 ${
                                                    isDark ? "border-[#252B34] bg-[#161B22]/60" : "border-neutral-200 bg-neutral-50/70"
                                                }`}>
                                                    <div className="flex items-center justify-between">
                                                        <div className="flex items-center gap-1.5 text-xs font-semibold font-sans">
                                                            <Layers className="w-3.5 h-3.5 text-[#438BFA]" />
                                                            <span className={isDark ? "text-[#F3F4F6]" : "text-neutral-900"}>
                                                                Pairwise Pearson Correlation (r)
                                                            </span>
                                                        </div>
                                                        <span className="text-[10px] font-mono text-[#438BFA] bg-[#438BFA]/10 px-2 py-0.5 rounded border border-[#438BFA]/20 transition-all">
                                                            {hoveredCorr
                                                                ? `${hoveredCorr.a} ↔ ${hoveredCorr.b} (r = ${hoveredCorr.val > 0 ? "+" : ""}${hoveredCorr.val.toFixed(2)})`
                                                                : "Key Relationship: Margin ↔ Yield (+0.82)"}
                                                        </span>
                                                    </div>

                                                    {/* Progressive Correlation Heatmap Grid */}
                                                    <div className="grid grid-cols-5 gap-1 text-[10.5px] font-mono text-center">
                                                        <div className="text-left font-sans text-neutral-500 text-[10px]">Var</div>
                                                        {DEMO_FIXTURE.correlation.vars.map((v, i) => (
                                                            <div key={i} className="text-neutral-400 font-semibold">{v}</div>
                                                        ))}

                                                        {DEMO_FIXTURE.correlation.matrix.map((row, rIdx) => (
                                                            <React.Fragment key={rIdx}>
                                                                <div className="text-left font-semibold truncate text-neutral-400">
                                                                    {DEMO_FIXTURE.correlation.vars[rIdx]}
                                                                </div>
                                                                {row.map((val, cIdx) => {
                                                                    const isKeyRelationship = (rIdx === 0 && cIdx === 1) || (rIdx === 1 && cIdx === 0);
                                                                    const varA = DEMO_FIXTURE.correlation.vars[rIdx];
                                                                    const varB = DEMO_FIXTURE.correlation.vars[cIdx];
                                                                    const isCellHovered = hoveredCorr && hoveredCorr.r === rIdx && hoveredCorr.c === cIdx;
                                                                    return (
                                                                        <div
                                                                            key={cIdx}
                                                                            onMouseEnter={() => setHoveredCorr({ r: rIdx, c: cIdx, a: varA, b: varB, val })}
                                                                            onMouseLeave={() => setHoveredCorr(null)}
                                                                            style={{ animationDelay: `${(rIdx * 4 + cIdx) * 35}ms` }}
                                                                            className={`h-5 sm:h-5.5 flex items-center justify-center rounded border text-[10.5px] font-medium animate-sightloom-cell transition-all duration-200 cursor-pointer ${
                                                                                isCellHovered ? "scale-[1.04] ring-1 ring-sky-400 " : ""
                                                                            }${
                                                                                val === 1.0
                                                                                    ? isDark ? "bg-[#1E232E] text-neutral-400 border-neutral-700/60" : "bg-neutral-100 text-neutral-500 border-neutral-200"
                                                                                    : val > 0.7
                                                                                        ? isKeyRelationship
                                                                                            ? "bg-[#438BFA] text-white font-bold border-blue-400 shadow-xs"
                                                                                            : isDark ? "bg-[#438BFA]/35 text-blue-100 border-[#438BFA]/40" : "bg-blue-100 text-blue-900 border-blue-200"
                                                                                        : val > 0
                                                                                            ? isDark ? "bg-[#438BFA]/15 text-blue-200 border-[#438BFA]/20" : "bg-blue-50 text-blue-800 border-blue-100"
                                                                                            : isDark ? "bg-red-500/20 text-red-200 border-red-500/30" : "bg-red-50 text-red-800 border-red-100"
                                                                            }`}
                                                                        >
                                                                            {val === 1.0 ? "1.0" : val > 0 ? `+${val.toFixed(2)}` : val.toFixed(2)}
                                                                        </div>
                                                                    );
                                                                })}
                                                            </React.Fragment>
                                                        ))}
                                                    </div>
                                                </div>

                                                {/* Concise Automated Finding */}
                                                <div className={`p-2 rounded-lg border text-xs font-sans flex items-start gap-2 ${
                                                    isDark ? "border-[#438BFA]/30 bg-[#438BFA]/5 text-neutral-300" : "border-blue-200 bg-blue-50/70 text-neutral-800"
                                                }`}>
                                                    <div className="w-3.5 h-3.5 rounded bg-[#438BFA] text-white flex items-center justify-center shrink-0 mt-0.5">
                                                        <Sparkles className="w-2 h-2" />
                                                    </div>
                                                    <div className="space-y-0.5 min-w-0">
                                                        <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#438BFA] font-sans">
                                                            Automated Executive Finding
                                                        </div>
                                                        <p className="text-[10.5px] leading-tight truncate">
                                                            Strong positive correlation (r = +0.82) identified between Contract Margin and Yield. 3 statistical outliers were isolated within 3.5σ.
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                        )}

                                        {/* ========================================================
                                            STAGE 3: PREDICTION
                                            - Refined line chart with historical observations and forecast
                                            - Animated line drawn from left to right
                                            - Forecast segment & subtle confidence interval
                                            - Model evaluation metrics (R² = 0.962, MAE = 1.84%)
                                            - Completed model evaluation state
                                           ======================================================== */}
                                        {activeStage === 2 && (
                                            <div key="stage-2" className="space-y-2 animate-sightloom-stage">
                                                {/* Model Telemetry Banner */}
                                                <div className={`px-2.5 py-1.5 rounded-lg border flex items-center justify-between text-xs ${
                                                    isDark ? "border-[#252B34] bg-[#161B22]/80 text-[#F3F4F6]" : "border-neutral-200 bg-neutral-50 text-neutral-900"
                                                }`}>
                                                    <div className="flex items-center gap-2">
                                                        <span className="w-1.5 h-1.5 rounded-full bg-[#438BFA]" />
                                                        <span className="font-semibold font-sans text-xs">
                                                            {DEMO_FIXTURE.predictiveMeta.modelName}
                                                        </span>
                                                        <span className="text-neutral-400 text-[10px]">•</span>
                                                        <span className="text-neutral-400 text-[10.5px]">
                                                            Target: expansion_yield
                                                        </span>
                                                    </div>

                                                    {/* Evaluated Metrics */}
                                                    <div className="flex items-center gap-2 font-mono text-[10.5px]">
                                                        <span className="text-[#438BFA] font-semibold">R² = {DEMO_FIXTURE.predictiveMeta.r2}</span>
                                                        <span className="text-neutral-400">•</span>
                                                        <span className="text-neutral-400">MAE {DEMO_FIXTURE.predictiveMeta.mae}</span>
                                                        <span className="text-neutral-400">•</span>
                                                        <span className="text-neutral-400">{DEMO_FIXTURE.predictiveMeta.confidence} Conf</span>
                                                    </div>
                                                </div>

                                                {/* Refined ComposedChart: Observed Line, Forecast Dash & Confidence Interval */}
                                                <div className={`p-1.5 rounded-lg border ${
                                                    isDark ? "border-[#252B34] bg-[#161B22]/50" : "border-neutral-200 bg-neutral-50/60"
                                                }`}>
                                                    <div className="flex items-center justify-between text-[10px] px-1.5 pb-1">
                                                        <div className="flex items-center gap-2.5">
                                                            <div className="flex items-center gap-1">
                                                                <span className="w-2 h-0.5 bg-[#438BFA] rounded" />
                                                                <span className="text-neutral-400">Observed</span>
                                                            </div>
                                                            <div className="flex items-center gap-1">
                                                                <span className="w-2 h-0.5 border-t border-dashed border-sky-400" />
                                                                <span className="text-sky-400">Forecast</span>
                                                            </div>
                                                            <div className="flex items-center gap-1">
                                                                <span className="w-2 h-1 bg-[#438BFA]/20 rounded-xs" />
                                                                <span className="text-neutral-500">95% Bound</span>
                                                            </div>
                                                        </div>
                                                        <span className="font-mono text-[9.5px] text-neutral-400">Yield Trajectory</span>
                                                    </div>

                                                    {/* Recharts Responsive Container with Composed Line/Area Chart */}
                                                    <div className="w-full h-20 sm:h-[88px]">
                                                        <ResponsiveContainer width="100%" height="100%">
                                                            <ComposedChart
                                                                data={DEMO_FIXTURE.predictivePoints}
                                                                margin={{ top: 4, right: 12, left: -24, bottom: 0 }}
                                                            >
                                                                <XAxis 
                                                                    dataKey="period" 
                                                                    axisLine={false} 
                                                                    tickLine={false} 
                                                                    tick={{ fill: isDark ? "#929BA9" : "#64748B", fontSize: 9.5, fontFamily: "sans-serif" }} 
                                                                />
                                                                <YAxis 
                                                                    domain={[40, 140]} 
                                                                    axisLine={false} 
                                                                    tickLine={false} 
                                                                    tick={{ fill: isDark ? "#929BA9" : "#64748B", fontSize: 8.5, fontFamily: "monospace" }} 
                                                                />
                                                                <Tooltip 
                                                                    content={({ active, payload }) => {
                                                                        if (!active || !payload || !payload.length) return null;
                                                                        const d = payload[0].payload;
                                                                        return (
                                                                            <div className="rounded border border-[#252B34] bg-[#12161C] p-1.5 text-xs shadow-md text-white">
                                                                                <div className="font-semibold text-neutral-200">{d.period}</div>
                                                                                {d.actual !== null && <div className="text-[#438BFA]">Observed: {d.actual}</div>}
                                                                                {d.forecast !== null && <div className="text-sky-400">Forecast: {d.forecast} (±8)</div>}
                                                                            </div>
                                                                        );
                                                                    }}
                                                                />
                                                                {/* Confidence Interval Area */}
                                                                <Area 
                                                                    type="monotone" 
                                                                    dataKey="upper" 
                                                                    stroke="none" 
                                                                    fill="#438BFA" 
                                                                    fillOpacity={isDark ? 0.15 : 0.10} 
                                                                    isAnimationActive={!reducedMotion} 
                                                                />
                                                                {/* Baseline Historical Reference */}
                                                                <Line 
                                                                    type="monotone" 
                                                                    dataKey="baseline" 
                                                                    stroke={isDark ? "#374151" : "#E2E8F0"} 
                                                                    strokeWidth={1} 
                                                                    strokeDasharray="2 2" 
                                                                    dot={false} 
                                                                    isAnimationActive={!reducedMotion} 
                                                                />
                                                                {/* Observed Historical Line */}
                                                                <Line 
                                                                    type="monotone" 
                                                                    dataKey="actual" 
                                                                    stroke="#438BFA" 
                                                                    strokeWidth={2} 
                                                                    dot={{ r: 2, fill: "#438BFA" }} 
                                                                    isAnimationActive={!reducedMotion} 
                                                                    animationDuration={850} 
                                                                />
                                                                {/* Forecast Segment */}
                                                                <Line 
                                                                    type="monotone" 
                                                                    dataKey="forecast" 
                                                                    stroke="#38BDF8" 
                                                                    strokeWidth={2} 
                                                                    strokeDasharray="4 4" 
                                                                    dot={{ r: 2.5, fill: "#38BDF8" }} 
                                                                    isAnimationActive={!reducedMotion} 
                                                                    animationDuration={1100} 
                                                                />
                                                            </ComposedChart>
                                                        </ResponsiveContainer>
                                                    </div>
                                                </div>

                                                {/* Completed Prediction Evaluation State */}
                                                <div className={`px-2 py-1 rounded-lg border text-[10.5px] font-sans flex items-center justify-between ${
                                                    isDark ? "border-[#252B34] bg-[#161B22]/60 text-neutral-300" : "border-neutral-200 bg-neutral-50 text-neutral-700"
                                                }`}>
                                                    <div className="flex items-center gap-2 truncate">
                                                        <span className="font-semibold text-[#438BFA] uppercase text-[9px] tracking-wider shrink-0">
                                                            Forecast Output
                                                        </span>
                                                        <span className="truncate">{DEMO_FIXTURE.predictiveMeta.forecastResult}</span>
                                                    </div>
                                                    <span className="font-mono text-[9.5px] text-emerald-500 shrink-0 pl-2">
                                                        {DEMO_FIXTURE.predictiveMeta.confidence} confidence bound
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* Bottom Window Footer */}
                                    <div className={`shrink-0 pt-1.5 border-t flex items-center justify-between text-[10px] font-mono ${
                                        isDark ? "border-[#252B34] text-neutral-500" : "border-neutral-200 text-neutral-400"
                                    }`}>
                                        <div className="flex items-center gap-1.5">
                                            <span className="w-1.5 h-1.5 rounded-full bg-[#438BFA]" />
                                            <span>Sightloom Studio (Illustrative Demo)</span>
                                        </div>
                                        <span className="font-sans">
                                            Stage {activeStage + 1} of 3 · {activeStage === 0 ? "Exploration" : activeStage === 1 ? "Discovery" : "Prediction"}
                                        </span>
                                    </div>
                                </div>
                            </div>
                            </div>

                            {/* Layer A — Matched rounded-3xl Subtle Stationary Border Illumination */}
                            <div 
                                className="absolute inset-0 rounded-3xl pointer-events-none z-20 sightloom-masked-border-ring overflow-hidden opacity-75"
                                style={{
                                    background: isDark ? PERIMETER_BASE_GRADIENT_DARK : PERIMETER_BASE_GRADIENT_LIGHT
                                }}
                                aria-hidden="true"
                            />

                            {/* Layer B — Matched rounded-3xl Smooth Moving Edge Sweep */}
                            <div 
                                className="absolute inset-0 rounded-3xl pointer-events-none z-25 sightloom-masked-border-ring overflow-hidden"
                                aria-hidden="true"
                            >
                                <div 
                                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[260%] aspect-square animate-perimeter-orbit pointer-events-none"
                                    style={{ background: PERIMETER_CONIC_HIGHLIGHT }}
                                />
                            </div>
                        </div>
                    </div>
                </RevealBlock>
            </div>
        </section>
);
}