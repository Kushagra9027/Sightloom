import React, { useState, useMemo } from "react";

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
                (d.file_type || "").toLowerCase().includes(q)
        );
    }, [datasets, search]);

    return (
        <div className="flex flex-col items-center justify-center py-12 px-4 max-w-4xl mx-auto w-full animate-landing-enter">
            {/* Header Badge & Title */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-4">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Explorations Workspace
            </div>

            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-900 dark:text-white text-center mb-3">
                Select a Dataset to Explore
            </h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 text-center max-w-lg mb-8">
                Choose an existing dataset below to launch its universal adaptive analytics workspace, or upload a new tabular CSV or Excel file.
            </p>

            {/* Actions Bar: Search + Upload CTA */}
            <div className="w-full flex flex-col sm:flex-row items-center gap-3 mb-8">
                <div className="relative flex-1 w-full">
                    <svg
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    <input
                        type="text"
                        placeholder="Search uploaded datasets..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0C0F14] text-neutral-900 dark:text-white text-xs sm:text-sm placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500 transition-all shadow-sm"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch("")}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 dark:hover:text-white text-xs cursor-pointer"
                        >
                            Clear
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={onOpenUpload}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold shadow-md shadow-emerald-500/10 cursor-pointer transition-all shrink-0"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Upload New Dataset</span>
                </button>
            </div>

            {/* Datasets Grid */}
            {filteredDatasets.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                    {filteredDatasets.map((ds) => {
                        const name = ds.original_filename || ds.name || `Dataset #${ds.id}`;
                        const rows = ds.row_count != null ? ds.row_count.toLocaleString() : "--";
                        const cols = ds.column_count != null ? ds.column_count.toLocaleString() : "--";
                        const date = ds.created_at ? new Date(ds.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;

                        return (
                            <div
                                key={ds.id}
                                onClick={() => onSelectDataset(String(ds.id))}
                                className="group relative flex flex-col justify-between p-5 rounded-2xl border border-neutral-200/90 dark:border-neutral-800/80 bg-white dark:bg-[#0C0F14] hover:border-emerald-500/60 dark:hover:border-emerald-500/50 hover:shadow-lg dark:hover:shadow-emerald-950/20 transition-all cursor-pointer text-left"
                            >
                                <div>
                                    <div className="flex items-start justify-between gap-3 mb-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <div className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0 text-emerald-600 dark:text-emerald-400">
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                                </svg>
                                            </div>
                                            <h3 className="font-semibold text-sm text-neutral-900 dark:text-white truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" title={name}>
                                                {name}
                                            </h3>
                                        </div>
                                        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 shrink-0">
                                            {ds.file_type || "tabular"}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-4 text-xs text-neutral-500 dark:text-neutral-400 mt-3">
                                        <div className="flex items-center gap-1">
                                            <span className="font-semibold text-neutral-700 dark:text-neutral-200">{rows}</span>
                                            <span>rows</span>
                                        </div>
                                        <span className="text-neutral-300 dark:text-neutral-700">•</span>
                                        <div className="flex items-center gap-1">
                                            <span className="font-semibold text-neutral-700 dark:text-neutral-200">{cols}</span>
                                            <span>cols</span>
                                        </div>
                                        {date && (
                                            <>
                                                <span className="text-neutral-300 dark:text-neutral-700">•</span>
                                                <span className="text-[11px] text-neutral-400">{date}</span>
                                            </>
                                        )}
                                    </div>
                                </div>

                                <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800/60 flex items-center justify-between text-xs">
                                    <span className="text-neutral-400 group-hover:text-neutral-600 dark:group-hover:text-neutral-300 transition-colors">
                                        Launch workspace
                                    </span>
                                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                                        <span>Explore</span>
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                        </svg>
                                    </span>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : datasets.length > 0 ? (
                <div className="text-center py-12 px-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#0C0F14] w-full">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-2">
                        No datasets matched &quot;{search}&quot;.
                    </p>
                    <button
                        type="button"
                        onClick={() => setSearch("")}
                        className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                        Reset search filter
                    </button>
                </div>
            ) : (
                <div className="text-center py-16 px-6 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#0C0F14] w-full max-w-lg">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/50 flex items-center justify-center mx-auto mb-3 text-emerald-600 dark:text-emerald-400">
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                        </svg>
                    </div>
                    <h3 className="text-base font-semibold text-neutral-900 dark:text-white mb-1">
                        No Datasets Found
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-6">
                        Upload your first CSV or Excel file to get instant adaptive analytics, profiling and predictive capabilities.
                    </p>
                    <button
                        type="button"
                        onClick={onOpenUpload}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-md shadow-emerald-500/10 cursor-pointer transition"
                    >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                        </svg>
                        <span>Upload Dataset</span>
                    </button>
                </div>
            )}
        </div>
    );
}
