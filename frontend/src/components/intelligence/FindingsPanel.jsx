import React, { useMemo, useState } from "react";
import {
    ChevronDown,
    ChevronRight,
    MessageSquare,
    ArrowUpRight,
    AlertTriangle,
    TrendingUp,
    Layers,
    Eye,
} from "lucide-react";
import ConfidenceBadge from "./ConfidenceBadge";

const formatFindingMeta = (category = "") => {
    const c = String(category).toLowerCase();
    if (/(outlier|anomaly|missing|duplicate|risk|skew|quality|warn|variance)/.test(c)) {
        return {
            label: "Watch",
            Icon: Eye,
            pillCls: "bg-amber-500/12 border-amber-500/25 text-amber-600 dark:text-amber-300",
            barCls: "from-amber-400/80 via-amber-500/40 to-transparent",
            glowCls: "hover:shadow-[0_14px_34px_rgba(245,158,11,0.08)]",
        };
    }
    if (/(trend|growth|top|driver|segment|comparison|rank)/.test(c)) {
        return {
            label: "Opportunity",
            Icon: TrendingUp,
            pillCls: "bg-emerald-500/12 border-emerald-500/25 text-emerald-600 dark:text-emerald-300",
            barCls: "from-emerald-400/80 via-emerald-500/40 to-transparent",
            glowCls: "hover:shadow-[0_14px_34px_rgba(16,185,129,0.08)]",
        };
    }
    return {
        label: "Pattern",
        Icon: Layers,
        pillCls: "bg-[var(--accent)]/12 border-[var(--accent)]/25 text-[var(--accent)]",
        barCls: "from-[var(--accent)]/85 via-[var(--accent)]/35 to-transparent",
        glowCls: "hover:shadow-[0_14px_34px_rgba(56,189,248,0.10)]",
    };
};

// Safely remove parenthesized statistical clauses even when they contain nested parens like "(Eta (η) = 1.0)"
const removeBalancedStatParens = (input = "") => {
    const statPattern = /(?:pearson|spearman|p[-\s]?value|tukey|z[-\s]?score|iqr|cram[eé]r|\beta\b|\br\s*=|ρ\s*=|\bv\s*=|\bz\s*=|η\s*=)/i;
    let text = String(input);
    let out = "";
    let i = 0;

    while (i < text.length) {
        if (text[i] === "(") {
            let depth = 0;
            let j = i;
            while (j < text.length) {
                if (text[j] === "(") depth += 1;
                else if (text[j] === ")") {
                    depth -= 1;
                    if (depth === 0) break;
                }
                j += 1;
            }
            if (depth === 0 && j < text.length) {
                const inside = text.slice(i + 1, j);
                if (statPattern.test(inside)) {
                    i = j + 1;
                    continue;
                }
            }
        }
        out += text[i];
        i += 1;
    }

    return out;
};

const formatInlineNumbers = (text = "") =>
    String(text).replace(/(?<![\d.\-])(\d{4,})(\.\d+)?(?![\d\-])/g, (match, intPart, decPart = "") => {
        const n = Number(intPart);
        if (!Number.isFinite(n)) return match;
        return `${n.toLocaleString("en-US")}${decPart}`;
    });

const humanizeStatText = (raw, { isTitle = false } = {}) => {
    if (!raw) return "";
    let text = removeBalancedStatParens(raw)
        .replace(/,\s*diverging from the series median by robust(?:\s+z\s*=\s*[-+]?\d+(?:\.\d+)?)?\.?/gi, ", standing out sharply from the typical period level.")
        .replace(/\bp\s*=\s*0(?:\.0+)?\b/gi, "p < 0.001")
        .replace(/\s+/g, " ")
        .trim();

    if (!isTitle) {
        // Rewrite common technical templates into clear executive English
        const cramerMatch = text.match(/Cram[eé]r'?s?\s+V\s+between\s+(.+?)\s+and\s+(.+?)\s+reaches\s+[\d.]+\s+across\s+([\d,]+)\s+rows\.?/i);
        if (cramerMatch) {
            return `Values in ${cramerMatch[1]} and ${cramerMatch[2]} consistently move together across ${formatInlineNumbers(cramerMatch[3])} rows.`;
        }

        const etaMatch = text.match(/Pairwise screening shows\s+(.+?)\s+and\s+(.+?)\s+exhibit a\s+(strong|moderate|weak|notable)?\s*Eta\b[^.]*\.\s*(.*)/i);
        if (etaMatch) {
            const strengthWord = etaMatch[3] ? `${etaMatch[3]} ` : "";
            const tail = /causality is not implied/i.test(etaMatch[4] || "")
                ? " This highlights a link, not cause and effect."
                : "";
            return `There is a ${strengthWord}relationship between ${etaMatch[1]} and ${etaMatch[2]}.${tail}`;
        }

        const cohortMatch = text.match(/Segment\s+(.+?)\s*\(([\d,]+\s*rows?)\)\s+averages\s+([\d,.-]+)\s+on\s+(.+?),\s*differing from the population mean\s*\(([\d,.-]+)\)\s*\.?/i);
        if (cohortMatch) {
            const segVal = Number(String(cohortMatch[3]).replace(/,/g, ""));
            const popVal = Number(String(cohortMatch[5]).replace(/,/g, ""));
            const dir = Number.isFinite(segVal) && Number.isFinite(popVal)
                ? segVal >= popVal ? "above" : "below"
                : "different from";
            return `Segment ${cohortMatch[1]} (${formatInlineNumbers(cohortMatch[2])}) averages ${formatInlineNumbers(cohortMatch[3])} on ${cohortMatch[4]}, far ${dir} the overall average of ${formatInlineNumbers(cohortMatch[5])}.`;
        }

        text = text
            .replace(/\bCram[eé]r'?s?\s+V\b/gi, "categorical link")
            .replace(/\bEta\s*(?:\(η\))?/gi, "group link")
            .replace(/\bPairwise screening shows\b/gi, "Analysis shows")
            .replace(/\bBecause correlation is observational,\s*causality is not implied\.?/gi, "This highlights a link, not cause and effect.")
            .replace(/\bpopulation mean\b/gi, "overall average");
    }

    text = text
        .replace(/\s+\./g, ".")
        .replace(/\s+,/g, ",")
        .replace(/\.{2,}/g, ".")
        .replace(/\s{2,}/g, " ")
        .trim();

    return formatInlineNumbers(text);
};

const TIER_DOT = {
    strong: "bg-emerald-400",
    moderate: "bg-[var(--accent)]",
    exploratory: "bg-amber-400",
    low_confidence: "bg-slate-400",
};

const TIER_TEXT = {
    strong: "text-emerald-600 dark:text-emerald-300",
    moderate: "text-[var(--accent)]",
    exploratory: "text-amber-600 dark:text-amber-300",
    low_confidence: "text-[var(--text-faint)]",
};

const TIER_LABELS = {
    strong: "Strong signal",
    moderate: "Moderate signal",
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
        <div className="relative overflow-hidden p-5 sm:p-6 rounded-[24px] border border-white/80 dark:border-white/[0.08] bg-white/65 dark:bg-[rgba(13,17,26,0.52)] backdrop-blur-[28px] backdrop-saturate-[190%] shadow-[0_12px_40px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.11)] space-y-5">
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)]/40 to-transparent" />
            <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 h-60 w-60 rounded-full bg-[var(--accent)]/[0.08] blur-3xl" />

            <div className="relative flex flex-wrap items-end justify-between gap-3">
                <div className="space-y-1">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                        Verified Findings
                    </div>
                    <h4 className="text-[22px] sm:text-[24px] font-semibold tracking-[-0.03em] text-[var(--text)] leading-tight">
                        {findings.length} Key Patterns Ranked by Quality
                    </h4>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium text-[var(--text-muted)] border border-neutral-200/70 dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.03]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
                    9-factor reliability check
                </span>
            </div>

            <div className="relative space-y-3">
                {findings.slice(0, 8).map((f) => {
                    const isOpen = expandedId === f.finding_id;
                    const evItems = (f.evidence_references || [])
                        .map((id) => evidenceById[id])
                        .filter(Boolean);
                    const inv = invByFinding[f.finding_id];
                    const tierKey = f.quality_tier || "moderate";
                    const meta = formatFindingMeta(f.category);
                    const TagIcon = meta.Icon;
                    const cleanTitle = humanizeStatText(f.title, { isTitle: true });
                    const cleanBody = humanizeStatText(f.what_happened || f.explanation, { isTitle: false });

                    return (
                        <article
                            key={f.finding_id}
                            className={`group relative overflow-hidden p-4 sm:p-5 rounded-[18px] border border-white/75 dark:border-white/[0.075] bg-white/58 dark:bg-white/[0.032] hover:bg-white/78 dark:hover:bg-white/[0.055] hover:border-[var(--accent)]/35 hover:-translate-y-[1px] backdrop-blur-[16px] shadow-[0_6px_20px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[0_10px_28px_rgba(0,0,0,0.28),inset_0_1px_0_rgba(255,255,255,0.07)] transition-all duration-200 ${meta.glowCls} space-y-3`}
                        >
                            {/* Left accent luminance bar */}
                            <div
                                aria-hidden="true"
                                className={`pointer-events-none absolute left-0 top-3 bottom-3 w-[3px] rounded-r-full bg-gradient-to-b ${meta.barCls} opacity-80 group-hover:opacity-100 transition-opacity`}
                            />

                            <div className="pl-2.5 flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-2 flex-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${meta.pillCls}`}>
                                            <TagIcon size={11.5} strokeWidth={2.2} />
                                            {meta.label}
                                        </span>
                                        <span className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${TIER_TEXT[tierKey] || TIER_TEXT.moderate}`}>
                                            <span className={`h-1.5 w-1.5 rounded-full ${TIER_DOT[tierKey] || TIER_DOT.moderate}`} />
                                            {TIER_LABELS[tierKey] || "Moderate signal"}
                                        </span>
                                    </div>
                                    <h5 className="text-[16.5px] sm:text-[17.5px] font-semibold tracking-[-0.02em] text-[var(--text)] leading-[1.32]">
                                        {cleanTitle}
                                    </h5>
                                </div>
                                <ConfidenceBadge
                                    confidence={f.confidence}
                                    epistemicStatus={f.epistemic_status}
                                />
                            </div>

                            <p className="pl-2.5 text-[14px] text-[var(--text-muted)] leading-[1.62] max-w-3xl">
                                {cleanBody}
                            </p>

                            {f.caveats?.length > 0 && (
                                <div className="pl-2.5 flex items-start gap-2 text-[12.5px] text-amber-600 dark:text-amber-300/90">
                                    <AlertTriangle size={13.5} className="shrink-0 mt-0.5" />
                                    <span>Caveat: {f.caveats[0]}</span>
                                </div>
                            )}

                            <div className="pl-2.5 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-neutral-200/55 dark:border-white/[0.065]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {f.relevant_columns?.map((col) => (
                                        <span
                                            key={col}
                                            className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-neutral-100/80 dark:bg-white/[0.05] text-[var(--text-muted)] border border-neutral-200/60 dark:border-white/[0.06]"
                                        >
                                            {col}
                                        </span>
                                    ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-3.5">
                                    {onNavigateTab && f.explorations_tab && (
                                        <button
                                            type="button"
                                            onClick={() => onNavigateTab(f.explorations_tab)}
                                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer transition-colors"
                                        >
                                            <ArrowUpRight size={13.5} />
                                            Explore {f.explorations_tab}
                                        </button>
                                    )}
                                    {onAskFollowUp && f.follow_up_question && (
                                        <button
                                            type="button"
                                            onClick={() => onAskFollowUp(f.follow_up_question)}
                                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                        >
                                            <MessageSquare size={13} />
                                            Ask Sightloom
                                        </button>
                                    )}
                                    {(evItems.length > 0 || inv || f.why_interesting) && (
                                        <button
                                            type="button"
                                            onClick={() => setExpandedId(isOpen ? null : f.finding_id)}
                                            className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer transition-colors"
                                        >
                                            {isOpen ? <ChevronDown size={13.5} /> : <ChevronRight size={13.5} />}
                                            {isOpen ? "Hide details" : "Details"}
                                        </button>
                                    )}
                                </div>
                            </div>

                            {isOpen && (
                                <div className="ml-2.5 mt-2 p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-white/70 dark:bg-black/30 text-[12px] space-y-2.5">
                                    <div className="pb-2 border-b border-neutral-200/60 dark:border-white/[0.06] space-y-1">
                                        <div className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-[var(--text-faint)]">
                                            How this was calculated
                                        </div>
                                        <div className="text-[var(--text-muted)] font-mono text-[11.5px]">
                                            {f.what_happened || f.explanation}
                                        </div>
                                    </div>
                                    {f.why_interesting && (
                                        <div>
                                            <span className="font-semibold text-[var(--text)]">Why it matters: </span>
                                            <span className="text-[var(--text-muted)]">{f.why_interesting}</span>
                                        </div>
                                    )}
                                    {f.reliability_summary && (
                                        <div>
                                            <span className="font-semibold text-[var(--text)]">Reliability: </span>
                                            <span className="text-[var(--text-muted)]">{f.reliability_summary}</span>
                                        </div>
                                    )}
                                    {f.potential_explanation && (
                                        <div>
                                            <span className="font-semibold text-[var(--text)]">Potential explanation: </span>
                                            <span className="text-[var(--text-muted)]">{f.potential_explanation}</span>
                                        </div>
                                    )}
                                    {f.recommended_investigation && (
                                        <div>
                                            <span className="font-semibold text-[var(--text)]">Recommended check: </span>
                                            <span className="text-[var(--text-muted)]">{f.recommended_investigation}</span>
                                            {f.recommended_visualization && (
                                                <span className="text-[var(--text-faint)] font-mono"> ({f.recommended_visualization})</span>
                                            )}
                                        </div>
                                    )}

                                    {inv && (
                                        <div className="pt-2 border-t border-neutral-200/60 dark:border-white/[0.06] space-y-1 font-mono text-[11px]">
                                            <div className="text-[var(--text)] font-semibold">
                                                Bounded Investigation ({inv.status.replace(/_/g, " ")}, {inv.steps_executed}/{inv.budget_limit} steps)
                                            </div>
                                            <div className="text-[var(--text-muted)]">{inv.robustness_verdict}</div>
                                            {(inv.steps || []).map((st) => (
                                                <div key={st.step_number} className="text-[10.5px] text-[var(--text-faint)] pl-2">
                                                    • Step {st.step_number}: {st.outcome_summary}
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    {evItems.length > 0 && (
                                        <div className="pt-2 border-t border-neutral-200/60 dark:border-white/[0.06] font-mono text-[11px] space-y-1">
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
                        </article>
                    );
                })}
            </div>
        </div>
    );
}
