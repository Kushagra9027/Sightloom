import React, { useState, useMemo } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    Database,
    Upload,
    Search,
    FileSpreadsheet,
    Calendar,
    ChevronRight,
    ArrowUpDown,
    Compass,
    MessageSquareCode,
    BrainCircuit,
    Filter
} from "lucide-react";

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

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "--";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function MyDatasetsView({
    datasets = [],
    onOpenUpload,
    onOpenDataset,
    onExploreDataset,
    onAskSightloom,
    onPredictDataset
}) {
    const [searchQuery, setSearchQuery] = useState("");
    const [formatFilter, setFormatFilter] = useState("all");
    const [sortBy, setSortBy] = useState("newest"); // "newest" | "oldest" | "rows" | "name"

    const filteredDatasets = useMemo(() => {
        let list = [...datasets];

        // Format filter
        if (formatFilter !== "all") {
            list = list.filter((d) => getFormatBadge(d).toLowerCase() === formatFilter);
        }

        // Search query (matches dataset name or file format)
        if (searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            list = list.filter((d) => {
                const name = (d.original_filename || d.name || "").toLowerCase();
                const fmt = getFormatBadge(d).toLowerCase();
                return name.includes(q) || fmt.includes(q);
            });
        }

        // Sorting
        list.sort((a, b) => {
            if (sortBy === "newest") {
                return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
            }
            if (sortBy === "oldest") {
                return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
            }
            if (sortBy === "rows") {
                return (b.row_count || 0) - (a.row_count || 0);
            }
            if (sortBy === "name") {
                return (a.original_filename || a.name || "").localeCompare(b.original_filename || b.name || "");
            }
            return 0;
        });

        return list;
    }, [datasets, searchQuery, formatFilter, sortBy]);

    return (
        <div className="space-y-6 animate-landing-enter">
            {/* Header with Title and Upload Action */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-neutral-200/80 dark:border-[#20232A]">
                <div>
                    <div className="flex items-center gap-2.5">
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            My Datasets
                        </h1>
                        <span className="rounded-full bg-neutral-100 dark:bg-[#11141A] text-neutral-600 dark:text-[#A7ADB8] border border-neutral-200 dark:border-[#20232A] px-2.5 py-0.5 text-xs font-semibold font-mono">
                            {datasets.length} total
                        </span>
                    </div>
                    <p className="mt-1 text-xs sm:text-sm text-neutral-500 dark:text-[#A7ADB8] font-sans">
                        Manage, inspect, and open all tabular datasets in your workspace.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={onOpenUpload}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white shadow-sm shadow-blue-600/20 px-4 py-2.5 text-xs font-semibold transition cursor-pointer self-start sm:self-auto"
                >
                    <Upload className="w-4 h-4" />
                    <span>Upload Dataset</span>
                </button>
            </div>

            {/* Filter and Search Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                {/* Search */}
                <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 text-neutral-400 dark:text-[#777F8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter by dataset name..."
                        className="w-full pl-9 pr-8 py-2 text-xs rounded-xl border border-neutral-200 dark:border-[#20232A] bg-white dark:bg-[#0D0F13] text-neutral-900 dark:text-[#F7F8FA] placeholder-neutral-400 dark:placeholder-[#777F8C] !outline-none focus:!outline-none focus-visible:!outline-none focus:border-sky-500/50 dark:focus:border-sky-400/50 transition-colors"
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            onClick={() => setSearchQuery("")}
                            aria-label="Clear filter"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white text-xs font-bold cursor-pointer"
                        >
                            ×
                        </button>
                    )}
                </div>

                {/* Format Pills & Sort Dropdown */}
                <div className="flex items-center gap-2 flex-wrap">
                    <div className="inline-flex rounded-xl border border-neutral-200 dark:border-[#20232A] bg-neutral-100/60 dark:bg-[#11141A] p-0.5 text-xs">
                        {["all", "csv", "xlsx", "xls"].map((fmt) => (
                            <button
                                key={fmt}
                                type="button"
                                onClick={() => setFormatFilter(fmt)}
                                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                                    formatFilter === fmt
                                        ? "bg-white dark:bg-blue-600/20 text-neutral-900 dark:text-blue-400 font-semibold shadow-xs"
                                        : "text-neutral-500 dark:text-[#A7ADB8] hover:text-neutral-800 dark:hover:text-white"
                                }`}
                            >
                                {fmt.toUpperCase()}
                            </button>
                        ))}
                    </div>

                    <div className="relative">
                        <GlassSelect
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            className="rounded-xl border border-neutral-200 dark:border-[#20232A] bg-white dark:bg-[#0D0F13] px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-[#F7F8FA] focus:outline-none cursor-pointer"
                        >
                            <option value="newest">Newest first</option>
                            <option value="oldest">Oldest first</option>
                            <option value="rows">Most rows</option>
                            <option value="name">Alphabetical</option>
                        </GlassSelect>
                    </div>
                </div>
            </div>

            {/* Datasets Table */}
            <div className="rounded-2xl border border-neutral-200/80 dark:border-[#20232A] bg-white dark:bg-[#0D0F13] overflow-hidden shadow-xs">
                {filteredDatasets.length === 0 ? (
                    <div className="py-16 text-center">
                        <Database className="w-8 h-8 text-neutral-400 dark:text-[#777F8C] mx-auto mb-3" />
                        <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] heading-depth">
                            No datasets found
                        </h3>
                        <p className="mt-1 text-xs text-neutral-500 dark:text-[#A7ADB8] max-w-xs mx-auto">
                            {searchQuery ? `No files match "${searchQuery}"` : "Get started by uploading your first tabular file."}
                        </p>
                        {!searchQuery && (
                            <button
                                type="button"
                                onClick={onOpenUpload}
                                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 text-xs font-semibold shadow-sm cursor-pointer"
                            >
                                <Upload className="w-3.5 h-3.5" />
                                <span>Upload Dataset</span>
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-neutral-100 dark:border-[#20232A] text-[11px] font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] bg-neutral-50/50 dark:bg-[#11141A]/50 font-mono">
                                    <th className="py-3 px-4">Dataset Name</th>
                                    <th className="py-3 px-4">Format</th>
                                    <th className="py-3 px-4">Dimensions</th>
                                    <th className="py-3 px-4">Size</th>
                                    <th className="py-3 px-4">Uploaded</th>
                                    <th className="py-3 px-4 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-[#20232A] text-xs">
                                {filteredDatasets.map((ds) => {
                                    const badge = getFormatBadge(ds);
                                    const dateStr = ds.created_at
                                        ? new Date(ds.created_at).toLocaleDateString("en-US", {
                                              month: "short",
                                              day: "numeric",
                                              year: "numeric"
                                          })
                                        : "Unknown";

                                    return (
                                        <tr
                                            key={ds.id}
                                            className="hover:bg-neutral-50/80 dark:hover:bg-white/[0.02] transition-colors group"
                                        >
                                            <td className="py-3.5 px-4 font-semibold text-neutral-900 dark:text-[#F7F8FA]">
                                                <div className="flex items-center gap-2.5">
                                                    <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                                    <span className="truncate max-w-xs sm:max-w-sm group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors font-display" title={ds.original_filename || ds.name}>
                                                        {ds.original_filename || ds.name}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-3.5 px-4">
                                                <span className="px-2 py-0.5 rounded text-[10px] font-mono font-medium uppercase bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                                                    {badge}
                                                </span>
                                            </td>
                                            <td className="py-3.5 px-4 text-neutral-600 dark:text-[#A7ADB8] font-mono">
                                                {ds.row_count ? ds.row_count.toLocaleString() : "--"} rows × {ds.column_count != null ? ds.column_count : "--"} cols
                                            </td>
                                            <td className="py-3.5 px-4 text-neutral-500 dark:text-[#A7ADB8] font-mono">
                                                {formatBytes(ds.size_bytes)}
                                            </td>
                                            <td className="py-3.5 px-4 text-neutral-500 dark:text-[#A7ADB8] font-mono">
                                                {dateStr}
                                            </td>
                                            <td className="py-3.5 px-4 text-right">
                                                <div className="inline-flex items-center gap-1.5 justify-end">
                                                    <button
                                                        type="button"
                                                        onClick={() => onOpenDataset(ds.id)}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-200 dark:border-[#20232A] bg-white dark:bg-[#11141A] hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 dark:hover:text-white text-neutral-800 dark:text-[#F7F8FA] font-semibold text-xs shadow-xs transition cursor-pointer"
                                                    >
                                                        <span>Open</span>
                                                        <ChevronRight className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}
