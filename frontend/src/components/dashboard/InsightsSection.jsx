import React, { useMemo, useState } from "react";
import GlassSelect from "../common/GlassSelect";
import { Search } from "lucide-react";
import InsightCard from "./InsightCard";

const CATEGORIES = [
    "All",
    "Data Quality",
    "Distribution",
    "Anomaly",
    "Correlation",
    "Categorical",
    "Temporal",
    "Relationship"
];

const SEVERITIES = ["All", "critical", "high", "medium", "low"];

export default function InsightsSection({ insightsData, insights: legacyInsights, loading }) {
    // Accommodate both { insights: [...] } and direct array
    const rawList = insightsData?.insights || legacyInsights || [];
    const totalCount = insightsData?.insights_count || rawList.length;

    const [selectedCategory, setSelectedCategory] = useState("All");
    const [selectedSeverity, setSelectedSeverity] = useState("All");
    const [searchTerm, setSearchTerm] = useState("");

    const filteredInsights = useMemo(() => {
        return rawList.filter((item) => {
            // Category filter
            if (selectedCategory !== "All" && item.category?.toLowerCase() !== selectedCategory.toLowerCase()) {
                return false;
            }

            // Severity filter
            if (selectedSeverity !== "All" && item.severity?.toLowerCase() !== selectedSeverity.toLowerCase()) {
                return false;
            }

            // Search filter
            if (searchTerm.trim()) {
                const term = searchTerm.toLowerCase();
                const matchesTitle = item.title?.toLowerCase().includes(term);
                const matchesDesc = item.description?.toLowerCase().includes(term);
                const matchesCols = item.affected_columns?.some((c) => c.toLowerCase().includes(term));
                if (!matchesTitle && !matchesDesc && !matchesCols) {
                    return false;
                }
            }

            return true;
        });
    }, [rawList, selectedCategory, selectedSeverity, searchTerm]);

    if (loading) return null;
    if (rawList.length === 0) return null;

    return (
        <section className="mb-10">
            {/* Section Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-neutral-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-neutral-950 dark:text-white tracking-tight flex items-center gap-2">
                        <span>Statistical Insights</span>
                        <span className="rounded-full bg-neutral-100 dark:bg-slate-800 px-2.5 py-0.5 text-xs font-semibold text-neutral-700 dark:text-slate-300">
                            {filteredInsights.length} of {totalCount}
                        </span>
                    </h2>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-slate-400 font-normal">
                        Deterministically discovered by Python statistical algorithms (SciPy, Pandas, NumPy).
                    </p>
                </div>

                {/* Search Bar */}
                <div className="relative w-full md:w-64">
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Filter by column or keyword..."
                        className="w-full rounded-xl border border-neutral-300 hover:border-neutral-400 dark:border-slate-800 dark:hover:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 pl-9 text-xs text-neutral-900 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-slate-500 focus:border-neutral-950 dark:focus:border-indigo-500 focus:outline-none transition-all shadow-sm"
                    />
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-neutral-400 dark:text-slate-500" />
                </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between mb-6">
                {/* Categories */}
                <div className="flex flex-wrap gap-1.5">
                    {CATEGORIES.map((cat) => (
                        <button
                            key={cat}
                            onClick={() => setSelectedCategory(cat)}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-all cursor-pointer ${
                                selectedCategory === cat
                                    ? "bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 font-bold shadow-sm"
                                    : "bg-neutral-100 dark:bg-slate-900 text-neutral-700 dark:text-slate-400 hover:bg-neutral-200 dark:hover:bg-slate-800 border border-neutral-200 dark:border-slate-800"
                            }`}
                        >
                            {cat}
                        </button>
                    ))}
                </div>

                {/* Severity Filter */}
                <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-semibold text-neutral-500 dark:text-slate-500 uppercase tracking-wider">
                        Severity:
                    </span>
                    <GlassSelect
                        value={selectedSeverity}
                        onChange={(e) => setSelectedSeverity(e.target.value)}
                        className="rounded-lg border border-neutral-300 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-neutral-800 dark:text-slate-300 outline-none cursor-pointer"
                    >
                        {SEVERITIES.map((sev) => (
                            <option key={sev} value={sev}>
                                {sev === "All" ? "All Severities" : sev.toUpperCase()}
                            </option>
                        ))}
                    </GlassSelect>
                </div>
            </div>

            {/* Insights Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredInsights.map((insight, idx) => (
                    <InsightCard key={insight.id || idx} insight={insight} />
                ))}
            </div>
        </section>
    );
}
