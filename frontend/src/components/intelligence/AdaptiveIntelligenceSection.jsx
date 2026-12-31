import React, { useMemo } from "react";
import { useDatasetIntelligence } from "../../hooks/useDatasetIntelligence";
import IntelligenceStatusBar, { IntelligenceLoadingState } from "./IntelligenceStatusBar";
import DatasetUnderstandingCard from "./DatasetUnderstandingCard";
import AdaptiveDashboardGrid from "./AdaptiveDashboardGrid";
import FindingsPanel from "./FindingsPanel";
import RecommendedDeepDivesPanel from "./RecommendedDeepDivesPanel";

export default function AdaptiveIntelligenceSection({
    datasetId,
    onNavigateTab,
    onAskFollowUp,
    intelState = null,
    hideDashboardGrid = false,
}) {
    const internalState = useDatasetIntelligence(datasetId, { enabled: Boolean(datasetId) && !intelState });
    const {
        intelligence,
        loading,
        regenerating,
        error,
        refetch,
        regenerate
    } = intelState || internalState;

    const evidenceById = useMemo(() => {
        const map = {};
        (intelligence?.evidence?.items || []).forEach((item) => {
            map[item.evidence_id] = item;
        });
        return map;
    }, [intelligence]);

    if (!datasetId) return null;
    if (loading && !intelligence) return <IntelligenceLoadingState />;
    if (error && !intelligence) {
        return (
            <div className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text-muted)] flex items-center justify-between gap-3">
                <span>{error}</span>
                <button
                    type="button"
                    onClick={refetch}
                    className="px-2.5 py-1 rounded border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)] hover:border-[var(--accent)] cursor-pointer shrink-0"
                >
                    Retry
                </button>
            </div>
        );
    }
    if (!intelligence) return null;

    const notableCaveats = (intelligence.caveats || []).filter((c) => c.severity === "high" || c.severity === "medium");

    return (
        <section aria-label="Universal Dataset Intelligence" className="relative space-y-4">
            {/* Soft ambient luminance behind optical glass panels */}
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-x-0 top-24 h-[520px] -z-10 opacity-70 dark:opacity-100"
                style={{
                    background:
                        "radial-gradient(ellipse 46% 38% at 22% 28%, rgba(56,189,248,0.10), transparent 72%), radial-gradient(ellipse 42% 36% at 80% 42%, rgba(99,102,241,0.08), transparent 70%)",
                }}
            />

            <IntelligenceStatusBar
                intelligence={intelligence}
                loading={loading}
                regenerating={regenerating}
                onRegenerate={regenerate}
            />

            {error && (
                <div className="p-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--warning)] flex items-center justify-between gap-3">
                    <span>{error}</span>
                    <button
                        type="button"
                        onClick={regenerate}
                        className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text)] cursor-pointer shrink-0"
                    >
                        Retry
                    </button>
                </div>
            )}

            <DatasetUnderstandingCard understanding={intelligence.understanding} />

            {!hideDashboardGrid && (
                <AdaptiveDashboardGrid
                    overview={intelligence.overview}
                    findings={intelligence.findings}
                    investigations={intelligence.investigations}
                    onNavigateTab={onNavigateTab}
                    onAskFollowUp={onAskFollowUp}
                />
            )}

            {intelligence.narrative?.dataset_overview && (
                <div className="relative overflow-hidden p-5 sm:p-6 rounded-[24px] border border-white/80 dark:border-white/[0.08] bg-white/65 dark:bg-[rgba(13,17,26,0.52)] backdrop-blur-[28px] backdrop-saturate-[190%] shadow-[0_12px_40px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.75)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.11)] space-y-2">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[var(--accent)]/40 to-transparent"
                    />
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-0 top-5 bottom-5 w-[3px] rounded-r-full bg-gradient-to-b from-[var(--accent)] via-[var(--accent)]/50 to-transparent"
                    />
                    <div className="pl-3.5 space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                            Analytical Narrative
                        </div>
                        <p className="text-[15.5px] sm:text-[16px] text-[var(--text)] leading-[1.7] max-w-4xl">
                            {intelligence.narrative.dataset_overview}
                        </p>
                    </div>
                </div>
            )}

            {notableCaveats.length > 0 && (
                <div className="relative overflow-hidden p-5 rounded-[22px] border border-amber-500/25 bg-amber-500/[0.07] dark:bg-amber-500/[0.065] backdrop-blur-[20px] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-300">
                        Analytical Caveats & Confounding Checks ({notableCaveats.length})
                    </div>
                    <ul className="space-y-1.5 text-[13.5px] text-[var(--text-muted)] list-disc pl-5 leading-relaxed">
                        {notableCaveats.slice(0, 4).map((cav) => (
                            <li key={cav.id}>
                                <span className="font-semibold text-[var(--text)]">{cav.title}:</span> {cav.description}
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <FindingsPanel
                findings={intelligence.findings}
                evidenceById={evidenceById}
                investigations={intelligence.investigations}
                onNavigateTab={onNavigateTab}
                onAskFollowUp={onAskFollowUp}
            />

            <RecommendedDeepDivesPanel
                recommendations={intelligence.recommendations}
                suggestedQuestions={intelligence.suggested_next_questions}
                onNavigateTab={onNavigateTab}
                onAskFollowUp={onAskFollowUp}
            />
        </section>
    );
}
