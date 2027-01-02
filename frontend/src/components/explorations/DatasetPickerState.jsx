import React, { useState, useMemo } from "react";
import { Upload, Search, FileSpreadsheet, ChevronRight, Calendar, Sparkles, X } from "lucide-react";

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
    if (!bytes || bytes <= 0) return null;
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function DatasetPickerState({
    datasets = [],
    onSelectDataset,
    onOpenUpload
}) {
    const [search, setSearch] = useState("");

    const filteredDatasets = useMemo(() => {
        if (!search.trim()) return datasets;
        const q = search.toLowerCase();
        return datasets.filter(
            (d) =>
                (d.original_filename || d.name || "").toLowerCase().includes(q) ||
                getFormatBadge(d).toLowerCase().includes(q)
        );
    }, [datasets, search]);

    return (
        <div className="relative flex flex-col items-center justify-center py-10 sm:py-14 px-4 max-w-4xl mx-auto w-full animate-landing-enter">
            {/* Ambient Obsidian-Aurora Mist (No hard box background) */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-12 left-1/4 h-56 w-80 rounded-full bg-sky-500/[0.11] blur-[110px]"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute top-4 right-1/4 h-52 w-72 rounded-full bg-indigo-500/[0.09] blur-[110px]"
            />

            {/* Header Eyebrow & Title */}
            <div className="relative z-10 inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-blue-500/25 bg-blue-500/[0.08] backdrop-blur-xl text-blue-600 dark:text-sky-400 text-[11px] font-semibold uppercase tracking-[0.12em] font-mono mb-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                <span>Explorations Workspace</span>
            </div>

            <h2 className="relative z-10 text-2xl sm:text-4xl font-extrabold tracking-tight text-neutral-900 dark:text-[#F7F8FA] text-center mb-3 font-display heading-depth">
                Select a Dataset to Explore
            </h2>
            <p className="relative z-10 text-xs sm:text-sm text-neutral-600 dark:text-[#9CA3AF] text-center max-w-xl mb-8 leading-relaxed font-sans">
                Click any dataset below to enter its adaptive analytics workspace, or upload CSV, TSV, XLSX, JSON, or Parquet files up to 100 MB.
            </p>

            {/* Actions Bar: Glass Search + Matching Signature Blue Upload CTA */}
            <div className="relative z-10 w-full flex flex-col sm:flex-row items-center gap-3 mb-8">
                <div className="relative flex-1 w-full">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 dark:text-[#777F8C] pointer-events-none" />
                    <input
                        type="text"
                        placeholder="Search uploaded datasets..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full pl-10 pr-9 py-2.5 rounded-2xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#05070B]/78 backdrop-blur-2xl text-neutral-900 dark:text-[#F7F8FA] text-xs sm:text-sm placeholder-neutral-400 dark:placeholder-[#777F8C] !outline-none focus:!outline-none focus-visible:!outline-none focus:border-sky-500/50 dark:focus:border-sky-400/50 transition-all shadow-[0_8px_24px_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.06)]"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch("")}
                            aria-label="Clear dataset search"
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={onOpenUpload}
                    className="obsidian-cta-btn group relative overflow-hidden w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.97] text-white backdrop-blur-2xl shadow-[0_8px_28px_-6px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.3)] hover:shadow-[0_14px_38px_-6px_rgba(56,189,248,0.65),inset_0_1px_0_rgba(255,255,255,0.4)] border border-white/20 px-5 py-2.5 text-xs sm:text-sm font-semibold transition-all duration-300 cursor-pointer shrink-0 whitespace-nowrap"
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

            {/* Datasets Grid — Click-Anywhere Obsidian Glass Cards */}
            {filteredDatasets.length > 0 ? (
                <div
                    className={`relative z-10 grid gap-4 w-full ${
                        filteredDatasets.length === 1 ? "grid-cols-1 max-w-2xl" : "grid-cols-1 lg:grid-cols-2"
                    }`}
                >
                    {filteredDatasets.map((ds) => {
                        const name = ds.original_filename || ds.name || `Dataset #${ds.id}`;
                        const badge = getFormatBadge(ds);
                        const rows = ds.row_count != null ? ds.row_count.toLocaleString() : "--";
                        const cols = ds.column_count != null ? ds.column_count.toLocaleString() : "--";
                        const sizeStr = formatBytes(ds.size_bytes);
                        const date = ds.created_at
                            ? new Date(ds.created_at).toLocaleDateString(undefined, {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric"
                              })
                            : null;

                        return (
                            <div
                                key={ds.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => onSelectDataset(String(ds.id))}
                                onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                        e.preventDefault();
                                        onSelectDataset(String(ds.id));
                                    }
                                }}
                                aria-label={`Explore dataset ${name}`}
                                className="group relative overflow-hidden flex items-center justify-between gap-4 p-5 rounded-3xl border border-neutral-200/75 dark:border-white/[0.08] bg-white/78 dark:bg-[#05070B]/76 dark:bg-gradient-to-br dark:from-sky-500/[0.05] dark:via-transparent dark:to-indigo-500/[0.045] backdrop-blur-2xl hover:border-blue-500/45 dark:hover:border-sky-400/40 hover:-translate-y-0.5 hover:shadow-[0_18px_46px_-12px_rgba(37,99,235,0.28)] dark:hover:shadow-[0_22px_56px_-12px_rgba(14,165,233,0.22)] transition-all duration-250 cursor-pointer text-left focus:outline-none focus-visible:border-sky-400/60"
                            >
                                {/* Specular Top Hairline & Ambient Hover Glow */}
                                <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/75 dark:via-sky-300/25 to-transparent"
                                />
                                <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute -top-12 -right-12 h-28 w-28 rounded-full bg-sky-500/0 group-hover:bg-sky-500/15 blur-2xl transition-colors duration-300"
                                />

                                <div className="relative z-10 min-w-0 flex-1">
                                    <div className="flex items-center gap-3.5 min-w-0">
                                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20 group-hover:border-sky-400/40 group-hover:bg-sky-500/15 group-hover:scale-105 transition-all">
                                            <FileSpreadsheet className="w-4 h-4" />
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <h3
                                                    className="font-semibold text-sm text-neutral-900 dark:text-[#F7F8FA] truncate group-hover:text-blue-600 dark:group-hover:text-sky-300 transition-colors font-display"
                                                    title={name}
                                                >
                                                    {name}
                                                </h3>
                                                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-medium uppercase bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20 shrink-0">
                                                    {badge}
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-neutral-500 dark:text-[#9CA3AF] mt-1.5 font-mono tabular-nums">
                                                <span className="whitespace-nowrap">
                                                    <strong className="font-semibold text-neutral-700 dark:text-[#E2E8F0]">{rows}</strong> rows ×{" "}
                                                    <strong className="font-semibold text-neutral-700 dark:text-[#E2E8F0]">{cols}</strong> cols
                                                </span>
                                                {sizeStr && (
                                                    <span className="whitespace-nowrap text-neutral-400 dark:text-[#7F8998]">
                                                        {sizeStr}
                                                    </span>
                                                )}
                                                {date && (
                                                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                                                        <Calendar className="w-3 h-3 text-sky-400/75 shrink-0" />
                                                        <span>{date}</span>
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <ChevronRight className="relative z-10 w-4 h-4 shrink-0 text-neutral-400 dark:text-[#64748B] group-hover:text-sky-500 dark:group-hover:text-sky-400 group-hover:translate-x-0.5 transition-all" />
                            </div>
                        );
                    })}
                </div>
            ) : datasets.length > 0 ? (
                <div className="relative z-10 text-center py-12 px-6 rounded-3xl border border-neutral-200/70 dark:border-white/[0.08] bg-white/75 dark:bg-[#05070B]/78 backdrop-blur-2xl w-full shadow-[0_16px_48px_rgba(0,0,0,0.45)]">
                    <p className="text-sm text-neutral-500 dark:text-[#9CA3AF] mb-2">
                        No datasets matched &quot;{search}&quot;.
                    </p>
                    <button
                        type="button"
                        onClick={() => setSearch("")}
                        className="text-xs font-semibold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                        Reset search filter
                    </button>
                </div>
            ) : (
                <div className="relative z-10 text-center py-14 px-6 rounded-3xl border border-dashed border-neutral-300/80 dark:border-white/[0.14] bg-white/75 dark:bg-[#05070B]/78 dark:bg-gradient-to-br dark:from-sky-500/[0.05] dark:via-transparent dark:to-indigo-500/[0.04] backdrop-blur-2xl w-full max-w-lg shadow-[0_20px_56px_rgba(0,0,0,0.5)]">
                    <div className="w-12 h-12 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mx-auto mb-3.5 text-blue-600 dark:text-sky-400">
                        <Sparkles className="w-5 h-5" />
                    </div>
                    <h3 className="text-base font-bold text-neutral-900 dark:text-[#F7F8FA] mb-1 font-display">
                        No Datasets Found
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-[#9CA3AF] mb-6 leading-relaxed">
                        Upload your first CSV, TSV, Excel, JSON, or Parquet file up to 100 MB to get instant adaptive analytics and profiling.
                    </p>
                    <button
                        type="button"
                        onClick={onOpenUpload}
                        className="obsidian-cta-btn group relative overflow-hidden inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.97] text-white backdrop-blur-2xl shadow-[0_8px_28px_-6px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.3)] border border-white/20 px-5 py-2.5 text-xs font-semibold cursor-pointer transition-all"
                    >
                        <Upload className="obsidian-upload-arrow relative z-10 w-4 h-4 text-white" />
                        <span className="relative z-10">Upload Dataset</span>
                    </button>
                </div>
            )}
        </div>
    );
}
