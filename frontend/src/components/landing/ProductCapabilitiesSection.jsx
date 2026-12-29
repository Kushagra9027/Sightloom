import React, { useState } from "react";
import { 
    Compass, 
    TrendingUp, 
    Check, 
    Bot, 
    SearchCode,
    Info
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

export default function ProductCapabilitiesSection() {
    const { isDark } = useTheme();

    // 1. EXPLORE: Interactive Column Selector State
    const [selectedColumn, setSelectedColumn] = useState("mrr_expansion");
    const columnsData = {
        mrr_expansion: {
            name: "mrr_expansion",
            type: "Float64",
            missing: "0.0%",
            unique: "1,420",
            mean: "$24,580",
            std: "±$3,840",
            distribution: [18, 32, 54, 88, 120, 95, 62, 34, 15]
        },
        churn_risk: {
            name: "churn_risk_score",
            type: "Float32",
            missing: "0.0%",
            unique: "980",
            mean: "0.142",
            std: "±0.045",
            distribution: [110, 85, 48, 26, 14, 8, 4, 2, 1]
        },
        tenure_months: {
            name: "tenure_months",
            type: "Int64",
            missing: "0.0%",
            unique: "48",
            mean: "18.4 mo",
            std: "±7.2 mo",
            distribution: [22, 45, 68, 84, 98, 76, 52, 38, 20]
        }
    };

    // 2. PREDICT: Scenario Forecast State (Illustrative Demo Models)
    const [forecastScenario, setForecastScenario] = useState("growth");
    const forecastProfiles = {
        growth: {
            label: "Growth Scenario (Alpha = 0.95)",
            points: [42, 48, 54, 62, 70, 78, 89, 102, 118, 134],
            upper: [42, 48, 54, 62, 75, 87, 102, 119, 138, 158],
            lower: [42, 48, 54, 62, 65, 71, 79, 88, 101, 114],
            confidence: "95.8%",
            bestModel: "XGBoost Regressor",
            r2: "0.962",
            rmse: "2.41k"
        },
        conservative: {
            label: "Conservative Scenario (Alpha = 0.90)",
            points: [42, 48, 54, 62, 66, 71, 77, 83, 89, 94],
            upper: [42, 48, 54, 62, 70, 76, 83, 91, 98, 105],
            lower: [42, 48, 54, 62, 62, 66, 70, 75, 80, 84],
            confidence: "98.2%",
            bestModel: "Random Forest Regressor",
            r2: "0.941",
            rmse: "3.12k"
        }
    };

    // 3. ASK SIGHTLOOM: Query Demonstration State
    const [activePromptIdx, setActivePromptIdx] = useState(0);
    const samplePrompts = [
        {
            query: "What drove the margin expansion across EMEA enterprise accounts?",
            engineStep: "Executing SQL aggregation across 4,200 EMEA records...",
            response: "EMEA enterprise accounts exhibited a 31.4% gross margin expansion. The primary drivers were multi-seat expansion (+42% YoY) and reduced tier-1 onboarding churn (-64%).",
            metric: "+31.4% Net Margin"
        },
        {
            query: "Is there statistical correlation between contract duration and churn probability?",
            engineStep: "Computing Pearson & Spearman correlation coefficients...",
            response: "Strong negative correlation (r = -0.78, p < 0.0001). Accounts with 24+ month contracts experience a churn probability of under 2.1%, compared to 14.8% for month-to-month.",
            metric: "r = -0.78 (Strong Inverse)"
        }
    ];

    const currentProfile = forecastProfiles[forecastScenario];
    const currentQuery = samplePrompts[activePromptIdx];

    return (
        <section 
            id="capabilities" 
            className="py-16 sm:py-24 md:py-28 space-y-20 sm:space-y-28 md:space-y-36 scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Section Introduction */}
                <div className="text-center max-w-3xl mx-auto space-y-4 mb-14 sm:mb-20">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-100 dark:bg-[#14151B] border border-neutral-300/80 dark:border-neutral-800 text-xs font-mono font-medium text-neutral-800 dark:text-neutral-300">
                        <Compass className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                        <span>CORE ARCHITECTURAL PILLARS</span>
                    </div>
                    <h2 className="text-2xl sm:text-4xl md:text-5xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.12]">
                        Three engines. One cohesive intelligence platform.
                    </h2>
                    <p className="text-sm sm:text-base md:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        Sightloom unifies exploratory data analysis, machine learning forecasting, and conversational reasoning so your team moves seamlessly from raw files to verified strategic execution.
                    </p>
                </div>

                {/* ==========================================================
                    CAPABILITY 1: EXPLORE
                   ========================================================== */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center">
                    {/* Left: Content */}
                    <div className="lg:col-span-5 space-y-5 sm:space-y-6">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-sky-500/10 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 text-xs font-mono font-bold tracking-widest uppercase">
                            01 / EXPLORE
                        </div>
                        <h3 className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.15]">
                            Understand every layer of your data.
                        </h3>
                        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            Immediate dataset profiling upon upload. Sightloom inspects data completeness, inferring schema types, identifying subtle statistical outliers, computing correlation matrices, and mapping distributional skewness automatically.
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
                                <span>Interactive column profiling sparklines and distribution histograms</span>
                            </li>
                        </ul>
                    </div>

                    {/* Right: Interactive Profiling Visual */}
                    <div className="lg:col-span-7">
                        <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111116] p-5 sm:p-7 shadow-xl space-y-6">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                                <div className="space-y-0.5">
                                    <div className="text-xs font-mono uppercase text-neutral-500 dark:text-neutral-400 font-semibold tracking-wider">
                                        Data Profiler &bull; Dimensional Distribution
                                    </div>
                                    <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                                        dataset_telemetry_indexed.parquet
                                    </div>
                                </div>

                                {/* Column Selector Pills */}
                                <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#171822] text-xs select-none overflow-x-auto">
                                    {Object.keys(columnsData).map((colKey) => (
                                        <button
                                            key={colKey}
                                            type="button"
                                            onClick={() => setSelectedColumn(colKey)}
                                            className={`px-2.5 py-1 rounded-lg font-mono text-[11px] transition cursor-pointer whitespace-nowrap ${
                                                selectedColumn === colKey
                                                    ? "bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm font-semibold"
                                                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                            }`}
                                        >
                                            {colKey}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Active Column Inspector */}
                            {(() => {
                                const col = columnsData[selectedColumn];
                                const maxFreq = Math.max(...col.distribution);

                                return (
                                    <div className="space-y-5">
                                        {/* Column Specs */}
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-xs">
                                            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#161720] border border-neutral-200/60 dark:border-neutral-800">
                                                <div className="text-neutral-500 text-[10px] uppercase font-mono">Type</div>
                                                <div className="font-mono font-bold text-neutral-900 dark:text-white mt-0.5">{col.type}</div>
                                            </div>
                                            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#161720] border border-neutral-200/60 dark:border-neutral-800">
                                                <div className="text-neutral-500 text-[10px] uppercase font-mono">Missing</div>
                                                <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">{col.missing}</div>
                                            </div>
                                            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#161720] border border-neutral-200/60 dark:border-neutral-800">
                                                <div className="text-neutral-500 text-[10px] uppercase font-mono">Mean &plusmn; Std</div>
                                                <div className="font-mono font-bold text-neutral-900 dark:text-white mt-0.5">{col.mean}</div>
                                            </div>
                                            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#161720] border border-neutral-200/60 dark:border-neutral-800">
                                                <div className="text-neutral-500 text-[10px] uppercase font-mono">Unique</div>
                                                <div className="font-mono font-bold text-neutral-900 dark:text-white mt-0.5">{col.unique}</div>
                                            </div>
                                        </div>

                                        {/* Frequency Distribution Histogram */}
                                        <div className="space-y-2">
                                            <div className="text-xs font-medium text-neutral-500 dark:text-neutral-400 flex items-center justify-between">
                                                <span>Statistical Frequency Density</span>
                                                <span className="font-mono text-[11px]">Kurtosis: 0.12</span>
                                            </div>

                                            <div className="h-28 sm:h-32 flex items-end justify-between gap-1.5 sm:gap-2 p-3 rounded-xl bg-neutral-50/70 dark:bg-[#15161E] border border-neutral-200/80 dark:border-neutral-800">
                                                {col.distribution.map((val, idx) => {
                                                    const pct = Math.min(100, Math.max(12, (val / maxFreq) * 100));
                                                    return (
                                                        <div key={idx} className="flex-1 h-full flex flex-col justify-end items-center group">
                                                            <div 
                                                                style={{ height: `${pct}%` }} 
                                                                className="w-full max-w-[28px] rounded-t bg-sky-500/80 hover:bg-sky-400 transition-all duration-300 group-hover:scale-y-105" 
                                                            />
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}
                        </div>
                    </div>
                </div>

                {/* ==========================================================
                    CAPABILITY 2: PREDICT
                   ========================================================== */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center pt-4 sm:pt-8">
                    {/* Left: Interactive Forecast Visual (Reversed Order) */}
                    <div className="lg:col-span-7 order-2 lg:order-1">
                        <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111116] p-5 sm:p-7 shadow-xl space-y-6">
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                                <div className="space-y-0.5">
                                    <div className="text-xs font-mono uppercase text-neutral-500 dark:text-neutral-400 font-semibold tracking-wider">
                                        Predictive Engine &bull; Horizon Projection
                                    </div>
                                    <div className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                                        <TrendingUp className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                                        <span>{currentProfile.bestModel} (Demo R² = {currentProfile.r2})</span>
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5 p-1 rounded-xl bg-neutral-100 dark:bg-[#171822] text-xs">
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

                            {/* SVG Forecast Curve with Shaded Uncertainty Corridor */}
                            <div className="relative h-44 sm:h-52 w-full pt-2">
                                <svg 
                                    className="w-full h-full overflow-visible" 
                                    viewBox="0 0 500 160" 
                                    preserveAspectRatio="none"
                                >
                                    <defs>
                                        <linearGradient id="uncertaintyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                                            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.25" />
                                            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.02" />
                                        </linearGradient>
                                    </defs>

                                    {/* Observation vs Forecast divider */}
                                    <line x1="200" y1="0" x2="200" y2="160" stroke="#71717A" strokeDasharray="3 3" strokeOpacity="0.5" />
                                    <text x="140" y="16" fill="#71717A" fontSize="10" fontFamily="monospace">Actuals</text>
                                    <text x="215" y="16" fill="#8B5CF6" fontSize="10" fontFamily="monospace">Forecast Corridor (95%)</text>

                                    {/* Uncertainty Corridor Area */}
                                    <polygon
                                        points={`
                                            200,${160 - currentProfile.points[4]} 
                                            250,${160 - currentProfile.upper[5]} 
                                            312,${160 - currentProfile.upper[6]} 
                                            375,${160 - currentProfile.upper[7]} 
                                            437,${160 - currentProfile.upper[8]} 
                                            500,${160 - currentProfile.upper[9]} 
                                            500,${160 - currentProfile.lower[9]} 
                                            437,${160 - currentProfile.lower[7]} 
                                            375,${160 - currentProfile.lower[6]} 
                                            312,${160 - currentProfile.lower[5]} 
                                            250,${160 - currentProfile.lower[4]} 
                                            200,${160 - currentProfile.points[4]}
                                        `}
                                        fill="url(#uncertaintyGrad)"
                                        className="transition-all duration-500 ease-out"
                                    />

                                    {/* Historical Actuals (Solid line) */}
                                    <polyline
                                        fill="none"
                                        stroke={isDark ? "#FFFFFF" : "#18181B"}
                                        strokeWidth="2.5"
                                        points="0,118 50,112 100,106 150,98 200,90"
                                    />

                                    {/* Projected Forecast (Glowing dashed line) */}
                                    <polyline
                                        fill="none"
                                        stroke="#8B5CF6"
                                        strokeWidth="3"
                                        strokeDasharray="5 5"
                                        points={`200,90 250,${160 - currentProfile.points[5]} 312,${160 - currentProfile.points[6]} 375,${160 - currentProfile.points[7]} 437,${160 - currentProfile.points[8]} 500,${160 - currentProfile.points[9]}`}
                                        className="transition-all duration-500 ease-out"
                                    />
                                </svg>
                            </div>

                            {/* Benchmark Metrics */}
                            <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2 text-xs border-t border-neutral-200 dark:border-neutral-800">
                                <div>
                                    <div className="text-neutral-500 font-mono text-[10px] uppercase">Model Fit (R²)</div>
                                    <div className="text-sm sm:text-base font-bold font-mono text-neutral-900 dark:text-white">{currentProfile.r2}</div>
                                </div>
                                <div>
                                    <div className="text-neutral-500 font-mono text-[10px] uppercase">Confidence Band</div>
                                    <div className="text-sm sm:text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">{currentProfile.confidence}</div>
                                </div>
                                <div>
                                    <div className="text-neutral-500 font-mono text-[10px] uppercase">Residual RMSE</div>
                                    <div className="text-sm sm:text-base font-bold font-mono text-neutral-900 dark:text-white">{currentProfile.rmse}</div>
                                </div>
                            </div>

                            {/* Transparent Benchmark Footnote */}
                            <div className="flex items-center gap-1.5 text-[10px] text-neutral-400 font-mono pt-1">
                                <Info className="w-3 h-3 shrink-0" />
                                <span>Illustrative demo benchmark metrics for model comparison.</span>
                            </div>
                        </div>
                    </div>

                    {/* Right: Content */}
                    <div className="lg:col-span-5 space-y-5 sm:space-y-6 order-1 lg:order-2">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/10 dark:bg-violet-500/20 text-violet-700 dark:text-violet-400 text-xs font-mono font-bold tracking-widest uppercase">
                            02 / PREDICT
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
                </div>

                {/* ==========================================================
                    CAPABILITY 3: ASK SIGHTLOOM
                   ========================================================== */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-14 items-center pt-4 sm:pt-8">
                    {/* Left: Content */}
                    <div className="lg:col-span-5 space-y-5 sm:space-y-6">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-mono font-bold tracking-widest uppercase">
                            03 / ASK SIGHTLOOM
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
                        <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111116] p-5 sm:p-7 shadow-xl space-y-5">
                            {/* Header */}
                            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-4">
                                <div className="flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center">
                                        <Bot className="w-4 h-4" />
                                    </div>
                                    <div>
                                        <div className="text-xs font-bold text-neutral-900 dark:text-white">Ask Sightloom Workspace</div>
                                        <div className="text-[11px] text-neutral-500 font-mono">Agent: Analytical Determinism (Active)</div>
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5 text-xs text-neutral-500 font-mono">
                                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                    <span>Sandboxed</span>
                                </div>
                            </div>

                            {/* Prompt Selectors */}
                            <div className="flex flex-col gap-2">
                                <div className="text-[11px] uppercase font-mono font-semibold text-neutral-500 tracking-wider">
                                    Click a sample query to test reasoning:
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {samplePrompts.map((p, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => setActivePromptIdx(idx)}
                                            className={`p-2.5 rounded-xl border text-left text-xs font-medium transition cursor-pointer ${
                                                activePromptIdx === idx
                                                    ? "bg-violet-50 dark:bg-violet-950/30 border-violet-300 dark:border-violet-700/80 text-violet-900 dark:text-violet-200 shadow-sm"
                                                    : "bg-neutral-50 dark:bg-[#161722] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-neutral-700"
                                            }`}
                                        >
                                            <span className="line-clamp-2">"{p.query}"</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Q&A Simulation Output */}
                            <div className="p-4 sm:p-5 rounded-2xl bg-neutral-50 dark:bg-[#15161F] border border-neutral-200 dark:border-neutral-800 space-y-3.5">
                                {/* User bubble */}
                                <div className="flex items-start gap-2.5">
                                    <div className="w-6 h-6 rounded-full bg-neutral-300 dark:bg-neutral-700 flex items-center justify-center text-[10px] font-bold shrink-0 text-neutral-800 dark:text-white">
                                        YOU
                                    </div>
                                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 pt-0.5">
                                        {currentQuery.query}
                                    </div>
                                </div>

                                {/* Engine Execution Badge */}
                                <div className="ml-8 px-3 py-1.5 rounded-lg bg-neutral-200/70 dark:bg-neutral-800/80 font-mono text-[11px] text-neutral-600 dark:text-neutral-400 flex items-center gap-2">
                                    <SearchCode className="w-3.5 h-3.5 text-violet-500" />
                                    <span>{currentQuery.engineStep}</span>
                                </div>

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
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
