import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, MessageSquare, ArrowUpRight, AlertTriangle } from "lucide-react";
import ConfidenceBadge from "./ConfidenceBadge";

const TIER_STYLES = {
    strong: "text-[var(--success)] border-[var(--success)]/40 bg-[var(--surface)]",
    moderate: "text-[var(--accent)] border-[var(--border)] bg-[var(--surface)]",
    exploratory: "text-[var(--warning)] border-[var(--border)] bg-[var(--surface)]",
    low_confidence: "text-[var(--text-faint)] border-[var(--border)] bg-[var(--surface)]",
};

const TIER_LABELS = {
    strong: "Strong",
    moderate: "Moderate",
    exploratory: "Exploratory",
    low_confidence: "Low confidence",
};

export default function FindingsPanel({
    findings = [],
    evidenceById = {},
    investigations = [],
    onNavigateTab,
    onAskFollowUp
}) {
    const [expandedId, setExpandedId] = useState(null);

    const invByFinding = useMemo(() => {
        const map = {};
        (investigations || []).forEach((inv) => {
            if (inv?.target_finding_id) {
                map[inv.target_finding_id] = inv;
            }
        });
        return map;
    }, [investigations]);

    if (!findings || findings.length === 0) return null;

    return (
        <div className="relative overflow-hidden p-5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                        Verified Findings
                    </div>
                    <h4 className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                        {findings.length} Key Patterns Ranked by Quality
                    </h4>
                </div>
                <span className="text-[12px] text-[var(--text-muted)]">
                    9-factor statistical reliability check
                </span>
            </div>

            <div className="space-y-3">
                {findings.slice(0, 8).map((f) => {
                    const isOpen = expandedId === f.finding_id;
                    const evItems = (f.evidence_references || [])
                        .map((id) => evidenceById[id])
                        .filter(Boolean);
                    const inv = invByFinding[f.finding_id];
                    const tierKey = f.quality_tier || "moderate";

                    return (
                        <div
                            key={f.finding_id}
                            className="p-4 rounded-xl border border-neutral-200/75 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.03] hover:border-[var(--accent)]/40 transition-colors space-y-2.5"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-1.5 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] font-medium capitalize px-2 py-0.5 rounded-full bg-[var(--accent)]/10 border border-[var(--accent)]/25 text-[var(--accent)]">
                                            {(f.category || "finding").replace(/_/g, " ")}
                                        </span>
                                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${TIER_STYLES[tierKey] || TIER_STYLES.moderate}`}>
                                            {TIER_LABELS[tierKey] || "Moderate"}
                                        </span>
                                        <span className="text-[11px] font-mono text-[var(--text-faint)] tabular-nums">
                                            Score {f.importance_score}
                                        </span>
                                    </div>
                                    <div className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text)] leading-snug">
                                        {f.title}
                                    </div>
                                </div>
                                <ConfidenceBadge
                                    confidence={f.confidence}
                                    epistemicStatus={f.epistemic_status}
                                />
                            </div>

                            <p className="text-[13.5px] text-[var(--text-muted)] leading-[1.6]">
                                {f.what_happened || f.explanation}
                            </p>

                            {f.caveats?.length > 0 && (
                                <div className="flex items-start gap-2 text-[12px] text-amber-600 dark:text-amber-400">
                                    <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                                    <span>Caveat: {f.caveats[0]}</span>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-neutral-200/60 dark:border-white/[0.06]">
                                <div className="text-[11.5px] text-[var(--text-faint)]">
                                    {f.relevant_columns?.length > 0 && `Columns: ${f.relevant_columns.join(", ")}`}
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                    {onNavigateTab && f.explorations_tab && (
                                        <button
                                            type="button"
                                            onClick={() => onNavigateTab(f.explorations_tab)}
                                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer transition-colors"
                                        >
                                            <ArrowUpRight size={13} />
                                            Explore {f.explorations_tab}
                                        </button>
                                    )}
                                    {onAskFollowUp && f.follow_up_question && (
                                        <button
                                            type="button"
                                            onClick={() => onAskFollowUp(f.follow_up_question)}
                                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                        >
                                            <MessageSquare size={13} />
                                            Ask Sightloom
                                        </button>
                                    )}
                                    {(evItems.length > 0 || inv || f.why_interesting) && (
                                        <button
                                            type="button"
                                            onClick={() => setExpandedId(isOpen ? null : f.finding_id)}
                                            className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                        >
                                            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                            {isOpen ? "Hide details" : `Details (${evItems.length})`}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {isOpen && (
                                <div className="mt-2 p-2.5 rounded border border-[var(--border)] bg-[var(--surface)] text-[11px] space-y-2">
                                    {f.why_interesting && (
                                        <div>
                                            <span className="font-mono font-semibold text-[var(--text)]">Why it matters: </span>
                                            <span className="text-[var(--text-muted)]">{f.why_interesting}</span>
                                        </div>
                                    )}
                                    {f.reliability_summary && (
                                        <div>
                                            <span className="font-mono font-semibold text-[var(--text)]">Reliability: </span>
                                            <span className="text-[var(--text-muted)]">{f.reliability_summary}</span>
                                        </div>
                                    )}
                                    {f.potential_explanation && (
                                        <div>
                                            <span className="font-mono font-semibold text-[var(--text)]">Potential explanation: </span>
                                            <span className="text-[var(--text-muted)]">{f.potential_explanation}</span>
                                        </div>
                                    )}
                                    {f.recommended_investigation && (
                                        <div>
                                            <span className="font-mono font-semibold text-[var(--text)]">Recommended check: </span>
                                            <span className="text-[var(--text-muted)]">{f.recommended_investigation}</span>
                                            {f.recommended_visualization && (
                                                <span className="text-[var(--text-faint)] font-mono"> ({f.recommended_visualization})</span>
                                            )}
                                        </div>
                                    )}

                                    {inv && (
                                        <div className="pt-1 border-t border-[var(--border)] space-y-1 font-mono">
                                            <div className="text-[var(--text)] font-semibold">
                                                Bounded Investigation ({inv.status.replace(/_/g, " ")}, {inv.steps_executed}/{inv.budget_limit} steps)
                                            </div>
                                            <div className="text-[var(--text-muted)]">{inv.robustness_verdict}</div>
                                            {(inv.steps || []).map((st) => (
                                                <div key={st.step_number} className="text-[10px] text-[var(--text-faint)] pl-2">
                                                    • Step {st.step_number}: {st.outcome_summary}
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {evItems.length > 0 && (
                                        <div className="pt-1 border-t border-[var(--border)] font-mono space-y-1">
                                            {evItems.map((ev) => (
                                                <div key={ev.evidence_id} className="space-y-0.5">
                                                    <div className="text-[var(--text)] font-semibold">
                                                        [{ev.evidence_id}] {ev.source_module} ({ev.sample_size?.toLocaleString()} rows)
                                                    </div>
                                                    <div className="text-[var(--text-muted)]">{ev.summary_text}</div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
