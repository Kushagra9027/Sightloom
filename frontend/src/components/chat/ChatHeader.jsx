import React from "react";
import {
    ArrowLeft,
    FileSpreadsheet,
    MessageSquare,
    PanelRight
} from "lucide-react";

export default function ChatHeader({
    datasetName,
    datasetMetadata,
    conversationTitle,
    onBackToDashboard,
    onToggleAnalytics,
    analyticsOpen = false,
    hasAnalyticsResult = false,
    embedded = false
}) {
    return (
        <header className="h-12 shrink-0 border-b border-neutral-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#08090B]/90 px-3.5 sm:px-4 flex items-center justify-between gap-3 backdrop-blur-md z-10">
            {/* Left: Overview (standalone only), Left Panel Toggle, Thread Title + Dataset Context */}
            <div className="flex items-center gap-2 min-w-0">
                {!embedded && onBackToDashboard && (
                    <>
                        <button
                            type="button"
                            onClick={onBackToDashboard}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] px-2.5 py-1 text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:text-neutral-950 dark:hover:text-white transition cursor-pointer shrink-0"
                            title="Return to Workspace Overview"
                        >
                            <ArrowLeft className="w-3.5 h-3.5" />
                            <span>Overview</span>
                        </button>
                        <div className="h-4 w-px bg-neutral-200 dark:bg-white/[0.1] hidden sm:block shrink-0" />
                    </>
                )}

                <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 dark:bg-[#38BDF8]/15 text-sky-600 dark:text-[#38BDF8] border border-sky-500/20">
                        <MessageSquare className="w-3.5 h-3.5" />
                    </span>

                    <span className="text-xs sm:text-[13px] font-semibold text-neutral-900 dark:text-[#F7F8FA] truncate max-w-[180px] sm:max-w-[260px]">
                        {conversationTitle || "New Analytical Thread"}
                    </span>

                    {datasetName && (
                        <span
                            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-neutral-200/90 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:text-[#CBD5E1] truncate max-w-[220px]"
                            title={datasetName}
                        >
                            <FileSpreadsheet className="w-3 h-3 text-sky-600 dark:text-[#38BDF8] shrink-0" />
                            <span className="truncate">{datasetName}</span>
                            {datasetMetadata?.rowCount ? (
                                <span className="text-[10px] font-mono text-neutral-400 dark:text-[#777F8C] shrink-0">
                                    · {datasetMetadata.rowCount.toLocaleString()}×{datasetMetadata.colCount}
                                </span>
                            ) : null}
                        </span>
                    )}
                </div>
            </div>

            {/* Right: Analytics Panel Toggle */}
            <div className="flex items-center gap-1 shrink-0">
                <button
                    type="button"
                    onClick={onToggleAnalytics}
                    aria-pressed={analyticsOpen}
                    aria-label={analyticsOpen ? "Hide analytics panel" : "Show analytics panel"}
                    title={analyticsOpen ? "Hide analytics panel" : "Show analytics panel"}
                    className={`relative inline-flex items-center justify-center h-8 w-8 rounded-lg transition cursor-pointer !outline-none focus-visible:!outline-none ${
                        analyticsOpen
                            ? "text-sky-600 dark:text-[#38BDF8] bg-sky-50 dark:bg-[#38BDF8]/12"
                            : "text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.06]"
                    }`}
                >
                    <PanelRight className="w-[17px] h-[17px]" strokeWidth={1.75} />
                    {hasAnalyticsResult && !analyticsOpen && (
                        <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-[#38BDF8]" />
                    )}
                </button>
            </div>
        </header>
    );
}
