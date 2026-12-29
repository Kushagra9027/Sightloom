import React from "react";
import { Sparkles, ShieldCheck, AlertTriangle, Info } from "lucide-react";
import AIStatus from "./AIStatus";

export default function ExecutiveSummary({ aiData, loading }) {
    if (loading) {
        return null; // Handled by LoadingSkeleton
    }

    if (!aiData) {
        return null;
    }

    const isAvailable = aiData.status === "success" && aiData.executive_summary;
    const summary = aiData.executive_summary;

    if (!isAvailable) {
        return (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-900/40 bg-amber-50/80 dark:bg-gradient-to-r dark:from-amber-950/30 dark:to-slate-900/60 p-6 mb-8 text-neutral-800 dark:text-slate-300">
                <div className="flex items-center gap-3">
                    <span className="flex h-3 w-3 rounded-full bg-amber-500"></span>
                    <h3 className="text-base font-bold text-amber-900 dark:text-amber-200">AI Intelligence Mode Status</h3>
                </div>
                <p className="mt-2 text-sm text-neutral-700 dark:text-slate-400 leading-relaxed font-normal">
                    {aiData.fallback_message || "AI analysis is currently operating in offline mode. All verified deterministic statistical findings remain 100% active and accurate below."}
                </p>
            </div>
        );
    }

    return (
        <section className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-indigo-900/40 bg-white dark:bg-gradient-to-b dark:from-slate-900/90 dark:via-slate-900/80 dark:to-slate-950 p-6 md:p-8 shadow-sm dark:shadow-xl dark:shadow-indigo-950/20 mb-8 transition-all">
            {/* Subtle corner glow */}
            <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-violet-500/10 blur-3xl"></div>

            {/* Header bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-slate-800/80">
                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 rounded-full bg-violet-500/10 dark:bg-indigo-500/10 px-3.5 py-1 text-xs font-semibold text-violet-700 dark:text-indigo-400 border border-violet-500/20 dark:border-indigo-500/20">
                        <Sparkles className="w-3.5 h-3.5" />
                        Sightloom Executive Intelligence
                    </div>
                    {summary.overall_condition && (
                        <span className="rounded-full bg-neutral-100 dark:bg-slate-800/80 px-3 py-1 text-xs font-medium text-neutral-700 dark:text-slate-300 border border-neutral-200 dark:border-slate-700/60">
                            {summary.overall_condition}
                        </span>
                    )}
                </div>

                <AIStatus
                    status={aiData.status}
                    isCached={aiData.is_cached}
                    modelUsed={aiData.model_used}
                    executionTimeMs={aiData.execution_time_ms}
                />
            </div>

            {/* Headline */}
            <div className="mt-5">
                <h2 className="text-xl md:text-2xl font-bold tracking-tight text-neutral-950 dark:text-white leading-snug">
                    {summary.headline}
                </h2>
            </div>

            {/* Key Findings */}
            {summary.key_findings && summary.key_findings.length > 0 && (
                <div className="mt-6 space-y-2.5">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-slate-400">
                        Key Statistical Findings
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        {summary.key_findings.map((finding, idx) => (
                            <div
                                key={idx}
                                className="flex items-start gap-2.5 rounded-xl bg-neutral-50 dark:bg-slate-800/40 p-3 border border-neutral-200 dark:border-slate-800"
                            >
                                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-violet-500/10 dark:bg-indigo-500/10 text-violet-700 dark:text-indigo-400 text-xs mt-0.5">
                                    •
                                </span>
                                <span className="text-xs sm:text-sm text-neutral-800 dark:text-slate-300 leading-relaxed font-medium">
                                    {finding}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Assessment & Operational Insights Grid */}
            <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Data Quality Assessment */}
                <div className="rounded-xl border border-neutral-200 dark:border-slate-800 bg-neutral-50/60 dark:bg-slate-900/60 p-4 flex flex-col justify-between">
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-slate-400 flex items-center gap-1.5 mb-2">
                            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                            Data Health Assessment
                        </h4>
                        <p className="text-xs text-neutral-700 dark:text-slate-300 leading-relaxed">
                            {summary.data_quality_assessment}
                        </p>
                    </div>
                </div>

                {/* Operational Risks */}
                <div className="rounded-xl border border-neutral-200 dark:border-slate-800 bg-neutral-50/60 dark:bg-slate-900/60 p-4 flex flex-col justify-between">
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-slate-400 flex items-center gap-1.5 mb-2">
                            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                            Observational Risks
                        </h4>
                        {summary.operational_risks && summary.operational_risks.length > 0 ? (
                            <ul className="space-y-1 text-xs text-neutral-700 dark:text-slate-300">
                                {summary.operational_risks.map((risk, idx) => (
                                    <li key={idx} className="flex items-start gap-1.5">
                                        <span className="text-amber-500">•</span>
                                        <span>{risk}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-neutral-500 dark:text-slate-400">
                                No major operational risks identified.
                            </p>
                        )}
                    </div>
                </div>

                {/* Methodological Limitations */}
                <div className="rounded-xl border border-neutral-200 dark:border-slate-800 bg-neutral-50/60 dark:bg-slate-900/60 p-4 flex flex-col justify-between">
                    <div>
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-slate-400 flex items-center gap-1.5 mb-2">
                            <Info className="w-4 h-4 text-violet-600 dark:text-indigo-400" />
                            Methodological Cautions
                        </h4>
                        {summary.methodological_limitations && summary.methodological_limitations.length > 0 ? (
                            <ul className="space-y-1 text-xs text-neutral-700 dark:text-slate-300">
                                {summary.methodological_limitations.map((lim, idx) => (
                                    <li key={idx} className="flex items-start gap-1.5">
                                        <span className="text-violet-500 dark:text-indigo-400">•</span>
                                        <span>{lim}</span>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-neutral-500 dark:text-slate-400">
                                Non-causal cross-sectional observation.
                            </p>
                        )}
                    </div>
                </div>
            </div>

            {/* Suggested Next Steps */}
            {summary.suggested_next_steps && summary.suggested_next_steps.length > 0 && (
                <div className="mt-6 pt-5 border-t border-neutral-200 dark:border-slate-800/80">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-600 dark:text-slate-400 mb-3">
                        Recommended Analytical Next Steps
                    </h4>
                    <div className="flex flex-wrap gap-2">
                        {summary.suggested_next_steps.map((step, idx) => (
                            <div
                                key={idx}
                                className="flex items-center gap-2 rounded-xl bg-violet-50 dark:bg-indigo-950/40 px-3 py-1.5 border border-violet-200 dark:border-indigo-900/50 text-xs text-violet-800 dark:text-indigo-200 font-medium"
                            >
                                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-violet-600 dark:bg-indigo-600 text-white text-[10px] font-bold">
                                    {idx + 1}
                                </span>
                                {step}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
