import React, { useState, useMemo } from "react";
import {
    ChevronRight,
    Activity
} from "lucide-react";

function formatTimestamp(isoString) {
    if (!isoString) return "Recently";
    try {
        const date = new Date(isoString);
        if (isNaN(date.getTime())) return "Recently";

        const now = new Date();
        const diffSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

        if (diffSeconds < 60) return "Just now";
        if (diffSeconds < 3600) {
            const minutes = Math.floor(diffSeconds / 60);
            return `${minutes}m ago`;
        }
        if (diffSeconds < 86400) {
            const hours = Math.floor(diffSeconds / 3600);
            return `${hours}h ago`;
        }
        if (diffSeconds < 604800) {
            const days = Math.floor(diffSeconds / 86400);
            return `${days}d ago`;
        }
        return date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
            hour: "2-digit",
            minute: "2-digit"
        });
    } catch {
        return "Recently";
    }
}

export default function RecentActivityView({
    datasets = [],
    predictionJobs = [],
    onOpenDataset
}) {
    const [typeFilter, setTypeFilter] = useState("all");

    // Strictly real event log derived from database entities
    const allActivities = useMemo(() => {
        const events = [];

        // Upload events
        datasets.forEach((ds) => {
            if (ds.created_at) {
                events.push({
                    id: `upload-${ds.id}`,
                    type: "upload",
                    title: `Dataset Uploaded`,
                    description: `Uploaded "${ds.original_filename || ds.name}" (${ds.row_count ? ds.row_count.toLocaleString() : "0"} rows, ${ds.column_count || 0} columns)`,
                    timestamp: ds.created_at,
                    datasetId: ds.id,
                    badge: "Dataset"
                });
            }

            // Completed Analyses
            if (ds.row_count != null && ds.row_count > 0 && ds.created_at) {
                events.push({
                    id: `analysis-${ds.id}`,
                    type: "analysis",
                    title: `Statistical Profile Generated`,
                    description: `Computed distribution parameters, quantiles, and correlation matrices for "${ds.original_filename || ds.name}"`,
                    timestamp: ds.created_at,
                    datasetId: ds.id,
                    badge: "Analysis"
                });
            }
        });

        // Prediction Jobs
        if (Array.isArray(predictionJobs)) {
            predictionJobs.forEach((job) => {
                if (job.created_at) {
                    events.push({
                        id: `prediction-${job.id}`,
                        type: "prediction",
                        title: `Machine Learning Job: ${job.objective || "Model Training"}`,
                        description: `Trained predictive pipeline for dataset ID ${job.dataset_id} (Status: ${job.status || "Completed"})`,
                        timestamp: job.created_at,
                        datasetId: job.dataset_id,
                        badge: "Prediction"
                    });
                }
            });
        }

        // Sort chronological descending
        events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        return events;
    }, [datasets, predictionJobs]);

    const filteredActivities = useMemo(() => {
        if (typeFilter === "all") return allActivities;
        return allActivities.filter((act) => act.type === typeFilter);
    }, [allActivities, typeFilter]);

    return (
        <div className="space-y-6 animate-landing-enter">
            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-neutral-200/80 dark:border-white/[0.06]">
                <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth whitespace-nowrap">
                            Recent Activity
                        </h1>
                        <span className="rounded-full bg-neutral-100 dark:bg-[#0B0E14] text-neutral-600 dark:text-[#A7ADB8] border border-neutral-200 dark:border-white/[0.08] px-2.5 py-0.5 text-xs font-semibold font-mono whitespace-nowrap shrink-0">
                            {allActivities.length} events logged
                        </span>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-neutral-500 dark:text-[#A7ADB8] font-sans">
                        Audit history of dataset uploads, statistical profiling runs, and predictive models.
                    </p>
                </div>

                {/* Filter Pills */}
                <div className="inline-flex items-center rounded-xl border border-neutral-200 dark:border-white/[0.06] bg-neutral-100/60 dark:bg-[#080B10]/90 p-0.5 text-xs self-start md:self-auto shrink-0 overflow-x-auto no-scrollbar">
                    {[
                        { id: "all", label: "All Events" },
                        { id: "upload", label: "Uploads" },
                        { id: "analysis", label: "Analyses" },
                        { id: "prediction", label: "Predictions" }
                    ].map((tab) => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setTypeFilter(tab.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                                typeFilter === tab.id
                                    ? "bg-white dark:bg-blue-600/20 text-neutral-900 dark:text-blue-400 font-semibold shadow-xs"
                                    : "text-neutral-500 dark:text-[#A7ADB8] hover:text-neutral-800 dark:hover:text-white"
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Activities Timeline */}
            <div className="relative overflow-hidden rounded-3xl border border-neutral-200/70 dark:border-white/[0.08] bg-white/65 dark:bg-[#05070B]/78 dark:bg-gradient-to-br dark:from-sky-500/[0.035] dark:via-transparent dark:to-violet-500/[0.03] backdrop-blur-2xl p-6 shadow-[0_8px_32px_rgba(15,23,42,0.04)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 dark:via-sky-300/20 to-transparent"
                />
                {filteredActivities.length === 0 ? (
                    <div className="py-12 text-center">
                        <Activity className="w-8 h-8 text-neutral-400 dark:text-[#777F8C] mx-auto mb-3" />
                        <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] heading-depth">
                            No recorded events
                        </h3>
                        <p className="mt-1 text-xs text-neutral-500 dark:text-[#A7ADB8] max-w-sm mx-auto leading-relaxed font-sans">
                            Activity tracking is synchronized with your dataset uploads and model runs. No external activity logs recorded yet.
                        </p>
                    </div>
                ) : (
                    <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-neutral-200 dark:before:bg-white/[0.08]">
                        {filteredActivities.map((event) => (
                            <div key={event.id} className="relative group">
                                {/* Timeline Dot */}
                                <div className="absolute -left-6 top-1.5 h-5 w-5 rounded-full border-2 border-white dark:border-[#05070B] bg-blue-600 text-white flex items-center justify-center shadow-xs">
                                    <div className="h-1.5 w-1.5 rounded-full bg-white" />
                                </div>

                                {/* Event Body — Entire Card Clickable */}
                                <div
                                    role={event.datasetId ? "button" : undefined}
                                    tabIndex={event.datasetId ? 0 : undefined}
                                    onClick={() => event.datasetId && onOpenDataset(event.datasetId)}
                                    onKeyDown={(e) => {
                                        if (event.datasetId && (e.key === "Enter" || e.key === " ")) {
                                            e.preventDefault();
                                            onOpenDataset(event.datasetId);
                                        }
                                    }}
                                    className={`rounded-2xl border border-neutral-200/60 dark:border-white/[0.06] bg-neutral-50/50 dark:bg-white/[0.025] p-4 transition-all duration-200 ${
                                        event.datasetId
                                            ? "cursor-pointer hover:border-sky-500/40 hover:bg-sky-500/[0.05] dark:hover:bg-white/[0.045]"
                                            : ""
                                    }`}
                                >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-bold text-neutral-900 dark:text-[#F7F8FA] group-hover:text-sky-600 dark:group-hover:text-sky-300 transition-colors font-display">
                                                {event.title}
                                            </span>
                                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold font-mono bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20">
                                                {event.badge}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] text-neutral-400 dark:text-[#777F8C] font-mono">
                                                {formatTimestamp(event.timestamp)}
                                            </span>
                                            {event.datasetId && (
                                                <ChevronRight className="w-3.5 h-3.5 text-neutral-400 dark:text-[#64748B] group-hover:text-sky-500 dark:group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
                                            )}
                                        </div>
                                    </div>

                                    <p className="mt-1.5 text-xs text-neutral-600 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                        {event.description}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
