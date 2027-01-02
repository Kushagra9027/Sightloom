import React, { useState, useMemo } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    Database,
    Upload,
    Search,
    FileSpreadsheet,
    ChevronRight
} from "lucide-react";

function getFormatBadge(dataset) {
    const raw = (dataset?.file_type || "").toLowerCase();
    if (raw.includes("csv")) return "CSV";
    if (raw.includes("tsv")) return "TSV";
    if (raw.includes("xlsx")) return "XLSX";
    if (raw.includes("xls")) return "XLS";
    if (raw.includes("json")) return "JSON";
    if (raw.includes("parquet")) return "PARQUET";

    const filename = (dataset?.original_filename || dataset?.name || "").toLowerCase();
    if (filename.endsWith(".csv")) return "CSV";
    if (filename.endsWith(".tsv")) return "TSV";
    if (filename.endsWith(".xlsx")) return "XLSX";
    if (filename.endsWith(".xls")) return "XLS";
    if (filename.endsWith(".json")) return "JSON";
    if (filename.endsWith(".parquet")) return "PARQUET";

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
                        Click any dataset row to inspect its profile, trends, and insights.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={onOpenUpload}
                    className="obsidian-cta-btn group relative overflow-hidden inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.97] text-white backdrop-blur-2xl shadow-[0_8px_24px_-6px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.3)] hover:shadow-[0_12px_32px_-6px_rgba(56,189,248,0.65),inset_0_1px_0_rgba(255,255,255,0.4)] border border-white/20 px-4.5 py-2.5 text-xs font-semibold transition-all duration-300 cursor-pointer self-start sm:self-auto whitespace-nowrap shrink-0"
                >
                    <span aria-hidden="true" className="obsidian-cta-ring" />
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent -translate-x-full group-hover:translate-x-[360%] transition-transform duration-700 ease-out"
                    />
                    <Upload className="obsidian-upload-arrow relative z-10 w-4 h-4 text-white transition-transform" />
                    <span className="relative z-10">Upload Dataset</span>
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
            <div className="relative rounded-3xl border border-white/75 dark:border-white/[0.08] bg-white/78 dark:bg-[#05070B]/78 backdrop-blur-2xl overflow-hidden shadow-[0_8px_32px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.1)]">
                {/* Dynamic ambient obsidian-glass background mix */}
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-br from-sky-500/[0.045] via-transparent to-indigo-500/[0.04]"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 left-1/4 h-48 w-96 rounded-full bg-sky-500/[0.07] blur-[90px]"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-24 right-1/5 h-48 w-80 rounded-full bg-violet-500/[0.06] blur-[95px]"
                />
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/75 dark:via-sky-300/25 to-transparent"
                />

                {filteredDatasets.length === 0 ? (
                    <div className="relative z-10 py-16 text-center">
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
                    <div className="relative z-10 w-full overflow-x-auto no-scrollbar">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-neutral-100 dark:border-white/[0.06] text-[11px] font-bold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] bg-neutral-50/50 dark:bg-white/[0.02] font-mono">
                                    <th className="py-3.5 px-4 sm:px-5">Dataset Name</th>
                                    <th className="py-3.5 px-3 hidden lg:table-cell w-[96px]">Format</th>
                                    <th className="py-3.5 px-3 whitespace-nowrap">Dimensions</th>
                                    <th className="py-3.5 px-3 hidden xl:table-cell w-[104px]">Size</th>
                                    <th className="py-3.5 px-3 hidden sm:table-cell w-[128px]">Uploaded</th>
                                    <th className="py-3.5 px-4 sm:px-5 w-[44px]" aria-label="Navigate" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-white/[0.05] text-xs">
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
                                            className="hover:bg-sky-500/[0.06] dark:hover:bg-white/[0.04] active:bg-sky-500/[0.09] transition-all duration-200 group cursor-pointer focus:outline-none focus-visible:bg-sky-500/[0.08]"
                                        >
                                            <td className="py-4 px-4 sm:px-5 font-semibold text-neutral-900 dark:text-[#F7F8FA] min-w-0 max-w-[260px] sm:max-w-xs">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 border border-blue-500/20 group-hover:border-sky-400/40 group-hover:bg-sky-500/15 transition-colors">
                                                        <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                                                    </div>
                                                    <span className="truncate group-hover:text-blue-600 dark:group-hover:text-sky-300 transition-colors font-display" title={ds.original_filename || ds.name}>
                                                        {ds.original_filename || ds.name}
                                                    </span>
                                                </div>
                                            </td>
                                            <td className="py-4 px-3 hidden lg:table-cell whitespace-nowrap">
                                                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-medium uppercase bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20">
                                                    {badge}
                                                </span>
                                            </td>
                                            <td className="py-4 px-3 text-neutral-600 dark:text-[#B4BCC8] font-mono whitespace-nowrap tabular-nums">
                                                {ds.row_count ? ds.row_count.toLocaleString() : "--"} rows × {ds.column_count != null ? ds.column_count : "--"} cols
                                            </td>
                                            <td className="py-4 px-3 text-neutral-500 dark:text-[#A7ADB8] font-mono hidden xl:table-cell whitespace-nowrap tabular-nums">
                                                {formatBytes(ds.size_bytes)}
                                            </td>
                                            <td className="py-4 px-3 text-neutral-500 dark:text-[#A7ADB8] font-mono hidden sm:table-cell whitespace-nowrap">
                                                {dateStr}
                                            </td>
                                            <td className="py-4 px-4 sm:px-5 text-right whitespace-nowrap">
                                                <ChevronRight className="w-4 h-4 inline-block text-neutral-400 dark:text-[#64748B] group-hover:text-sky-500 dark:group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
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
