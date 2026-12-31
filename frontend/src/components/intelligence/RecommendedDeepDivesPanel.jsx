import React from "react";
import {
    MessageSquare,
    ArrowUpRight,
    TrendingUp,
    GitCompareArrows,
    BarChart3,
    ShieldCheck,
    Sparkles,
} from "lucide-react";

const isBoilerplateReason = (text = "") =>
    /(bounded outlier, completeness|measurable statistical structure|primary evidence verified)/i.test(text);

const getTabMeta = (tab) => {
    switch (tab) {
        case "trends":
            return {
                label: "Trends",
                Icon: TrendingUp,
                fallbackReason: "Track how this metric shifts over time to spot peaks, dips, and seasonal turns.",
            };
        case "relationships":
            return {
                label: "Relationships",
                Icon: GitCompareArrows,
                fallbackReason: "See how these variables move together and check whether the pattern holds across rows.",
            };
        case "comparisons":
            return {
                label: "Comparisons",
                Icon: BarChart3,
                fallbackReason: "Break down the numbers by group to see which segments drive the largest gap.",
            };
        case "quality":
            return {
                label: "Data Quality",
                Icon: ShieldCheck,
                fallbackReason: "Inspect missing entries and unusual values that could skew your averages.",
            };
        default:
            return {
                label: "Distributions",
                Icon: Sparkles,
                fallbackReason: "Examine the spread, typical values, and outliers to understand what normal looks like.",
            };
    }
};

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
        <div className="relative overflow-hidden p-5 sm:p-6 rounded-[24px] border border-white/80 dark:border-white/[0.08] bg-white/65 dark:bg-[rgba(13,17,26,0.52)] backdrop-blur-[28px] backdrop-saturate-[190%] shadow-[0_12px_40px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.11)] space-y-5">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)]/40 to-transparent" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-16 h-60 w-60 rounded-full bg-[var(--accent)]/[0.07] blur-3xl" />

            <div className="relative flex flex-wrap items-end justify-between gap-2">
                <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                        Next Steps
                    </div>
                    <h4 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.03em] text-[var(--text)] leading-tight">
                        Recommended Deep Dives
                    </h4>
                </div>
                {recommendations.length > 0 && (
                    <span className="text-[12px] font-mono text-[var(--text-faint)] tabular-nums">
                        {String(recommendations.length).padStart(2, "0")} actions ready
                    </span>
                )}
            </div>

            {recommendations.length > 0 && (
                <div className="relative grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {recommendations.map((rec, idx) => {
                        const isOrphanLast =
                            recommendations.length % 2 === 1 && idx === recommendations.length - 1;
                        const targetTab = mapOpToTab(rec);
                        const meta = getTabMeta(targetTab);
                        const Icon = meta.Icon;
                        const rawReason = rec.reason || rec.expected_analytical_value || "";
                        const displayReason =
                            !rawReason || isBoilerplateReason(rawReason)
                                ? meta.fallbackReason
                                : rawReason;

                        return (
                            <div
                                key={rec.id}
                                className={`group relative overflow-hidden p-4 sm:p-5 rounded-[18px] border border-white/75 dark:border-white/[0.075] bg-white/58 dark:bg-white/[0.032] hover:bg-white/78 dark:hover:bg-white/[0.055] hover:border-[var(--accent)]/40 hover:-translate-y-[1px] backdrop-blur-[16px] shadow-[0_6px_20px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.07)] transition-all duration-200 ${
                                    isOrphanLast
                                        ? "md:col-span-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                                        : "flex flex-col justify-between gap-3.5"
                                }`}
                            >
                                <div className={`space-y-2 ${isOrphanLast ? "max-w-2xl" : ""}`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent)]/12 border border-[var(--accent)]/20">
                                                <Icon size={12.5} strokeWidth={2} />
                                            </span>
                                            {meta.label}
                                        </span>
                                        {!isOrphanLast && (
                                            <span className="font-mono text-[11px] text-[var(--text-faint)] tabular-nums">
                                                {String(idx + 1).padStart(2, "0")}
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-[15.5px] font-semibold text-[var(--text)] tracking-[-0.015em] leading-snug">
                                        {rec.title}
                                    </div>
                                    <div className="text-[13.5px] text-[var(--text-muted)] leading-[1.58]">
                                        {displayReason}
                                    </div>
                                </div>

                                <div
                                    className={`flex flex-wrap items-center gap-3.5 ${
                                        isOrphanLast
                                            ? "shrink-0 sm:pl-4 sm:border-l border-neutral-200/60 dark:border-white/[0.08]"
                                            : "pt-2.5 border-t border-neutral-200/55 dark:border-white/[0.065]"
                                    }`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => onNavigateTab?.(targetTab)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium bg-neutral-900/[0.04] dark:bg-white/[0.05] hover:bg-neutral-900/[0.08] dark:hover:bg-white/[0.1] border border-neutral-200/70 dark:border-white/[0.08] text-[var(--text)] cursor-pointer transition-all"
                                    >
                                        <ArrowUpRight size={13} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                                        Open view
                                    </button>
                                    {onAskFollowUp && rec.follow_up_question && (
                                        <button
                                            type="button"
                                            onClick={() => onAskFollowUp(rec.follow_up_question)}
                                            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                        >
                                            <MessageSquare size={13} />
                                            Ask Sightloom
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {suggestedQuestions.length > 0 && (
                <div className="relative pt-3 border-t border-neutral-200/55 dark:border-white/[0.065] space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-faint)]">
                        Suggested Follow-Up Questions
                    </div>
                    <div className="flex flex-wrap gap-2">
                        {suggestedQuestions.map((q, i) => (
                            <button
                                key={i}
                                type="button"
                                onClick={() => onAskFollowUp?.(q)}
                                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-white/75 dark:border-white/[0.09] bg-white/60 dark:bg-white/[0.04] hover:border-[var(--accent)]/55 hover:bg-white/85 dark:hover:bg-[var(--accent)]/12 text-[12.5px] font-medium text-[var(--text)] shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] cursor-pointer text-left transition-all"
                            >
                                <MessageSquare size={12.5} className="text-[var(--accent)] shrink-0" />
                                <span>{q}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
