import React from "react";
import ConfidenceBadge from "./ConfidenceBadge";

export default function DatasetUnderstandingCard({ understanding }) {
    if (!understanding?.semantic || !understanding?.structural) return null;
    const { semantic, structural } = understanding;

    return (
        <div className="p-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                        Dataset Understanding • {semantic.domain_label}
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--text)] mt-0.5">
                        {semantic.likely_subject}
                    </h4>
                </div>
                <ConfidenceBadge
                    confidence={semantic.domain_confidence}
                    epistemicStatus={semantic.epistemic_status}
                />
            </div>

            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                {semantic.likely_representation}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px] font-mono">
                <div className="p-2 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                    <div className="text-[var(--text-faint)]">Measures</div>
                    <div className="font-semibold text-[var(--text)] truncate">
                        {semantic.potential_measures?.length || 0} ({semantic.potential_measures?.slice(0, 2).join(", ") || "none"})
                    </div>
                </div>
                <div className="p-2 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                    <div className="text-[var(--text-faint)]">Dimensions</div>
                    <div className="font-semibold text-[var(--text)] truncate">
                        {semantic.potential_dimensions?.length || 0} ({semantic.potential_dimensions?.slice(0, 2).join(", ") || "none"})
                    </div>
                </div>
                <div className="p-2 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                    <div className="text-[var(--text-faint)]">Temporal</div>
                    <div className="font-semibold text-[var(--text)] truncate">
                        {structural.date_columns?.join(", ") || "None"}
                    </div>
                </div>
                <div className="p-2 rounded bg-[var(--surface-raised)] border border-[var(--border)]">
                    <div className="text-[var(--text-faint)]">Candidate Targets</div>
                    <div className="font-semibold text-[var(--text)] truncate">
                        {semantic.potential_targets?.slice(0, 2).join(", ") || "None"}
                    </div>
                </div>
            </div>

            {semantic.analytical_limitations?.length > 0 && (
                <div className="text-[11px] text-[var(--text-muted)] border-t border-[var(--border)] pt-2">
                    <span className="font-semibold text-[var(--text)]">Limitations: </span>
                    {semantic.analytical_limitations.slice(0, 2).join(" • ")}
                </div>
            )}
        </div>
    );
}
