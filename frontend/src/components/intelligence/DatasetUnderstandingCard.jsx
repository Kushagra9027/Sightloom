import React from "react";
import ConfidenceBadge from "./ConfidenceBadge";

export default function DatasetUnderstandingCard({ understanding }) {
    if (!understanding?.semantic || !understanding?.structural) return null;
    const { semantic, structural } = understanding;

    const tiles = [
        {
            label: "Measures",
            count: semantic.potential_measures?.length || 0,
            hint: semantic.potential_measures?.slice(0, 2).join(", ") || "None detected",
        },
        {
            label: "Dimensions",
            count: semantic.potential_dimensions?.length || 0,
            hint: semantic.potential_dimensions?.slice(0, 2).join(", ") || "None detected",
        },
        {
            label: "Temporal",
            count: structural.date_columns?.length || 0,
            hint: structural.date_columns?.join(", ") || "None detected",
        },
        {
            label: "Targets",
            count: semantic.potential_targets?.length || 0,
            hint: semantic.potential_targets?.slice(0, 2).join(", ") || "None detected",
        },
    ];

    return (
        <div className="relative overflow-hidden p-5 sm:p-6 rounded-[24px] border border-white/80 dark:border-white/[0.08] bg-white/65 dark:bg-[rgba(13,17,26,0.52)] backdrop-blur-[28px] backdrop-saturate-[190%] shadow-[0_12px_40px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.11)] space-y-5">
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)]/45 to-transparent"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-20 -left-16 h-56 w-56 rounded-full bg-[var(--accent)]/[0.08] blur-3xl"
            />

            <div className="relative flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                        Dataset Understanding &middot; {semantic.domain_label}
                    </div>
                    <h4 className="text-[24px] sm:text-[26px] font-semibold tracking-[-0.03em] text-[var(--text)] leading-tight">
                        {semantic.likely_subject}
                    </h4>
                </div>
                <ConfidenceBadge
                    confidence={semantic.domain_confidence}
                    epistemicStatus={semantic.epistemic_status}
                />
            </div>

            <p className="relative text-[14.5px] text-[var(--text-muted)] leading-[1.62] max-w-4xl">
                {semantic.likely_representation}
            </p>

            <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {tiles.map((t) => (
                    <div
                        key={t.label}
                        className="group p-4 rounded-[18px] bg-white/58 dark:bg-white/[0.032] hover:bg-white/80 dark:hover:bg-white/[0.055] border border-white/75 dark:border-white/[0.07] hover:border-[var(--accent)]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] transition-all duration-200"
                    >
                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-faint)]">
                            {t.label}
                        </div>
                        <div className="text-[26px] font-semibold font-mono tabular-nums tracking-[-0.03em] text-[var(--text)] mt-1.5 leading-none">
                            {t.count}
                        </div>
                        <div className="text-[12px] text-[var(--text-muted)] truncate mt-2">
                            {t.hint}
                        </div>
                    </div>
                ))}
            </div>

            {semantic.analytical_limitations?.length > 0 && (
                <div className="relative text-[12.5px] text-[var(--text-muted)] border-t border-neutral-200/55 dark:border-white/[0.065] pt-3 leading-relaxed">
                    <span className="font-semibold text-[var(--text)]">Limitations: </span>
                    {semantic.analytical_limitations.slice(0, 2).join(" • ")}
                </div>
            )}
        </div>
    );
}
