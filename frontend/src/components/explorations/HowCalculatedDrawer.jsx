import React, { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { X, Copy, Check, Code2, Sparkles, Filter, Layers } from "lucide-react";

function quoteIdent(name) {
    if (!name) return '"column"';
    return `"${String(name).replace(/"/g, '""')}"`;
}

function buildSqlSnippet(spec) {
    const table = "dataset";
    const agg = (spec?.aggregation || "COUNT").toUpperCase();
    const metric = spec?.metricColumn ? quoteIdent(spec.metricColumn) : "*";
    const group = spec?.groupColumn || spec?.categoryColumn || spec?.xColumn;
    const whereParts = [];

    if (spec?.filters && typeof spec.filters === "object") {
        Object.entries(spec.filters).forEach(([col, val]) => {
            if (Array.isArray(val) && val.length > 0) {
                const list = val.slice(0, 6).map((v) => `'${String(v).replace(/'/g, "''")}'`).join(", ");
                whereParts.push(`${quoteIdent(col)} IN (${list}${val.length > 6 ? ", ..." : ""})`);
            } else if (val && typeof val === "object") {
                if (val.min !== undefined && val.min !== "") whereParts.push(`${quoteIdent(col)} >= ${val.min}`);
                if (val.max !== undefined && val.max !== "") whereParts.push(`${quoteIdent(col)} <= ${val.max}`);
                if (val.start) whereParts.push(`${quoteIdent(col)} >= '${val.start}'`);
                if (val.end) whereParts.push(`${quoteIdent(col)} <= '${val.end}'`);
            }
        });
    }

    const whereClause = whereParts.length > 0 ? `\nWHERE ${whereParts.join("\n  AND ")}` : "";
    const aggExpr = agg === "COUNT" && !spec?.metricColumn ? "COUNT(*)" : `${agg}(${metric})`;

    if (spec?.queryType === "scatter" && spec?.xColumn && spec?.yColumn) {
        return `SELECT ${quoteIdent(spec.xColumn)}, ${quoteIdent(spec.yColumn)}\nFROM ${table}${whereClause}\nLIMIT ${spec.maxPoints || 500};`;
    }

    if (group) {
        return `SELECT\n  ${quoteIdent(group)},\n  ${aggExpr} AS value\nFROM ${table}${whereClause}\nGROUP BY ${quoteIdent(group)}\nORDER BY value DESC;`;
    }

    return `SELECT ${aggExpr} AS value\nFROM ${table}${whereClause};`;
}

function buildPandasSnippet(spec) {
    const lines = ["work = df.copy()"];
    if (spec?.filters && typeof spec.filters === "object") {
        Object.entries(spec.filters).forEach(([col, val]) => {
            const c = JSON.stringify(col);
            if (Array.isArray(val) && val.length > 0) {
                lines.push(`work = work[work[${c}].isin(${JSON.stringify(val)})]`);
            } else if (val && typeof val === "object") {
                if (val.min !== undefined && val.min !== "") lines.push(`work = work[work[${c}] >= ${val.min}]`);
                if (val.max !== undefined && val.max !== "") lines.push(`work = work[work[${c}] <= ${val.max}]`);
            }
        });
    }
    const steps = (spec?.cleaningSteps || []).filter((s) => s.enabled !== false);
    steps.forEach((s) => {
        if (s.type === "deduplicate") lines.push("work = work.drop_duplicates()");
        else if (s.type === "drop_missing_rows" && s.column) lines.push(`work = work.dropna(subset=[${JSON.stringify(s.column)}])`);
        else if (s.type === "clip_outliers" && s.column) lines.push(`# Clip IQR outliers on ${s.column}`);
    });

    const agg = (spec?.aggregation || "count").toLowerCase();
    const group = spec?.groupColumn || spec?.categoryColumn || spec?.xColumn;
    if (spec?.queryType === "scatter" && spec?.xColumn && spec?.yColumn) {
        lines.push(`result = work[[${JSON.stringify(spec.xColumn)}, ${JSON.stringify(spec.yColumn)}]].dropna()`);
    } else if (group && spec?.metricColumn) {
        lines.push(`result = work.groupby(${JSON.stringify(group)})[${JSON.stringify(spec.metricColumn)}].${agg}()`);
    } else if (group) {
        lines.push(`result = work[${JSON.stringify(group)}].value_counts()`);
    } else if (spec?.metricColumn) {
        lines.push(`result = work[${JSON.stringify(spec.metricColumn)}].${agg}()`);
    } else {
        lines.push("result = len(work)");
    }
    return lines.join("\n");
}

export default function HowCalculatedDrawer({ isOpen, onClose, spec, onOpenInAsk }) {
    const [copiedTab, setCopiedTab] = useState(null);

    const sqlText = useMemo(() => buildSqlSnippet(spec), [spec]);
    const pandasText = useMemo(() => buildPandasSnippet(spec), [spec]);

    if (!isOpen || !spec || typeof document === "undefined") return null;

    const handleCopy = (label, text) => {
        navigator.clipboard?.writeText(text);
        setCopiedTab(label);
        setTimeout(() => setCopiedTab(null), 1500);
    };

    const filterEntries = spec.filters ? Object.entries(spec.filters) : [];
    const activeSteps = (spec.cleaningSteps || []).filter((s) => s.enabled !== false);

    return createPortal(
        <div
            className="modal-backdrop-in fixed inset-0 flex justify-end bg-black/60 backdrop-blur-sm"
            style={{ zIndex: 9999 }}
            onClick={onClose}
            role="dialog"
            aria-modal="true"
            aria-label="How this calculation works"
        >
            <div
                className="w-full max-w-lg h-full overflow-y-auto no-scrollbar p-6 flex flex-col gap-5 border-l border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#050609]/95 backdrop-blur-2xl"
                style={{
                    color: "var(--text)"
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-start justify-between gap-3 pb-3 border-b" style={{ borderColor: "var(--border)" }}>
                    <div>
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                            <Code2 className="w-3.5 h-3.5" />
                            Calculation Lineage
                        </div>
                        <h3 className="text-base font-semibold mt-1" style={{ color: "var(--text)" }}>
                            {spec.title || "Chart Calculation"}
                        </h3>
                        {spec.description && (
                            <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>{spec.description}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-md border hover:opacity-80"
                        style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                        aria-label="Close drawer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Row counts & columns */}
                <div className="grid grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg border" style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)" }}>
                        <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-faint)" }}>Aggregation</div>
                        <div className="text-sm font-semibold mt-0.5 tabular-nums">
                            {(spec.aggregation || "count").toUpperCase()}
                            {spec.metricColumn ? `(${spec.metricColumn})` : ""}
                        </div>
                    </div>
                    <div className="p-3 rounded-lg border" style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)" }}>
                        <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-faint)" }}>Rows Evaluated</div>
                        <div className="text-sm font-semibold mt-0.5 tabular-nums">
                            {spec.rowsAfter != null ? spec.rowsAfter.toLocaleString() : "—"}
                            {spec.rowsBefore != null && spec.rowsBefore !== spec.rowsAfter
                                ? ` of ${spec.rowsBefore.toLocaleString()}`
                                : ""}
                        </div>
                    </div>
                </div>

                {/* Columns used */}
                <div>
                    <div className="text-xs font-semibold mb-2 flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                        <Layers className="w-3.5 h-3.5" />
                        Columns Referenced
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {[spec.groupColumn, spec.categoryColumn, spec.xColumn, spec.yColumn, spec.metricColumn, spec.splitBy]
                            .filter(Boolean)
                            .filter((v, i, arr) => arr.indexOf(v) === i)
                            .map((col) => (
                                <span
                                    key={col}
                                    className="px-2 py-0.5 rounded text-xs font-mono border"
                                    style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                                >
                                    {col}
                                </span>
                            ))}
                    </div>
                </div>

                {/* Active Filters & Cleaning Steps */}
                <div className="space-y-2">
                    <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                        <Filter className="w-3.5 h-3.5" />
                        Filters & Cleaning Applied
                    </div>
                    {filterEntries.length === 0 && activeSteps.length === 0 ? (
                        <div className="text-xs p-2.5 rounded border" style={{ borderColor: "var(--border)", color: "var(--text-faint)" }}>
                            No active filters or cleaning steps — computed across the full loaded dataset.
                        </div>
                    ) : (
                        <div className="space-y-1.5 text-xs">
                            {filterEntries.map(([col, val]) => (
                                <div key={col} className="p-2 rounded border font-mono" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-raised)" }}>
                                    Filter: {col} = {JSON.stringify(val)}
                                </div>
                            ))}
                            {activeSteps.map((s) => (
                                <div key={s.id} className="p-2 rounded border font-mono" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface-raised)" }}>
                                    Cleaning: {s.label || s.type}
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Equivalent SQL */}
                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>Equivalent SQL</span>
                        <button
                            type="button"
                            onClick={() => handleCopy("sql", sqlText)}
                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border"
                            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                        >
                            {copiedTab === "sql" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedTab === "sql" ? "Copied" : "Copy SQL"}
                        </button>
                    </div>
                    <pre
                        className="p-3 rounded-lg border text-xs font-mono overflow-x-auto"
                        style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                    >
                        {sqlText}
                    </pre>
                </div>

                {/* Equivalent pandas */}
                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>Equivalent pandas</span>
                        <button
                            type="button"
                            onClick={() => handleCopy("pandas", pandasText)}
                            className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border"
                            style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                        >
                            {copiedTab === "pandas" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {copiedTab === "pandas" ? "Copied" : "Copy Python"}
                        </button>
                    </div>
                    <pre
                        className="p-3 rounded-lg border text-xs font-mono overflow-x-auto"
                        style={{ backgroundColor: "var(--surface-raised)", borderColor: "var(--border)", color: "var(--text)" }}
                    >
                        {pandasText}
                    </pre>
                </div>

                {onOpenInAsk && (
                    <button
                        type="button"
                        onClick={() => onOpenInAsk(spec)}
                        className="mt-auto w-full py-2.5 px-4 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90"
                        style={{ backgroundColor: "var(--accent)", color: "#fff" }}
                    >
                        <Sparkles className="w-3.5 h-3.5" />
                        Open in Ask Sightloom
                    </button>
                )}
            </div>
        </div>,
        document.body
    );
}
