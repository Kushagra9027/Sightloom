import React, { useState, useMemo, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
    Upload,
    Compass,
    MessageSquareCode,
    BrainCircuit,
    Database,
    FileSpreadsheet,
    ArrowUpRight,
    Clock,
    Sparkles,
    CheckCircle2,
    Calendar,
    ChevronRight,
    Activity,
    Info,
    Search,
    Flame,
    Eye,
    EyeOff,
    X
} from "lucide-react";

/**
 * Format relative or human-readable time from an ISO date string
 */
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
            year: date.getFullYear() !== now.getFullYear() ? "numeric" : undefined
        });
    } catch {
        return "Recently";
    }
}

/**
 * Format date nicely for calendar tooltip (e.g. "Saturday, Nov 21, 2026")
 */
function formatTooltipDate(isoDateString) {
    if (!isoDateString) return "";
    try {
        const [y, m, d] = isoDateString.split("-").map(Number);
        const date = new Date(y, m - 1, d);
        return date.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    } catch {
        return isoDateString;
    }
}

/**
 * Resolve clean file format badge label (e.g., CSV, XLSX, XLS)
 */
function getFormatBadge(dataset) {
    const raw = (dataset?.file_type || "").toLowerCase();
    if (raw.includes("csv")) return "CSV";
    if (raw.includes("xlsx")) return "XLSX";
    if (raw.includes("xls")) return "XLS";

    const filename = (dataset?.original_filename || dataset?.name || "").toLowerCase();
    if (filename.endsWith(".csv")) return "CSV";
    if (filename.endsWith(".xlsx")) return "XLSX";
    if (filename.endsWith(".xls")) return "XLS";

    return "TABULAR";
}

/**
 * Format byte count to human-readable string
 */
function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "--";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function WorkspaceOverview({
    userName,
    datasets = [],
    predictionJobs = [],
    activitySummary = null,
    onOpenUpload,
    onLoadSample,
    loadingSample = false,
    onOpenDataset,
    onExploreData,
    onNavigateAskSightloom,
    onNavigatePredictions,
    onViewAllDatasets,
    onViewAllActivity
}) {
    const [datasetFilter, setDatasetFilter] = useState("");
    const [hoveredCell, setHoveredCell] = useState(null);
    const [activityPeriod, setActivityPeriod] = useState("rolling");
    const [streakDropdownOpen, setStreakDropdownOpen] = useState(false);
    const streakDropdownRef = useRef(null);

    // Persisted Show/Hide stats toggle state + smooth collapse overflow guard
    const [showStats, setShowStats] = useState(() => {
        try {
            const stored = localStorage.getItem("sightloom_show_stats");
            return stored !== null ? stored !== "false" : true;
        } catch {
            return true;
        }
    });
    const [statsOverflowVisible, setStatsOverflowVisible] = useState(showStats);
    const statsAnimTimerRef = useRef(null);

    useEffect(() => {
        return () => {
            if (statsAnimTimerRef.current) clearTimeout(statsAnimTimerRef.current);
        };
    }, []);

    const handleToggleStats = () => {
        if (statsAnimTimerRef.current) clearTimeout(statsAnimTimerRef.current);
        setShowStats((prev) => {
            const next = !prev;
            if (!next) {
                setStatsOverflowVisible(false);
            } else {
                statsAnimTimerRef.current = setTimeout(() => {
                    setStatsOverflowVisible(true);
                }, 320);
            }
            try {
                localStorage.setItem("sightloom_show_stats", String(next));
            } catch {
                // Ignore localStorage errors
            }
            return next;
        });
    };

    // Close streak modal on Escape
    useEffect(() => {
        if (!streakDropdownOpen) return;

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setStreakDropdownOpen(false);
            }
        };

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [streakDropdownOpen]);

    // Real statistics calculation - strictly real backend data
    const totalDatasets = datasets.length;
    const totalAnalyses = useMemo(() => {
        return datasets.filter((d) => d.row_count != null && d.row_count > 0).length;
    }, [datasets]);

    const totalPredictionModels = useMemo(() => {
        return Array.isArray(predictionJobs) ? predictionJobs.length : 0;
    }, [predictionJobs]);

    // Construct real chronological activity timeline strictly from actual events
    const realActivities = useMemo(() => {
        const events = [];

        // 1. Dataset Upload Events
        datasets.forEach((ds) => {
            if (ds.created_at) {
                events.push({
                    id: `upload-${ds.id}`,
                    type: "upload",
                    title: `Uploaded ${ds.original_filename || ds.name}`,
                    subtitle: `${ds.row_count ? ds.row_count.toLocaleString() : "0"} rows · ${ds.column_count || 0} cols · ${getFormatBadge(ds)}`,
                    timestamp: ds.created_at,
                    datasetId: ds.id
                });
            }

            // 2. Completed Analysis Events for datasets with valid profiles
            if (ds.row_count != null && ds.row_count > 0 && ds.created_at) {
                events.push({
                    id: `analysis-${ds.id}`,
                    type: "analysis",
                    title: `Statistical profiling complete`,
                    subtitle: `${ds.original_filename || ds.name} (${ds.column_count || 0} features analyzed)`,
                    timestamp: ds.created_at,
                    datasetId: ds.id
                });
            }
        });

        // 3. Real Prediction Jobs
        if (Array.isArray(predictionJobs)) {
            predictionJobs.forEach((job) => {
                if (job.created_at) {
                    events.push({
                        id: `pred-${job.id}`,
                        type: "prediction",
                        title: `Trained ${job.objective || "predictive"} model`,
                        subtitle: job.status ? `Status: ${job.status}` : "Completed training",
                        timestamp: job.created_at,
                        datasetId: job.dataset_id
                    });
                }
            });
        }

        // Sort descending by timestamp
        events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        return events;
    }, [datasets, predictionJobs]);

    const totalActivityCount = realActivities.length;

    // Filtered recent datasets (up to 6 on overview)
    const filteredRecentDatasets = useMemo(() => {
        let list = datasets;
        if (datasetFilter.trim()) {
            const q = datasetFilter.toLowerCase();
            list = list.filter((d) =>
                (d.original_filename || d.name || "").toLowerCase().includes(q)
            );
        }
        return list.slice(0, 6);
    }, [datasets, datasetFilter]);

    // Display user name or fallback
    const displayName = userName ? userName.split(" ")[0] : "";

    // -------------------------------------------------------------------------
    // LOGIN STREAK & PUBLIC ACTIVITY DATA RESOLUTION
    // -------------------------------------------------------------------------
    const currentStreak = activitySummary?.streak?.current_streak ?? (totalDatasets > 0 ? 1 : 0);
    const longestStreak = activitySummary?.streak?.longest_streak ?? (totalDatasets > 0 ? 1 : 0);

    // Fallback weekly activity for local rendering if server summary is pending
    const weeklyActivity = useMemo(() => {
        if (activitySummary?.streak?.weekly_activity?.length) {
            return activitySummary.streak.weekly_activity;
        }

        // Generate last 7 days ending today as fallback
        const days = [];
        const now = new Date();
        const dayLetters = ["S", "M", "T", "W", "T", "F", "S"];
        const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

        for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            days.push({
                date: iso,
                day: dayLetters[d.getDay()],
                day_name: dayNames[d.getDay()],
                active: i === 0, // Mark today active
                is_today: i === 0
            });
        }
        return days;
    }, [activitySummary]);

    // Calendar & Breakdown Map
    const activityCalendar = useMemo(() => {
        return activitySummary?.activity_calendar || {};
    }, [activitySummary]);

    const activityBreakdown = useMemo(() => {
        return activitySummary?.activity_breakdown || {};
    }, [activitySummary]);

    const totalContributions = useMemo(() => {
        if (activitySummary?.total_contributions != null) {
            return activitySummary.total_contributions;
        }
        return totalDatasets + totalAnalyses + totalPredictionModels + 1;
    }, [activitySummary, totalDatasets, totalAnalyses, totalPredictionModels]);

    // -------------------------------------------------------------------------
    // 12-MONTH GROUPED CONTRIBUTION CALENDAR GENERATOR (LEETCODE-STYLE GRID)
    // Sunday = row 0 .. Saturday = row 6, grouped cleanly by month with bottom labels
    // -------------------------------------------------------------------------
    const { monthlyCalendarBlocks, periodContributions, periodActiveDays } = useMemo(() => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const blocks = [];
        let contribSum = 0;
        let activeDaysCount = 0;

        for (let i = 0; i < 12; i++) {
            const monthStart =
                activityPeriod === "year"
                    ? new Date(today.getFullYear(), i, 1)
                    : new Date(today.getFullYear(), today.getMonth() - (11 - i), 1);

            const year = monthStart.getFullYear();
            const monthIdx = monthStart.getMonth();
            const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

            const weeks = [];
            let currentWeek = Array(7).fill(null);

            for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
                const cur = new Date(year, monthIdx, dayNum);
                const dow = cur.getDay(); // 0 = Sun .. 6 = Sat
                const monthStr = String(monthIdx + 1).padStart(2, "0");
                const dayStr = String(dayNum).padStart(2, "0");
                const isoDate = `${year}-${monthStr}-${dayStr}`;

                const isFuture = cur > today;
                const isToday = cur.getTime() === today.getTime();
                const rawCount = isFuture ? 0 : activityCalendar[isoDate] || 0;

                if (!isFuture && rawCount > 0) {
                    contribSum += rawCount;
                    activeDaysCount += 1;
                }

                currentWeek[dow] = {
                    date: isoDate,
                    count: rawCount,
                    isFuture,
                    isToday,
                    breakdown: activityBreakdown[isoDate] || null
                };

                if (dow === 6 || dayNum === daysInMonth) {
                    weeks.push(currentWeek);
                    currentWeek = Array(7).fill(null);
                }
            }

            blocks.push({
                key: `${year}-${monthIdx}`,
                label: monthStart.toLocaleDateString("en-US", { month: "short" }),
                weeks
            });
        }

        return {
            monthlyCalendarBlocks: blocks,
            periodContributions: contribSum,
            periodActiveDays: activeDaysCount
        };
    }, [activityCalendar, activityBreakdown, activityPeriod]);

    const totalActiveDays = activitySummary?.streak?.total_active_days ?? periodActiveDays;
    const displayedContributions =
        activityPeriod === "rolling" ? totalContributions : periodContributions;

    // Refined Consistent Blue Color Family (Crisp LeetCode-style rounded cells)
    const getCellColor = (count) => {
        if (count === 0) {
            return "bg-[#EBEDF0] dark:bg-[#1E232E]";
        }
        if (count === 1) {
            return "bg-[#93C5FD] dark:bg-[#1E3A8A]";
        }
        if (count <= 3) {
            return "bg-[#3B82F6] dark:bg-[#2563EB]";
        }
        return "bg-[#1D4ED8] dark:bg-[#38BDF8]";
    };

    // -------------------------------------------------------------------------
    // FIRST-TIME WORKSPACE (EMPTY STATE)
    // When 0 datasets exist in workspace
    // -------------------------------------------------------------------------
    if (totalDatasets === 0) {
        return (
            <div className="space-y-6 sm:space-y-8 animate-landing-enter">
                {/* Welcome Heading Banner */}
                <div className="rounded-3xl border border-white/75 dark:border-white/[0.09] bg-white/78 dark:bg-[#080A0E]/78 backdrop-blur-xl p-6 sm:p-10 shadow-[0_8px_32px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_16px_48px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.08)] relative overflow-hidden">
                    <div className="relative z-10 max-w-3xl">
                        <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            {displayName ? `Welcome to Sightloom, ${displayName}` : "Welcome to Sightloom"}
                        </h1>

                        <p className="mt-3 text-sm sm:text-base text-neutral-600 dark:text-[#A7ADB8] leading-relaxed font-sans">
                            Your workspace is ready. Bring your tabular data to life with deterministic statistical analysis, AI executive intelligence, and automated predictive modeling.
                        </p>

                        {/* Primary Upload & Sample Dataset CTA Buttons */}
                        <div className="mt-6 flex flex-wrap items-center gap-3">
                            <button
                                type="button"
                                onClick={onOpenUpload}
                                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-600/20 active:scale-[0.98] font-semibold px-5 py-3 text-xs sm:text-sm transition cursor-pointer"
                            >
                                <Upload className="w-4 h-4" />
                                <span>Upload Dataset</span>
                            </button>

                            {onLoadSample && (
                                <button
                                    type="button"
                                    onClick={onLoadSample}
                                    disabled={loadingSample}
                                    data-testid="try-sample-dataset-btn"
                                    className="inline-flex items-center gap-2 rounded-xl border border-neutral-300/90 dark:border-white/[0.14] bg-white/80 dark:bg-white/[0.05] hover:bg-neutral-100 dark:hover:bg-white/[0.10] text-neutral-900 dark:text-[#F7F8FA] active:scale-[0.98] font-semibold px-4 py-3 text-xs sm:text-sm transition cursor-pointer disabled:opacity-55 disabled:cursor-wait"
                                >
                                    <Sparkles className="w-4 h-4 text-sky-500 dark:text-[#38BDF8]" />
                                    <span>{loadingSample ? "Loading sample..." : "Try Sample Dataset"}</span>
                                </button>
                            )}

                            <div className="flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-[#A7ADB8]">
                                <span>Supported formats:</span>
                                <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-[#11141A] font-mono font-medium text-neutral-700 dark:text-[#F7F8FA] border border-neutral-200 dark:border-[#20232A]">CSV</span>
                                <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-[#11141A] font-mono font-medium text-neutral-700 dark:text-[#F7F8FA] border border-neutral-200 dark:border-[#20232A]">XLSX</span>
                                <span className="px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-[#11141A] font-mono font-medium text-neutral-700 dark:text-[#F7F8FA] border border-neutral-200 dark:border-[#20232A]">XLS</span>
                            </div>
                        </div>

                        {/* Short Workflow Explanation */}
                        <div className="mt-6 pt-6 border-t border-neutral-200/60 dark:border-[#20232A]/70 text-xs text-neutral-500 dark:text-[#777F8C] leading-relaxed">
                            <p>
                                <strong className="font-semibold text-neutral-800 dark:text-[#F7F8FA]">How Sightloom works:</strong> Upload raw tabular data to receive verified quantile statistics, correlation matrices, executive summaries, and train machine learning models. Files are parsed non-destructively in private workspace storage.
                            </p>
                        </div>
                    </div>
                </div>

                {/* 4 Simple Getting-Started Steps */}
                <div>
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono">
                            Getting Started in 4 Simple Steps
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        {/* Step 1 */}
                        <div className="rounded-2xl border border-white/75 dark:border-white/[0.09] bg-white/76 dark:bg-[#080A0E]/76 backdrop-blur-xl p-5 shadow-[0_6px_24px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col justify-between hover:border-blue-500/40 transition">
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 text-xs font-bold border border-blue-500/20">
                                        1
                                    </span>
                                    <Upload className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                                </div>
                                <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                    Upload your data
                                </h3>
                                <p className="mt-1.5 text-xs text-neutral-500 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                    Securely upload tabular CSV, XLSX, or XLS files. Column types, headers, and distributions are detected automatically.
                                </p>
                            </div>
                            <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-[#20232A]/70 text-[11px] font-medium text-neutral-500 dark:text-[#777F8C] font-mono">
                                Step 1 of 4
                            </div>
                        </div>

                        {/* Step 2 */}
                        <div className="rounded-2xl border border-white/75 dark:border-white/[0.09] bg-white/76 dark:bg-[#080A0E]/76 backdrop-blur-xl p-5 shadow-[0_6px_24px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col justify-between hover:border-emerald-500/40 transition">
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold border border-emerald-500/20">
                                        2
                                    </span>
                                    <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                                </div>
                                <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                    Explore your dataset
                                </h3>
                                <p className="mt-1.5 text-xs text-neutral-500 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                    Examine column distributions, statistical anomalies, missing value frequencies, and interactive correlation matrices.
                                </p>
                            </div>
                            <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-[#20232A]/70 text-[11px] font-medium text-neutral-500 dark:text-[#777F8C] font-mono">
                                Step 2 of 4
                            </div>
                        </div>

                        {/* Step 3 */}
                        <div className="rounded-2xl border border-white/75 dark:border-white/[0.09] bg-white/76 dark:bg-[#080A0E]/76 backdrop-blur-xl p-5 shadow-[0_6px_24px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col justify-between hover:border-sky-500/40 transition">
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 text-xs font-bold border border-sky-500/20">
                                        3
                                    </span>
                                    <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                                </div>
                                <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                    Discover patterns
                                </h3>
                                <p className="mt-1.5 text-xs text-neutral-500 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                    Generate executive summaries, automated anomaly diagnostics, and strategic actionable recommendations.
                                </p>
                            </div>
                            <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-[#20232A]/70 text-[11px] font-medium text-neutral-500 dark:text-[#777F8C] font-mono">
                                Step 3 of 4
                            </div>
                        </div>

                        {/* Step 4 */}
                        <div className="rounded-2xl border border-white/75 dark:border-white/[0.09] bg-white/76 dark:bg-[#080A0E]/76 backdrop-blur-xl p-5 shadow-[0_6px_24px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_12px_36px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col justify-between hover:border-indigo-500/40 transition">
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-bold border border-indigo-500/20">
                                        4
                                    </span>
                                    <BrainCircuit className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                                </div>
                                <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                    Build predictive models
                                </h3>
                                <p className="mt-1.5 text-xs text-neutral-500 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                    Train regression, classification, or forecasting models with automated hyperparameter tuning and instant inference.
                                </p>
                            </div>
                            <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-[#20232A]/70 text-[11px] font-medium text-neutral-500 dark:text-[#777F8C] font-mono">
                                Step 4 of 4
                            </div>
                        </div>
                    </div>
                </div>

                {/* Direct Action Dropzone Trigger Area */}
                <div
                    onClick={onOpenUpload}
                    className="rounded-3xl border border-dashed border-neutral-300/90 dark:border-white/[0.14] hover:border-blue-500/50 dark:hover:border-blue-500/50 bg-white/72 dark:bg-[#080A0E]/72 backdrop-blur-xl p-8 sm:p-12 text-center cursor-pointer transition-all group shadow-[0_8px_30px_rgba(15,23,42,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_14px_40px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                    <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 mb-4 group-hover:scale-105 transition-transform">
                        <Upload className="w-6 h-6" />
                    </div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                        Click here or drag a dataset file to get started
                    </h3>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-[#A7ADB8] max-w-sm mx-auto font-sans">
                        Supports CSV, TSV, XLSX, XLS, JSON, or Parquet up to 100 MB with automatic schema validation.
                    </p>
                </div>
            </div>
        );
    }

    // -------------------------------------------------------------------------
    // RETURNING USER WORKSPACE OVERVIEW (V5 DEEP BLACK + FULL-WIDTH ACTIVITY)
    // -------------------------------------------------------------------------
    return (
        <div className="space-y-6 sm:space-y-7 animate-landing-enter">
            {/* ----------------------------------------------------------------- */}
            {/* 1. EDITORIAL FLOWING HERO (No heavy box outline; open obsidian)  */}
            {/* ----------------------------------------------------------------- */}
            <div className="relative overflow-visible px-1 sm:px-2 pt-2 pb-1">
                {/* Soft atmospheric radial glow dissolving smoothly behind hero without box clipping */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 -left-16 h-64 w-[460px] rounded-full bg-sky-500/[0.08] dark:bg-sky-500/[0.09] blur-[100px]"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-12 right-4 h-52 w-80 rounded-full bg-indigo-500/[0.07] dark:bg-violet-500/[0.075] blur-[105px]"
                />

                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="max-w-2xl">
                        <h1 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            {displayName ? `Welcome back, ${displayName}` : "Welcome back"}
                        </h1>

                        <p className="mt-1.5 text-xs sm:text-sm text-neutral-500 dark:text-[#9CA3AF] leading-relaxed font-sans">
                            Your workspace is ready. Continue exploring your data or start something new.
                        </p>
                    </div>

                    {/* Main Welcome-Panel Action — Vibrant Blue Glass Pill with Interactive Motion */}
                    <div className="shrink-0 flex items-center gap-3">
                        <button
                            type="button"
                            onClick={onOpenUpload}
                            className="obsidian-cta-btn group relative overflow-hidden inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.97] text-white backdrop-blur-2xl shadow-[0_8px_28px_-6px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.3)] hover:shadow-[0_14px_38px_-6px_rgba(56,189,248,0.65),inset_0_1px_0_rgba(255,255,255,0.4)] border border-white/20 px-5 py-2.5 text-xs sm:text-sm font-semibold transition-all duration-300 cursor-pointer whitespace-nowrap"
                        >
                            {/* Animated Orbiting Specular Rim */}
                            <span aria-hidden="true" className="obsidian-cta-ring" />
                            {/* Moving Glass Sheen Sweep on Hover */}
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent -translate-x-full group-hover:translate-x-[360%] transition-transform duration-700 ease-out"
                            />
                            <Upload className="obsidian-upload-arrow relative z-10 w-4 h-4 text-white transition-transform" />
                            <span className="relative z-10 tracking-[-0.01em]">Upload Dataset</span>
                        </button>
                    </div>
                </div>

                {/* Soft fading horizon hairline instead of full-box cut */}
                <div
                    aria-hidden="true"
                    className="mt-6 h-px w-full bg-gradient-to-r from-neutral-300/70 via-neutral-200/35 to-transparent dark:from-white/[0.08] dark:via-white/[0.03] dark:to-transparent"
                />
            </div>

            {/* ----------------------------------------------------------------- */}
            {/* 2. WORKSPACE STATS HEADER & COLLAPSIBLE KPI / ACTIVITY SECTION    */}
            {/* ----------------------------------------------------------------- */}
            <section>
                <div className={`flex items-center justify-between px-1 transition-[margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${showStats ? "mb-3" : "mb-0"}`}>
                    <h2
                        aria-hidden={!showStats}
                        className={`text-xs font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono whitespace-nowrap overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showStats
                                ? "max-w-[240px] opacity-100 translate-x-0"
                                : "max-w-0 opacity-0 -translate-x-2"
                        }`}
                    >
                        Workspace Stats
                    </h2>

                    <button
                        type="button"
                        onClick={handleToggleStats}
                        aria-expanded={showStats}
                        data-testid="toggle-stats-btn"
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-[#A7ADB8] dark:hover:text-[#F7F8FA] transition-colors cursor-pointer select-none py-1 px-2 rounded-lg hover:bg-neutral-100/80 dark:hover:bg-white/[0.05] group shrink-0"
                        title={showStats ? "Hide workspace statistics" : "Show workspace statistics"}
                    >
                        {showStats ? (
                            <>
                                <EyeOff className="w-3.5 h-3.5 text-neutral-400 dark:text-[#777F8C] group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
                                <span>Hide stats</span>
                            </>
                        ) : (
                            <>
                                <Eye className="w-3.5 h-3.5 text-neutral-400 dark:text-[#777F8C] group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors" />
                                <span>Show stats</span>
                            </>
                        )}
                    </button>
                </div>

                <div
                    aria-hidden={!showStats}
                    className={`grid grid-cols-[minmax(0,1fr)] transition-[grid-template-rows,opacity] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        showStats
                            ? "grid-rows-[1fr] opacity-100"
                            : "grid-rows-[0fr] opacity-0 pointer-events-none"
                    }`}
                >
                <div
                    className={`min-h-0 min-w-0 max-w-full space-y-4 sm:space-y-5 ${
                        statsOverflowVisible && showStats ? "overflow-visible" : "overflow-hidden"
                    }`}
                >
                {/* Unified Deep Obsidian Translucent Ribbon */}
                <div className="relative overflow-hidden rounded-3xl border border-neutral-200/70 dark:border-white/[0.045] bg-white/60 dark:bg-[#050609]/85 backdrop-blur-2xl shadow-[0_8px_32px_rgba(15,23,42,0.04)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.65)] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-neutral-200/60 dark:divide-white/[0.04]">
                    {/* Top whisper specular edge */}
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/70 dark:via-white/20 to-transparent"
                    />

                    {/* Stat 1: Total Datasets */}
                    <div
                        className={`p-4 sm:p-5 hover:bg-white/40 dark:hover:bg-white/[0.025] transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showStats
                                ? "opacity-100 scale-100 translate-x-0 translate-y-0 blur-0 delay-0"
                                : "opacity-0 scale-[0.92] -translate-x-3 -translate-y-2 blur-[2px]"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-neutral-500 dark:text-[#9CA3AF]">Total Datasets</span>
                            <Database className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                        </div>
                        <div className="mt-2.5 flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-[#F7F8FA] tracking-tight tabular-nums font-mono number-depth">
                                {totalDatasets}
                            </span>
                            <span className="text-[11px] text-neutral-400 dark:text-[#777F8C]">stored</span>
                        </div>
                    </div>

                    {/* Stat 2: Total Analyses */}
                    <div
                        className={`p-4 sm:p-5 hover:bg-white/40 dark:hover:bg-white/[0.025] transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showStats
                                ? "opacity-100 scale-100 translate-x-0 translate-y-0 blur-0 delay-[35ms]"
                                : "opacity-0 scale-[0.92] -translate-x-1 -translate-y-3 blur-[2px]"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-neutral-500 dark:text-[#9CA3AF]">Total Analyses</span>
                            <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        </div>
                        <div className="mt-2.5 flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-[#F7F8FA] tracking-tight tabular-nums font-mono number-depth">
                                {totalAnalyses}
                            </span>
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">profiled</span>
                        </div>
                    </div>

                    {/* Stat 3: Prediction Models */}
                    <div
                        className={`p-4 sm:p-5 hover:bg-white/40 dark:hover:bg-white/[0.025] transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showStats
                                ? "opacity-100 scale-100 translate-x-0 translate-y-0 blur-0 delay-[70ms]"
                                : "opacity-0 scale-[0.92] translate-x-1 -translate-y-3 blur-[2px]"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-neutral-500 dark:text-[#9CA3AF]">Prediction Models</span>
                            <BrainCircuit className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                        </div>
                        <div className="mt-2.5 flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-[#F7F8FA] tracking-tight tabular-nums font-mono number-depth">
                                {totalPredictionModels}
                            </span>
                            <span className="text-[11px] text-violet-600 dark:text-violet-400 font-medium">models</span>
                        </div>
                    </div>

                    {/* Stat 4: Total Events */}
                    <div
                        className={`p-4 sm:p-5 hover:bg-white/40 dark:hover:bg-white/[0.025] transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showStats
                                ? "opacity-100 scale-100 translate-x-0 translate-y-0 blur-0 delay-[105ms]"
                                : "opacity-0 scale-[0.92] translate-x-3 -translate-y-2 blur-[2px]"
                        }`}
                    >
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-medium text-neutral-500 dark:text-[#9CA3AF]">Total Events</span>
                            <Activity className="w-4 h-4 text-neutral-400 dark:text-[#777F8C]" />
                        </div>
                        <div className="mt-2.5 flex items-baseline gap-2">
                            <span className="text-2xl sm:text-3xl font-bold text-neutral-900 dark:text-[#F7F8FA] tracking-tight tabular-nums font-mono number-depth">
                                {totalActivityCount}
                            </span>
                            <span className="text-[11px] text-neutral-400 dark:text-[#777F8C]">events synced</span>
                        </div>
                    </div>
                </div>

                <div
                    data-testid="public-activity-card"
                    className={`w-full max-w-full min-w-0 rounded-3xl border border-neutral-200/65 dark:border-white/[0.045] bg-white/60 dark:bg-[#050609]/85 backdrop-blur-2xl px-5 py-3.5 sm:px-6 sm:py-4 shadow-[0_8px_32px_rgba(15,23,42,0.04)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.65)] relative transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        showStats
                            ? "opacity-100 scale-100 translate-y-0 blur-0 delay-[90ms]"
                            : "opacity-0 scale-[0.96] translate-y-3 blur-[2px]"
                    }`}
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 dark:via-white/20 to-transparent"
                    />
                    {/* Section Header: Contribution Count + Active Days/Max Streak + Right Controls */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-neutral-200/60 dark:border-white/[0.05]">
                        <div>
                            <div className="flex items-baseline gap-2 flex-wrap">
                                <span className="text-lg sm:text-xl font-extrabold tabular-nums text-neutral-900 dark:text-[#F7F8FA] font-display leading-none">
                                    {displayedContributions}
                                </span>
                                <span className="text-xs sm:text-[13px] font-medium text-neutral-500 dark:text-[#9CA3AF]">
                                    {displayedContributions === 1 ? "contribution" : "contributions"} in{" "}
                                    {activityPeriod === "rolling" ? "the past year" : new Date().getFullYear()}
                                </span>
                                <span
                                    title="Includes workspace logins, dataset uploads, statistical profiles, and model runs."
                                    className="inline-flex items-center text-neutral-400 dark:text-[#777F8C] self-center cursor-help"
                                >
                                    <Info className="w-3.5 h-3.5" />
                                </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-neutral-500 dark:text-[#9CA3AF]">
                                <span>
                                    Total active days:{" "}
                                    <strong className="font-semibold text-neutral-900 dark:text-[#F7F8FA] tabular-nums">
                                        {totalActiveDays}
                                    </strong>
                                </span>
                                <span>
                                    Max streak:{" "}
                                    <strong className="font-semibold text-neutral-900 dark:text-[#F7F8FA] tabular-nums">
                                        {longestStreak}
                                    </strong>
                                </span>
                            </div>
                        </div>

                        {/* Right Controls: Interactive Streak Popover + Period Switcher */}
                        <div className="flex items-center gap-2 self-start sm:self-auto">
                            {/* Compact Login Streak Trigger with Interactive Dropdown */}
                            <div className="relative" ref={streakDropdownRef} data-testid="login-streak-card">
                                <button
                                    type="button"
                                    onClick={() => setStreakDropdownOpen((prev) => !prev)}
                                    aria-expanded={streakDropdownOpen}
                                    aria-haspopup="dialog"
                                    aria-label={`${currentStreak} ${currentStreak === 1 ? "day" : "days"} login streak — click to view details`}
                                    data-testid="login-streak-trigger"
                                    className="inline-flex items-center justify-center h-[30px] w-[30px] rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] hover:bg-neutral-100 dark:hover:bg-[#171b24] hover:border-amber-500/40 dark:hover:border-amber-400/35 text-neutral-800 dark:text-[#F7F8FA] transition cursor-pointer shadow-xs active:scale-[0.96] !outline-none focus-visible:!outline-none focus-visible:border-amber-500/60"
                                    title={`${currentStreak} ${currentStreak === 1 ? "day" : "days"} streak — click for details`}
                                >
                                    <Flame className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                                </button>

                                {/* Centered Frosted Obsidian Glass Modal (never overlaps hero CTA or cards) */}
                                {streakDropdownOpen &&
                                    typeof document !== "undefined" &&
                                    createPortal(
                                        <div
                                            style={{ zIndex: 9990 }}
                                            className="fixed inset-0 bg-black/60 backdrop-blur-sm modal-backdrop-in flex items-center justify-center p-4"
                                            onClick={() => setStreakDropdownOpen(false)}
                                        >
                                            <div
                                                role="dialog"
                                                aria-modal="true"
                                                aria-label="Login streak activity details"
                                                onClick={(e) => e.stopPropagation()}
                                                className="modal-glass-in w-full max-w-sm rounded-3xl border border-neutral-200/90 dark:border-white/[0.12] bg-white/95 dark:bg-[#05070B]/94 backdrop-blur-2xl backdrop-saturate-150 p-5 sm:p-6 shadow-[0_28px_72px_-14px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.14)] relative"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                        <Flame className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                                                        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono">
                                                            Login Streak
                                                        </span>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-[10px] font-mono text-neutral-400 dark:text-[#777F8C]">
                                                            Consecutive
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setStreakDropdownOpen(false)}
                                                            aria-label="Close login streak dialog"
                                                            className="p-1 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                                                        >
                                                            <X className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </div>

                                        {/* Streak Count Hero */}
                                        <div className="mt-3">
                                            <div className="flex items-baseline gap-2">
                                                <span className="text-3xl font-extrabold text-neutral-900 dark:text-[#F7F8FA] tracking-tight tabular-nums font-mono number-depth">
                                                    {currentStreak}
                                                </span>
                                                <span className="text-sm font-semibold text-neutral-600 dark:text-[#A7ADB8]">
                                                    {currentStreak === 1 ? "day" : "days"}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-xs text-neutral-500 dark:text-[#A7ADB8]">
                                                Your longest streak:{" "}
                                                <strong className="font-semibold text-neutral-800 dark:text-[#F7F8FA] tabular-nums font-mono">
                                                    {longestStreak} {longestStreak === 1 ? "day" : "days"}
                                                </strong>
                                            </p>
                                        </div>

                                        {/* Recent 7 Days Indicators */}
                                        <div className="mt-4 pt-3.5 border-t border-neutral-100 dark:border-[#20232A]">
                                            <div className="flex items-center justify-between mb-2">
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono">
                                                    Recent 7 Days
                                                </span>
                                                <span className="text-[10px] text-neutral-400 dark:text-[#777F8C]">
                                                    Today: {weeklyActivity.find((d) => d.is_today)?.day_name || "Active"}
                                                </span>
                                            </div>

                                            <div className="flex items-center justify-between gap-1">
                                                {weeklyActivity.map((day) => (
                                                    <div key={day.date} className="flex flex-col items-center gap-1 flex-1">
                                                        <span className={`text-[10px] font-medium font-mono ${day.is_today ? "text-neutral-900 dark:text-[#F7F8FA] font-bold" : "text-neutral-400 dark:text-[#777F8C]"}`}>
                                                            {day.day}
                                                        </span>
                                                        <div
                                                            title={`${day.day_name}: ${day.active ? "Logged in" : "No login"}`}
                                                            className={`h-6 w-6 rounded-lg flex items-center justify-center text-[10px] font-bold transition-all ${
                                                                day.active
                                                                    ? "bg-emerald-500 text-white shadow-xs"
                                                                    : "border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] text-neutral-400 dark:text-[#777F8C]"
                                                            } ${day.is_today ? "ring-2 ring-blue-500 dark:ring-blue-400 ring-offset-2 dark:ring-offset-[#0D0F13]" : ""}`}
                                                        >
                                                            {day.active ? "✓" : "·"}
                                                        </div>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>

                                        {/* Explanation note */}
                                        <p className="mt-3.5 pt-3 border-t border-neutral-100 dark:border-white/[0.06] text-[11px] text-neutral-400 dark:text-[#777F8C] leading-relaxed font-sans">
                                            Log in daily to build your consecutive streak. Streaks calculate on calendar days based on your local timezone.
                                        </p>
                                            </div>
                                        </div>,
                                        document.body
                                    )}
                            </div>

                            {/* Period Selector Pill (Current rolling year vs Calendar year) */}
                            <div className="inline-flex items-center p-0.5 rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A]">
                                {[
                                    { id: "rolling", label: "Current" },
                                    { id: "year", label: String(new Date().getFullYear()) }
                                ].map((opt) => {
                                    const active = activityPeriod === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setActivityPeriod(opt.id)}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                                                active
                                                    ? "bg-white dark:bg-white/[0.1] text-neutral-950 dark:text-white shadow-xs"
                                                    : "text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white"
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Month-Grouped Heat Map Grid - Responsive edge-to-edge without visible scrollbar */}
                    <div className="mt-2 overflow-x-auto overflow-y-hidden no-scrollbar px-0.5 py-1">
                        <div className="w-full min-w-[520px] flex items-end justify-between gap-1 xl:gap-2 select-none">
                            {monthlyCalendarBlocks.map((month) => (
                                <div key={month.key} className="flex flex-col items-center shrink-0">
                                    <div className="flex gap-[1.5px] sm:gap-[2px] xl:gap-[2.5px]">
                                        {month.weeks.map((week, wIdx) => (
                                            <div key={`${month.key}-w-${wIdx}`} className="flex flex-col gap-[1.5px] sm:gap-[2px] xl:gap-[2.5px]">
                                                {week.map((day, dIdx) =>
                                                    day ? (
                                                        <div
                                                            key={day.date}
                                                            onMouseEnter={() => !day.isFuture && setHoveredCell(day)}
                                                            onMouseLeave={() => setHoveredCell(null)}
                                                            title={
                                                                day.isFuture
                                                                    ? ""
                                                                    : `${formatTooltipDate(day.date)}: ${
                                                                          day.count === 0
                                                                              ? "No activity"
                                                                              : `${day.count} ${day.count === 1 ? "activity" : "activities"}`
                                                                      }`
                                                            }
                                                            className={`w-[7.5px] h-[7.5px] sm:w-[8.5px] sm:h-[8.5px] lg:w-[9.5px] lg:h-[9.5px] xl:w-[10px] xl:h-[10px] 2xl:w-[11px] 2xl:h-[11px] rounded-[2.5px] transition-all duration-150 ${
                                                                day.isFuture
                                                                    ? "bg-[#EBEDF0]/40 dark:bg-[#1E232E]/40 pointer-events-none"
                                                                    : `${getCellColor(day.count)} cursor-pointer hover:ring-1 hover:ring-neutral-500/60 dark:hover:ring-white/60`
                                                            } ${
                                                                day.isToday
                                                                    ? "ring-[1.5px] ring-inset ring-sky-500 dark:ring-[#38BDF8]"
                                                                    : ""
                                                            }`}
                                                        />
                                                    ) : (
                                                        <div
                                                            key={`${month.key}-empty-${wIdx}-${dIdx}`}
                                                            className="w-[7.5px] h-[7.5px] sm:w-[8.5px] sm:h-[8.5px] lg:w-[9.5px] lg:h-[9.5px] xl:w-[10px] xl:h-[10px] 2xl:w-[11px] 2xl:h-[11px]"
                                                            aria-hidden="true"
                                                        />
                                                    )
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                    <span className="mt-1.5 text-[10.5px] font-medium text-neutral-500 dark:text-[#9CA3AF] leading-none">
                                        {month.label}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Calendar Footer: Live Tooltip Display & Consistent Intensity Legend */}
                    <div className="mt-2 pt-2 border-t border-neutral-100 dark:border-[#20232A] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                        {/* Hover details indicator */}
                        <div className="text-[11px] text-neutral-600 dark:text-[#A7ADB8] min-h-[1.125rem] flex items-center font-sans">
                            {hoveredCell ? (
                                <div className="flex items-center gap-2">
                                    <span className="font-semibold text-neutral-900 dark:text-[#F7F8FA]">
                                        {formatTooltipDate(hoveredCell.date)}:
                                    </span>
                                    <span className="font-medium text-neutral-800 dark:text-[#F7F8FA]">
                                        {hoveredCell.count === 0
                                            ? "No recorded activities"
                                            : `${hoveredCell.count} ${hoveredCell.count === 1 ? "activity" : "activities"}`}
                                    </span>
                                    {hoveredCell.breakdown && (
                                        <span className="text-neutral-400 dark:text-[#777F8C] text-[10px] font-mono">
                                            ({Object.entries(hoveredCell.breakdown)
                                                .filter(([, c]) => c > 0)
                                                .map(([k, c]) => `${c} ${k}`)
                                                .join(", ")})
                                        </span>
                                    )}
                                </div>
                            ) : (
                                <span className="text-neutral-400 dark:text-[#777F8C]">
                                    Hover over any day cell to view daily activity details.
                                </span>
                            )}
                        </div>

                        {/* Consistent Blue Intensity Legend */}
                        <div className="flex items-center gap-1.5 self-end sm:self-auto text-[11px] text-neutral-400 dark:text-[#777F8C] font-sans select-none">
                            <span>Less</span>
                            <div title="Level 0: No activity" className="w-[11px] h-[11px] rounded-[3px] bg-[#EBEDF0] dark:bg-[#1E232E] shrink-0" />
                            <div title="Level 1: Low activity" className="w-[11px] h-[11px] rounded-[3px] bg-[#93C5FD] dark:bg-[#1E3A8A] shrink-0" />
                            <div title="Level 2: Medium activity" className="w-[11px] h-[11px] rounded-[3px] bg-[#3B82F6] dark:bg-[#2563EB] shrink-0" />
                            <div title="Level 3: High activity" className="w-[11px] h-[11px] rounded-[3px] bg-[#1D4ED8] dark:bg-[#38BDF8] shrink-0" />
                            <span>More</span>
                        </div>
                    </div>
                </div>
                </div>
            </div>
            </section>

            {/* ----------------------------------------------------------------- */}
            {/* 5. QUICK ACTIONS SECTION (Fluid translucent mist tiles, no boxy cage) */}
            {/* ----------------------------------------------------------------- */}
            <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] mb-3 px-1 font-mono">
                    Quick Actions
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    {/* Action 1: Upload Dataset */}
                    <div
                        onClick={onOpenUpload}
                        className="group relative overflow-hidden rounded-2xl border border-neutral-200/60 dark:border-white/[0.045] bg-white/55 dark:bg-[#050609]/85 dark:bg-gradient-to-br dark:from-white/[0.02] dark:via-transparent dark:to-transparent backdrop-blur-2xl p-4 sm:p-5 hover:border-blue-500/35 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-12px_rgba(37,99,235,0.35)] transition-all duration-250 cursor-pointer"
                    >
                        <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-blue-500/0 group-hover:bg-blue-500/15 blur-2xl transition-colors duration-300" />
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20 group-hover:scale-105 transition-transform">
                                <Upload className="w-4 h-4" />
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-neutral-400 dark:text-[#777F8C] group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors" />
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] group-hover:text-blue-600 dark:group-hover:text-sky-400 transition-colors font-display heading-depth">
                            Upload Dataset
                        </h3>
                        <p className="mt-1 text-[11px] sm:text-xs text-neutral-500 dark:text-[#9CA3AF] line-clamp-2 font-sans">
                            Add CSV, XLSX, JSON, or Parquet files up to 100 MB
                        </p>
                    </div>

                    {/* Action 2: Explore Data */}
                    <div
                        onClick={onExploreData}
                        className="group relative overflow-hidden rounded-2xl border border-neutral-200/60 dark:border-white/[0.045] bg-white/55 dark:bg-[#050609]/85 dark:bg-gradient-to-br dark:from-white/[0.02] dark:via-transparent dark:to-transparent backdrop-blur-2xl p-4 sm:p-5 hover:border-emerald-500/35 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-12px_rgba(16,185,129,0.32)] transition-all duration-250 cursor-pointer"
                    >
                        <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-emerald-500/0 group-hover:bg-emerald-500/15 blur-2xl transition-colors duration-300" />
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 group-hover:scale-105 transition-transform">
                                <Compass className="w-4 h-4" />
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-neutral-400 dark:text-[#777F8C] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors font-display heading-depth">
                            Explore Data
                        </h3>
                        <p className="mt-1 text-[11px] sm:text-xs text-neutral-500 dark:text-[#9CA3AF] line-clamp-2 font-sans">
                            Distributions, correlations & statistical profiles
                        </p>
                    </div>

                    {/* Action 3: Ask Sightloom */}
                    <div
                        onClick={onNavigateAskSightloom}
                        className="group relative overflow-hidden rounded-2xl border border-neutral-200/60 dark:border-white/[0.045] bg-white/55 dark:bg-[#050609]/85 dark:bg-gradient-to-br dark:from-white/[0.02] dark:via-transparent dark:to-transparent backdrop-blur-2xl p-4 sm:p-5 hover:border-sky-500/35 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-12px_rgba(14,165,233,0.34)] transition-all duration-250 cursor-pointer"
                    >
                        <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-sky-500/0 group-hover:bg-sky-500/15 blur-2xl transition-colors duration-300" />
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20 group-hover:scale-105 transition-transform">
                                <MessageSquareCode className="w-4 h-4" />
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-neutral-400 dark:text-[#777F8C] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors" />
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors font-display heading-depth">
                            Ask Sightloom
                        </h3>
                        <p className="mt-1 text-[11px] sm:text-xs text-neutral-500 dark:text-[#9CA3AF] line-clamp-2 font-sans">
                            Ask natural language questions about your data
                        </p>
                    </div>

                    {/* Action 4: Build Prediction */}
                    <div
                        onClick={onNavigatePredictions}
                        className="group relative overflow-hidden rounded-2xl border border-neutral-200/60 dark:border-white/[0.045] bg-white/55 dark:bg-[#050609]/85 dark:bg-gradient-to-br dark:from-white/[0.02] dark:via-transparent dark:to-transparent backdrop-blur-2xl p-4 sm:p-5 hover:border-violet-500/35 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-12px_rgba(139,92,246,0.34)] transition-all duration-250 cursor-pointer"
                    >
                        <div aria-hidden="true" className="pointer-events-none absolute -top-10 -right-10 h-24 w-24 rounded-full bg-violet-500/0 group-hover:bg-violet-500/15 blur-2xl transition-colors duration-300" />
                        <div className="flex items-center justify-between mb-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400 border border-violet-500/20 group-hover:scale-105 transition-transform">
                                <BrainCircuit className="w-4 h-4" />
                            </div>
                            <ArrowUpRight className="w-4 h-4 text-neutral-400 dark:text-[#777F8C] group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors" />
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] group-hover:text-violet-600 dark:group-hover:text-violet-400 transition-colors font-display heading-depth">
                            Build Prediction
                        </h3>
                        <p className="mt-1 text-[11px] sm:text-xs text-neutral-500 dark:text-[#9CA3AF] line-clamp-2 font-sans">
                            Automated regression, classification & forecasting
                        </p>
                    </div>
                </div>
            </div>

            {/* ----------------------------------------------------------------- */}
            {/* 6. MAIN TWO-COLUMN LAYOUT (Blended obsidian frosted panels)       */}
            {/* ----------------------------------------------------------------- */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
                {/* Left Column (8 cols): Recent Datasets */}
                <div
                    data-testid="recent-datasets-card"
                    className="lg:col-span-8 h-full flex flex-col relative overflow-hidden rounded-3xl border border-neutral-200/65 dark:border-white/[0.075] bg-white/60 dark:bg-[#05070B]/78 dark:bg-gradient-to-br dark:from-sky-500/[0.035] dark:via-transparent dark:to-indigo-500/[0.03] backdrop-blur-2xl p-5 sm:p-6 shadow-[0_8px_32px_rgba(15,23,42,0.04)] dark:shadow-[0_22px_54px_rgba(0,0,0,0.65)]"
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 dark:via-white/20 to-transparent"
                    />
                    {/* Header */}
                    <div
                        data-testid="recent-datasets-header"
                        className="shrink-0 min-h-[44px] flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-neutral-200/60 dark:border-white/[0.05]"
                    >
                        <div className="flex items-center gap-2.5">
                            <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                Recent Datasets
                            </h2>
                            <span className="rounded-full bg-neutral-100 dark:bg-[#11141A] px-2 py-0.5 text-[11px] font-bold text-neutral-600 dark:text-[#A7ADB8] border border-neutral-200 dark:border-[#20232A] font-mono">
                                {datasets.length}
                            </span>
                        </div>

                        <div className="flex items-center gap-2">
                            {/* Filter input */}
                            <div className="relative">
                                <Search className="w-3.5 h-3.5 text-neutral-400 dark:text-[#777F8C] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="text"
                                    value={datasetFilter}
                                    onChange={(e) => setDatasetFilter(e.target.value)}
                                    placeholder="Filter recent..."
                                    className="pl-8 pr-6 py-1 text-xs rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-50 dark:bg-[#11141A] text-neutral-900 dark:text-[#F7F8FA] placeholder-neutral-400 dark:placeholder-[#777F8C] !outline-none focus:!outline-none focus-visible:!outline-none focus:border-sky-500/50 dark:focus:border-sky-400/50 w-32 sm:w-40 font-sans transition-colors"
                                />
                                {datasetFilter && (
                                    <button
                                        type="button"
                                        onClick={() => setDatasetFilter("")}
                                        aria-label="Clear filter"
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white text-xs font-bold cursor-pointer"
                                    >
                                        ×
                                    </button>
                                )}
                            </div>

                            {/* View All Button */}
                            <button
                                type="button"
                                onClick={onViewAllDatasets}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-700 dark:text-[#A7ADB8] hover:text-blue-600 dark:hover:text-blue-400 transition cursor-pointer px-2 py-1"
                            >
                                <span>View All</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                        </div>
                    </div>

                    {/* Datasets Table / List */}
                    <div className="flex-1 flex flex-col justify-between mt-1">
                        <div className="divide-y divide-neutral-100 dark:divide-[#20232A]">
                            {filteredRecentDatasets.length === 0 ? (
                                <div className="py-12 text-center text-xs text-neutral-500 dark:text-[#A7ADB8]">
                                    No datasets matching "{datasetFilter}"
                                </div>
                            ) : (
                                filteredRecentDatasets.map((ds) => {
                                    const badge = getFormatBadge(ds);
                                    const uploadDate = formatTimestamp(ds.created_at);
                                    const rows = ds.row_count ? ds.row_count.toLocaleString() : "--";
                                    const cols = ds.column_count != null ? ds.column_count : "--";

                                    return (
                                        <div
                                            key={ds.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => onOpenDataset(ds.id)}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    onOpenDataset(ds.id);
                                                }
                                            }}
                                            aria-label={`Inspect dataset ${ds.original_filename || ds.name}`}
                                            className="py-3.5 flex items-center justify-between gap-3 group hover:bg-sky-500/[0.06] dark:hover:bg-white/[0.035] active:bg-sky-500/[0.09] px-2.5 -mx-2.5 rounded-xl transition-all duration-200 cursor-pointer focus:outline-none focus-visible:bg-sky-500/[0.08]"
                                        >
                                            {/* Left info: Icon, Name & Meta */}
                                            <div className="flex items-center gap-3 min-w-0">
                                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20 group-hover:border-sky-400/40 group-hover:bg-sky-500/15 transition-colors">
                                                    <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                                                </div>

                                                <div className="min-w-0">
                                                    <div className="flex items-center gap-2">
                                                        <h3
                                                            className="text-xs sm:text-sm font-semibold text-neutral-900 dark:text-[#F7F8FA] truncate max-w-xs sm:max-w-md group-hover:text-blue-600 dark:group-hover:text-sky-300 transition-colors font-display"
                                                            title={ds.original_filename || ds.name}
                                                        >
                                                            {ds.original_filename || ds.name}
                                                        </h3>
                                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium uppercase bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20 shrink-0">
                                                            {badge}
                                                        </span>
                                                    </div>

                                                    <div className="mt-1 flex flex-wrap items-center gap-2 sm:gap-3 text-[11px] text-neutral-500 dark:text-[#A7ADB8]">
                                                        <span className="tabular-nums font-mono">{rows} rows × {cols} cols</span>
                                                        <span>·</span>
                                                        <span className="flex items-center gap-1">
                                                            <Calendar className="w-3 h-3 text-blue-500/70" />
                                                            {uploadDate}
                                                        </span>
                                                        {ds.size_bytes && (
                                                            <>
                                                                <span>·</span>
                                                                <span className="font-mono">{formatBytes(ds.size_bytes)}</span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Subtle navigation chevron */}
                                            <ChevronRight className="w-4 h-4 shrink-0 text-neutral-400 dark:text-[#64748B] group-hover:text-sky-500 dark:group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {/* Aligned Card Footer */}
                        <div className="mt-auto pt-3 border-t border-neutral-100 dark:border-[#20232A] flex items-center justify-between text-[11px] text-neutral-500 dark:text-[#777F8C]">
                            <span className="font-mono">
                                Showing {filteredRecentDatasets.length} of {datasets.length} dataset{datasets.length === 1 ? "" : "s"}
                            </span>
                            <button
                                type="button"
                                onClick={onViewAllDatasets}
                                className="inline-flex items-center gap-1 font-semibold text-neutral-600 dark:text-[#A7ADB8] hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                            >
                                <span>Browse all</span>
                                <ChevronRight className="w-3 h-3" />
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right Column (4 cols): Recent Activity */}
                <div
                    data-testid="recent-activity-card"
                    className="lg:col-span-4 h-full flex flex-col relative overflow-hidden rounded-3xl border border-neutral-200/65 dark:border-white/[0.075] bg-white/60 dark:bg-[#05070B]/78 dark:bg-gradient-to-br dark:from-indigo-500/[0.035] dark:via-transparent dark:to-emerald-500/[0.025] backdrop-blur-2xl p-5 sm:p-6 shadow-[0_8px_32px_rgba(15,23,42,0.04)] dark:shadow-[0_22px_54px_rgba(0,0,0,0.65)]"
                >
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/70 dark:via-white/20 to-transparent"
                    />
                    {/* Header */}
                    <div
                        data-testid="recent-activity-header"
                        className="shrink-0 min-h-[44px] flex items-center justify-between pb-3.5 border-b border-neutral-200/60 dark:border-white/[0.05]"
                    >
                        <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                            <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                Recent Activity
                            </h2>
                        </div>
                        <span className="text-[11px] font-medium text-emerald-500 dark:text-emerald-400 flex items-center gap-1.5 font-mono">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            Live
                        </span>
                    </div>

                    {/* Activity List */}
                    <div className="flex-1 flex flex-col justify-between mt-1">
                        <div className="divide-y divide-neutral-100 dark:divide-[#20232A]">
                            {realActivities.length === 0 ? (
                                <div className="py-10 text-center">
                                    <Info className="w-5 h-5 mx-auto text-neutral-400 dark:text-[#777F8C] mb-2" />
                                    <p className="text-xs text-neutral-500 dark:text-[#A7ADB8] leading-relaxed font-sans">
                                        Activity tracking is synchronized with your dataset uploads and model runs. No external activity logs recorded yet.
                                    </p>
                                </div>
                            ) : (
                                realActivities.slice(0, 6).map((item) => (
                                    <div
                                        key={item.id}
                                        onClick={() => item.datasetId && onOpenDataset(item.datasetId)}
                                        className={`flex items-start gap-3 py-3 px-2 -mx-2 rounded-xl transition-colors group ${
                                            item.datasetId ? "cursor-pointer hover:bg-neutral-50/60 dark:hover:bg-white/[0.02]" : ""
                                        }`}
                                    >
                                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg mt-0.5">
                                            {item.type === "prediction" ? (
                                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                                                    <BrainCircuit className="w-3.5 h-3.5" />
                                                </div>
                                            ) : item.type === "analysis" ? (
                                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                </div>
                                            ) : (
                                                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                                    <Upload className="w-3.5 h-3.5" />
                                                </div>
                                            )}
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-semibold text-neutral-900 dark:text-[#F7F8FA] truncate font-display group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                                                {item.title}
                                            </div>
                                            <div className="text-[11px] text-neutral-500 dark:text-[#A7ADB8] truncate mt-0.5 font-mono">
                                                {item.subtitle}
                                            </div>
                                            <div className="text-[10px] text-neutral-400 dark:text-[#777F8C] mt-0.5 font-mono">
                                                {formatTimestamp(item.timestamp)}
                                            </div>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Aligned Card Footer */}
                        <div className="mt-auto pt-3 border-t border-neutral-100 dark:border-[#20232A] flex items-center justify-between text-[11px] text-neutral-500 dark:text-[#777F8C]">
                            <span className="font-mono">
                                {totalActivityCount} synced event{totalActivityCount === 1 ? "" : "s"}
                            </span>
                            {onViewAllActivity && (
                                <button
                                    type="button"
                                    onClick={onViewAllActivity}
                                    className="inline-flex items-center gap-1 font-semibold text-neutral-600 dark:text-[#A7ADB8] hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer"
                                >
                                    <span>View timeline</span>
                                    <ChevronRight className="w-3 h-3" />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
