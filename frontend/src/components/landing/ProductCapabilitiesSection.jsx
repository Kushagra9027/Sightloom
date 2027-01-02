import React, { useState } from "react";
import {
    TrendingUp,
    Check,
    Bot,
    SearchCode,
    Info,
    Sparkles,
    Terminal
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { RevealBlock, SpotlightGlassCard } from "./LandingMotion";

export default function ProductCapabilitiesSection() {
    const { isDark } = useTheme();

    // 1. EXPLORE: Interactive Column & View Selector State
    const [selectedColumn, setSelectedColumn] = useState("mrr_expansion");
    const [profilerView, setProfilerView] = useState("distribution"); // "distribution" | "percentiles"
    const [hoveredBinIdx, setHoveredBinIdx] = useState(null);

    const columnsData = {
        mrr_expansion: {
            name: "mrr_expansion",
            type: "Float64",
            missing: "0.0%",
            unique: "1,420",
            mean: "$24,580",
            kurtosis: "0.12",
            distribution: [18, 32, 54, 88, 120, 95, 62, 34, 15],
            bins: ["$0-5k", "$5-10k", "$10-15k", "$15-20k", "$20-25k", "$25-30k", "$30-35k", "$35-40k", "$40k+"],
            percentiles: [
                { label: "P10", value: "$11,200", pct: 24 },
                { label: "P25", value: "$16,800", pct: 38 },
                { label: "P50 (Median)", value: "$23,950", pct: 58 },
                { label: "P75", value: "$31,400", pct: 78 },
                { label: "P95", value: "$42,900", pct: 95 }
            ]
        },
        churn_risk: {
            name: "churn_risk_score",
            type: "Float32",
            missing: "0.0%",
            unique: "980",
            mean: "0.142",
            kurtosis: "1.48",
            distribution: [110, 85, 48, 26, 14, 8, 4, 2, 1],
            bins: ["0.0-0.1", "0.1-0.2", "0.2-0.3", "0.3-0.4", "0.4-0.5", "0.5-0.6", "0.6-0.7", "0.7-0.8", "0.8+"],
            percentiles: [
                { label: "P10", value: "0.021", pct: 12 },
                { label: "P25", value: "0.058", pct: 22 },
                { label: "P50 (Median)", value: "0.114", pct: 36 },
                { label: "P75", value: "0.195", pct: 56 },
                { label: "P95", value: "0.382", pct: 86 }
            ]
        },
        tenure_months: {
            name: "tenure_months",
            type: "Int64",
            missing: "0.0%",
            unique: "48",
            mean: "18.4 mo",
            kurtosis: "-0.24",
            distribution: [22, 45, 68, 84, 98, 76, 52, 38, 20],
            bins: ["0-6m", "6-12m", "12-18m", "18-24m", "24-30m", "30-36m", "36-42m", "42-48m", "48m+"],
            percentiles: [
                { label: "P10", value: "5 mo", pct: 18 },
                { label: "P25", value: "11 mo", pct: 34 },
                { label: "P50 (Median)", value: "18 mo", pct: 54 },
                { label: "P75", value: "27 mo", pct: 76 },
                { label: "P95", value: "41 mo", pct: 92 }
            ]
        }
    };

    // 2. PREDICT: Scenario & Horizon Forecast State
    const [forecastScenario, setForecastScenario] = useState("growth");
    const [forecastHorizon, setForecastHorizon] = useState("12m"); // "6m" | "12m"
    const [hoveredForecastIdx, setHoveredForecastIdx] = useState(null);

    const forecastProfiles = {
        growth: {
            label: "Growth Scenario (Alpha = 0.95)",
            points: [42, 48, 54, 62, 70, 78, 89, 102, 118, 134],
            upper: [42, 48, 54, 62, 75, 87, 102, 119, 138, 158],
            lower: [42, 48, 54, 62, 65, 71, 79, 88, 101, 114],
            periods: ["Q1", "Q2", "Q3", "Q4", "Q1(F)", "Q2(F)", "Q3(F)", "Q4(F)", "Q1+1", "Q2+1"],
            confidence: "95.8%",
            bestModel: "XGBoost Regressor",
            r2: "0.962",
            rmse: "2.41k",
            drivers: [
                { name: "Multi-Seat Expansion", weight: 46 },
                { name: "Contract Tenure", weight: 32 },
                { name: "Net Margin Lift", weight: 22 }
            ]
        },
        conservative: {
            label: "Conservative Scenario (Alpha = 0.90)",
            points: [42, 48, 54, 62, 66, 71, 77, 83, 89, 94],
            upper: [42, 48, 54, 62, 70, 76, 83, 91, 98, 105],
            lower: [42, 48, 54, 62, 62, 66, 70, 75, 80, 84],
            periods: ["Q1", "Q2", "Q3", "Q4", "Q1(F)", "Q2(F)", "Q3(F)", "Q4(F)", "Q1+1", "Q2+1"],
            confidence: "98.2%",
            bestModel: "Random Forest Regressor",
            r2: "0.941",
            rmse: "3.12k",
            drivers: [
                { name: "Baseline Renewal", weight: 52 },
                { name: "Contract Tenure", weight: 29 },
                { name: "Regional Index", weight: 19 }
            ]
        }
    };

    // 3. ASK SIGHTLOOM: Interactive Query Demonstration State
    const [activePromptIdx, setActivePromptIdx] = useState(0);
    const [showSqlTrace, setShowSqlTrace] = useState(false);

    const samplePrompts = [
        {
            query: "What drove the margin expansion across EMEA enterprise accounts?",
            engineStep: "Executing SQL aggregation across 4,200 EMEA records...",
            sql: "SELECT segment, AVG(gross_margin) AS margin, SUM(expansion_arr) FROM enterprise_yield WHERE region = 'EMEA' GROUP BY segment;",
            response: "EMEA enterprise accounts exhibited a 31.4% gross margin expansion. The primary drivers were multi-seat expansion (+42% YoY) and reduced tier-1 onboarding churn (-64%).",
            metric: "+31.4% Net Margin"
        },
        {
            query: "Is there statistical correlation between contract duration and churn probability?",
            engineStep: "Computing Pearson & Spearman correlation coefficients...",
            sql: "SELECT CORR(contract_months, churn_prob) AS pearson_r, COUNT(*) AS n FROM enterprise_yield;",
            response: "Strong negative correlation (r = -0.78, p < 0.0001). Accounts with 24+ month contracts experience a churn probability of under 2.1%, compared to 14.8% for month-to-month.",
            metric: "r = -0.78 (Strong Inverse)"
        },
        {
            query: "Which revenue tier has the highest 90-day net retention velocity?",
            engineStep: "Ranking cohorts via DuckDB window quantile scan...",
            sql: "SELECT tier, PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ndr_90d) AS median_ndr FROM cohorts GROUP BY tier ORDER BY 2 DESC;",
            response: "Platform Enterprise ($100k+ ACV) leads with 126.4% median net dollar retention driven by automated seat provisioning and multi-department rollouts.",
            metric: "126.4% Median NDR"
        }
    ];

    const currentProfile = forecastProfiles[forecastScenario];
    const currentQuery = samplePrompts[activePromptIdx];
    const col = columnsData[selectedColumn];
    const maxFreq = Math.max(...col.distribution);

    // Slice forecast indices cleanly based on 6M vs 12M horizon toggle
    const sliceLimit = forecastHorizon === "6m" ? 7 : 10;
    const forecastXCoords = [200, 250, 312, 375, 437, 500];
    const activeForecastEndIdx = forecastHorizon === "6m" ? 7 : 9;

    const forecastPolyPoints = [
        "200,90",
        ...forecastXCoords.slice(1, activeForecastEndIdx - 3).map((xVal, i) => {
            const ptVal = currentProfile.points[5 + i];
            return `${xVal},${160 - ptVal}`;
        })
    ].join(" ");

    const corridorPolyPoints = (() => {
        const count = activeForecastEndIdx - 3;
        const upperPts = [`200,${160 - currentProfile.points[4]}`];
        const lowerPts = [];
        for (let i = 1; i < count; i++) {
            const xVal = forecastXCoords[i];
            upperPts.push(`${xVal},${160 - currentProfile.upper[4 + i]}`);
            lowerPts.unshift(`${xVal},${160 - currentProfile.lower[4 + i]}`);
        }
        return [...upperPts, ...lowerPts, `200,${160 - currentProfile.points[4]}`].join(" ");
    })();

    return (
        <section
            id="capabilities"
            className="py-16 sm:py-24 md:py-28 space-y-20 sm:space-y-28 md:space-y-32 scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-20 sm:space-y-28">
                {/* Section Introduction */}
                <RevealBlock className="text-center max-w-3xl mx-auto space-y-4">
                    <div className="inline-flex items-center gap-2 text-xs font-mono font-medium tracking-widest uppercase text-neutral-500 dark:text-neutral-400 select-none">
                        <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-pulse" />
                        <span>CORE ARCHITECTURAL PILLARS</span>
                    </div>
                    <h2 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.12]">
                        Three engines. One cohesive intelligence platform.
                    </h2>
                    <p className="text-sm sm:text-base md:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        Sightloom unifies exploratory data analysis, machine learning forecasting, and conversational reasoning so your team moves seamlessly from raw files to verified strategic execution.
                    </p>
                </RevealBlock>

                {/* ==========================================================
                    CAPABILITY 1: EXPLORE
                   ========================================================== */}
                <RevealBlock className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
                    {/* Left: Content */}
                    <div className="lg:col-span-5 space-y-5 sm:space-y-6">
                        <div className="inline-flex items-center gap-2 text-xs font-mono font-bold tracking-widest uppercase text-sky-600 dark:text-sky-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                            <span>01 / EXPLORE</span>
                        </div>
                        <h3 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.15]">
                            Understand every layer of your data.
                        </h3>
                        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            Immediate dataset profiling upon upload. Sightloom inspects data completeness, infers schema types, identifies subtle statistical outliers, computes correlation matrices, and maps distributional skewness automatically.
                        </p>

                        <ul className="space-y-2.5 text-xs sm:text-sm text-neutral-700 dark:text-neutral-300 font-medium">
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Zero-null automated verification &amp; data health scoring</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Pearson &amp; Spearman multi-dimensional correlation matrices</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Interactive column profiling sparklines and quantile breakdowns</span>
                            </li>
                        </ul>
                    </div>

                    {/* Right: Interactive Profiling Visual */}
                    <div className="lg:col-span-7">
                        <SpotlightGlassCard accent="sky" className="p-5 sm:p-7 space-y-6">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200/60 dark:border-white/[0.06] pb-4">
                                <div className="space-y-0.5">
                                    <div className="text-xs font-mono uppercase text-neutral-500 dark:text-neutral-400 font-semibold tracking-wider">
                                        Data Profiler &bull; Dimensional Distribution
                                    </div>
                                    <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                                        dataset_telemetry_indexed.parquet
                                    </div>
                                </div>

                                {/* Column Selector Pills (wrap cleanly — zero scrollbar) */}
                                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-neutral-950/[0.04] dark:bg-white/[0.04] text-xs select-none">
                                    {Object.keys(columnsData).map((colKey) => (
                                        <button
                                            key={colKey}
                                            type="button"
                                            onClick={() => {
                                                setSelectedColumn(colKey);
                                                setHoveredBinIdx(null);
                                            }}
                                            className={`px-2.5 py-1 rounded-lg font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                                                selectedColumn === colKey
                                                    ? "bg-white dark:bg-white/[0.14] text-neutral-950 dark:text-white shadow-sm font-semibold"
                                                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                            }`}
                                        >
                                            {colKey}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-5">
                                {/* Column Specs */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-xs">
                                    <div className="p-3 rounded-xl bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/60 dark:border-white/[0.06]">
                                        <div className="text-neutral-500 text-[10px] uppercase font-mono">Type</div>
                                        <div className="font-mono font-bold text-neutral-900 dark:text-white mt-0.5">{col.type}</div>
                                    </div>
                                    <div className="p-3 rounded-xl bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/60 dark:border-white/[0.06]">
                                        <div className="text-neutral-500 text-[10px] uppercase font-mono">Missing</div>
                                        <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{col.missing}</div>
                                    </div>
                                    <div className="p-3 rounded-xl bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/60 dark:border-white/[0.06]">
                                        <div className="text-neutral-500 text-[10px] uppercase font-mono">Mean &plusmn; Std</div>
                                        <div className="font-mono font-bold text-neutral-900 dark:text-white mt-0.5">{col.mean}</div>
                                    </div>
                                    <div className="p-3 rounded-xl bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/60 dark:border-white/[0.06]">
                                        <div className="text-neutral-500 text-[10px] uppercase font-mono">Unique</div>
                                        <div className="font-mono font-bold text-neutral-900 dark:text-white mt-0.5">{col.unique}</div>
                                    </div>
                                </div>

                                {/* Sub-mode Switcher + Interactive Inspector */}
                                <div className="space-y-2.5">
                                    <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center justify-between gap-2">
                                        <span>
                                            {hoveredBinIdx !== null
                                                ? `Bin ${col.bins[hoveredBinIdx]}: ${col.distribution[hoveredBinIdx]} observations`
                                                : profilerView === "distribution"
                                                  ? "Statistical Frequency Density (hover bars)"
                                                  : "Empirical Quantile Spread"}
                                        </span>

                                        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-neutral-950/[0.04] dark:bg-white/[0.04] text-[11px] font-mono">
                                            <button
                                                type="button"
                                                onClick={() => setProfilerView("distribution")}
                                                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                                                    profilerView === "distribution"
                                                        ? "bg-white dark:bg-white/[0.12] text-neutral-900 dark:text-white font-semibold shadow-2xs"
                                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                                }`}
                                            >
                                                Histogram
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => setProfilerView("percentiles")}
                                                className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                                                    profilerView === "percentiles"
                                                        ? "bg-white dark:bg-white/[0.12] text-neutral-900 dark:text-white font-semibold shadow-2xs"
                                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                                }`}
                                            >
                                                Percentiles
                                            </button>
                                        </div>
                                    </div>

                                    {profilerView === "distribution" ? (
                                        <div className="h-32 flex items-end justify-between gap-1.5 sm:gap-2 p-3 rounded-2xl bg-neutral-50/70 dark:bg-white/[0.025] border border-neutral-200/60 dark:border-white/[0.06]">
                                            {col.distribution.map((val, idx) => {
                                                const pct = Math.min(100, Math.max(12, (val / maxFreq) * 100));
                                                const isHovered = hoveredBinIdx === idx;
                                                return (
                                                    <div
                                                        key={idx}
                                                        onMouseEnter={() => setHoveredBinIdx(idx)}
                                                        onMouseLeave={() => setHoveredBinIdx(null)}
                                                        className="flex-1 h-full flex flex-col justify-end items-center cursor-pointer group"
                                                    >
                                                        <div
                                                            style={{ height: `${pct}%` }}
                                                            className={`w-full max-w-[28px] rounded-t transition-[height,background-color,transform] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                                                isHovered
                                                                    ? "bg-sky-400 dark:bg-sky-300 scale-y-[1.04]"
                                                                    : "bg-sky-600/80 dark:bg-sky-500/75 group-hover:bg-sky-400"
                                                            }`}
                                                        />
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    ) : (
                                        <div className="h-32 p-3 rounded-2xl bg-neutral-50/70 dark:bg-white/[0.025] border border-neutral-200/60 dark:border-white/[0.06] flex flex-col justify-between">
                                            {col.percentiles.map((q) => (
                                                <div key={q.label} className="grid grid-cols-12 items-center gap-2 text-[11px] font-mono">
                                                    <span className="col-span-3 text-neutral-500 dark:text-neutral-400 truncate">{q.label}</span>
                                                    <div className="col-span-6 h-1.5 rounded-full bg-neutral-200 dark:bg-white/[0.08] overflow-hidden">
                                                        <div
                                                            style={{ width: `${q.pct}%` }}
                                                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-[width] duration-500 ease-out"
                                                        />
                                                    </div>
                                                    <span className="col-span-3 text-right font-semibold text-neutral-900 dark:text-white">
                                                        {q.value}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </SpotlightGlassCard>
                    </div>
                </RevealBlock>

                {/* ==========================================================
                    CAPABILITY 2: PREDICT
                   ========================================================== */}
                <RevealBlock className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center pt-2 sm:pt-4">
                    {/* Left: Interactive Forecast Visual */}
                    <div className="lg:col-span-7 order-2 lg:order-1">
                        <SpotlightGlassCard accent="violet" className="p-5 sm:p-7 space-y-5">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200/60 dark:border-white/[0.06] pb-4">
                                <div className="space-y-0.5">
                                    <div className="text-xs font-mono uppercase text-neutral-500 dark:text-neutral-400 font-semibold tracking-wider">
                                        Predictive Engine &bull; Horizon Projection
                                    </div>
                                    <div className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                                        <TrendingUp className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                                        <span>{currentProfile.bestModel} (Demo R² = {currentProfile.r2})</span>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    {/* Horizon Selector */}
                                    <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-950/[0.04] dark:bg-white/[0.04] text-[11px] font-mono">
                                        {["6m", "12m"].map((h) => (
                                            <button
                                                key={h}
                                                type="button"
                                                onClick={() => setForecastHorizon(h)}
                                                className={`px-2 py-0.5 rounded-lg uppercase transition cursor-pointer ${
                                                    forecastHorizon === h
                                                        ? "bg-white dark:bg-white/[0.14] text-neutral-950 dark:text-white font-semibold"
                                                        : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                                }`}
                                            >
                                                {h}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Scenario Switch */}
                                    <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-950/[0.04] dark:bg-white/[0.04] text-xs">
                                        <button
                                            type="button"
                                            onClick={() => setForecastScenario("growth")}
                                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                                forecastScenario === "growth"
                                                    ? "bg-violet-600 text-white shadow-sm"
                                                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                                            }`}
                                        >
                                            Growth
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setForecastScenario("conservative")}
                                            className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                                forecastScenario === "conservative"
                                                    ? "bg-violet-600 text-white shadow-sm"
                                                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
                                            }`}
                                        >
                                            Conservative
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Interactive SVG Forecast Curve with Hover Inspection Nodes */}
                            <div className="relative h-44 sm:h-48 w-full pt-2">
                                <svg
                                    className="w-full h-full overflow-visible"
                                    viewBox="0 0 500 160"
                                    preserveAspectRatio="none"
                                >
                                    <defs>
                                        <linearGradient id="uncertaintyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                                            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.28" />
                                            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.02" />
                                        </linearGradient>
                                    </defs>

                                    {/* Observation vs Forecast divider */}
                                    <line x1="200" y1="0" x2="200" y2="160" stroke="#71717A" strokeDasharray="3 3" strokeOpacity="0.45" />
                                    <text x="140" y="16" fill="#71717A" fontSize="10" fontFamily="monospace">Actuals</text>
                                    <text x="215" y="16" fill="#8B5CF6" fontSize="10" fontFamily="monospace">
                                        {hoveredForecastIdx !== null
                                            ? `${currentProfile.periods[4 + hoveredForecastIdx]}: ${currentProfile.points[4 + hoveredForecastIdx]} (95% CI: ${currentProfile.lower[4 + hoveredForecastIdx]}–${currentProfile.upper[4 + hoveredForecastIdx]})`
                                            : `Forecast Corridor (${forecastHorizon.toUpperCase()} · 95%)`}
                                    </text>

                                    {/* Uncertainty Corridor Area */}
                                    <polygon points={corridorPolyPoints} fill="url(#uncertaintyGrad)" />

                                    {/* Historical Actuals (Solid line) */}
                                    <polyline
                                        fill="none"
                                        stroke={isDark ? "#FFFFFF" : "#18181B"}
                                        strokeWidth="2.5"
                                        points="0,118 50,112 100,106 150,98 200,90"
                                    />

                                    {/* Projected Forecast (Dashed line) */}
                                    <polyline
                                        fill="none"
                                        stroke="#8B5CF6"
                                        strokeWidth="3"
                                        strokeDasharray="5 5"
                                        points={forecastPolyPoints}
                                    />

                                    {/* Interactive Forecast Hover Nodes */}
                                    {forecastXCoords.slice(0, sliceLimit - 4).map((xPos, idx) => {
                                        const yPos = 160 - currentProfile.points[4 + idx];
                                        const isActiveNode = hoveredForecastIdx === idx;
                                        return (
                                            <g
                                                key={idx}
                                                className="cursor-pointer"
                                                onMouseEnter={() => setHoveredForecastIdx(idx)}
                                                onMouseLeave={() => setHoveredForecastIdx(null)}
                                            >
                                                <circle cx={xPos} cy={yPos} r={12} fill="transparent" />
                                                <circle
                                                    cx={xPos}
                                                    cy={yPos}
                                                    r={isActiveNode ? 5.5 : 3.5}
                                                    fill={isActiveNode ? "#A78BFA" : "#8B5CF6"}
                                                    stroke={isDark ? "#090D16" : "#FFFFFF"}
                                                    strokeWidth="1.5"
                                                />
                                            </g>
                                        );
                                    })}
                                </svg>
                            </div>

                            {/* Benchmark Metrics & Feature Attribution Bars */}
                            <div className="space-y-3 pt-2 border-t border-neutral-200/60 dark:border-white/[0.06]">
                                <div className="grid grid-cols-3 gap-2 sm:gap-3 text-xs">
                                    <div>
                                        <div className="text-neutral-500 font-mono text-[10px] uppercase">Sample Fit (R²)</div>
                                        <div className="text-sm sm:text-base font-bold font-mono text-neutral-900 dark:text-white">{currentProfile.r2}</div>
                                    </div>
                                    <div>
                                        <div className="text-neutral-500 font-mono text-[10px] uppercase">Sample Confidence</div>
                                        <div className="text-sm sm:text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">{currentProfile.confidence}</div>
                                    </div>
                                    <div>
                                        <div className="text-neutral-500 font-mono text-[10px] uppercase">Sample RMSE</div>
                                        <div className="text-sm sm:text-base font-bold font-mono text-neutral-900 dark:text-white">{currentProfile.rmse}</div>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                    {currentProfile.drivers.map((drv) => (
                                        <div key={drv.name} className="p-2 rounded-xl bg-neutral-50/75 dark:bg-white/[0.03] border border-neutral-200/50 dark:border-white/[0.05] space-y-1">
                                            <div className="flex items-center justify-between text-[10px] font-mono text-neutral-600 dark:text-neutral-300">
                                                <span className="truncate">{drv.name}</span>
                                                <span className="font-bold text-violet-600 dark:text-violet-400">{drv.weight}%</span>
                                            </div>
                                            <div className="h-1 rounded-full bg-neutral-200 dark:bg-white/[0.08] overflow-hidden">
                                                <div
                                                    style={{ width: `${drv.weight * 1.8}%` }}
                                                    className="h-full rounded-full bg-violet-500 transition-[width] duration-500"
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 font-mono">
                                <Info className="w-3 h-3 shrink-0" />
                                <span>Hover points along the trajectory to inspect predicted 95% bounds.</span>
                            </div>
                        </SpotlightGlassCard>
                    </div>

                    {/* Right: Content */}
                    <div className="lg:col-span-5 space-y-5 sm:space-y-6 order-1 lg:order-2">
                        <div className="inline-flex items-center gap-2 text-xs font-mono font-bold tracking-widest uppercase text-violet-600 dark:text-violet-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                            <span>02 / PREDICT</span>
                        </div>
                        <h3 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.15]">
                            Move from historical patterns to future possibilities.
                        </h3>
                        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            Sightloom automates model selection across Ridge, Random Forests, and Gradient Boosting. It assesses predictive feasibility, evaluates feature importance, and outputs calibrated confidence intervals without writing a line of Python.
                        </p>

                        <ul className="space-y-2.5 text-xs sm:text-sm text-neutral-700 dark:text-neutral-300 font-medium">
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Multi-model competition &amp; automated hyperparameters</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Uncertainty corridors with empirical 95% confidence bands</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Feature attribution ranking (SHAP-aligned importance)</span>
                            </li>
                        </ul>
                    </div>
                </RevealBlock>

                {/* ==========================================================
                    CAPABILITY 3: ASK SIGHTLOOM
                   ========================================================== */}
                <RevealBlock className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center pt-2 sm:pt-4">
                    {/* Left: Content */}
                    <div className="lg:col-span-5 space-y-5 sm:space-y-6">
                        <div className="inline-flex items-center gap-2 text-xs font-mono font-bold tracking-widest uppercase text-emerald-600 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>03 / ASK SIGHTLOOM</span>
                        </div>
                        <h3 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.15]">
                            Ask questions. Discover answers.
                        </h3>
                        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            Conversational intelligence backed by deterministic computation. Inquire in plain English; Sightloom generates verified queries, executes against your private dataset in a sandbox, and responds with evidence-backed reasoning and interactive visualizations.
                        </p>

                        <ul className="space-y-2.5 text-xs sm:text-sm text-neutral-700 dark:text-neutral-300 font-medium">
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Zero mathematical hallucinations (code executes deterministically)</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Natural language mapped to SQL aggregations &amp; statistical tests</span>
                            </li>
                            <li className="flex items-center gap-2.5">
                                <div className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                    <Check className="w-3.5 h-3.5" />
                                </div>
                                <span>Transparent query inspection &amp; reproducible artifacts</span>
                            </li>
                        </ul>
                    </div>

                    {/* Right: Conversational Preview Visual */}
                    <div className="lg:col-span-7">
                        <SpotlightGlassCard accent="emerald" className="p-5 sm:p-7 space-y-5">
                            {/* Header */}
                            <div className="flex items-center justify-between border-b border-neutral-200/60 dark:border-white/[0.06] pb-4">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center">
                                        <Bot className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <div className="text-xs font-bold text-neutral-900 dark:text-white">Ask Sightloom Workspace</div>
                                        <div className="text-[11px] text-neutral-500 font-mono">Agent: Analytical Determinism (Active)</div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowSqlTrace((prev) => !prev)}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-neutral-200/70 dark:border-white/[0.10] text-[11px] font-mono text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                                    >
                                        <Terminal className="w-3 h-3 text-emerald-500" />
                                        <span>{showSqlTrace ? "Hide SQL" : "Inspect SQL"}</span>
                                    </button>
                                </div>
                            </div>

                            {/* Prompt Selectors */}
                            <div className="flex flex-col gap-2">
                                <div className="text-[11px] uppercase font-mono font-semibold text-neutral-500 tracking-wider flex items-center gap-1.5">
                                    <Sparkles className="w-3 h-3 text-emerald-500" />
                                    <span>Select a query to test live deterministic reasoning:</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    {samplePrompts.map((p, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setActivePromptIdx(idx)}
                                            className={`p-2.5 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${
                                                activePromptIdx === idx
                                                    ? "bg-emerald-500/10 dark:bg-emerald-500/15 border-emerald-400/50 dark:border-emerald-400/40 text-emerald-950 dark:text-emerald-100 shadow-xs"
                                                    : "bg-neutral-50/70 dark:bg-white/[0.03] border-neutral-200/65 dark:border-white/[0.07] text-neutral-700 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-white/[0.15]"
                                            }`}
                                        >
                                            <span className="line-clamp-2">"{p.query}"</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Q&A Simulation Output */}
                            <div
                                key={activePromptIdx}
                                className="p-4 sm:p-5 rounded-2xl bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/65 dark:border-white/[0.07] space-y-3.5 animate-landing-enter"
                            >
                                {/* User bubble */}
                                <div className="flex items-start gap-2.5">
                                    <div className="w-6 h-6 rounded-full bg-neutral-300 dark:bg-white/15 flex items-center justify-center text-[10px] font-bold shrink-0 text-neutral-800 dark:text-white">
                                        YOU
                                    </div>
                                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 pt-0.5">
                                        {currentQuery.query}
                                    </div>
                                </div>

                                {/* Engine Execution Badge */}
                                <div className="ml-8 px-3 py-1.5 rounded-lg bg-neutral-900/[0.04] dark:bg-white/[0.05] font-mono text-[11px] text-neutral-600 dark:text-neutral-400 flex items-center gap-2">
                                    <SearchCode className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    <span className="truncate">{currentQuery.engineStep}</span>
                                </div>

                                {showSqlTrace && (
                                    <div className="ml-8 p-2.5 rounded-lg bg-neutral-950 text-emerald-300 font-mono text-[10.5px] leading-relaxed overflow-x-auto no-scrollbar border border-white/[0.08]">
                                        {currentQuery.sql}
                                    </div>
                                )}

                                {/* Sightloom Answer bubble */}
                                <div className="flex items-start gap-2.5 pt-1">
                                    <div className="w-6 h-6 rounded-full bg-violet-600 text-white flex items-center justify-center text-[10px] font-bold shrink-0">
                                        SL
                                    </div>
                                    <div className="space-y-2 text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed font-normal">
                                        <p>{currentQuery.response}</p>
                                        <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-mono font-semibold text-[11px]">
                                            <span>Key Metric:</span>
                                            <span>{currentQuery.metric}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </SpotlightGlassCard>
                    </div>
                </RevealBlock>
            </div>
        </section>
    );
}
