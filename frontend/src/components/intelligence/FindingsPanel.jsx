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
        <div className="p-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[var(--text)]">
                    Verified Analytical Findings ({findings.length})
                </h4>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                    Ranked by 9-factor statistical quality & reliability
                </span>
            </div>

            <div className="space-y-2">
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
                            className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-raised)] space-y-1.5"
                        >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--accent)]">
                                            {(f.category || "finding").replace(/_/g, " ")}
                                        </span>
                                        <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${TIER_STYLES[tierKey] || TIER_STYLES.moderate}`}>
                                            {TIER_LABELS[tierKey] || "Moderate"}
                                        </span>
                                        <span className="text-[10px] font-mono text-[var(--text-faint)]">
                                            Score {f.importance_score}
                                        </span>
                                    </div>
                                    <div className="text-xs font-semibold text-[var(--text)]">
                                        {f.title}
                                    </div>
                                </div>
                                <ConfidenceBadge
                                    confidence={f.confidence}
                                    epistemicStatus={f.epistemic_status}
                                />
                            </div>

                            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                                {f.what_happened || f.explanation}
                            </p>

                            {f.caveats?.length > 0 && (
                                <div className="flex items-start gap-1.5 text-[11px] text-[var(--warning)] font-mono">
                                    <AlertTriangle size={12} className="shrink-0 mt-0.5" />
                                    <span>Caveat: {f.caveats[0]}</span>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="text-[10px] font-mono text-[var(--text-faint)]">
                                    {f.relevant_columns?.length > 0 && `Columns: ${f.relevant_columns.join(", ")}`}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                    {onNavigateTab && f.explorations_tab && (
                                        <button
                                            type="button"
                                            onClick={() => onNavigateTab(f.explorations_tab)}
                                            className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                                        >
                                            <ArrowUpRight size={12} />
                                            Explore {f.explorations_tab}
                                        </button>
                                    )}
                                    {onAskFollowUp && f.follow_up_question && (
                                        <button
                                            type="button"
                                            onClick={() => onAskFollowUp(f.follow_up_question)}
                                            className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent)] hover:underline cursor-pointer"
                                        >
                                            <MessageSquare size={12} />
                                            Ask Sightloom
                                        </button>
                                    )}
                                    {(evItems.length > 0 || inv || f.why_interesting) && (
                                        <button
                                            type="button"
                                            onClick={() => setExpandedId(isOpen ? null : f.finding_id)}
                                            className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--accent)] hover:underline cursor-pointer"
                                        >
                                            {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                            {isOpen ? "Hide details" : `Inspect (${evItems.length} ev)`}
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
