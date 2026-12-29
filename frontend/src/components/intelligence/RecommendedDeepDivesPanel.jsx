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
        <div className="p-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] space-y-3">
            <h4 className="text-sm font-semibold text-[var(--text)]">
                Recommended Next Investigations
            </h4>

            {recommendations.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {recommendations.map((rec) => (
                        <div
                            key={rec.id}
                            className="p-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1.5 flex flex-col justify-between"
                        >
                            <div className="space-y-1">
                                <div className="text-xs font-semibold text-[var(--text)]">{rec.title}</div>
                                <div className="text-[11px] text-[var(--text-muted)]">{rec.reason || rec.expected_analytical_value}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 pt-1">
                                <button
                                    type="button"
                                    onClick={() => onNavigateTab?.(mapOpToTab(rec))}
                                    className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                                >
                                    <ArrowUpRight size={12} />
                                    Open view
                                </button>
                                {onAskFollowUp && rec.follow_up_question && (
                                    <button
                                        type="button"
                                        onClick={() => onAskFollowUp(rec.follow_up_question)}
                                        className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent)] hover:underline cursor-pointer"
                                    >
                                        <MessageSquare size={12} />
                                        Ask Sightloom
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {suggestedQuestions.length > 0 && (
                <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] font-mono text-[var(--text-faint)] uppercase">
                        Suggested Follow-Up Questions
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {suggestedQuestions.map((q, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => onAskFollowUp?.(q)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] hover:border-[var(--accent)] text-[11px] text-[var(--text)] cursor-pointer text-left"
                            >
                                <MessageSquare size={11} className="text-[var(--accent)] shrink-0" />
                                <span>{q}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
