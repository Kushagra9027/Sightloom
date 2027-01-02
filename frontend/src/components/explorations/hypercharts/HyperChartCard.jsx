import React, { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { BarChart3, Table2, Download, Maximize2, X, HelpCircle, RotateCcw } from "lucide-react";
import { Card, IconButton, SegmentedControl, Chip } from "../../ui";
import { usePalette } from "../../../context/PaletteContext";
import { getPaletteCssVars } from "../../../theme/palettes";

class CardErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, errorMessage: "", stack: "", showDetails: false };
    }
    static getDerivedStateFromError(error) {
        return {
            hasError: true,
            errorMessage: error?.message || "Chart failed to render.",
            stack: error?.stack || ""
        };
    }
    componentDidCatch(error, info) {
        console.error("[HyperChartCard] Render error:", error, info);
    }
    render() {
        if (this.state.hasError) {
            return (
                <div className="w-full min-h-[180px] flex flex-col items-center justify-center gap-2 text-center px-4 py-4">
                    <span className="text-xs font-sans font-medium text-[var(--danger)]">{this.state.errorMessage}</span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => this.setState({ hasError: false, errorMessage: "", stack: "", showDetails: false })}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] text-xs font-medium text-[var(--text)] cursor-pointer hover:border-[var(--accent)]"
                        >
                            <RotateCcw size={13} />
                            Retry
                        </button>
                        {this.state.stack && (
                            <button
                                type="button"
                                onClick={() => this.setState((s) => ({ showDetails: !s.showDetails }))}
                                className="px-2.5 py-1.5 rounded-[var(--radius-md)] border border-[var(--border)] text-[11px] text-[var(--text-muted)] cursor-pointer"
                            >
                                {this.state.showDetails ? "Hide details" : "Details"}
                            </button>
                        )}
                    </div>
                    {this.state.showDetails && this.state.stack && (
                        <pre className="mt-2 max-h-28 w-full overflow-auto text-left text-[10px] font-mono p-2 rounded border border-[var(--border)] bg-[var(--surface-raised)] text-[var(--text-muted)]">
                            {this.state.stack}
                        </pre>
                    )}
                </div>
            );
        }
        return this.props.children;
    }
}

/**
 * HyperChartCard (V4 Token-Driven Analytics Container)
 * - Clean surface, 1px border, subtle elevation.
 * - Uses standardized SegmentedControl, IconButton, and Lucide 16px icons.
 * - Sortable, paginated, searchable data table + CSV export + Escape-closable modal.
 */
export default function HyperChartCard({
    title,
    subtitle,
    controls,
    data = [],
    tableColumns = [],
    children,
    loading = false,
    error = "",
    emptyMessage = "No observations available for the selected parameters.",
    activeFilterValue,
    onResetFilter,
    onInspectCalculation,
    cardKey,
    heightClass = "",
    className = ""
}) {
    const { allPalettes, getCardPalette, setCardPalette, effectiveChartTheme } = usePalette();
    const activeCardPalette = cardKey ? getCardPalette(cardKey) : null;
    const cardPaletteVars = useMemo(() => {
        if (!cardKey || !activeCardPalette) return undefined;
        return getPaletteCssVars(activeCardPalette, effectiveChartTheme);
    }, [cardKey, activeCardPalette, effectiveChartTheme]);
    const [viewMode, setViewMode] = useState("chart");
    const [isExpanded, setIsExpanded] = useState(false);
    const [tableSearch, setTableSearch] = useState("");
    const [sortKey, setSortKey] = useState(null);
    const [sortDir, setSortDir] = useState("desc");
    const [page, setPage] = useState(0);
    const pageSize = 25;

    useEffect(() => {
        if (!isExpanded) return;
        const onKey = (e) => {
            if (e.key === "Escape") setIsExpanded(false);
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isExpanded]);

    const columnsToRender = useMemo(() => {
        if (tableColumns?.length) return tableColumns;
        if (!data?.length) return [];
        const first = data[0];
        if (typeof first !== "object" || first === null) return [];
        return Object.keys(first)
            .filter((k) => !k.startsWith("_"))
            .map((k) => ({ key: k, label: k.replace(/_/g, " ") }));
    }, [tableColumns, data]);

    const filteredAndSortedData = useMemo(() => {
        if (!data?.length) return [];
        let rows = data;
        if (tableSearch.trim()) {
            const q = tableSearch.toLowerCase();
            rows = rows.filter((row) =>
                Object.values(row).some((val) => String(val ?? "").toLowerCase().includes(q))
            );
        }
        if (sortKey) {
            rows = [...rows].sort((a, b) => {
                const va = a[sortKey];
                const vb = b[sortKey];
                const na = Number(va);
                const nb = Number(vb);
                if (!Number.isNaN(na) && !Number.isNaN(nb) && va !== "" && vb !== "") {
                    return sortDir === "asc" ? na - nb : nb - na;
                }
                const sa = String(va ?? "").toLowerCase();
                const sb = String(vb ?? "").toLowerCase();
                if (sa < sb) return sortDir === "asc" ? -1 : 1;
                if (sa > sb) return sortDir === "asc" ? 1 : -1;
                return 0;
            });
        }
        return rows;
    }, [data, tableSearch, sortKey, sortDir]);

    const totalPages = Math.max(1, Math.ceil(filteredAndSortedData.length / pageSize));
    const safePage = Math.min(page, totalPages - 1);
    const pagedData = useMemo(() => {
        const start = safePage * pageSize;
        return filteredAndSortedData.slice(start, start + pageSize);
    }, [filteredAndSortedData, safePage]);

    const handleSort = useCallback(
        (key) => {
            setPage(0);
            if (sortKey === key) {
                setSortDir((d) => (d === "asc" ? "desc" : "asc"));
            } else {
                setSortKey(key);
                setSortDir("desc");
            }
        },
        [sortKey]
    );

    const handleDownloadCSV = useCallback(() => {
        if (!data?.length) return;
        const keys = columnsToRender.map((c) => c.key);
        const header = columnsToRender.map((c) => `"${c.label}"`).join(",");
        const rows = data.map((row) =>
            keys.map((k) => `"${String(row[k] ?? "").replace(/"/g, '""')}"`).join(",")
        );
        const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.setAttribute("download", `${(title || "data").toLowerCase().replace(/[^a-z0-9]/g, "_")}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }, [data, columnsToRender, title]);

    const renderTableView = (containerHeight = "h-72") => (
        <div className={`w-full ${containerHeight} flex flex-col overflow-hidden`}>
            <div className="mb-2.5 flex items-center justify-between gap-2">
                <input
                    type="text"
                    placeholder="Filter rows..."
                    value={tableSearch}
                    onChange={(e) => {
                        setTableSearch(e.target.value);
                        setPage(0);
                    }}
                    className="flex-1 h-[32px] px-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-raised)] text-xs text-[var(--text)] placeholder-[var(--text-faint)] font-sans"
                />
                <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                    {filteredAndSortedData.length.toLocaleString()} rows
                </span>
            </div>

            <div className="flex-1 overflow-auto border border-[var(--border)] rounded-[var(--radius-lg)] bg-[var(--surface)]">
                <table className="w-full text-left text-xs border-collapse">
                    <thead>
                        <tr className="sticky top-0 z-10 bg-[var(--surface-raised)] text-[11px] font-sans font-semibold text-[var(--text-muted)] border-b border-[var(--border)]">
                            {columnsToRender.map((c) => {
                                const isSorted = sortKey === c.key;
                                return (
                                    <th
                                        key={c.key}
                                        onClick={() => handleSort(c.key)}
                                        className="py-2.5 px-3 cursor-pointer select-none hover:text-[var(--text)] whitespace-nowrap"
                                    >
                                        <span className="inline-flex items-center gap-1">
                                            {c.label}
                                            <span className="text-[10px]">
                                                {isSorted ? (sortDir === "asc" ? "↑" : "↓") : ""}
                                            </span>
                                        </span>
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] text-xs">
                        {pagedData.map((row, idx) => (
                            <tr key={idx} className="hover:bg-[var(--surface-raised)]">
                                {columnsToRender.map((c) => {
                                    const val = row[c.key];
                                    const isNum = typeof val === "number";
                                    return (
                                        <td
                                            key={c.key}
                                            className={`py-2 px-3 text-[var(--text)] ${isNum ? "text-right font-mono tabular-nums" : "font-sans"
                                                }`}
                                        >
                                            {val != null ? (isNum ? val.toLocaleString() : String(val)) : "—"}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            {totalPages > 1 && (
                <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-[var(--text-muted)]">
                    <span>
                        Page {safePage + 1} of {totalPages}
                    </span>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            disabled={safePage === 0}
                            onClick={() => setPage((p) => Math.max(0, p - 1))}
                            className="px-2 py-0.5 rounded-[var(--radius-sm)] border border-[var(--border)] disabled:opacity-40 hover:bg-[var(--surface-hover)] cursor-pointer font-sans"
                        >
                            Prev
                        </button>
                        <button
                            type="button"
                            disabled={safePage >= totalPages - 1}
                            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                            className="px-2 py-0.5 rounded-[var(--radius-sm)] border border-[var(--border)] disabled:opacity-40 hover:bg-[var(--surface-hover)] cursor-pointer font-sans"
                        >
                            Next
                        </button>
                    </div>
                </div>
            )}
        </div>
    );

    const ActionBar = ({ inModal = false }) => (
        <div className="flex items-center gap-1.5 shrink-0">
            <SegmentedControl
                size="sm"
                value={viewMode}
                onChange={setViewMode}
                options={[
                    { value: "chart", title: "Visual Chart", icon: <BarChart3 size={16} strokeWidth={1.5} /> },
                    { value: "table", title: "Data Table", icon: <Table2 size={16} strokeWidth={1.5} /> }
                ]}
            />

            {data?.length > 0 && (
                <IconButton label="Export CSV" size="sm" onClick={handleDownloadCSV}>
                    <Download size={16} strokeWidth={1.5} />
                </IconButton>
            )}

            {onInspectCalculation && (
                <IconButton label="How is this calculated?" size="sm" onClick={onInspectCalculation}>
                    <HelpCircle size={16} strokeWidth={1.5} />
                </IconButton>
            )}

            {!inModal && (
                <IconButton label="Expand chart view" size="sm" onClick={() => setIsExpanded(true)}>
                    <Maximize2 size={16} strokeWidth={1.5} />
                </IconButton>
            )}
        </div>
    );

    return (
        <>
            <Card
                role="region"
                aria-label={title || "Analytics chart"}
                className={`hyper-card p-5 h-full flex flex-col ${className}`}
                style={{ minHeight: 260, scrollMarginTop: "var(--chrome-h, 112px)", ...cardPaletteVars }}
            >
                {/* 2-Row Header: Row 1 = Title + Primary Actions; Row 2 = Wrapping Controls */}
                <div className="space-y-2.5 mb-3 shrink-0">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h4
                                    className="font-sans text-sm font-semibold text-[var(--text)] line-clamp-2 leading-snug"
                                    title={title}
                                >
                                    {title}
                                </h4>
                                {activeFilterValue && (
                                    <Chip active onRemove={onResetFilter}>
                                        {String(activeFilterValue)}
                                    </Chip>
                                )}
                            </div>
                            {subtitle && (
                                <p className="text-xs font-sans text-[var(--text-muted)] mt-0.5 truncate" title={subtitle}>
                                    {subtitle}
                                </p>
                            )}
                        </div>
                        <ActionBar />
                    </div>
                    {controls && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {controls}
                        </div>
                    )}
                </div>

                {/* Body */}
                <div className="relative w-full flex-1 flex flex-col justify-start" style={{ minHeight: 220 }}>
                    {loading ? (
                        <div className={`w-full ${heightClass || "h-56"} flex flex-col items-center justify-center gap-2`}>
                            <div className="w-6 h-6 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)] animate-spin" />
                            <span className="font-sans text-xs text-[var(--text-muted)]">Loading...</span>
                        </div>
                    ) : error ? (
                        <div className={`w-full ${heightClass || "h-48"} flex items-center justify-center text-xs text-[var(--danger)] px-4 text-center font-sans`}>
                            {error}
                        </div>
                    ) : !data || data.length === 0 ? (
                        <div className={`w-full ${heightClass || "h-48"} flex items-center justify-center text-xs text-[var(--text-muted)] px-4 text-center font-sans`}>
                            {emptyMessage}
                        </div>
                    ) : viewMode === "chart" ? (
                        <div className="w-full flex-1 flex flex-col" style={{ minHeight: 200 }}>
                            <CardErrorBoundary>{children}</CardErrorBoundary>
                        </div>
                    ) : (
                        renderTableView("h-72")
                    )}
                </div>
            </Card>

            {/* Expanded Modal (portaled to body so it always centers in the viewport) */}
            {isExpanded && typeof document !== "undefined" && createPortal(
                <div
                    style={{ zIndex: 9999 }}
                    className="modal-backdrop-in fixed inset-0 bg-black/70 backdrop-blur-[8px] flex items-center justify-center p-3 sm:p-6"
                    onClick={() => setIsExpanded(false)}
                >
                    <div
                        className="modal-glass-in w-full max-w-6xl rounded-[24px] border border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#050609]/92 backdrop-blur-[28px] backdrop-saturate-[180%] shadow-[0_32px_84px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] p-5 sm:p-6 flex flex-col max-h-[90vh] overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-neutral-200/70 dark:border-white/[0.08] mb-3.5 shrink-0">
                            <div>
                                <h3 className="font-sans text-base font-semibold text-[var(--text)]">
                                    {title}
                                </h3>
                                {subtitle && (
                                    <p className="text-xs font-sans text-[var(--text-muted)] mt-0.5">{subtitle}</p>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <ActionBar inModal />
                                <IconButton label="Close expanded view" size="sm" onClick={() => setIsExpanded(false)}>
                                    <X size={16} strokeWidth={1.5} />
                                </IconButton>
                            </div>
                        </div>
                        <div className="flex-1 w-full overflow-y-auto no-scrollbar min-h-0">
                            {viewMode === "chart" ? (
                                <div className="w-full h-[min(60vh,480px)] min-h-[300px] flex flex-col justify-center">
                                    {children}
                                </div>
                            ) : (
                                renderTableView("h-[min(60vh,480px)]")
                            )}
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </>
    );
}
