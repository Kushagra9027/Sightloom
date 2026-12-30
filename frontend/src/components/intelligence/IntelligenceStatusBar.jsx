import React from "react";
import { RefreshCw, Cpu } from "lucide-react";
import { Button, Skeleton } from "../ui";

export function IntelligenceLoadingState() {
    return (
        <div className="p-5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] space-y-4">
            <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-56" />
                <Skeleton className="h-8 w-28" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-24 w-full rounded-xl" />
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
        <div className="relative overflow-hidden flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(18,22,32,0.62)] backdrop-blur-[14px] shadow-[0_8px_28px_rgba(0,0,0,0.06)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div className="flex flex-wrap items-center gap-2.5 text-[12.5px] text-[var(--text-muted)]">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--accent)]/15 text-[var(--accent)] shrink-0">
                    <Cpu size={13} strokeWidth={1.8} />
                </span>
                <span className="font-semibold text-[var(--text)] tracking-[-0.01em]">
                    Adaptive Intelligence
                </span>
                <span className="h-1 w-1 rounded-full bg-[var(--text-faint)]/60" />
                <span className="inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                    <span>{model_used === "hybrid_ai" ? "AI + Deterministic" : "Deterministic"}</span>
                </span>
                <span className="h-1 w-1 rounded-full bg-[var(--text-faint)]/60" />
                <span className="font-mono text-[11.5px] tabular-nums">
                    {is_cached ? "Cached" : `${Math.round(execution_time_ms || 0)}ms`}
                </span>
                {budget?.sampling_applied && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400">
                        Sampled {budget.sample_size?.toLocaleString()} / {budget.total_rows?.toLocaleString()}
                    </span>
                )}
                {status === "rate_limited" && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/10 border border-amber-500/25 text-amber-600 dark:text-amber-400">
                        AI quota active
                    </span>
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
