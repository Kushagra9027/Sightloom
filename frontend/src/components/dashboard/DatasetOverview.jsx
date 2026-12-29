import React from "react";
import { Database, AlertTriangle, Copy, CheckCircle2 } from "lucide-react";

function formatNumber(num) {
    if (num === null || num === undefined) return "0";
    return Number(num).toLocaleString();
}

export default function DatasetOverview({ profile, insightsCount }) {
    const overview = profile?.overview || {};
    const totalRows = overview.total_rows ?? profile?.row_count ?? 0;
    const totalCols = overview.total_columns ?? profile?.column_count ?? 0;
    const missingValues = overview.missing_values ?? 0;
    const duplicateRows = overview.duplicate_rows ?? 0;
    const duplicatePct = overview.duplicate_percentage ?? 0;

    // Calculate missing cells percentage
    const totalCells = totalRows * totalCols;
    const missingPct = totalCells > 0 ? ((missingValues / totalCells) * 100).toFixed(1) : "0.0";

    const stats = [
        {
            label: "Total Records",
            value: formatNumber(totalRows),
            subtitle: `${totalCols} columns observed`,
            icon: <Database className="w-4 h-4 text-violet-600 dark:text-violet-400" />,
            badgeColor: "bg-violet-500/10 dark:bg-violet-500/20 text-violet-600 dark:text-violet-400 border-violet-500/20"
        },
        {
            label: "Missing Values",
            value: formatNumber(missingValues),
            subtitle: `${missingPct}% of total cells`,
            icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
            badgeColor: missingValues > 0
                ? "bg-amber-500/10 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 border-amber-500/20"
                : "bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
        },
        {
            label: "Duplicate Rows",
            value: formatNumber(duplicateRows),
            subtitle: `${duplicatePct}% of dataset`,
            icon: <Copy className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
            badgeColor: duplicateRows > 0
                ? "bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 border-rose-500/20"
                : "bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
        },
        {
            label: "Verified Findings",
            value: formatNumber(insightsCount ?? 0),
            subtitle: "Phase D1 Python Detectors",
            icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
            badgeColor: "bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
        }
    ];

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            {stats.map((s, idx) => (
                <div
                    key={idx}
                    className="relative overflow-hidden rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 shadow-sm transition-all hover:border-neutral-300 dark:hover:border-slate-700/80 hover:shadow-md flex flex-col justify-between"
                >
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-neutral-600 dark:text-slate-400 tracking-wider uppercase">
                            {s.label}
                        </span>
                        <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${s.badgeColor}`}>
                            {s.icon}
                        </div>
                    </div>
                    <div className="mt-3 flex items-baseline gap-2">
                        <span className="text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
                            {s.value}
                        </span>
                    </div>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-slate-500 font-medium">
                        {s.subtitle}
                    </p>
                </div>
            ))}
        </div>
    );
}
