import React from "react";
import ConfidenceBadge from "./ConfidenceBadge";

export default function DatasetUnderstandingCard({ understanding }) {
    if (!understanding?.semantic || !understanding?.structural) return null;
    const { semantic, structural } = understanding;

    return (
        <div className="relative overflow-hidden p-5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] shadow-[0_8px_32px_rgba(0,0,0,0.06)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.34),inset_0_1px_0_rgba(255,255,255,0.07)] space-y-4">
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
            />
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                        Dataset Understanding &middot; {semantic.domain_label}
                    </div>
                    <h4 className="text-[18px] sm:text-[20px] font-semibold tracking-[-0.02em] text-[var(--text)] leading-snug">
                        {semantic.likely_subject}
                    </h4>
                </div>
                <ConfidenceBadge
                    confidence={semantic.domain_confidence}
                    epistemicStatus={semantic.epistemic_status}
                />
            </div>

            <p className="text-[14px] text-[var(--text-muted)] leading-[1.6] max-w-4xl">
                {semantic.likely_representation}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                <div className="p-3 rounded-xl bg-neutral-100/75 dark:bg-white/[0.04] border border-neutral-200/70 dark:border-white/[0.07]">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-faint)]">Measures</div>
                    <div className="text-[15px] font-semibold font-mono tabular-nums text-[var(--text)] mt-1 truncate">
                        {semantic.potential_measures?.length || 0}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {semantic.potential_measures?.slice(0, 2).join(", ") || "None detected"}
                    </div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-100/75 dark:bg-white/[0.04] border border-neutral-200/70 dark:border-white/[0.07]">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-faint)]">Dimensions</div>
                    <div className="text-[15px] font-semibold font-mono tabular-nums text-[var(--text)] mt-1 truncate">
                        {semantic.potential_dimensions?.length || 0}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {semantic.potential_dimensions?.slice(0, 2).join(", ") || "None detected"}
                    </div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-100/75 dark:bg-white/[0.04] border border-neutral-200/70 dark:border-white/[0.07]">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-faint)]">Temporal</div>
                    <div className="text-[15px] font-semibold font-mono tabular-nums text-[var(--text)] mt-1 truncate">
                        {structural.date_columns?.length || 0}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {structural.date_columns?.join(", ") || "None detected"}
                    </div>
                </div>
                <div className="p-3 rounded-xl bg-neutral-100/75 dark:bg-white/[0.04] border border-neutral-200/70 dark:border-white/[0.07]">
                    <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-faint)]">Targets</div>
                    <div className="text-[15px] font-semibold font-mono tabular-nums text-[var(--text)] mt-1 truncate">
                        {semantic.potential_targets?.length || 0}
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)] truncate mt-0.5">
                        {semantic.potential_targets?.slice(0, 2).join(", ") || "None detected"}
                    </div>
                </div>
            </div>

            {semantic.analytical_limitations?.length > 0 && (
                <div className="text-[12.5px] text-[var(--text-muted)] border-t border-neutral-200/70 dark:border-white/[0.07] pt-3 leading-relaxed">
                    <span className="font-semibold text-[var(--text)]">Limitations: </span>
                    {semantic.analytical_limitations.slice(0, 2).join(" • ")}
                </div>
            )}
        </div>
    );
}
