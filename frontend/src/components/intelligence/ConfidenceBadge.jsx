import React from "react";

const CONF_COLORS = {
    high: "text-[var(--positive)] border-[var(--border)] bg-[var(--surface-raised)]",
    medium: "text-[var(--chart-1)] border-[var(--border)] bg-[var(--surface-raised)]",
    low: "text-[var(--warning)] border-[var(--border)] bg-[var(--surface-raised)]",
    unknown: "text-[var(--text-muted)] border-[var(--border)] bg-[var(--surface-raised)]"
};

const EPISTEMIC_LABELS = {
    observed_fact: "Observed Fact",
    strong_inference: "Strong Inference",
    weak_inference: "Weak Inference",
    unknown: "Uncertain Metadata"
};

export default function ConfidenceBadge({ confidence = "medium", epistemicStatus = null }) {
    const cKey = String(confidence || "medium").toLowerCase();
    const cls = CONF_COLORS[cKey] || CONF_COLORS.medium;
    const epLabel = epistemicStatus ? EPISTEMIC_LABELS[epistemicStatus] : null;

    return (
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono">
            <span className={`px-1.5 py-0.5 rounded-[var(--radius-sm)] border uppercase ${cls}`}>
                {cKey} confidence
            </span>
            {epLabel && (
                <span className="px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]">
                    {epLabel}
                </span>
            )}
        </span>
    );
}
