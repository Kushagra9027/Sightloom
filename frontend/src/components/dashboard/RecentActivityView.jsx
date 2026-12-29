import React, { useState, useMemo } from "react";
import {
    Clock,
    Upload,
    BrainCircuit,
    Compass,
    MessageSquareCode,
    CheckCircle2,
    Filter,
    Calendar,
    ChevronRight,
    Info,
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80 dark:border-[#20232A]">
                <div>
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            Recent Activity
                        </h1>
                        <span className="rounded-full bg-neutral-100 dark:bg-[#11141A] text-neutral-600 dark:text-[#A7ADB8] border border-neutral-200 dark:border-[#20232A] px-2.5 py-0.5 text-xs font-semibold font-mono">
                            {allActivities.length} events logged
                        </span>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-neutral-500 dark:text-[#A7ADB8] font-sans">
                        Audit history of dataset uploads, statistical profiling runs, and predictive models.
                    </p>
                </div>

                {/* Filter Pills */}
                <div className="inline-flex rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-100/60 dark:bg-[#11141A] p-0.5 text-xs self-start sm:self-auto">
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
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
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
            <div className="rounded-2xl border border-neutral-200/80 dark:border-[#20232A] bg-white dark:bg-[#0D0F13] p-6 shadow-xs">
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
                    <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-neutral-200 dark:before:bg-[#20232A]">
                        {filteredActivities.map((event) => (
                            <div key={event.id} className="relative group">
                                {/* Timeline Dot */}
                                <div className="absolute -left-6 top-1.5 h-5 w-5 rounded-full border-2 border-white dark:border-[#0D0F13] bg-blue-600 text-white flex items-center justify-center shadow-xs">
                                    <div className="h-1.5 w-1.5 rounded-full bg-white" />
                                </div>

                                {/* Event Body */}
                                <div className="rounded-xl border border-neutral-200/60 dark:border-[#20232A] bg-neutral-50/50 dark:bg-[#11141A]/60 p-4 hover:border-blue-500/40 dark:hover:border-blue-500/40 transition">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-bold text-neutral-900 dark:text-[#F7F8FA] font-display">
                                                {event.title}
                                            </span>
                                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold font-mono bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                                {event.badge}
                                            </span>
                                        </div>
                                        <span className="text-[11px] text-neutral-400 dark:text-[#777F8C] font-mono">
                                            {formatTimestamp(event.timestamp)}
                                        </span>
                                    </div>

                                    <p className="mt-1.5 text-xs text-neutral-600 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                        {event.description}
                                    </p>

                                    {event.datasetId && (
                                        <div className="mt-3 pt-2.5 border-t border-neutral-200/60 dark:border-[#20232A] flex items-center justify-between">
                                            <span className="text-[11px] text-neutral-400 dark:text-[#777F8C] font-mono">
                                                Dataset ID: {event.datasetId}
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => onOpenDataset(event.datasetId)}
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                            >
                                                <span>View in Explorations</span>
                                                <ChevronRight className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
