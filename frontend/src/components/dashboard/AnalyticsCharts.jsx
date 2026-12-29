import React, { useMemo, useState } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Cell
} from "recharts";

export default function AnalyticsCharts({ profile, advancedEda, loading }) {
    const distributions = advancedEda?.distributions || [];
    const outliers = advancedEda?.outliers || [];
    const correlation = advancedEda?.correlation || {};

    const [selectedMetric, setSelectedMetric] = useState(
        distributions[0]?.column || ""
    );
    const [useSymlog, setUseSymlog] = useState(false);

    // 1. Missing Values Bar Chart Data
    const missingData = useMemo(() => {
        const cols = profile?.columns || [];
        return cols
            .filter((c) => c.missing_count > 0)
            .map((c) => ({
                column: c.column.length > 15 ? c.column.slice(0, 15) + "..." : c.column,
                missing_percentage: c.missing_percentage,
                missing_count: c.missing_count
            }))
            .sort((a, b) => b.missing_percentage - a.missing_percentage)
            .slice(0, 8);
    }, [profile]);

    // 2. Active Distribution Histogram Data
    const activeDistribution = useMemo(() => {
        const dists = advancedEda?.distributions || [];
        if (!selectedMetric && dists.length > 0) {
            return dists[0];
        }
        return dists.find((d) => d.column === selectedMetric) || dists[0];
    }, [advancedEda, selectedMetric]);

    const histogramData = useMemo(() => {
        if (!activeDistribution) return [];
        const hist = useSymlog && activeDistribution.symlog_histogram
            ? activeDistribution.symlog_histogram
            : activeDistribution.histogram;

        if (!hist) return [];

        return hist.map((bin) => ({
            bin_label: useSymlog ? `${bin.orig_start ?? bin.bin_start}` : `${bin.bin_start}`,
            count: bin.count,
            log_count: bin.log_count
        }));
    }, [activeDistribution, useSymlog]);

    // 3. Top Pairwise Correlations
    const topCorrelations = useMemo(() => {
        const cols = correlation.columns || [];
        const matrix = correlation.matrix || [];
        const pairs = [];

        if (cols.length >= 2 && matrix.length === cols.length) {
            for (let i = 0; i < cols.length; i++) {
                for (let j = i + 1; j < cols.length; j++) {
                    const r = matrix[i][j];
                    if (r !== null && r !== undefined && !isNaN(r)) {
                        pairs.push({
                            pair: `${cols[i]} ↔ ${cols[j]}`,
                            r_value: r,
                            abs_r: Math.abs(r)
                        });
                    }
                }
            }
        }

        return pairs.sort((a, b) => b.abs_r - a.abs_r).slice(0, 6);
    }, [correlation]);

    // 4. Outlier Count by Column
    const outlierData = useMemo(() => {
        return outliers
            .map((o) => ({
                column: o.column.length > 15 ? o.column.slice(0, 15) + "..." : o.column,
                extreme: o.extreme_count || o.iqr?.extreme_outlier_count || 0,
                mild: o.outlier_count || 0,
                percentage: o.outlier_percentage || 0
            }))
            .filter((o) => o.mild > 0)
            .sort((a, b) => b.extreme - a.extreme)
            .slice(0, 6);
    }, [outliers]);

    if (loading) return null;

    return (
        <section className="mb-10">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 mb-6 border-b border-neutral-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl font-bold text-neutral-950 dark:text-white tracking-tight">
                        Visual Analytics
                    </h2>
                    <p className="mt-1 text-xs text-neutral-600 dark:text-slate-400 font-normal">
                        Interactive exploratory charts directly plotted from non-null analytical observations.
                    </p>
                </div>
            </div>

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. Missing Values Overview */}
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                            Missing Values by Column (%)
                        </h3>
                        <span className="text-[10px] text-neutral-500 dark:text-slate-500 uppercase font-semibold">
                            Completeness
                        </span>
                    </div>

                    {missingData.length > 0 ? (
                        <div className="h-64 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={missingData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                                    <XAxis dataKey="column" stroke="#64748b" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
                                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} unit="%" domain={[0, 100]} />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: "#1e293b", borderColor: "#334155", borderRadius: "8px", fontSize: "12px", color: "#fff" }}
                                        formatter={(val, name, item) => [`${val}% (${item.payload.missing_count} rows)`, "Missing"]}
                                    />
                                    <Bar dataKey="missing_percentage" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="h-64 flex flex-col items-center justify-center text-center text-xs text-neutral-600 dark:text-slate-400 bg-neutral-50 dark:bg-slate-950/30 rounded-xl border border-dashed border-neutral-200 dark:border-slate-800 p-4">
                            <svg className="w-8 h-8 text-emerald-500 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span className="font-medium">100% Complete — Zero missing values detected across all columns.</span>
                        </div>
                    )}
                </div>

                {/* 2. Metric Distribution Histogram */}
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                        <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                                Metric Distribution
                            </h3>
                            {distributions.length > 1 && (
                                <GlassSelect
                                    value={selectedMetric || activeDistribution?.column || ""}
                                    onChange={(e) => setSelectedMetric(e.target.value)}
                                    className="rounded-lg bg-neutral-100 dark:bg-slate-800 border border-neutral-300 dark:border-slate-700 text-xs text-neutral-900 dark:text-white px-2 py-1 outline-none font-medium cursor-pointer"
                                >
                                    {distributions.map((d) => (
                                        <option key={d.column} value={d.column}>{d.column}</option>
                                    ))}
                                </GlassSelect>
                            )}
                        </div>

                        {activeDistribution && (
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setUseSymlog(!useSymlog)}
                                    className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                                        useSymlog
                                            ? "bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 border-neutral-950 dark:border-white shadow-sm"
                                            : "bg-neutral-100 dark:bg-slate-800 text-neutral-700 dark:text-slate-400 border-neutral-300 dark:border-slate-700 hover:bg-neutral-200"
                                    }`}
                                >
                                    {useSymlog ? "Symlog Scale" : "Linear Scale"}
                                </button>
                                <span className="text-[10px] text-neutral-500 dark:text-slate-500">
                                    Skew: {activeDistribution.skewness ?? "N/A"}
                                </span>
                            </div>
                        )}
                    </div>

                    {histogramData.length > 0 ? (
                        <div className="h-64 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={histogramData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                                    <XAxis dataKey="bin_label" stroke="#64748b" tick={{ fontSize: 9 }} angle={-25} textAnchor="end" />
                                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: "#1e293b", borderColor: "#334155", borderRadius: "8px", fontSize: "12px", color: "#fff" }}
                                        formatter={(val) => [val, "Count"]}
                                    />
                                    <Bar dataKey="count" fill="#6366f1" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="h-64 flex items-center justify-center text-xs text-neutral-600 dark:text-slate-400 bg-neutral-50 dark:bg-slate-950/30 rounded-xl border border-dashed border-neutral-200 dark:border-slate-800 p-4">
                            No continuous numeric metrics available for distribution modeling.
                        </div>
                    )}
                </div>

                {/* 3. Top Pairwise Correlations */}
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                            Top Pairwise Associations (Pearson r)
                        </h3>
                        <span className="text-[10px] text-neutral-500 dark:text-slate-500 uppercase font-semibold">
                            Bivariate
                        </span>
                    </div>

                    {topCorrelations.length > 0 ? (
                        <div className="h-64 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={topCorrelations} layout="vertical" margin={{ top: 5, right: 20, left: 30, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                                    <XAxis type="number" stroke="#64748b" domain={[-1, 1]} tick={{ fontSize: 10 }} />
                                    <YAxis dataKey="pair" type="category" stroke="#64748b" tick={{ fontSize: 10 }} width={120} />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: "#1e293b", borderColor: "#334155", borderRadius: "8px", fontSize: "12px", color: "#fff" }}
                                        formatter={(val) => [val, "Pearson r"]}
                                    />
                                    <Bar dataKey="r_value" radius={[0, 4, 4, 0]}>
                                        {topCorrelations.map((entry, index) => (
                                            <Cell key={`cell-${index}`} fill={entry.r_value >= 0 ? "#10b981" : "#f43f5e"} />
                                        ))}
                                    </Bar>
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="h-64 flex items-center justify-center text-xs text-neutral-600 dark:text-slate-400 bg-neutral-50 dark:bg-slate-950/30 rounded-xl border border-dashed border-neutral-200 dark:border-slate-800 p-4">
                            At least two continuous metrics with variance are required for correlation analysis.
                        </div>
                    )}
                </div>

                {/* 4. Outlier Volume Summary */}
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                            Outliers by Column (Tukey & Z-Score)
                        </h3>
                        <span className="text-[10px] text-neutral-500 dark:text-slate-500 uppercase font-semibold">
                            Tails
                        </span>
                    </div>

                    {outlierData.length > 0 ? (
                        <div className="h-64 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={outlierData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" className="dark:stroke-slate-800" />
                                    <XAxis dataKey="column" stroke="#64748b" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
                                    <YAxis stroke="#64748b" tick={{ fontSize: 10 }} />
                                    <Tooltip
                                        contentStyle={{ backgroundColor: "#1e293b", borderColor: "#334155", borderRadius: "8px", fontSize: "12px", color: "#fff" }}
                                        formatter={(val, name) => [val, name === "extreme" ? "Extreme Outliers (>3.0x IQR)" : "Mild Outliers (1.5x IQR)"]}
                                    />
                                    <Bar dataKey="mild" stackId="a" fill="#3b82f6" radius={[0, 0, 0, 0]} />
                                    <Bar dataKey="extreme" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    ) : (
                        <div className="h-64 flex items-center justify-center text-xs text-neutral-600 dark:text-slate-400 bg-neutral-50 dark:bg-slate-950/30 rounded-xl border border-dashed border-neutral-200 dark:border-slate-800 p-4">
                            Zero statistical outliers detected beyond standard empirical distribution fences.
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
