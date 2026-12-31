import React, { useMemo, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X, AlertTriangle, Wrench, ArrowRight, Sparkles, CheckCircle2, Check } from "lucide-react";

function explainIssue(issueText = "") {
    const t = String(issueText).toLowerCase();
    if (/column|field|expected|extra|short|long|delimiter/.test(t)) {
        return "Rows have a different number of delimiters/columns than the header row (often caused by unquoted commas inside text values).";
    }
    if (/date|time|parse|timestamp/.test(t)) {
        return "Values could not be read cleanly using the detected column date format and were kept as missing or text.";
    }
    if (/num|float|int|nan|invalid|type|cast|coerce/.test(t)) {
        return "Text or mixed symbols appeared inside a numeric column (e.g. currency signs, units, or footnotes).";
    }
    if (/encod|utf|byte|char|quote/.test(t)) {
        return "Unexpected quote characters or non-UTF8 bytes interrupted row parsing.";
    }
    return "A formatting irregularity was detected while reading this row; Sightloom kept the dataset safe and logged it here.";
}

export default function ParseWarningsDrawer({
    isOpen,
    onClose,
    warnings = [],
    datasetName = "",
    onApplyFix,
    onAllResolved,
    onOpenQuality,
}) {
    const [appliedIds, setAppliedIds] = useState([]);
    const [savePermanent, setSavePermanent] = useState(false);
    const [savingPermanent, setSavingPermanent] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key === "Escape") onClose?.();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, onClose]);

    const grouped = useMemo(() => {
        const map = new Map();
        (warnings || []).forEach((w) => {
            const key = String(w?.issue || "Unknown parsing irregularity").trim();
            const existing = map.get(key) || { issue: key, count: 0, rows: [] };
            existing.count += 1;
            if (existing.rows.length < 6 && w?.row != null) {
                existing.rows.push(w.row);
            }
            map.set(key, existing);
        });
        return Array.from(map.values()).sort((a, b) => b.count - a.count);
    }, [warnings]);

    if (!isOpen) return null;

    const quickFixes = [
        {
            id: "drop_duplicates",
            label: "Remove duplicate rows",
            desc: "Eliminates repeated records for accurate totals and averages.",
            step: { type: "drop_duplicates", label: "Drop duplicate rows" },
        },
        {
            id: "trim_whitespace",
            label: "Trim whitespace in text columns",
            desc: "Clears stray leading/trailing spaces that split categories.",
            step: { type: "trim_whitespace", label: "Trim whitespace" },
        },
        {
            id: "fill_missing",
            label: "Fill missing numeric values with median",
            desc: "Stabilizes charts and models without distorting skewed values.",
            step: { type: "fill_missing", strategy: "median", label: "Fill missing (median)" },
        },
        {
            id: "drop_empty_rows",
            label: "Drop empty / malformed rows",
            desc: "Removes blank or corrupted trailing rows flagged during import.",
            step: { type: "drop_missing_rows", label: "Drop empty rows" },
        },
    ];

    const drawer = (
        <div
            style={{ zIndex: 9999 }}
            className="modal-backdrop-in fixed inset-0 bg-black/55 backdrop-blur-[8px] flex items-center justify-center p-4 sm:p-6"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Parse warnings and dataset fixes"
                onClick={(e) => e.stopPropagation()}
                className="modal-glass-in relative w-full max-w-xl max-h-[86vh] rounded-[28px] overflow-hidden flex flex-col border border-white/65 dark:border-white/[0.08] bg-white/80 dark:bg-[rgba(10,13,20,0.72)] backdrop-blur-[32px] backdrop-saturate-[190%] shadow-[0_32px_80px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.16)]"
            >
                <div aria-hidden="true" className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
                <div aria-hidden="true" className="pointer-events-none absolute -top-16 left-8 h-32 w-56 rounded-full bg-rose-500/12 blur-3xl" />

                {/* Header */}
                <div className="relative px-6 py-5 border-b border-neutral-200/50 dark:border-white/[0.06] flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                        <div className="inline-flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-rose-500">
                            <AlertTriangle size={12} strokeWidth={2.2} />
                            <span>Import Diagnostics</span>
                        </div>
                        <h3 className="text-[20px] font-semibold tracking-[-0.025em] text-[var(--text)] truncate">
                            {warnings.length} Parse Warnings
                        </h3>
                        {datasetName && (
                            <p className="text-[12px] tracking-[-0.01em] text-[var(--text-muted)] truncate">
                                {datasetName}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close parse warnings"
                        className="h-8 w-8 rounded-full border border-neutral-200/60 dark:border-white/[0.08] bg-white/50 dark:bg-white/[0.04] hover:bg-neutral-200/60 dark:hover:bg-white/[0.10] text-[var(--text-muted)] hover:text-[var(--text)] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                    >
                        <X size={15} />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                    {/* Grouped Reasons */}
                    <section className="space-y-2.5">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-faint)]">
                            Why these occurred ({grouped.length} {grouped.length === 1 ? "type" : "types"})
                        </div>
                        {grouped.map((g, i) => (
                            <div
                                key={i}
                                className="p-3.5 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-neutral-50/75 dark:bg-white/[0.03] space-y-1.5"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <span className="text-[13px] font-semibold text-[var(--text)] leading-snug">
                                        {g.issue}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono font-semibold bg-rose-500/12 text-rose-500 shrink-0 tabular-nums">
                                        {g.count}×
                                    </span>
                                </div>
                                <p className="text-[12px] text-[var(--text-muted)] leading-relaxed">
                                    {explainIssue(g.issue)}
                                </p>
                                {g.rows.length > 0 && (
                                    <div className="text-[11px] font-mono text-[var(--text-faint)] pt-0.5 tabular-nums">
                                        Rows: {g.rows.join(", ")}
                                        {g.count > g.rows.length ? ` +${g.count - g.rows.length} more` : ""}
                                    </div>
                                )}
                            </div>
                        ))}
                    </section>

                    {/* One-Click Dataset Corrections */}
                    <section className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                                <Sparkles size={12} />
                                <span>Fix & Improve Dataset</span>
                            </div>
                            <label className="inline-flex items-center gap-2 text-[11.5px] font-medium text-[var(--text-muted)] cursor-pointer select-none hover:text-[var(--text)] transition-colors">
                                <input
                                    type="checkbox"
                                    checked={savePermanent}
                                    onChange={(e) => setSavePermanent(e.target.checked)}
                                    className="h-3.5 w-3.5 rounded accent-[var(--accent)] cursor-pointer"
                                />
                                <span>Save changes permanently</span>
                            </label>
                        </div>

                        {appliedIds.length === quickFixes.length && (
                            <div className="p-3.5 rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.09] flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />
                                    <div className="min-w-0">
                                        <div className="text-[13px] font-semibold text-emerald-600 dark:text-emerald-400">
                                            Warnings reviewed & steps queued
                                        </div>
                                        <div className="text-[11.5px] text-[var(--text-muted)]">
                                            {savePermanent
                                                ? "Saved to your dataset preferences. Health reflects real profiled metrics."
                                                : "Applied locally in this session. Check the box above to save permanently."}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    disabled={savingPermanent}
                                    onClick={async () => {
                                        setSavingPermanent(true);
                                        try {
                                            await onAllResolved?.(savePermanent ? "permanent" : "local", appliedIds);
                                            onClose?.();
                                        } finally {
                                            setSavingPermanent(false);
                                        }
                                    }}
                                    className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-[12px] font-semibold hover:bg-emerald-600 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
                                >
                                    {savingPermanent ? "Saving..." : "Done"}
                                </button>
                            </div>
                        )}

                        <div className="space-y-2">
                            {quickFixes.map((fix) => {
                                const isApplied = appliedIds.includes(fix.id);
                                return (
                                    <button
                                        key={fix.id}
                                        type="button"
                                        onClick={() => {
                                            if (isApplied) return;
                                            const mode = savePermanent ? "permanent" : "local";
                                            onApplyFix?.(fix.step, mode);
                                            const next = [...appliedIds, fix.id];
                                            setAppliedIds(next);
                                            if (next.length === quickFixes.length) {
                                                onAllResolved?.(mode, next);
                                            }
                                        }}
                                        className={`group w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                                            isApplied
                                                ? "border-emerald-500/30 bg-emerald-500/[0.07] cursor-default"
                                                : "border-neutral-200/60 dark:border-white/[0.06] bg-white/60 dark:bg-white/[0.025] hover:border-[var(--accent)]/40 hover:bg-[var(--accent)]/[0.06] cursor-pointer"
                                        }`}
                                    >
                                        <div className="space-y-0.5 min-w-0">
                                            <div className="text-[13px] font-semibold text-[var(--text)] flex items-center gap-2 tracking-[-0.01em]">
                                                {isApplied ? (
                                                    <Check size={13} className="text-emerald-500 shrink-0" />
                                                ) : (
                                                    <Wrench size={13} className="text-[var(--accent)] shrink-0" />
                                                )}
                                                <span className="truncate">{fix.label}</span>
                                            </div>
                                            <p className="text-[11.5px] text-[var(--text-muted)] leading-snug">
                                                {fix.desc}
                                            </p>
                                        </div>
                                        <span className={`text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 transition-transform ${
                                            isApplied ? "text-emerald-500" : "text-[var(--accent)] group-hover:translate-x-0.5"
                                        }`}>
                                            {isApplied ? "Applied" : "Apply"}
                                            {!isApplied && <ArrowRight size={13} />}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-neutral-200/60 dark:border-white/[0.07] flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                        <CheckCircle2 size={13} className="text-emerald-500" />
                        Non-destructive cleaning steps
                    </span>
                    <button
                        type="button"
                        onClick={() => {
                            onClose?.();
                            onOpenQuality?.();
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] text-white text-[12px] font-semibold hover:opacity-90 transition-opacity cursor-pointer inline-flex items-center gap-1.5"
                    >
                        <span>Open Data Quality</span>
                        <ArrowRight size={13} />
                    </button>
                </div>
            </div>
        </div>
    );

    return typeof document !== "undefined" ? createPortal(drawer, document.body) : drawer;
}
