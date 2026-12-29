import React, { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

function getSeverityBadge(severity) {
    switch (severity?.toLowerCase()) {
        case "critical":
            return "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30";
        case "high":
            return "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30";
        case "medium":
            return "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30";
        case "low":
            return "bg-neutral-500/10 text-neutral-600 dark:text-slate-400 border-neutral-500/30";
        default:
            return "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/30";
    }
}

function getCategoryColor(category) {
    switch (category?.toLowerCase()) {
        case "data quality":
            return "text-amber-600 dark:text-amber-400";
        case "distribution":
            return "text-sky-600 dark:text-cyan-400";
        case "anomaly":
            return "text-rose-600 dark:text-rose-400";
        case "correlation":
            return "text-emerald-600 dark:text-emerald-400";
        case "temporal":
            return "text-violet-600 dark:text-indigo-400";
        case "categorical":
            return "text-purple-600 dark:text-purple-400";
        case "relationship":
            return "text-pink-600 dark:text-pink-400";
        default:
            return "text-neutral-600 dark:text-slate-400";
    }
}

export default function InsightCard({ insight }) {
    const [expanded, setExpanded] = useState(false);

    if (!insight) return null;

    const {
        category,
        title,
        description,
        severity,
        importance_score,
        confidence,
        evidence = {},
        affected_columns = [],
        limitations = [],
        recommended_action
    } = insight;

    return (
        <div className="flex flex-col justify-between rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 shadow-sm transition-all hover:border-neutral-300 dark:hover:border-slate-700/80 hover:shadow-md">
            <div>
                {/* Header: Category, Severity, Score */}
                <div className="flex items-center justify-between gap-2 mb-3">
                    <span className={`text-xs font-bold uppercase tracking-wider ${getCategoryColor(category)}`}>
                        {category}
                    </span>

                    <div className="flex items-center gap-2">
                        {confidence && (
                            <span className="text-[10px] text-neutral-500 dark:text-slate-500 uppercase font-semibold">
                                {confidence} conf
                            </span>
                        )}
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${getSeverityBadge(severity)} uppercase tracking-wider`}>
                            {severity}
                        </span>
                        <div
                            className="flex items-center gap-1 bg-neutral-100 dark:bg-slate-800/80 rounded-full px-2 py-0.5 text-[11px] text-neutral-800 dark:text-slate-300 border border-neutral-200 dark:border-slate-700/60 font-medium"
                            title="Analytical Importance Score (0-100)"
                        >
                            <span className="font-bold text-neutral-950 dark:text-white">{importance_score}</span>
                            <span className="text-[9px] text-neutral-400 dark:text-slate-500">/100</span>
                        </div>
                    </div>
                </div>

                {/* Title */}
                <h3 className="text-sm sm:text-base font-bold text-neutral-950 dark:text-white tracking-tight leading-snug mb-2">
                    {title}
                </h3>

                {/* Description */}
                <p className="text-xs text-neutral-700 dark:text-slate-300 leading-relaxed mb-4 font-normal">
                    {description}
                </p>

                {/* Affected Columns */}
                {affected_columns.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 mb-4">
                        <span className="text-[10px] uppercase font-semibold text-neutral-500 dark:text-slate-500">
                            Columns:
                        </span>
                        {affected_columns.map((col, idx) => (
                            <span
                                key={idx}
                                className="rounded-md bg-neutral-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-neutral-800 dark:text-slate-300 border border-neutral-200 dark:border-slate-700/50"
                            >
                                {col}
                            </span>
                        ))}
                    </div>
                )}

                {/* Evidence Drawer Toggle */}
                {expanded && (
                    <div className="space-y-3 pt-3 border-t border-neutral-200 dark:border-slate-800 text-xs">
                        {evidence && Object.keys(evidence).length > 0 && (
                            <div className="rounded-xl bg-neutral-50 dark:bg-slate-950/70 p-3 border border-neutral-200 dark:border-slate-800 space-y-1 font-mono text-[11px]">
                                <div className="text-[10px] font-sans font-bold uppercase text-neutral-500 dark:text-slate-400 mb-1">
                                    Numerical Evidence:
                                </div>
                                {Object.entries(evidence).map(([k, v]) => (
                                    <div key={k} className="flex justify-between gap-2 text-neutral-800 dark:text-slate-300">
                                        <span className="text-neutral-500 dark:text-slate-500">{k}:</span>
                                        <span className="font-semibold text-neutral-950 dark:text-white">{String(v)}</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        {recommended_action && (
                            <div className="p-3 rounded-xl bg-violet-50/70 dark:bg-indigo-950/30 border border-violet-200 dark:border-indigo-900/40 text-xs text-violet-900 dark:text-indigo-200 leading-relaxed font-medium">
                                <strong className="block text-[10px] uppercase font-bold text-violet-700 dark:text-indigo-400 mb-0.5">
                                    Recommended Action:
                                </strong>
                                {recommended_action}
                            </div>
                        )}

                        {limitations.length > 0 && (
                            <div className="text-[11px] text-neutral-500 dark:text-slate-500 italic">
                                Limitation: {limitations.join(", ")}
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Expand / Collapse Action */}
            <div className="pt-3 border-t border-neutral-100 dark:border-slate-800/60 mt-3 flex items-center justify-between">
                <button
                    type="button"
                    onClick={() => setExpanded(!expanded)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-700 hover:text-neutral-950 dark:text-slate-400 dark:hover:text-white transition cursor-pointer"
                >
                    <span>{expanded ? "Hide Details" : "View Evidence & Action"}</span>
                    {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
            </div>
        </div>
    );
}
