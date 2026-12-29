import React, { useState } from "react";
import { 
    LayoutDashboard, 
    BarChart2, 
    TrendingUp, 
    MessageSquare, 
    Sparkles 
} from "lucide-react";

export default function InteractiveProductPreview() {
    const [activeTab, setActiveTab] = useState("overview");

    const tabs = [
        { id: "overview", label: "Executive Overview", icon: LayoutDashboard },
        { id: "eda", label: "Diagnostic EDA", icon: BarChart2 },
        { id: "predict", label: "Predictive Studio", icon: TrendingUp },
        { id: "chat", label: "Ask Sightloom AI", icon: MessageSquare }
    ];

    return (
        <section 
            id="preview" 
            className="py-16 sm:py-24 md:py-28 scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Section Header */}
                <div className="text-center max-w-3xl mx-auto space-y-4 mb-14 sm:mb-20">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-100 dark:bg-[#14151B] border border-neutral-300/80 dark:border-neutral-800 text-xs font-mono font-medium text-neutral-800 dark:text-neutral-300">
                        <span>WORKSPACE EXPERIENCE</span>
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 dark:text-white">
                        Built for rigorous analytical depth.
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        Experience the unified Sightloom workspace. Switch between analytical lenses to inspect how executive telemetry, automated EDA, and predictions collaborate.
                    </p>
                </div>

                {/* Workspace Application Mockup Window */}
                <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#101015] shadow-2xl overflow-hidden transition-all duration-300">
                    {/* Window Titlebar */}
                    <div className="px-5 py-3.5 border-b border-neutral-200/80 dark:border-neutral-800/80 bg-neutral-100/70 dark:bg-[#13141B] flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            {/* Window Dots */}
                            <div className="flex items-center gap-1.5 select-none">
                                <span className="w-3 h-3 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                                <span className="w-3 h-3 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                                <span className="w-3 h-3 rounded-full bg-neutral-300 dark:bg-neutral-700" />
                            </div>

                            <span className="text-neutral-300 dark:text-neutral-700 text-xs">|</span>

                            <div className="text-xs font-mono text-neutral-600 dark:text-neutral-400 flex items-center gap-2">
                                <span className="font-semibold text-neutral-900 dark:text-white">Sightloom Workspace</span>
                                <span className="text-neutral-400 dark:text-neutral-600">/</span>
                                <span className="text-violet-600 dark:text-violet-400">global_saas_metrics_q3.csv</span>
                            </div>
                        </div>

                        {/* Top Right Tool Badges */}
                        <div className="hidden sm:flex items-center gap-2 text-xs font-mono text-neutral-500">
                            <span className="px-2 py-0.5 rounded bg-neutral-200/60 dark:bg-neutral-800 text-[10px]">
                                SHA-256 VERIFIED
                            </span>
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        </div>
                    </div>

                    {/* Window Subheader & Tab Navigation */}
                    <div className="px-5 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#101015]">
                        <div className="flex items-center gap-1 overflow-x-auto py-1">
                            {tabs.map((tab) => {
                                const TabIcon = tab.icon;
                                const isActive = activeTab === tab.id;

                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                                            isActive
                                                ? "bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 font-semibold shadow-sm"
                                                : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800/60"
                                        }`}
                                    >
                                        <TabIcon className="w-3.5 h-3.5" />
                                        <span>{tab.label}</span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="hidden md:flex items-center gap-2 text-xs text-neutral-500 font-mono">
                            <span>Status: Ready</span>
                        </div>
                    </div>

                    {/* Active Tab View Body */}
                    <div className="p-6 sm:p-8 bg-neutral-50/50 dark:bg-[#0E0F14]/70 min-h-[380px]">
                        {/* TAB 1: EXECUTIVE OVERVIEW */}
                        {activeTab === "overview" && (
                            <div className="space-y-6 animate-landing-enter">
                                {/* 4 KPI Metric Cards */}
                                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-1">
                                        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Annual Recurring Revenue</div>
                                        <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">$4.82M</div>
                                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">+18.4% YoY Growth</div>
                                    </div>
                                    <div className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-1">
                                        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Gross Margin Yield</div>
                                        <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">78.4%</div>
                                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">+3.2% vs Benchmark</div>
                                    </div>
                                    <div className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-1">
                                        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Net Retention (NDR)</div>
                                        <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">114.2%</div>
                                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">+2.1% MoM Expansion</div>
                                    </div>
                                    <div className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-1">
                                        <div className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">Anomaly Severity</div>
                                        <div className="text-2xl font-black font-mono text-neutral-950 dark:text-white">Low</div>
                                        <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">0 Critical Flagged</div>
                                    </div>
                                </div>

                                {/* Chart Area & Finding Split */}
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                    {/* Mini Trend Chart */}
                                    <div className="lg:col-span-8 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-3">
                                        <div className="flex items-center justify-between text-xs">
                                            <span className="font-semibold text-neutral-900 dark:text-white">Monthly ARR Trajectory (USD Millions)</span>
                                            <span className="font-mono text-neutral-400">Actuals vs Plan</span>
                                        </div>
                                        <div className="h-40 flex items-end justify-between gap-3 pt-4 border-b border-neutral-200 dark:border-neutral-800">
                                            {[2.8, 3.1, 3.4, 3.7, 4.0, 4.2, 4.5, 4.82].map((v, i) => (
                                                <div key={i} className="flex-1 flex flex-col justify-end items-center h-full group">
                                                    <div 
                                                        style={{ height: `${(v / 5.2) * 100}%` }} 
                                                        className="w-full max-w-[32px] rounded-t-lg bg-neutral-900 dark:bg-violet-500 group-hover:bg-violet-600 transition-all duration-300" 
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                                            <span>Jan</span>
                                            <span>Feb</span>
                                            <span>Mar</span>
                                            <span>Apr</span>
                                            <span>May</span>
                                            <span>Jun</span>
                                            <span>Jul</span>
                                            <span>Aug</span>
                                        </div>
                                    </div>

                                    {/* Executive Finding Note */}
                                    <div className="lg:col-span-4 p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] flex flex-col justify-between space-y-4">
                                        <div className="space-y-2">
                                            <div className="flex items-center gap-2 text-xs font-bold text-violet-700 dark:text-violet-400 uppercase tracking-wider font-mono">
                                                <Sparkles className="w-3.5 h-3.5" />
                                                <span>Executive Finding</span>
                                            </div>
                                            <p className="text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed font-normal">
                                                Enterprise account expansions in North America contributed 68% of net new ARR additions. Month-to-month retention remains stable well above the 90% target.
                                            </p>
                                        </div>

                                        <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800/80 text-[11px] font-mono text-neutral-500">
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
                                    {/* Correlation Matrix Card */}
                                    <div className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-3">
                                        <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                            Correlation Matrix (Top Pairs)
                                        </div>
                                        <div className="space-y-2 text-xs font-mono">
                                            <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#191924]">
                                                <span>mrr_expansion &bull; seat_count</span>
                                                <span className="font-bold text-violet-600 dark:text-violet-400">r = 0.89</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#191924]">
                                                <span>contract_length &bull; churn_risk</span>
                                                <span className="font-bold text-sky-600 dark:text-sky-400">r = -0.78</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#191924]">
                                                <span>nps_score &bull; upsell_propensity</span>
                                                <span className="font-bold text-emerald-600 dark:text-emerald-400">r = 0.72</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Outlier Diagnostics */}
                                    <div className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-3">
                                        <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                            Outlier &amp; Skewness Diagnostics
                                        </div>
                                        <div className="space-y-2 text-xs font-mono">
                                            <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#191924]">
                                                <span>transaction_size (IQR Method)</span>
                                                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">2 mild outliers</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#191924]">
                                                <span>api_latency (Z-Score &gt; 3.0)</span>
                                                <span className="text-neutral-500">0 extreme anomalies</span>
                                            </div>
                                            <div className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-[#191924]">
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
                            <div className="space-y-6 animate-landing-enter">
                                <div className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-4">
                                    <div className="flex items-center justify-between">
                                        <div>
                                            <div className="text-xs font-bold text-neutral-900 dark:text-white">Model Evaluation Leaderboard</div>
                                            <div className="text-[11px] text-neutral-500">Automated 5-fold cross validation</div>
                                        </div>
                                        <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-mono font-semibold">
                                            Best: XGBoost
                                        </span>
                                    </div>

                                    <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs font-mono">
                                        <div className="py-2.5 flex items-center justify-between">
                                            <span className="font-semibold text-neutral-900 dark:text-white">1. XGBoost Regressor (Tuned)</span>
                                            <span className="text-violet-600 dark:text-violet-400 font-bold">R² = 0.962 &bull; RMSE = 2.41k</span>
                                        </div>
                                        <div className="py-2.5 flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                                            <span>2. Random Forest Regressor</span>
                                            <span>R² = 0.941 &bull; RMSE = 3.12k</span>
                                        </div>
                                        <div className="py-2.5 flex items-center justify-between text-neutral-600 dark:text-neutral-400">
                                            <span>3. Ridge Regularized Regression</span>
                                            <span>R² = 0.884 &bull; RMSE = 4.88k</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* TAB 4: ASK SIGHTLOOM */}
                        {activeTab === "chat" && (
                            <div className="space-y-4 animate-landing-enter">
                                <div className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#14151C] space-y-3">
                                    <div className="flex items-center gap-2 text-xs font-mono font-semibold text-neutral-500">
                                        <span className="w-2 h-2 rounded-full bg-violet-600" />
                                        <span>CONVERSATIONAL ANALYTIC SESSION</span>
                                    </div>

                                    <div className="p-3.5 rounded-xl bg-neutral-100 dark:bg-[#191924] text-xs font-medium text-neutral-900 dark:text-neutral-100">
                                        "Which customer industry segment has the fastest time-to-value?"
                                    </div>

                                    <div className="p-3.5 rounded-xl bg-violet-50 dark:bg-violet-950/20 border border-violet-200/60 dark:border-violet-800/40 text-xs text-neutral-800 dark:text-neutral-200 leading-relaxed space-y-2">
                                        <p>
                                            <strong>FinTech and Developer Tooling</strong> segments achieve full adoption within <strong>14.2 days</strong> on average (vs 38.6 days for Healthcare).
                                        </p>
                                        <div className="font-mono text-[11px] text-violet-700 dark:text-violet-400">
                                            Computed via SQL group-by `industry` on 24,800 event logs.
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}
