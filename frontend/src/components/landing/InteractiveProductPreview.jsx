import React, { useState } from "react";
import {
    LayoutDashboard,
    BarChart2,
    TrendingUp,
    MessageSquare,
    Sparkles,
    Terminal
} from "lucide-react";
import { RevealBlock, SpotlightGlassCard } from "./LandingMotion";

const REGION_METRICS = {
    global: {
        label: "Global",
        arr: "$4.82M",
        arrDelta: "+18.4% YoY Growth",
        margin: "78.4%",
        marginDelta: "+3.2% vs Benchmark",
        ndr: "114.2%",
        ndrDelta: "+2.1% MoM Expansion",
        anomaly: "Low",
        anomalyDelta: "0 Critical Flagged",
        bars: [2.8, 3.1, 3.4, 3.7, 4.0, 4.2, 4.5, 4.82],
        finding:
            "Enterprise account expansions in North America contributed 68% of net new ARR additions. Month-to-month retention remains stable well above the 90% target."
    },
    na: {
        label: "North America",
        arr: "$3.14M",
        arrDelta: "+22.1% YoY Growth",
        margin: "81.2%",
        marginDelta: "+4.6% vs Benchmark",
        ndr: "118.6%",
        ndrDelta: "+3.0% MoM Expansion",
        anomaly: "Clean",
        anomalyDelta: "Variance within 1.2σ",
        bars: [1.7, 1.9, 2.1, 2.3, 2.5, 2.7, 2.95, 3.14],
        finding:
            "North America enterprise tiers accelerated adoption across Financial & Analytics workloads, lifting median expansion ACV by 24%."
    },
    emea: {
        label: "EMEA",
        arr: "$1.68M",
        arrDelta: "+14.8% YoY Growth",
        margin: "74.9%",
        marginDelta: "+2.4% vs Benchmark",
        ndr: "109.4%",
        ndrDelta: "+1.4% MoM Expansion",
        anomaly: "Low",
        anomalyDelta: "1 seasonal spike isolated",
        bars: [1.1, 1.2, 1.3, 1.4, 1.5, 1.5, 1.55, 1.68],
        finding:
            "EMEA compliance-ready isolated workspaces cut customer onboarding duration by 38% over Q2 cohorts."
    }
};

const CORR_PAIRS = [
    {
        id: "mrr",
        pair: "mrr_expansion • seat_count",
        r: "r = 0.89",
        tone: "text-violet-600 dark:text-violet-400",
        detail: "79.2% shared variance (p < 0.0001) across 24,800 enterprise cohorts."
    },
    {
        id: "churn",
        pair: "contract_length • churn_risk",
        r: "r = -0.78",
        tone: "text-sky-600 dark:text-sky-400",
        detail: "Multi-year terms reduce early churn probability by 6.4x vs monthly plans."
    },
    {
        id: "nps",
        pair: "nps_score • upsell_propensity",
        r: "r = 0.72",
        tone: "text-emerald-600 dark:text-emerald-400",
        detail: "Accounts scoring 9+ NPS convert into Predictive Studio add-ons within 21 days."
    }
];

const MODEL_LEADERBOARD = [
    {
        name: "1. XGBoost Regressor (Tuned)",
        summary: "R² = 0.962 • RMSE = 2.41k",
        folds: "5-Fold CV Mean: 0.958 ± 0.004",
        latency: "14ms inference"
    },
    {
        name: "2. Random Forest Regressor",
        summary: "R² = 0.941 • RMSE = 3.12k",
        folds: "5-Fold CV Mean: 0.936 ± 0.007",
        latency: "19ms inference"
    },
    {
        name: "3. Ridge Regularized Regression",
        summary: "R² = 0.884 • RMSE = 4.88k",
        folds: "5-Fold CV Mean: 0.880 ± 0.009",
        latency: "3ms inference"
    }
];

const CHAT_THREADS = [
    {
        question: "Which customer industry segment has the fastest time-to-value?",
        answer: (
            <>
                <strong>FinTech and Developer Tooling</strong> segments achieve full adoption within{" "}
                <strong>14.2 days</strong> on average (vs 38.6 days for Healthcare).
            </>
        ),
        sql: "SELECT industry, AVG(days_to_activation) AS avg_ttv FROM onboarding_events GROUP BY industry ORDER BY avg_ttv ASC;",
        source: "Computed via SQL group-by `industry` on 24,800 event logs."
    },
    {
        question: "Compare churn probability between self-serve vs workspace cohorts?",
        answer: (
            <>
                Teams collaborating on shared <strong>Workspace Explorations</strong> exhibit{" "}
                <strong>58% lower 60-day churn</strong> than single-user sessions.
            </>
        ),
        sql: "SELECT shared_workspace, ROUND(AVG(churn_60d) * 100, 2) AS churn_pct FROM tenant_cohorts GROUP BY shared_workspace;",
        source: "Evaluated deterministically via PostgreSQL cohort rollup."
    }
];

export default function InteractiveProductPreview() {
    const [activeTab, setActiveTab] = useState("overview");
    const [region, setRegion] = useState("global");
    const [hoveredBarIdx, setHoveredBarIdx] = useState(null);
    const [selectedCorrId, setSelectedCorrId] = useState("mrr");
    const [selectedModelIdx, setSelectedModelIdx] = useState(0);
    const [chatIdx, setChatIdx] = useState(0);
    const [showChatSql, setShowChatSql] = useState(false);

    const tabs = [
        { id: "overview", label: "Executive Overview", icon: LayoutDashboard },
        { id: "eda", label: "Diagnostic EDA", icon: BarChart2 },
        { id: "predict", label: "Predictive Studio", icon: TrendingUp },
        { id: "chat", label: "Ask Sightloom AI", icon: MessageSquare }
    ];

    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug"];
    const activeRegion = REGION_METRICS[region];
    const activeCorr = CORR_PAIRS.find((c) => c.id === selectedCorrId) || CORR_PAIRS[0];
    const activeModel = MODEL_LEADERBOARD[selectedModelIdx];
    const activeChat = CHAT_THREADS[chatIdx];

    return (
        <section
            id="preview"
            className="py-16 sm:py-24 md:py-28 scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Section Header */}
                <RevealBlock className="text-center max-w-3xl mx-auto space-y-4 mb-14 sm:mb-20">
                    <div className="inline-flex items-center gap-2 text-xs font-mono font-medium tracking-widest uppercase text-neutral-500 dark:text-neutral-400 select-none">
                        <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                        <span>WORKSPACE EXPERIENCE</span>
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 dark:text-white">
                        Built for rigorous analytical depth.
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        Experience the unified Sightloom workspace. Switch between analytical lenses to inspect how executive telemetry, automated EDA, and predictions collaborate.
                    </p>
                </RevealBlock>

                {/* Workspace Application Mockup Window */}
                <RevealBlock>
                    <SpotlightGlassCard accent="indigo">
                        {/* Window Titlebar */}
                        <div className="px-5 py-3.5 border-b border-neutral-200/60 dark:border-white/[0.06] bg-neutral-50/70 dark:bg-white/[0.025] flex items-center justify-between gap-4">
                            <div className="flex items-center gap-3">
                                <div className="flex items-center gap-1.5 select-none">
                                    <span className="w-3 h-3 rounded-full bg-neutral-300 dark:bg-white/15" />
                                    <span className="w-3 h-3 rounded-full bg-neutral-300 dark:bg-white/15" />
                                    <span className="w-3 h-3 rounded-full bg-neutral-300 dark:bg-white/15" />
                                </div>

                                <span className="text-neutral-300 dark:text-white/15 text-xs">|</span>

                                <div className="text-xs font-mono text-neutral-600 dark:text-neutral-400 flex items-center gap-2">
                                    <span className="font-semibold text-neutral-900 dark:text-white">Sightloom Workspace</span>
                                    <span className="text-neutral-400 dark:text-neutral-600">/</span>
                                    <span className="text-sky-600 dark:text-sky-400">global_saas_metrics_q3.csv</span>
                                </div>
                            </div>

                            <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-neutral-500">
                                <span className="text-[10px] tracking-wider">SHA-256 VERIFIED</span>
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            </div>
                        </div>

                        {/* Window Subheader & Tab Navigation */}
                        <div className="px-5 py-3 border-b border-neutral-200/60 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-1 py-0.5">
                                {tabs.map((tab) => {
                                    const TabIcon = tab.icon;
                                    const isActive = activeTab === tab.id;

                                    return (
                                        <button
                                            key={tab.id}
                                            type="button"
                                            onClick={() => setActiveTab(tab.id)}
                                            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                                isActive
                                                    ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 font-semibold shadow-sm"
                                                    : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-950/[0.04] dark:hover:bg-white/[0.06]"
                                            }`}
                                        >
                                            <TabIcon className="w-3.5 h-3.5" />
                                            <span>{tab.label}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {activeTab === "overview" ? (
                                <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-950/[0.04] dark:bg-white/[0.04] text-[11px] font-mono">
                                    {Object.keys(REGION_METRICS).map((rKey) => (
                                        <button
                                            key={rKey}
                                            type="button"
                                            onClick={() => setRegion(rKey)}
                                            className={`px-2.5 py-0.5 rounded-lg transition cursor-pointer ${
                                                region === rKey
                                                    ? "bg-white dark:bg-white/[0.14] text-neutral-950 dark:text-white font-semibold"
                                                    : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
                                            }`}
                                        >
                                            {REGION_METRICS[rKey].label}
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <div className="hidden md:flex items-center gap-2 text-xs text-neutral-500 font-mono">
                                    <span>Status: Ready</span>
                                </div>
                            )}
                        </div>

                        {/* Active Tab View Body */}
                        <div className="p-6 sm:p-8 bg-neutral-50/40 dark:bg-white/[0.015] min-h-[380px]">
                            {/* TAB 1: EXECUTIVE OVERVIEW */}
                            {activeTab === "overview" && (
                                <div className="space-y-6 animate-landing-enter">
                                    {/* 4 KPI Metric Cards */}
                                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                        <div className="p-4 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-1 transition-colors hover:border-sky-500/35">
                                            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Annual Recurring Revenue</div>
                                            <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">{activeRegion.arr}</div>
                                            <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{activeRegion.arrDelta}</div>
                                        </div>
                                        <div className="p-4 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-1 transition-colors hover:border-sky-500/35">
                                            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Gross Margin Yield</div>
                                            <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">{activeRegion.margin}</div>
                                            <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{activeRegion.marginDelta}</div>
                                        </div>
                                        <div className="p-4 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-1 transition-colors hover:border-sky-500/35">
                                            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Net Retention (NDR)</div>
                                            <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">{activeRegion.ndr}</div>
                                            <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{activeRegion.ndrDelta}</div>
                                        </div>
                                        <div className="p-4 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-1 transition-colors hover:border-sky-500/35">
                                            <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Anomaly Severity</div>
                                            <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">{activeRegion.anomaly}</div>
                                            <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">{activeRegion.anomalyDelta}</div>
                                        </div>
                                    </div>

                                    {/* Chart Area & Finding Split */}
                                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                        {/* Interactive Hoverable Monthly ARR Chart */}
                                        <div className="lg:col-span-8 p-5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-3">
                                            <div className="flex items-center justify-between text-xs">
                                                <span className="font-semibold text-neutral-900 dark:text-white">
                                                    Monthly ARR Trajectory ({activeRegion.label})
                                                </span>
                                                <span className="font-mono text-sky-600 dark:text-sky-400">
                                                    {hoveredBarIdx !== null
                                                        ? `${months[hoveredBarIdx]}: $${activeRegion.bars[hoveredBarIdx].toFixed(2)}M`
                                                        : "Hover bars to inspect"}
                                                </span>
                                            </div>
                                            <div className="h-40 flex items-end justify-between gap-3 pt-4 border-b border-neutral-200/70 dark:border-white/[0.07]">
                                                {activeRegion.bars.map((v, i) => (
                                                    <div
                                                        key={i}
                                                        onMouseEnter={() => setHoveredBarIdx(i)}
                                                        onMouseLeave={() => setHoveredBarIdx(null)}
                                                        className="flex-1 flex flex-col justify-end items-center h-full cursor-pointer group"
                                                    >
                                                        <div
                                                            style={{ height: `${(v / 5.2) * 100}%` }}
                                                            className={`w-full max-w-[32px] rounded-t-lg transition-[height,background-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                                                hoveredBarIdx === i
                                                                    ? "bg-sky-400 dark:bg-sky-300"
                                                                    : "bg-sky-600 dark:bg-sky-500/85 group-hover:bg-sky-400"
                                                            }`}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                            <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                                                {months.map((m) => (
                                                    <span key={m}>{m}</span>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Executive Finding Note */}
                                        <div className="lg:col-span-4 p-5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] flex flex-col justify-between space-y-4">
                                            <div className="space-y-2">
                                                <div className="flex items-center gap-2 text-xs font-bold text-sky-700 dark:text-sky-400 uppercase tracking-wider font-mono">
                                                    <Sparkles className="w-3.5 h-3.5" />
                                                    <span>Executive Finding</span>
                                                </div>
                                                <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed font-normal">
                                                    {activeRegion.finding}
                                                </p>
                                            </div>

                                            <div className="pt-3 border-t border-neutral-200/60 dark:border-white/[0.06] text-[11px] font-mono text-neutral-500">
                                                Calibrated via 24,800 records
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 2: DIAGNOSTIC EDA */}
                            {activeTab === "eda" && (
                                <div className="space-y-6 animate-landing-enter">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        {/* Interactive Correlation Matrix Card */}
                                        <div className="p-5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-3">
                                            <div className="text-xs font-bold text-neutral-900 dark:text-white flex items-center justify-between">
                                                <span>Correlation Matrix (Click Pair to Inspect)</span>
                                                <span className="text-[10px] font-mono text-neutral-400">Pearson r</span>
                                            </div>
                                            <div className="space-y-2 text-xs font-mono">
                                                {CORR_PAIRS.map((item) => {
                                                    const isSelected = selectedCorrId === item.id;
                                                    return (
                                                        <button
                                                            key={item.id}
                                                            type="button"
                                                            onClick={() => setSelectedCorrId(item.id)}
                                                            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                                                isSelected
                                                                    ? "bg-sky-500/10 border-sky-400/50 dark:border-sky-400/35"
                                                                    : "bg-neutral-50/80 dark:bg-white/[0.03] border-transparent hover:border-neutral-300 dark:hover:border-white/[0.12]"
                                                            }`}
                                                        >
                                                            <span className="text-neutral-800 dark:text-neutral-200">{item.pair}</span>
                                                            <span className={`font-bold ${item.tone}`}>{item.r}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            <div className="p-2.5 rounded-xl bg-neutral-100/70 dark:bg-white/[0.04] text-[11px] font-sans text-neutral-600 dark:text-neutral-300">
                                                {activeCorr.detail}
                                            </div>
                                        </div>

                                        {/* Outlier Diagnostics */}
                                        <div className="p-5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-3">
                                            <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                                Outlier &amp; Skewness Diagnostics
                                            </div>
                                            <div className="space-y-2 text-xs font-mono">
                                                <div className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50/80 dark:bg-white/[0.04]">
                                                    <span>transaction_size (IQR Method)</span>
                                                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">2 mild outliers</span>
                                                </div>
                                                <div className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50/80 dark:bg-white/[0.04]">
                                                    <span>api_latency (Z-Score &gt; 3.0)</span>
                                                    <span className="text-neutral-500">0 extreme anomalies</span>
                                                </div>
                                                <div className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50/80 dark:bg-white/[0.04]">
                                                    <span>distribution_skew (Fisher-Pearson)</span>
                                                    <span className="text-violet-600 dark:text-violet-400">0.14 (near-normal)</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 3: PREDICTIVE STUDIO */}
                            {activeTab === "predict" && (
                                <div className="space-y-5 animate-landing-enter">
                                    <div className="p-5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-4">
                                        <div className="flex items-center justify-between">
                                            <div>
                                                <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                                    Model Evaluation Leaderboard (Click to Inspect)
                                                </div>
                                                <div className="text-[11px] text-neutral-500">Automated 5-fold cross validation</div>
                                            </div>
                                            <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-mono font-semibold">
                                                Best: XGBoost
                                            </span>
                                        </div>

                                        <div className="space-y-2 text-xs font-mono">
                                            {MODEL_LEADERBOARD.map((mdl, idx) => {
                                                const isPicked = selectedModelIdx === idx;
                                                return (
                                                    <button
                                                        key={mdl.name}
                                                        type="button"
                                                        onClick={() => setSelectedModelIdx(idx)}
                                                        className={`w-full p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-left transition cursor-pointer ${
                                                            isPicked
                                                                ? "bg-violet-500/10 border-violet-400/50 dark:border-violet-400/35 text-neutral-950 dark:text-white"
                                                                : "bg-neutral-50/70 dark:bg-white/[0.025] border-transparent text-neutral-600 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-white/[0.12]"
                                                        }`}
                                                    >
                                                        <span className="font-semibold">{mdl.name}</span>
                                                        <span className={isPicked ? "text-violet-600 dark:text-violet-400 font-bold" : ""}>
                                                            {mdl.summary}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="p-3 rounded-xl bg-neutral-100/80 dark:bg-white/[0.04] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-neutral-600 dark:text-neutral-300">
                                            <span>{activeModel.folds}</span>
                                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{activeModel.latency}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* TAB 4: ASK SIGHTLOOM */}
                            {activeTab === "chat" && (
                                <div className="space-y-4 animate-landing-enter">
                                    <div className="p-5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-white/80 dark:bg-white/[0.03] space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="flex items-center gap-2 text-xs font-mono font-semibold text-neutral-500">
                                                <span className="w-2 h-2 rounded-full bg-violet-600" />
                                                <span>CONVERSATIONAL ANALYTIC SESSION</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                {CHAT_THREADS.map((t, i) => (
                                                    <button
                                                        key={i}
                                                        type="button"
                                                        onClick={() => setChatIdx(i)}
                                                        className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition cursor-pointer ${
                                                            chatIdx === i
                                                                ? "bg-violet-600 text-white"
                                                                : "bg-neutral-100 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300"
                                                        }`}
                                                    >
                                                        Prompt 0{i + 1}
                                                    </button>
                                                ))}
                                                <button
                                                    type="button"
                                                    onClick={() => setShowChatSql((s) => !s)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-neutral-200/70 dark:border-white/[0.10] text-[11px] font-mono text-neutral-600 dark:text-neutral-300 cursor-pointer"
                                                >
                                                    <Terminal className="w-3 h-3" />
                                                    <span>{showChatSql ? "Hide SQL" : "View SQL"}</span>
                                                </button>
                                            </div>
                                        </div>

                                        <div className="p-3.5 rounded-xl bg-neutral-100/80 dark:bg-white/[0.04] text-xs font-medium text-neutral-900 dark:text-neutral-100">
                                            "{activeChat.question}"
                                        </div>

                                        {showChatSql && (
                                            <div className="p-3 rounded-xl bg-neutral-950 text-emerald-300 font-mono text-[11px] overflow-x-auto no-scrollbar border border-white/[0.08]">
                                                {activeChat.sql}
                                            </div>
                                        )}

                                        <div className="p-3.5 rounded-xl bg-violet-500/10 dark:bg-violet-500/12 border border-violet-300/50 dark:border-violet-400/20 text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed space-y-2">
                                            <p>{activeChat.answer}</p>
                                            <div className="font-mono text-[11px] text-violet-700 dark:text-violet-400">
                                                {activeChat.source}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </SpotlightGlassCard>
                </RevealBlock>
            </div>
        </section>
    );
}
