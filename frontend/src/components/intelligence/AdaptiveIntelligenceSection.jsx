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
                <div className="p-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] space-y-1.5">
                    <div className="text-[11px] font-mono uppercase text-[var(--text-muted)]">
                        Analytical Narrative
                    </div>
                    <p className="text-xs text-[var(--text)] leading-relaxed">
                        {intelligence.narrative.dataset_overview}
                    </p>
                </div>
            )}

            {notableCaveats.length > 0 && (
                <div className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] space-y-1.5">
                    <div className="text-[11px] font-mono uppercase text-[var(--warning)]">
                        Analytical Caveats & Confounding Checks ({notableCaveats.length})
                    </div>
                    <ul className="space-y-1 text-xs text-[var(--text-muted)] list-disc pl-4">
                        {notableCaveats.slice(0, 4).map((cav) => (
                            <li key={cav.id}>
                                <span className="font-medium text-[var(--text)]">{cav.title}:</span> {cav.description}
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
