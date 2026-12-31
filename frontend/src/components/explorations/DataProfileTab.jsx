import React, { useState, useMemo, useEffect } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    Search,
    X,
    ArrowUpDown,
    Filter,
    BarChart3,
    SlidersHorizontal,
    Pencil,
    Check,
    AlertTriangle,
    HelpCircle
} from "lucide-react";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip as RechartsTooltip
} from "recharts";
import { queryDatasetExploration, updateDatasetOverrides } from "../../services/api";

const ROLE_OPTIONS = [
    "identifier",
    "measure",
    "dimension",
    "date",
    "target-candidate",
    "weight-candidate",
    "free-text"
];

function normalizeCategoryType(col) {
    const sem = (col.semantic_type || col.type || "").toLowerCase();
    const role = (col.role || "").toLowerCase();
    if (role === "identifier" || sem === "identifier") return "identifier";
    if (sem === "temporal" || sem === "datetime" || role === "date") return "date";
    if (sem === "numeric") return "numeric";
    if (sem === "categorical" || sem === "binary" || sem === "boolean") return "categorical";
    return "text";
}

function MiniSparkDistribution({ col }) {
    const cat = normalizeCategoryType(col);
    if (cat === "numeric" && col.statistics) {
        const { min = 0, q25, median, q75, max = 1 } = col.statistics;
        const span = max - min || 1;
        const bars = [
            Math.max(0.2, ((q25 ?? min + span * 0.25) - min) / span),
            Math.max(0.35, ((median ?? min + span * 0.5) - min) / span),
            Math.max(0.45, ((q75 ?? min + span * 0.75) - min) / span),
            0.3
        ];
        return (
            <svg width="72" height="22" viewBox="0 0 72 22" className="shrink-0" aria-hidden="true">
                {bars.map((h, i) => {
                    const bh = Math.max(3, Math.round(h * 18));
                    return (
                        <rect
                            key={i}
                            x={i * 18 + 2}
                            y={20 - bh}
                            width="13"
                            height={bh}
                            rx="2"
                            fill="var(--chart-1)"
                            opacity={0.85}
                        />
                    );
                })}
            </svg>
        );
    }

    if (col.top_values?.length > 0) {
        const top = col.top_values.slice(0, 5);
        const maxC = Math.max(...top.map((t) => Number(t.count || 0)), 1);
        return (
            <svg width="72" height="22" viewBox="0 0 72 22" className="shrink-0" aria-hidden="true">
                {top.map((t, i) => {
                    const bh = Math.max(3, Math.round(((Number(t.count || 0)) / maxC) * 18));
                    return (
                        <rect
                            key={i}
                            x={i * 14 + 2}
                            y={20 - bh}
                            width="10"
                            height={bh}
                            rx="2"
                            fill="var(--chart-2)"
                            opacity={0.85}
                        />
                    );
                })}
            </svg>
        );
    }

    return <span className="text-[11px] font-mono" style={{ color: "var(--text-faint)" }}>—</span>;
}

export default function DataProfileTab({
    datasetId,
    profile,
    onRefresh,
    initialHighlightCol = null,
    filters = {},
    cleaningSteps = [],
    filteredRowCount = null,
    onQuickAction,
    onOpenCalculation
}) {
    const [search, setSearch] = useState("");
    const [selectedType, setSelectedType] = useState("all");
    const [sortKey, setSortKey] = useState("column");
    const [sortDir, setSortDir] = useState("asc");
    const [selectedColName, setSelectedColName] = useState(initialHighlightCol || null);
    const [editingCol, setEditingCol] = useState(null);
    const [editNameVal, setEditNameVal] = useState("");
    const [savingOverride, setSavingOverride] = useState(false);

    // Side panel live distribution state
    const [detailData, setDetailData] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);

    const columns = useMemo(() => profile?.columns || [], [profile]);
    const totalRows = profile?.overview?.total_rows || profile?.total_rows || profile?.row_count || 0;
    const shownRows = filteredRowCount != null ? filteredRowCount : totalRows;

    useEffect(() => {
        if (initialHighlightCol) {
            setSelectedColName(initialHighlightCol);
        }
    }, [initialHighlightCol]);

    const selectedCol = useMemo(
        () => columns.find((c) => c.column === selectedColName) || null,
        [columns, selectedColName]
    );

    useEffect(() => {
        if (!datasetId || !selectedCol) {
            setDetailData(null);
            return;
        }
        const controller = new AbortController();
        setDetailLoading(true);
        queryDatasetExploration(
            datasetId,
            {
                query_type: "distribution",
                column: selectedCol.column,
                top_n: 20,
                filters,
                cleaning_steps: cleaningSteps
            }
        )
            .then((res) => {
                if (!controller.signal.aborted) setDetailData(res.data || null);
            })
            .catch((err) => {
                if (err?.name !== "AbortError") setDetailData(null);
            })
            .finally(() => setDetailLoading(false));

        return () => controller.abort();
    }, [datasetId, selectedCol, filters, cleaningSteps]);

    const handleSaveRename = async (rawCol) => {
        const trimmed = editNameVal.trim();
        setEditingCol(null);
        if (!datasetId || !trimmed || trimmed === rawCol) return;
        setSavingOverride(true);
        try {
            await updateDatasetOverrides(datasetId, { column_renames: { [rawCol]: trimmed } });
            onRefresh?.();
        } finally {
            setSavingOverride(false);
        }
    };

    const handleRoleChange = async (rawCol, newRole) => {
        if (!datasetId || !newRole) return;
        setSavingOverride(true);
        try {
            await updateDatasetOverrides(datasetId, { role_overrides: { [rawCol]: newRole } });
            onRefresh?.();
        } finally {
            setSavingOverride(false);
        }
    };

    const typeCounts = useMemo(() => {
        const counts = { all: columns.length, numeric: 0, categorical: 0, date: 0, text: 0, identifier: 0, warnings: 0 };
        columns.forEach((c) => {
            const cat = normalizeCategoryType(c);
            if (counts[cat] !== undefined) counts[cat] += 1;
            if ((c.warnings && c.warnings.length > 0) || c.is_constant || c.is_near_constant) {
                counts.warnings += 1;
            }
        });
        return counts;
    }, [columns]);

    const filteredAndSortedColumns = useMemo(() => {
        const list = columns.filter((col) => {
            if (!col.column.toLowerCase().includes(search.toLowerCase())) return false;
            if (selectedType === "all") return true;
            if (selectedType === "warnings") {
                return (col.warnings && col.warnings.length > 0) || col.is_constant || col.is_near_constant;
            }
            return normalizeCategoryType(col) === selectedType;
        });

        return [...list].sort((a, b) => {
            let va = a[sortKey];
            let vb = b[sortKey];
            if (sortKey === "type") {
                va = normalizeCategoryType(a);
                vb = normalizeCategoryType(b);
            }
            if (typeof va === "number" && typeof vb === "number") {
                return sortDir === "asc" ? va - vb : vb - va;
            }
            const sa = String(va ?? "").toLowerCase();
            const sb = String(vb ?? "").toLowerCase();
            if (sa < sb) return sortDir === "asc" ? -1 : 1;
            if (sa > sb) return sortDir === "asc" ? 1 : -1;
            return 0;
        });
    }, [columns, search, selectedType, sortKey, sortDir]);

    const toggleSort = (key) => {
        if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
        else {
            setSortKey(key);
            setSortDir(key === "column" ? "asc" : "desc");
        }
    };

    const filterChips = [
        { id: "all", label: "All", count: typeCounts.all },
        { id: "numeric", label: "Numeric", count: typeCounts.numeric },
        { id: "categorical", label: "Categorical", count: typeCounts.categorical },
        { id: "date", label: "Date", count: typeCounts.date },
        { id: "text", label: "Text", count: typeCounts.text },
        { id: "identifier", label: "Identifier", count: typeCounts.identifier },
        ...(typeCounts.warnings > 0 ? [{ id: "warnings", label: "Warnings", count: typeCounts.warnings }] : [])
    ];

    const detailChartData = useMemo(() => {
        const pts = detailData?.data_points || [];
        return pts.slice(0, 20).map((p) => ({
            label: String(p.label ?? p.category ?? p.bin ?? p.x ?? ""),
            count: Number(p.count ?? p.value ?? 0)
        }));
    }, [detailData]);

    return (
        <div className="space-y-3">
            {/* Top Search & Type Filter Bar */}
            <div
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/80 dark:bg-[rgba(22,28,40,0.58)] backdrop-blur-[12px]"
            >
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
                    <div className="relative flex-1 min-w-[190px] max-w-sm">
                        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-faint)" }} />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search columns by name..."
                            className="w-full h-9 pl-9 pr-3 rounded-lg border text-xs font-sans"
                            style={{
                                backgroundColor: "var(--surface-raised)",
                                borderColor: "var(--border)",
                                color: "var(--text)"
                            }}
                        />
                    </div>
                    <span className="text-xs font-mono tabular-nums shrink-0" style={{ color: "var(--text-muted)" }}>
                        {shownRows.toLocaleString()} of {totalRows.toLocaleString()} rows
                    </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                    {filterChips.map((chip) => {
                        const active = selectedType === chip.id;
                        return (
                            <button
                                key={chip.id}
                                type="button"
                                onClick={() => setSelectedType(chip.id)}
                                className="px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer"
                                style={{
                                    backgroundColor: active ? "var(--accent-subtle)" : "var(--surface-raised)",
                                    borderColor: active ? "var(--accent)" : "var(--border)",
                                    color: active ? "var(--accent)" : "var(--text-muted)"
                                }}
                            >
                                {chip.label} <span className="font-mono tabular-nums opacity-75">({chip.count})</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Main Table + Side Detail Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                <div
                    className={`${selectedCol ? "lg:col-span-7" : "lg:col-span-12"} rounded-xl border overflow-hidden`}
                    style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
                >
                    <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead className="sticky top-0 z-10 border-b" style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)" }}>
                                <tr style={{ color: "var(--text-muted)" }}>
                                    <th className="py-2.5 px-3 font-semibold cursor-pointer" onClick={() => toggleSort("column")}>
                                        <span className="inline-flex items-center gap-1">Column <ArrowUpDown className="w-3 h-3" /></span>
                                    </th>
                                    <th className="py-2.5 px-3 font-semibold cursor-pointer" onClick={() => toggleSort("type")}>
                                        <span className="inline-flex items-center gap-1">Type & Role <ArrowUpDown className="w-3 h-3" /></span>
                                    </th>
                                    <th className="py-2.5 px-3 font-semibold cursor-pointer" onClick={() => toggleSort("missing_percentage")}>
                                        <span className="inline-flex items-center gap-1">Missing % <ArrowUpDown className="w-3 h-3" /></span>
                                    </th>
                                    <th className="py-2.5 px-3 font-semibold cursor-pointer" onClick={() => toggleSort("unique_count")}>
                                        <span className="inline-flex items-center gap-1">Distinct <ArrowUpDown className="w-3 h-3" /></span>
                                    </th>
                                    <th className="py-2.5 px-3 font-semibold">Summary</th>
                                    <th className="py-2.5 px-3 font-semibold">Distribution</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
                                {filteredAndSortedColumns.map((col) => {
                                    const isSelected = selectedColName === col.column;
                                    const hasAlert = (col.warnings && col.warnings.length > 0) || col.is_constant;
                                    return (
                                        <tr
                                            key={col.column}
                                            onClick={() => setSelectedColName(col.column)}
                                            className="cursor-pointer transition-colors"
                                            style={{
                                                backgroundColor: isSelected ? "var(--accent-subtle)" : "transparent",
                                                borderColor: "var(--border)"
                                            }}
                                        >
                                            <td className="py-2.5 px-3 font-medium" style={{ color: "var(--text)" }} onClick={(e) => editingCol === col.column && e.stopPropagation()}>
                                                {editingCol === col.column ? (
                                                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                                        <input
                                                            type="text"
                                                            value={editNameVal}
                                                            onChange={(e) => setEditNameVal(e.target.value)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === "Enter") handleSaveRename(col.column);
                                                                if (e.key === "Escape") setEditingCol(null);
                                                            }}
                                                            autoFocus
                                                            className="h-7 px-2 rounded border text-xs font-mono"
                                                            style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--accent)", color: "var(--text)" }}
                                                        />
                                                        <button type="button" onClick={() => handleSaveRename(col.column)} className="p-1" aria-label="Save name">
                                                            <Check className="w-3.5 h-3.5" style={{ color: "var(--success)" }} />
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-1.5 group">
                                                        <span className="truncate max-w-[160px]" title={col.column}>{col.column}</span>
                                                        {hasAlert && <AlertTriangle className="w-3 h-3 shrink-0" style={{ color: "var(--warning)" }} />}
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setEditingCol(col.column);
                                                                setEditNameVal(col.column);
                                                            }}
                                                            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:opacity-100"
                                                            aria-label={`Rename ${col.column}`}
                                                        >
                                                            <Pencil className="w-3 h-3" style={{ color: "var(--text-faint)" }} />
                                                        </button>
                                                    </div>
                                                )}
                                            </td>

                                            <td className="py-2.5 px-3" onClick={(e) => e.stopPropagation()}>
                                                <div className="flex items-center gap-1.5">
                                                    <span
                                                        className="px-2 py-0.5 rounded text-[11px] font-medium border"
                                                        style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text-muted)" }}
                                                    >
                                                        {normalizeCategoryType(col)}
                                                    </span>
                                                    <GlassSelect
                                                        value={col.role || "dimension"}
                                                        disabled={savingOverride}
                                                        onChange={(e) => handleRoleChange(col.column, e.target.value)}
                                                        aria-label={`Role for ${col.column}`}
                                                        className="h-6 rounded border px-1 text-[11px] cursor-pointer"
                                                        style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                                                    >
                                                        {ROLE_OPTIONS.map((r) => (
                                                            <option key={r} value={r}>{r}</option>
                                                        ))}
                                                    </GlassSelect>
                                                </div>
                                            </td>

                                            <td className="py-2.5 px-3 font-mono tabular-nums" style={{ color: col.missing_percentage > 20 ? "var(--danger)" : "var(--text)" }}>
                                                {col.missing_percentage}%
                                            </td>

                                            <td className="py-2.5 px-3 font-mono tabular-nums" style={{ color: "var(--text)" }}>
                                                {col.unique_count?.toLocaleString()}
                                            </td>

                                            <td className="py-2.5 px-3 font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>
                                                {col.statistics ? (
                                                    <span>
                                                        {col.statistics.min} – {col.statistics.max} (μ={col.statistics.mean})
                                                    </span>
                                                ) : col.top_values?.[0] ? (
                                                    <span className="truncate block max-w-[140px]">Top: {col.top_values[0].value}</span>
                                                ) : (
                                                    "—"
                                                )}
                                            </td>

                                            <td className="py-2.5 px-3">
                                                <MiniSparkDistribution col={col} />
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Side Detail Panel */}
                {selectedCol && (
                    <div
                        className="lg:col-span-5 rounded-xl border p-4 space-y-4"
                        style={{ backgroundColor: "var(--surface)", borderColor: "var(--border)" }}
                    >
                        <div className="flex items-start justify-between gap-2 pb-3 border-b" style={{ borderColor: "var(--border)" }}>
                            <div>
                                <div className="text-[11px] uppercase tracking-wider font-medium" style={{ color: "var(--text-faint)" }}>
                                    Column Profile · {selectedCol.data_type}
                                </div>
                                <h3 className="text-base font-semibold mt-0.5" style={{ color: "var(--text)" }}>
                                    {selectedCol.column}
                                </h3>
                            </div>
                            <div className="flex items-center gap-1">
                                {onOpenCalculation && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            onOpenCalculation({
                                                title: `Profile: ${selectedCol.column}`,
                                                queryType: "distribution",
                                                column: selectedCol.column,
                                                groupColumn: selectedCol.column,
                                                aggregation: "count",
                                                filters,
                                                cleaningSteps,
                                                rowsBefore: totalRows,
                                                rowsAfter: shownRows
                                            })
                                        }
                                        className="p-1.5 rounded-md border"
                                        style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                                        aria-label="How is this calculated?"
                                    >
                                        <HelpCircle className="w-4 h-4" />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setSelectedColName(null)}
                                    className="p-1.5 rounded-md border"
                                    style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                                    aria-label="Close column detail"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Quick Actions */}
                        {onQuickAction && (
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => onQuickAction("group_by", selectedCol)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                                    style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                                >
                                    <BarChart3 className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                                    Group by this
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onQuickAction("filter_by", selectedCol)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                                    style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                                >
                                    <Filter className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                                    Filter by this
                                </button>
                                {normalizeCategoryType(selectedCol) === "numeric" && (
                                    <button
                                        type="button"
                                        onClick={() => onQuickAction("use_as_measure", selectedCol)}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                                        style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                                    >
                                        <SlidersHorizontal className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
                                        Use as measure
                                    </button>
                                )}
                            </div>
                        )}

                        {/* Live Distribution Chart */}
                        <div>
                            <div className="text-xs font-semibold mb-2" style={{ color: "var(--text-muted)" }}>
                                Distribution ({detailLoading ? "updating..." : `${detailChartData.length} buckets/values`})
                            </div>
                            <div className="h-44 w-full rounded-lg border p-2" style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)" }}>
                                {detailChartData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={detailChartData}>
                                            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--text-faint)" }} hide={detailChartData.length > 12} />
                                            <YAxis tick={{ fontSize: 10, fill: "var(--text-faint)" }} width={36} />
                                            <RechartsTooltip
                                                contentStyle={{
                                                    backgroundColor: "var(--surface-raised)",
                                                    borderColor: "var(--border-strong)",
                                                    borderRadius: "8px",
                                                    color: "var(--text)",
                                                    fontSize: "12px"
                                                }}
                                                labelStyle={{ color: "var(--text)", fontWeight: 600 }}
                                                itemStyle={{ color: "var(--text)" }}
                                            />
                                            <Bar dataKey="count" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="h-full flex items-center justify-center text-xs" style={{ color: "var(--text-faint)" }}>
                                        {detailLoading ? "Loading distribution..." : "No non-missing observations"}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Numeric Summary Stats */}
                        {selectedCol.statistics && (
                            <div className="grid grid-cols-3 gap-2 text-xs">
                                {[
                                    ["Min", selectedCol.statistics.min],
                                    ["Q25", selectedCol.statistics.q25 ?? "—"],
                                    ["Median", selectedCol.statistics.median],
                                    ["Mean", selectedCol.statistics.mean],
                                    ["Q75", selectedCol.statistics.q75 ?? "—"],
                                    ["Max", selectedCol.statistics.max],
                                    ["Std Dev", selectedCol.statistics.std],
                                    ["Skew", selectedCol.statistics.skew ?? "—"],
                                    ["Kurtosis", selectedCol.statistics.kurtosis ?? "—"]
                                ].map(([k, v]) => (
                                    <div key={k} className="p-2 rounded border" style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)" }}>
                                        <div className="text-[10px] uppercase" style={{ color: "var(--text-faint)" }}>{k}</div>
                                        <div className="font-mono font-semibold tabular-nums mt-0.5" style={{ color: "var(--text)" }}>
                                            {v != null ? String(v) : "—"}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Top 20 Values */}
                        {(detailChartData.length > 0 || selectedCol.top_values?.length > 0) && (
                            <div>
                                <div className="text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                                    Top Values
                                </div>
                                <div className="max-h-40 overflow-y-auto rounded-lg border divide-y text-xs" style={{ borderColor: "var(--border)" }}>
                                    {(selectedCol.top_values?.length ? selectedCol.top_values : detailChartData.map((d) => ({ value: d.label, count: d.count })))
                                        .slice(0, 20)
                                        .map((item, idx) => (
                                            <div key={idx} className="flex items-center justify-between px-3 py-1.5" style={{ borderColor: "var(--border)" }}>
                                                <span className="truncate max-w-[200px] font-sans" style={{ color: "var(--text)" }} title={String(item.value)}>
                                                    {String(item.value)}
                                                </span>
                                                <span className="font-mono tabular-nums" style={{ color: "var(--text-muted)" }}>
                                                    {Number(item.count || 0).toLocaleString()}
                                                </span>
                                            </div>
                                        ))}
                                </div>
                            </div>
                        )}

                        {/* Sample Values */}
                        {selectedCol.sample_values?.length > 0 && (
                            <div>
                                <div className="text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
                                    Sample Values
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {selectedCol.sample_values.slice(0, 8).map((sv, i) => (
                                        <span
                                            key={i}
                                            className="px-2 py-0.5 rounded border text-[11px] font-mono"
                                            style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text-muted)" }}
                                        >
                                            {String(sv)}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
