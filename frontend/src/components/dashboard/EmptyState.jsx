import React from "react";
import { Upload, Database } from "lucide-react";

export default function EmptyState({
    title = "No dataset selected",
    description = "Select or upload a dataset to generate verified statistical insights and AI executive intelligence.",
    actionLabel = "Upload Dataset",
    onAction,
    onUploadClick,
    icon
}) {
    const handleAction = onAction || onUploadClick;

    return (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 dark:border-slate-800 bg-white dark:bg-slate-900/30 p-10 sm:p-14 text-center my-8 shadow-sm">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-neutral-100 dark:bg-slate-800/60 text-neutral-600 dark:text-slate-400 mb-5 border border-neutral-200 dark:border-slate-700/50 shadow-inner">
                {icon || <Database className="w-8 h-8 text-neutral-600 dark:text-slate-400" />}
            </div>
            <h3 className="text-lg font-bold text-neutral-950 dark:text-white tracking-tight">
                {title}
            </h3>
            <p className="mt-2 text-xs sm:text-sm text-neutral-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed font-normal">
                {description}
            </p>
            {handleAction && (
                <button
                    type="button"
                    onClick={handleAction}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl bg-neutral-950 dark:bg-white px-5 py-2.5 text-xs sm:text-sm font-semibold text-white dark:text-neutral-950 shadow-md shadow-neutral-950/15 dark:shadow-none hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-all cursor-pointer"
                >
                    <Upload className="w-4 h-4" />
                    <span>{actionLabel}</span>
                </button>
            )}
        </div>
    );
}
