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
        <section aria-label="Universal Dataset Intelligence" className="space-y-3">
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
                <div className="relative overflow-hidden p-5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] space-y-2">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute left-0 top-5 bottom-5 w-[3px] rounded-full bg-[var(--accent)]"
                    />
                    <div className="pl-3.5 space-y-1.5">
                        <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                            Analytical Narrative
                        </div>
                        <p className="text-[14.5px] sm:text-[15px] text-[var(--text)] leading-[1.68] max-w-4xl">
                            {intelligence.narrative.dataset_overview}
                        </p>
                    </div>
                </div>
            )}

            {notableCaveats.length > 0 && (
                <div className="p-4 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] dark:bg-amber-500/[0.07] backdrop-blur-[12px] space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-600 dark:text-amber-400">
                        Analytical Caveats & Confounding Checks ({notableCaveats.length})
                    </div>
                    <ul className="space-y-1.5 text-[13px] text-[var(--text-muted)] list-disc pl-5 leading-relaxed">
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
