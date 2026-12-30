import React from "react";
import { MessageSquare, ArrowUpRight } from "lucide-react";

export default function RecommendedDeepDivesPanel({
    recommendations = [],
    suggestedQuestions = [],
    onNavigateTab,
    onAskFollowUp
}) {
    if (!recommendations.length && !suggestedQuestions.length) return null;

    const mapOpToTab = (rec) => {
        if (rec?.explorations_tab) return rec.explorations_tab;
        const op = rec?.operation;
        if (op === "temporal_trend") return "trends";
        if (op === "scatter_relationship" || op === "correlation_association" || op === "cross_tabulation") return "relationships";
        if (op === "group_comparison") return "comparisons";
        if (op === "data_quality_audit") return "quality";
        return "distributions";
    };

    return (
        <div className="p-5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] space-y-4">
            <div className="space-y-0.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                    Next Steps
                </div>
                <h4 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                    Recommended Deep Dives
                </h4>
            </div>

            {recommendations.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {recommendations.map((rec) => (
                        <div
                            key={rec.id}
                            className="p-4 rounded-xl border border-neutral-200/75 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] hover:border-[var(--accent)]/40 transition-colors space-y-2 flex flex-col justify-between"
                        >
                            <div className="space-y-1">
                                <div className="text-[14px] font-semibold text-[var(--text)] tracking-[-0.01em]">{rec.title}</div>
                                <div className="text-[13px] text-[var(--text-muted)] leading-relaxed">{rec.reason || rec.expected_analytical_value}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-4 pt-1.5 border-t border-neutral-200/60 dark:border-white/[0.06]">
                                <button
                                    type="button"
                                    onClick={() => onNavigateTab?.(mapOpToTab(rec))}
                                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer transition-colors"
                                >
                                    <ArrowUpRight size={13} />
                                    Open view
                                </button>
                                {onAskFollowUp && rec.follow_up_question && (
                                    <button
                                        type="button"
                                        onClick={() => onAskFollowUp(rec.follow_up_question)}
                                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                    >
                                        <MessageSquare size={13} />
                                        Ask Sightloom
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {suggestedQuestions.length > 0 && (
                <div className="pt-2 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-faint)]">
                        Suggested Follow-Up Questions
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {suggestedQuestions.map((q, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => onAskFollowUp?.(q)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-neutral-200/80 dark:border-white/[0.09] bg-neutral-100/70 dark:bg-white/[0.04] hover:border-[var(--accent)]/60 text-[12.5px] text-[var(--text)] cursor-pointer text-left transition-all"
                            >
                                <MessageSquare size={12} className="text-[var(--accent)] shrink-0" />
                                <span>{q}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
