import React from "react";
import { RefreshCw, Cpu } from "lucide-react";
import { Button, Skeleton } from "../ui";

export function IntelligenceLoadingState() {
    return (
        <div className="p-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] space-y-3">
            <div className="flex items-center justify-between">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-7 w-24" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
            </div>
        </div>
    );
}

export default function IntelligenceStatusBar({
    intelligence,
    loading = false,
    regenerating = false,
    onRegenerate
}) {
    if (!intelligence) return null;
    const { status, is_cached, model_used, budget, execution_time_ms } = intelligence;

    return (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-raised)] text-xs">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--text-muted)]">
                <Cpu size={14} className="text-[var(--accent)]" />
                <span className="font-semibold text-[var(--text)]">Adaptive Intelligence</span>
                <span>•</span>
                <span>Mode: {model_used === "hybrid_ai" ? "AI + Deterministic" : "Deterministic"}</span>
                <span>•</span>
                <span>{is_cached ? "Cached" : `${Math.round(execution_time_ms || 0)}ms`}</span>
                {budget?.sampling_applied && (
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--warning)]">
                        Sampled ({budget.sample_size?.toLocaleString()} of {budget.total_rows?.toLocaleString()})
                    </span>
                )}
                {status === "rate_limited" && (
                    <span className="text-[var(--warning)]">AI quota limit active</span>
                )}
            </div>

            {onRegenerate && (
                <Button
                    size="sm"
                    variant="secondary"
                    loading={regenerating || loading}
                    onClick={onRegenerate}
                    icon={<RefreshCw size={12} />}
                >
                    Regenerate
                </Button>
            )}
        </div>
    );
}
