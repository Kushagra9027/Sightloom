import React, { useMemo } from "react";

function SeverityBadge({ severity, rationale }) {
    const configs = {
        High: {
            bg: "bg-rose-500/10",
            text: "text-rose-600 dark:text-rose-400",
            border: "border-rose-500/20",
            dot: "bg-rose-500 animate-pulse"
        },
        Moderate: {
            bg: "bg-amber-500/10",
            text: "text-amber-600 dark:text-amber-400",
            border: "border-amber-500/20",
            dot: "bg-amber-500"
        },
        Low: {
            bg: "bg-emerald-500/10",
            text: "text-emerald-600 dark:text-emerald-400",
            border: "border-emerald-500/20",
            dot: "bg-emerald-500"
        }
    };
    const config = configs[severity] || configs.Low;

    return (
        <span
            title={rationale || `Statistical severity: ${severity}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border cursor-help ${config.bg} ${config.text} ${config.border}`}
        >
            <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
            {severity || "Low"}
        </span>
    );
}

function ClassificationBadge({ classification }) {
    if (!classification) return null;
    const isError = classification.toLowerCase().includes("error") || classification.toLowerCase().includes("inconsistency");

    if (isError) {
        return (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400">
                <span>⚠️</span>
                <span>Suspected Data Errors</span>
            </span>
        );
    }

    return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium border bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400">
            <span>📊</span>
            <span>Valid Extreme Observations (Heavy Tail)</span>
        </span>
    );
}

export default function DataQualityTab({
    profile,
    advancedEda,
    cleaningSteps = [],
    onAddCleaningStep,
    onToggleCleaningStep,
    onRemoveCleaningStep,
    onUndoCleaning,
    onRedoCleaning,
    canUndoCleaning = false,
    canRedoCleaning = false,
    filteredRowCount = null
}) {
    const overview = profile?.overview || {};
    const columns = useMemo(() => profile?.columns || [], [profile]);
    const outliers = useMemo(() => advancedEda?.outliers || [], [advancedEda]);

    const totalRows = overview.total_rows ?? 0;
    const totalCols = overview.total_columns ?? columns.length;
    const missingVals = overview.missing_values ?? 0;
    const duplicateRows = overview.duplicate_rows ?? 0;
    const duplicatePct = overview.duplicate_percentage ?? 0;

    const totalCells = totalRows * totalCols;
    const missingPct = totalCells > 0 ? ((missingVals / totalCells) * 100).toFixed(1) : "0.0";

    // Health Score from backend weighted penalty model (floor, never 100 when any penalty > 0)
    const { healthScore, penalties, constantCols, highMissingCols } = useMemo(() => {
        const backendScore = profile?.health?.score ?? overview.health_score;
        const backendPenalties = profile?.health?.penalties || [];
        let score = backendScore;
        if (score == null) {
            const missingPenalty = Math.min(40, parseFloat(missingPct) * 0.4);
            const dupPenalty = Math.min(25, duplicatePct * 0.25);
            const hasPenalty = missingVals > 0 || duplicateRows > 0;
            score = Math.max(0, Math.floor(100 - missingPenalty - dupPenalty));
            if (hasPenalty && score >= 100) score = 99;
        }
        const consts = columns.filter((c) => c.is_constant || c.is_near_constant);
        const highMiss = columns.filter((c) => c.missing_percentage > 20);
        return { healthScore: score, penalties: backendPenalties, constantCols: consts, highMissingCols: highMiss };
    }, [profile, overview, columns, missingPct, duplicatePct, missingVals, duplicateRows]);

    return (
        <div className="space-y-3">
            {/* Header Quality Health Card */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {/* Health Meter Card */}
                <div className="md:col-span-1 p-4 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(22,28,40,0.58)] backdrop-blur-[12px] flex flex-col justify-between items-center text-center">
                    <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
                        Dataset Health Index
                    </span>

                    <div className="my-4 relative flex items-center justify-center">
                        <div className="text-4xl sm:text-5xl font-extrabold font-mono tracking-tight text-emerald-500 dark:text-emerald-400">
                            {healthScore}
                        </div>
                        <span className="text-xs font-mono text-neutral-400 ml-1">/100</span>
                    </div>

                    <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden mb-2">
                        <div
                            className={`h-full rounded-full transition-all ${
                                healthScore >= 80 ? "bg-emerald-500" : healthScore >= 60 ? "bg-amber-500" : "bg-rose-500"
                            }`}
                            style={{ width: `${healthScore}%` }}
                        />
                    </div>

                    <span className="text-xs text-neutral-500">
                        {healthScore >= 80 ? "Production-ready data quality" : healthScore >= 60 ? "Moderate hygiene issues noted" : "Critical anomalies require cleanup"}
                    </span>
                    {penalties.some((p) => p.points > 0) && (
                        <div className="w-full mt-3 pt-2.5 border-t border-neutral-200 dark:border-neutral-800 space-y-1 text-left">
                            {penalties.filter((p) => p.points > 0).map((p) => (
                                <div key={p.name} className="flex items-center justify-between text-[10px] font-mono">
                                    <span className="text-neutral-500 dark:text-neutral-400">{p.label}</span>
                                    <span className="text-rose-500 font-semibold">-{p.points} pts</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* KPI Metrics */}
                <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] flex flex-col justify-between">
                        <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Missing Value Rate</span>
                        <div className="my-2">
                            <span className="text-2xl font-bold font-mono text-neutral-900 dark:text-white">{missingPct}%</span>
                            <span className="text-xs text-neutral-400 block font-mono">({missingVals.toLocaleString()} cells)</span>
                        </div>
                        <span className="text-[11px] text-neutral-500">
                            {highMissingCols.length} features exceed 20% missingness threshold
                        </span>
                    </div>

                    <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] flex flex-col justify-between">
                        <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Duplicate Rows</span>
                        <div className="my-2">
                            <span className="text-2xl font-bold font-mono text-neutral-900 dark:text-white">{duplicateRows.toLocaleString()}</span>
                            <span className="text-xs text-neutral-400 block font-mono">({duplicatePct}% of rows)</span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-neutral-500">
                                Identical duplicate observations detected
                            </span>
                            {duplicateRows > 0 && onAddCleaningStep && (
                                <button
                                    type="button"
                                    onClick={() => onAddCleaningStep({ type: "deduplicate", label: "Remove duplicate rows" })}
                                    className="px-2 py-1 rounded bg-[var(--accent)] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                                >
                                    Remove
                                </button>
                            )}
                        </div>
                    </div>

                    <div className="p-4 rounded-xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] flex flex-col justify-between">
                        <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-wider">Zero/Near-Zero Variance</span>
                        <div className="my-2">
                            <span className="text-2xl font-bold font-mono text-neutral-900 dark:text-white">{constantCols.length}</span>
                            <span className="text-xs text-neutral-400 block">constant features</span>
                        </div>
                        <span className="text-[11px] text-neutral-500">
                            Features carrying zero statistical entropy
                        </span>
                    </div>
                </div>
            </div>

            {/* Outliers & Anomalies Diagnostics */}
            <div className="p-5 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] shadow-xs">
                <div className="flex items-center justify-between mb-4">
                    <div>
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Statistical Outlier &amp; Heavy-Tail Diagnostics
                        </h3>
                        <p className="text-xs text-neutral-500">
                            Tukey&apos;s Interquartile Range (IQR) fence evaluation [Q1 - 1.5&times;IQR, Q3 + 1.5&times;IQR]
                        </p>
                    </div>
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        {outliers.length} Features Evaluated
                    </span>
                </div>

                {outliers.length > 0 ? (
                    <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-xs">
                            <thead>
                                <tr className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60 text-[11px] font-semibold text-neutral-400 uppercase">
                                    <th className="p-3 text-left">Feature</th>
                                    <th className="p-3 text-left">Severity</th>
                                    <th className="p-3 text-right">Outliers</th>
                                    <th className="p-3 text-right">Percentage</th>
                                    <th className="p-3 text-right">Lower Fence</th>
                                    <th className="p-3 text-right">Upper Fence</th>
                                    <th className="p-3 text-left">Classification</th>
                                    {onAddCleaningStep && <th className="p-3 text-right">Action</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60">
                                {outliers.map((o) => (
                                    <tr key={o.column} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/40 font-mono">
                                        <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200">{o.column}</td>
                                        <td className="p-3 font-sans"><SeverityBadge severity={o.severity} rationale={o.severity_rationale} /></td>
                                        <td className="p-3 text-right text-neutral-700 dark:text-neutral-300">{o.outlier_count?.toLocaleString()}</td>
                                        <td className="p-3 text-right text-neutral-500">{o.outlier_percentage}%</td>
                                        <td className="p-3 text-right text-neutral-400">{o.lower_bound?.toLocaleString()}</td>
                                        <td className="p-3 text-right text-neutral-400">{o.upper_bound?.toLocaleString()}</td>
                                        <td className="p-3 font-sans"><ClassificationBadge classification={o.classification} /></td>
                                        {onAddCleaningStep && (
                                            <td className="p-3 text-right font-sans">
                                                <button
                                                    type="button"
                                                    onClick={() => onAddCleaningStep({ type: "clip_outliers", column: o.column, label: `Cap IQR outliers on ${o.column}` })}
                                                    className="px-2 py-1 rounded border border-[var(--border)] text-[11px] font-medium hover:border-[var(--accent)] cursor-pointer"
                                                >
                                                    Cap IQR
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    <div className="py-12 text-center text-xs text-neutral-400">
                        No extreme statistical outliers detected across quantitative dimensions.
                    </div>
                )}
            </div>

            {/* Non-Destructive Cleaning Steps Pipeline */}
            <div className="p-5 rounded-2xl border border-neutral-200/90 dark:border-[#1A202A] bg-white dark:bg-[#0C0F14] shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                            Non-Destructive Cleaning Steps
                        </h3>
                        <p className="text-xs text-neutral-500">
                            Applied live across all Explorations queries without altering your source file. ({(filteredRowCount ?? totalRows).toLocaleString()} of {totalRows.toLocaleString()} rows)
                        </p>
                    </div>
                    <div className="flex items-center gap-2 text-xs">
                        {onUndoCleaning && (
                            <button
                                type="button"
                                disabled={!canUndoCleaning}
                                onClick={onUndoCleaning}
                                className="px-2.5 py-1 rounded border border-[var(--border)] disabled:opacity-40 cursor-pointer"
                            >
                                Undo
                            </button>
                        )}
                        {onRedoCleaning && (
                            <button
                                type="button"
                                disabled={!canRedoCleaning}
                                onClick={onRedoCleaning}
                                className="px-2.5 py-1 rounded border border-[var(--border)] disabled:opacity-40 cursor-pointer"
                            >
                                Redo
                            </button>
                        )}
                    </div>
                </div>

                {cleaningSteps.length === 0 ? (
                    <div className="text-xs text-neutral-500 py-2">
                        No active cleaning steps. Use &quot;Remove&quot; on duplicates or &quot;Cap IQR&quot; on outlier features above to add a step.
                    </div>
                ) : (
                    <div className="space-y-2">
                        {cleaningSteps.map((step) => (
                            <div key={step.id} className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] text-xs">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={step.enabled !== false}
                                        onChange={() => onToggleCleaningStep?.(step.id)}
                                    />
                                    <span className={step.enabled === false ? "line-through opacity-50" : "font-medium"}>
                                        {step.label || step.type}
                                    </span>
                                </label>
                                <button
                                    type="button"
                                    onClick={() => onRemoveCleaningStep?.(step.id)}
                                    className="text-[var(--danger)] text-xs cursor-pointer"
                                >
                                    Delete
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
