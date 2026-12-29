import React from "react";

function getDivergenceBadge(divergence) {
    const d = divergence?.toLowerCase() || "";
    if (d.includes("quality")) {
        return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30";
    }
    if (d.includes("legitimate") || d.includes("high-value")) {
        return "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30";
    }
    return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30";
}

export default function AnomalyDiagnostics({ advancedEda, anomalies: legacyAnomalies, loading }) {
    const anomalies = advancedEda?.anomalies || legacyAnomalies || [];

    if (loading) return null;
    if (!anomalies || anomalies.length === 0) {
        return null;
    }

    return (
        <section className="mb-10">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-neutral-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-neutral-950 dark:text-white tracking-tight flex items-center gap-2">
                        <span>AI Anomaly Diagnostics</span>
                        <span className="rounded-full bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20 px-2.5 py-0.5 text-xs font-semibold">
                            {anomalies.length} Flagged
                        </span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-slate-400 font-normal">
                        Evaluates extreme tail divergence and distinguishes true statistical outliers from data-quality defects.
                    </p>
                </div>
            </div>

            {/* Diagnostics Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {anomalies.map((anom, idx) => (
                    <div
                        key={idx}
                        className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm transition-all hover:border-neutral-300 dark:hover:border-slate-700/80 hover:shadow-md"
                    >
                        {/* Header badge & ID */}
                        <div className="flex items-center justify-between gap-2 mb-3">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold border ${getDivergenceBadge(anom.nature_of_divergence)}`}>
                                {anom.nature_of_divergence}
                            </span>
                            <span className="font-mono text-[10px] text-neutral-600 dark:text-slate-400 bg-neutral-100 dark:bg-slate-800 px-2 py-0.5 rounded border border-neutral-200 dark:border-slate-700">
                                Ref: {anom.insight_id}
                            </span>
                        </div>

                        {/* Explanation */}
                        <p className="text-sm text-neutral-800 dark:text-slate-200 leading-relaxed mb-4 font-normal">
                            {anom.explanation}
                        </p>

                        {/* Diagnostic Steps */}
                        {anom.investigation_steps && anom.investigation_steps.length > 0 && (
                            <div className="rounded-xl bg-neutral-50 dark:bg-slate-950/60 p-3.5 border border-neutral-200 dark:border-slate-800/80">
                                <h4 className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-slate-400 mb-2">
                                    Recommended Investigation Steps
                                </h4>
                                <ul className="space-y-1.5 text-xs text-neutral-700 dark:text-slate-300">
                                    {anom.investigation_steps.map((step, sIdx) => (
                                        <li key={sIdx} className="flex items-start gap-2">
                                            <span className="text-violet-600 dark:text-indigo-400 font-bold">•</span>
                                            <span>{step}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </section>
    );
}
