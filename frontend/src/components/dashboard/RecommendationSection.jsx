import React from "react";

function getPriorityBadge(priority) {
    switch (priority?.toLowerCase()) {
        case "high":
            return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30";
        case "medium":
            return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30";
        default:
            return "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30";
    }
}

export default function RecommendationSection({ recommendations = [], onSelectInsight, loading }) {
    if (loading) return null;
    if (!recommendations || recommendations.length === 0) return null;

    return (
        <section className="mb-10">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-neutral-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-neutral-950 dark:text-white tracking-tight flex items-center gap-2">
                        <span>Actionable AI Recommendations</span>
                        <span className="rounded-full bg-violet-500/10 text-violet-700 dark:text-indigo-400 border border-violet-500/20 px-2.5 py-0.5 text-xs font-semibold">
                            {recommendations.length} Actions
                        </span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-slate-400 font-normal">
                        Evidence-grounded exploratory, data-cleaning, and modeling next steps synthesized by AI.
                    </p>
                </div>
            </div>

            {/* Recommendations Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {recommendations.map((rec, idx) => (
                    <div
                        key={idx}
                        className="flex flex-col justify-between rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm transition-all hover:border-neutral-300 dark:hover:border-slate-700 hover:shadow-md"
                    >
                        <div>
                            {/* Priority & Confidence */}
                            <div className="flex items-center justify-between gap-2 mb-3">
                                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold border ${getPriorityBadge(rec.priority)} uppercase tracking-wider`}>
                                    Priority: {rec.priority}
                                </span>
                                <span className="text-[11px] text-neutral-600 dark:text-slate-400 capitalize">
                                    Confidence: <strong className="text-neutral-900 dark:text-slate-200">{rec.confidence}</strong>
                                </span>
                            </div>

                            {/* Title */}
                            <h3 className="text-base font-bold text-neutral-950 dark:text-white tracking-tight mb-2 leading-snug">
                                {rec.title}
                            </h3>

                            {/* Suggested Action */}
                            <div className="rounded-xl bg-violet-50/70 dark:bg-indigo-950/20 p-3.5 border border-violet-200 dark:border-indigo-900/30 mb-3">
                                <span className="text-[10px] uppercase font-bold text-violet-700 dark:text-indigo-400 block mb-1">
                                    Recommended Action
                                </span>
                                <p className="text-xs text-neutral-800 dark:text-indigo-200 leading-relaxed font-medium">
                                    {rec.suggested_action}
                                </p>
                            </div>

                            {/* Expected Benefit */}
                            {rec.expected_benefit && (
                                <div className="mb-3 text-xs text-neutral-700 dark:text-slate-300 leading-relaxed font-normal">
                                    <strong className="text-neutral-500 dark:text-slate-400 text-[10px] uppercase block mb-0.5 font-semibold">
                                        Expected Analytical Benefit:
                                    </strong>
                                    {rec.expected_benefit}
                                </div>
                            )}

                            {/* Supporting Insight references */}
                            {rec.supporting_insight_ids && rec.supporting_insight_ids.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5 mb-3">
                                    <span className="text-[10px] uppercase font-bold text-neutral-500 dark:text-slate-500">
                                        Grounded in:
                                    </span>
                                    {rec.supporting_insight_ids.map((id, sIdx) => (
                                        <button
                                            key={sIdx}
                                            type="button"
                                            onClick={() => onSelectInsight && onSelectInsight(id)}
                                            className="font-mono text-[10px] font-semibold text-violet-700 dark:text-indigo-400 bg-neutral-100 dark:bg-slate-800/80 hover:bg-neutral-200 dark:hover:bg-slate-700 px-2 py-0.5 rounded border border-neutral-200 dark:border-slate-700/60 transition-colors cursor-pointer"
                                            title="View backing statistical evidence"
                                        >
                                            #{id}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Limitations Footer */}
                        {rec.limitations && rec.limitations.length > 0 && (
                            <div className="pt-3 border-t border-neutral-100 dark:border-slate-800/60 text-[11px] text-neutral-500 dark:text-slate-500 italic">
                                <strong>Caveat: </strong>
                                {rec.limitations[0]}
                            </div>
                        )}
                    </div>
                ))}
            </div>
        </section>
    );
}
