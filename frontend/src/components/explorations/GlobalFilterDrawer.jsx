import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, Copy, X, AlertCircle, Search, SlidersHorizontal, Check } from "lucide-react";
import { Button, IconButton, Select, SegmentedControl } from "../ui";

const OPERATORS_BY_TYPE = {
    categorical: [
        { value: "in", label: "is one of" },
        { value: "not_in", label: "is not one of" },
        { value: "equals", label: "equals" },
        { value: "not_equals", label: "does not equal" },
        { value: "contains", label: "contains" },
        { value: "not_contains", label: "does not contain" },
        { value: "starts_with", label: "starts with" },
        { value: "ends_with", label: "ends with" },
        { value: "is_null", label: "is null" },
        { value: "is_not_null", label: "is not null" }
    ],
    text: [
        { value: "equals", label: "equals" },
        { value: "not_equals", label: "does not equal" },
        { value: "contains", label: "contains" },
        { value: "not_contains", label: "does not contain" },
        { value: "starts_with", label: "starts with" },
        { value: "ends_with", label: "ends with" },
        { value: "in", label: "is one of" },
        { value: "not_in", label: "is not one of" },
        { value: "is_null", label: "is null" },
        { value: "is_not_null", label: "is not null" }
    ],
    numeric: [
        { value: "between", label: "between" },
        { value: "=", label: "equals (=)" },
        { value: "!=", label: "does not equal (!=)" },
        { value: ">", label: "greater than (>)" },
        { value: ">=", label: "greater or equal (>=)" },
        { value: "<", label: "less than (<)" },
        { value: "<=", label: "less or equal (<=)" },
        { value: "is_null", label: "is null" },
        { value: "is_not_null", label: "is not null" }
    ],
    date: [
        { value: "between_dates", label: "between dates" },
        { value: "before", label: "before" },
        { value: "after", label: "after" },
        { value: "on_date", label: "on date" },
        { value: "is_null", label: "is null" },
        { value: "is_not_null", label: "is not null" }
    ],
    boolean: [
        { value: "is_true", label: "is true" },
        { value: "is_false", label: "is false" },
        { value: "is_null", label: "is null" },
        { value: "is_not_null", label: "is not null" }
    ]
};

const NO_VALUE_OPS = new Set(["is_null", "is_not_null", "is_missing", "is_true", "is_false"]);

function getColKind(col) {
    const t = (col?.type || col?.semantic_type || "").toLowerCase();
    const r = (col?.role || "").toLowerCase();
    if (r === "date" || t === "date" || t === "datetime" || t === "temporal") return "date";
    if (t === "boolean" || t === "binary") return "boolean";
    if (t === "integer" || t === "float" || t === "currency" || t === "percent" || t === "numeric") return "numeric";
    if (t === "categorical" || r === "dimension") return "categorical";
    return "text";
}

function makeDefaultCondition(colObj) {
    if (!colObj) return null;
    const kind = getColKind(colObj);
    return {
        id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        column: colObj.column,
        operator: OPERATORS_BY_TYPE[kind][0].value,
        value: kind === "categorical" ? [] : "",
        min: "",
        max: "",
        start: "",
        end: ""
    };
}

function isConditionIncomplete(c, columns) {
    if (!c.column) return true;
    const op = c.operator;
    if (NO_VALUE_OPS.has(op)) return false;
    const colObj = columns.find((x) => x.column === c.column);
    const kind = getColKind(colObj);
    if (kind === "numeric") {
        if (op === "between") {
            return (c.min === "" || c.min == null) && (c.max === "" || c.max == null);
        }
        return c.value === "" || c.value == null;
    }
    if (kind === "date") {
        if (op === "between_dates") return !c.start && !c.end;
        if (op === "before") return !c.end;
        if (op === "after" || op === "on_date") return !c.start;
        return false;
    }
    if (op === "in" || op === "not_in") {
        return !Array.isArray(c.value) || c.value.length === 0;
    }
    return !c.value || String(c.value).trim() === "";
}

function validateCondition(c, columns) {
    if (!c.column) return "Select a column.";
    const op = c.operator;
    if (NO_VALUE_OPS.has(op)) return null;
    const colObj = columns.find((x) => x.column === c.column);
    const kind = getColKind(colObj);

    if (kind === "numeric") {
        if (op === "between") {
            const hasMin = c.min !== "" && c.min != null;
            const hasMax = c.max !== "" && c.max != null;
            if (!hasMin && !hasMax) return `Enter at least a min or max for "${c.column}".`;
            if (hasMin && hasMax && Number(c.min) > Number(c.max)) {
                return `Min cannot exceed Max for "${c.column}".`;
            }
            return null;
        }
        if (c.value === "" || c.value == null || Number.isNaN(Number(c.value))) {
            return `Enter a numeric value for "${c.column}".`;
        }
        return null;
    }

    if (kind === "date") {
        if (op === "between_dates") {
            if (!c.start && !c.end) return `Pick a start or end date for "${c.column}".`;
            if (c.start && c.end && c.start > c.end) return `Start date cannot be after end date for "${c.column}".`;
            return null;
        }
        if (op === "before" && !c.end) return `Pick a date for "${c.column}".`;
        if ((op === "after" || op === "on_date") && !c.start) return `Pick a date for "${c.column}".`;
        return null;
    }

    if (op === "in" || op === "not_in") {
        const vals = Array.isArray(c.value) ? c.value : [];
        if (vals.length === 0) return `Select at least one value for "${c.column}".`;
        return null;
    }

    if (!c.value || String(c.value).trim() === "") {
        return `Enter a value for "${c.column}".`;
    }
    return null;
}

export default function GlobalFilterDrawer({
    isOpen,
    onClose,
    profile,
    activeFilters = {},
    activeConditions = [],
    filterLogic = "AND",
    onChangeLogic,
    onApplyFilters,
    onClearAll
}) {
    const columns = useMemo(() => profile?.columns || [], [profile]);
    const [mode, setMode] = useState("columns"); // "columns" | "rules"
    const [colSearch, setColSearch] = useState("");
    const [quickFilters, setQuickFilters] = useState({});
    const [conditions, setConditions] = useState([]);
    const [valSearchMap, setValSearchMap] = useState({});
    const [validationError, setValidationError] = useState("");
    const [localLogic, setLocalLogic] = useState(filterLogic || "AND");
    const wasOpenRef = useRef(false);
    const debounceRef = useRef(null);

    // Sync drawer state when opened
    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            return;
        }
        if (wasOpenRef.current) return;
        wasOpenRef.current = true;
        setValidationError("");
        setLocalLogic(filterLogic || "AND");

        // Hydrate quickFilters from flat activeFilters
        const cleanFlat = {};
        Object.entries(activeFilters || {}).forEach(([k, v]) => {
            if (!k.startsWith("__") && v != null) {
                cleanFlat[k] = v;
            }
        });
        setQuickFilters(cleanFlat);

        // Hydrate structured conditions (or pre-seed one ready rule row so Rules tab never needs a '+' click)
        if (Array.isArray(activeConditions) && activeConditions.length > 0) {
            setConditions(activeConditions);
        } else if (columns.length > 0) {
            const seed = makeDefaultCondition(columns[0]);
            setConditions(seed ? [seed] : []);
        } else {
            setConditions([]);
        }
    }, [isOpen, activeFilters, activeConditions, filterLogic, columns]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, onClose]);

    useEffect(() => {
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, []);

    // Push live changes to workspace immediately so selecting anything reflects right away
    const emitLiveUpdate = useCallback(
        (nextQuick, nextConds, nextLogic) => {
            const validConds = (nextConds || []).filter((c) => !isConditionIncomplete(c, columns) && !validateCondition(c, columns));
            onChangeLogic?.(nextLogic);
            onApplyFilters?.(validConds, nextLogic, nextQuick);
        },
        [columns, onChangeLogic, onApplyFilters]
    );

    const toggleQuickValue = (colName, val) => {
        setQuickFilters((prev) => {
            const curr = Array.isArray(prev[colName]) ? prev[colName] : [];
            const exists = curr.includes(val);
            const nextArr = exists ? curr.filter((x) => x !== val) : [...curr, val];
            const next = { ...prev };
            if (nextArr.length > 0) next[colName] = nextArr;
            else delete next[colName];
            emitLiveUpdate(next, conditions, localLogic);
            return next;
        });
    };

    const setQuickRange = (colName, patch, immediate = false) => {
        setQuickFilters((prev) => {
            const curr = prev[colName] && typeof prev[colName] === "object" && !Array.isArray(prev[colName]) ? prev[colName] : {};
            const merged = { ...curr, ...patch };
            const hasVal = Object.values(merged).some((v) => v !== "" && v != null);
            const next = { ...prev };
            if (hasVal) next[colName] = merged;
            else delete next[colName];

            if (debounceRef.current) clearTimeout(debounceRef.current);
            if (immediate) {
                emitLiveUpdate(next, conditions, localLogic);
            } else {
                debounceRef.current = setTimeout(() => {
                    emitLiveUpdate(next, conditions, localLogic);
                }, 260);
            }
            return next;
        });
    };

    const clearQuickColumn = (colName) => {
        setQuickFilters((prev) => {
            const next = { ...prev };
            delete next[colName];
            emitLiveUpdate(next, conditions, localLogic);
            return next;
        });
    };

    const addCondition = () => {
        const firstCol = columns[0];
        if (!firstCol) {
            setValidationError("Column metadata is still loading. Try again in a moment.");
            return;
        }
        setValidationError("");
        const nextCond = makeDefaultCondition(firstCol);
        if (nextCond) setConditions((prev) => [...prev, nextCond]);
    };

    const duplicateCondition = (cond) => {
        setConditions((prev) => [
            ...prev,
            { ...cond, id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` }
        ]);
    };

    const updateCondition = (id, patch) => {
        setValidationError("");
        setConditions((prev) => {
            const next = prev.map((c) => {
                if (c.id !== id) return c;
                if (patch.column && patch.column !== c.column) {
                    const colObj = columns.find((x) => x.column === patch.column);
                    const kind = getColKind(colObj);
                    return {
                        id: c.id,
                        column: patch.column,
                        operator: OPERATORS_BY_TYPE[kind][0].value,
                        value: kind === "categorical" ? [] : "",
                        min: "",
                        max: "",
                        start: "",
                        end: ""
                    };
                }
                if (patch.operator && patch.operator !== c.operator) {
                    const nextVal = patch.operator === "in" || patch.operator === "not_in" ? (Array.isArray(c.value) ? c.value : []) : "";
                    return { ...c, ...patch, value: nextVal };
                }
                return { ...c, ...patch };
            });
            // Reflect complete valid conditions immediately as user edits
            emitLiveUpdate(quickFilters, next, localLogic);
            return next;
        });
    };

    const removeCondition = (id) => {
        setValidationError("");
        setConditions((prev) => {
            const next = prev.filter((c) => c.id !== id);
            emitLiveUpdate(quickFilters, next, localLogic);
            return next;
        });
    };

    const handleApply = () => {
        // Ignore untouched placeholder rule if user didn't fill it out
        const activeRuleConds = conditions.filter((c) => !isConditionIncomplete(c, columns));
        for (const c of activeRuleConds) {
            const err = validateCondition(c, columns);
            if (err) {
                setValidationError(err);
                return;
            }
        }
        onChangeLogic?.(localLogic);
        onApplyFilters?.(activeRuleConds, localLogic, quickFilters);
        onClose();
    };

    const filteredColumns = useMemo(() => {
        const q = colSearch.trim().toLowerCase();
        if (!q) return columns;
        return columns.filter((col) => {
            const nameMatch = (col.display_name || col.column || "").toLowerCase().includes(q);
            const valMatch = (col.top_values || []).some((tv) => String(tv.value).toLowerCase().includes(q));
            return nameMatch || valMatch;
        });
    }, [columns, colSearch]);

    const activeQuickCount = useMemo(
        () => Object.values(quickFilters).reduce((acc, v) => acc + (Array.isArray(v) ? v.length : 1), 0),
        [quickFilters]
    );

    const activeRuleCount = useMemo(
        () => conditions.filter((c) => !isConditionIncomplete(c, columns)).length,
        [conditions, columns]
    );

    if (!isOpen) return null;

    const drawer = (
        <div
            style={{ zIndex: 9999 }}
            className="fixed inset-0 bg-black/60 backdrop-blur-[4px] flex justify-end modal-backdrop-in"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Filter builder"
                className="w-full max-w-xl h-full bg-white/88 dark:bg-[#07090D]/88 backdrop-blur-2xl backdrop-saturate-150 border-l border-neutral-200/80 dark:border-white/[0.10] shadow-[0_24px_80px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.08)] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 py-4 border-b border-neutral-200/70 dark:border-white/[0.08] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)]/12 text-[var(--accent)] border border-[var(--accent)]/25">
                            <SlidersHorizontal size={15} strokeWidth={1.8} />
                        </span>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className="text-sm font-semibold text-[var(--text)]">Filter builder</h3>
                                {(activeQuickCount + activeRuleCount) > 0 && (
                                    <span className="px-1.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-[var(--accent)]/15 text-[var(--accent)]">
                                        {activeQuickCount + activeRuleCount} active
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-[var(--text-muted)]">
                                Live sync across all charts, exports, and row counts
                            </p>
                        </div>
                    </div>
                    <IconButton label="Close filter builder" size="sm" onClick={onClose}>
                        <X size={16} strokeWidth={1.5} />
                    </IconButton>
                </div>

                {/* Mode Switcher + Match Logic */}
                <div className="px-5 py-3 border-b border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2.5">
                    <SegmentedControl
                        size="sm"
                        value={mode}
                        onChange={setMode}
                        options={[
                            { value: "columns", label: `All Columns (${columns.length})` },
                            { value: "rules", label: `Custom Rules${activeRuleCount ? ` (${activeRuleCount})` : ""}` }
                        ]}
                    />

                    <div className="flex items-center gap-2">
                        <span className="text-[11px] text-[var(--text-muted)]">Match:</span>
                        <SegmentedControl
                            size="sm"
                            value={localLogic}
                            onChange={(v) => {
                                setLocalLogic(v);
                                emitLiveUpdate(quickFilters, conditions, v);
                            }}
                            options={[
                                { value: "AND", label: "AND (All)" },
                                { value: "OR", label: "OR (Any)" }
                            ]}
                        />
                    </div>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
                    {validationError && (
                        <div
                            role="alert"
                            className="p-2.5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 text-xs text-[var(--danger)] flex items-center gap-2"
                        >
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{validationError}</span>
                        </div>
                    )}

                    {mode === "columns" ? (
                        <>
                            {/* Column / Value Search */}
                            <div className="relative">
                                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-faint)] pointer-events-none" />
                                <input
                                    type="text"
                                    value={colSearch}
                                    onChange={(e) => setColSearch(e.target.value)}
                                    placeholder="Search columns or values..."
                                    className="w-full h-9 pl-9 pr-8 rounded-xl border border-neutral-200/80 dark:border-white/[0.10] bg-white/75 dark:bg-white/[0.04] text-xs text-[var(--text)] placeholder-[var(--text-faint)] !outline-none focus:border-[var(--accent)]/60"
                                />
                                {colSearch && (
                                    <button
                                        type="button"
                                        onClick={() => setColSearch("")}
                                        aria-label="Clear column search"
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                                    >
                                        <X size={13} />
                                    </button>
                                )}
                            </div>

                            {filteredColumns.length === 0 ? (
                                <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                                    No columns match &ldquo;{colSearch}&rdquo;.
                                </div>
                            ) : (
                                <div className="space-y-3">
                                    {filteredColumns.map((colObj) => {
                                        const kind = getColKind(colObj);
                                        const colKey = colObj.column;
                                        const topVals = colObj?.top_values || [];
                                        const stats = colObj?.statistics;
                                        const curVal = quickFilters[colKey];
                                        const selectedList = Array.isArray(curVal) ? curVal : [];
                                        const hasActive = Array.isArray(curVal)
                                            ? curVal.length > 0
                                            : curVal && typeof curVal === "object" && Object.values(curVal).some((v) => v !== "" && v != null);

                                        return (
                                            <div
                                                key={colKey}
                                                className={`rounded-2xl border p-3.5 transition-all space-y-2.5 ${
                                                    hasActive
                                                        ? "border-[var(--accent)]/45 bg-[var(--accent)]/[0.06] dark:bg-[var(--accent)]/[0.08]"
                                                        : "border-neutral-200/75 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-white/[0.03]"
                                                }`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="text-xs font-semibold text-[var(--text)] truncate">
                                                            {colObj.display_name || colKey}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-neutral-200/70 dark:bg-white/[0.07] text-[var(--text-muted)] shrink-0">
                                                            {kind}
                                                        </span>
                                                    </div>
                                                    {hasActive && (
                                                        <button
                                                            type="button"
                                                            onClick={() => clearQuickColumn(colKey)}
                                                            className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer shrink-0"
                                                        >
                                                            Reset
                                                        </button>
                                                    )}
                                                </div>

                                                {/* Categorical / Boolean pills */}
                                                {(kind === "categorical" || kind === "boolean" || (kind === "text" && topVals.length > 0)) && (
                                                    topVals.length > 0 ? (
                                                        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                                                            {topVals.slice(0, 24).map((tv) => {
                                                                const strVal = String(tv.value);
                                                                const active = selectedList.includes(tv.value) || selectedList.includes(strVal);
                                                                return (
                                                                    <button
                                                                        key={strVal}
                                                                        type="button"
                                                                        onClick={() => toggleQuickValue(colKey, tv.value)}
                                                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] border transition cursor-pointer ${
                                                                            active
                                                                                ? "border-[var(--accent)] bg-[var(--accent)]/18 text-[var(--text)] font-semibold shadow-xs"
                                                                                : "border-neutral-200/80 dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.04] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-white/20"
                                                                        }`}
                                                                    >
                                                                        {active && <Check size={11} className="text-[var(--accent)] shrink-0" />}
                                                                        <span className="truncate max-w-[140px]">{strVal}</span>
                                                                        {tv.count != null && (
                                                                            <span className="font-mono text-[10px] opacity-65 tabular-nums">
                                                                                {tv.count.toLocaleString()}
                                                                            </span>
                                                                        )}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    ) : (
                                                        <input
                                                            type="text"
                                                            placeholder="Comma-separated values (e.g. A, B)..."
                                                            value={selectedList.join(", ")}
                                                            onChange={(e) => {
                                                                const vals = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
                                                                setQuickFilters((prev) => {
                                                                    const next = { ...prev };
                                                                    if (vals.length > 0) next[colKey] = vals;
                                                                    else delete next[colKey];
                                                                    emitLiveUpdate(next, conditions, localLogic);
                                                                    return next;
                                                                });
                                                            }}
                                                            className="w-full h-8 px-2.5 text-xs rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                    )
                                                )}

                                                {/* Numeric Range */}
                                                {kind === "numeric" && (
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <input
                                                            type="number"
                                                            placeholder={stats?.min != null ? `Min (${stats.min})` : "Min"}
                                                            value={curVal?.min ?? ""}
                                                            onChange={(e) => setQuickRange(colKey, { min: e.target.value }, false)}
                                                            onBlur={(e) => setQuickRange(colKey, { min: e.target.value }, true)}
                                                            className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                        <input
                                                            type="number"
                                                            placeholder={stats?.max != null ? `Max (${stats.max})` : "Max"}
                                                            value={curVal?.max ?? ""}
                                                            onChange={(e) => setQuickRange(colKey, { max: e.target.value }, false)}
                                                            onBlur={(e) => setQuickRange(colKey, { max: e.target.value }, true)}
                                                            className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                    </div>
                                                )}

                                                {/* Date Range */}
                                                {kind === "date" && (
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <input
                                                            type="date"
                                                            aria-label={`${colKey} start date`}
                                                            value={curVal?.start ?? ""}
                                                            onChange={(e) => setQuickRange(colKey, { start: e.target.value }, true)}
                                                            className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                        <input
                                                            type="date"
                                                            aria-label={`${colKey} end date`}
                                                            value={curVal?.end ?? ""}
                                                            onChange={(e) => setQuickRange(colKey, { end: e.target.value }, true)}
                                                            className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                    </div>
                                                )}

                                                {/* Free text quick equals / contains via Rule */}
                                                {kind === "text" && topVals.length === 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setMode("rules");
                                                            const nextRule = makeDefaultCondition(colObj);
                                                            if (nextRule) {
                                                                setConditions((prev) => {
                                                                    const cleaned = prev.filter((c) => !isConditionIncomplete(c, columns));
                                                                    return [...cleaned, nextRule];
                                                                });
                                                            }
                                                        }}
                                                        className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                                                    >
                                                        Filter &ldquo;{colObj.display_name || colKey}&rdquo; with text operator →
                                                    </button>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    ) : (
                        <>
                            {conditions.map((cond) => {
                                const colObj = columns.find((c) => c.column === cond.column);
                                const kind = getColKind(colObj);
                                const ops = OPERATORS_BY_TYPE[kind] || OPERATORS_BY_TYPE.text;
                                const topVals = colObj?.top_values || [];
                                const stats = colObj?.statistics;
                                const hideValue = NO_VALUE_OPS.has(cond.operator);
                                const rowSearch = valSearchMap[cond.id] || "";

                                return (
                                    <div key={cond.id} className="p-3.5 rounded-2xl border border-neutral-200/75 dark:border-white/[0.09] bg-neutral-50/70 dark:bg-white/[0.03] space-y-2.5">
                                        <div className="flex items-center gap-2">
                                            <Select
                                                size="sm"
                                                value={cond.column}
                                                onChange={(e) => updateCondition(cond.id, { column: e.target.value })}
                                                aria-label="Filter column"
                                                className="flex-1 min-w-0"
                                            >
                                                {columns.map((c) => (
                                                    <option key={c.column} value={c.column}>
                                                        {c.display_name || c.column}
                                                    </option>
                                                ))}
                                            </Select>

                                            <Select
                                                size="sm"
                                                value={cond.operator}
                                                onChange={(e) => updateCondition(cond.id, { operator: e.target.value })}
                                                aria-label="Filter operator"
                                                className="w-36"
                                            >
                                                {ops.map((o) => (
                                                    <option key={o.value} value={o.value}>{o.label}</option>
                                                ))}
                                            </Select>

                                            <IconButton label="Duplicate condition" size="sm" variant="ghost" onClick={() => duplicateCondition(cond)}>
                                                <Copy size={14} strokeWidth={1.5} />
                                            </IconButton>

                                            <IconButton label="Remove condition" size="sm" variant="ghost" onClick={() => removeCondition(cond.id)}>
                                                <Trash2 size={14} strokeWidth={1.5} />
                                            </IconButton>
                                        </div>

                                        {!hideValue && (cond.operator === "in" || cond.operator === "not_in") && (
                                            <div className="space-y-1.5">
                                                {topVals.length > 0 ? (
                                                    <>
                                                        {topVals.length > 6 && (
                                                            <input
                                                                type="text"
                                                                value={rowSearch}
                                                                onChange={(e) => setValSearchMap((prev) => ({ ...prev, [cond.id]: e.target.value }))}
                                                                placeholder="Search values..."
                                                                className="w-full h-7 px-2.5 text-xs rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                            />
                                                        )}
                                                        <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                                                            {topVals
                                                                .filter((tv) => !rowSearch || String(tv.value).toLowerCase().includes(rowSearch.toLowerCase()))
                                                                .map((tv) => {
                                                                    const selected = Array.isArray(cond.value) && cond.value.includes(tv.value);
                                                                    return (
                                                                        <label
                                                                            key={tv.value}
                                                                            className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg hover:bg-white/60 dark:hover:bg-white/[0.05] cursor-pointer text-xs"
                                                                        >
                                                                            <span className="flex items-center gap-2 truncate">
                                                                                <input
                                                                                    type="checkbox"
                                                                                    checked={selected}
                                                                                    onChange={() => {
                                                                                        const curr = Array.isArray(cond.value) ? cond.value : [];
                                                                                        const next = selected ? curr.filter((x) => x !== tv.value) : [...curr, tv.value];
                                                                                        updateCondition(cond.id, { value: next });
                                                                                    }}
                                                                                />
                                                                                <span className="truncate text-[var(--text)]">{tv.value}</span>
                                                                            </span>
                                                                            <span className="font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                                                                                {tv.count?.toLocaleString()}
                                                                            </span>
                                                                        </label>
                                                                    );
                                                                })}
                                                        </div>
                                                    </>
                                                ) : (
                                                    <input
                                                        type="text"
                                                        placeholder="Comma-separated values (e.g. A, B, C)"
                                                        value={Array.isArray(cond.value) ? cond.value.join(", ") : String(cond.value || "")}
                                                        onChange={(e) =>
                                                            updateCondition(cond.id, {
                                                                value: e.target.value.split(",").map((s) => s.trim()).filter(Boolean)
                                                            })
                                                        }
                                                        className="w-full h-8 px-2.5 text-xs rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                    />
                                                )}
                                            </div>
                                        )}

                                        {!hideValue && kind === "numeric" && cond.operator !== "in" && cond.operator !== "not_in" && (
                                            <div className="space-y-2">
                                                {cond.operator === "between" ? (
                                                    <div className="grid grid-cols-2 gap-2">
                                                        <input
                                                            type="number"
                                                            placeholder={stats?.min != null ? `Min (${stats.min})` : "Min"}
                                                            value={cond.min ?? ""}
                                                            onChange={(e) => updateCondition(cond.id, { min: e.target.value })}
                                                            className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                        <input
                                                            type="number"
                                                            placeholder={stats?.max != null ? `Max (${stats.max})` : "Max"}
                                                            value={cond.max ?? ""}
                                                            onChange={(e) => updateCondition(cond.id, { max: e.target.value })}
                                                            className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                        />
                                                    </div>
                                                ) : (
                                                    <input
                                                        type="number"
                                                        placeholder="Value"
                                                        value={typeof cond.value === "string" || typeof cond.value === "number" ? cond.value : ""}
                                                        onChange={(e) => updateCondition(cond.id, { value: e.target.value })}
                                                        className="w-full h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                    />
                                                )}
                                            </div>
                                        )}

                                        {!hideValue && kind === "date" && (
                                            <div className="grid grid-cols-2 gap-2">
                                                {(cond.operator === "between_dates" || cond.operator === "after" || cond.operator === "on_date") && (
                                                    <input
                                                        type="date"
                                                        aria-label="Start date"
                                                        value={cond.start || ""}
                                                        onChange={(e) => updateCondition(cond.id, { start: e.target.value })}
                                                        className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                    />
                                                )}
                                                {(cond.operator === "between_dates" || cond.operator === "before") && (
                                                    <input
                                                        type="date"
                                                        aria-label="End date"
                                                        value={cond.end || ""}
                                                        onChange={(e) => updateCondition(cond.id, { end: e.target.value })}
                                                        className="h-8 px-2.5 text-xs font-mono rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                                    />
                                                )}
                                            </div>
                                        )}

                                        {!hideValue && (kind === "text" || (kind === "categorical" && cond.operator !== "in" && cond.operator !== "not_in")) && (
                                            <input
                                                type="text"
                                                placeholder="Enter value..."
                                                value={typeof cond.value === "string" ? cond.value : ""}
                                                onChange={(e) => updateCondition(cond.id, { value: e.target.value })}
                                                className="w-full h-8 px-2.5 text-xs rounded-lg border border-neutral-200/80 dark:border-white/[0.09] bg-white/75 dark:bg-white/[0.04] text-[var(--text)]"
                                            />
                                        )}
                                    </div>
                                );
                            })}

                            <Button size="sm" variant="secondary" icon={<Plus size={15} strokeWidth={1.5} />} onClick={addCondition}>
                                Add another rule
                            </Button>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 border-t border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.02] flex items-center justify-between">
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                            setQuickFilters({});
                            const seed = columns.length > 0 ? makeDefaultCondition(columns[0]) : null;
                            setConditions(seed ? [seed] : []);
                            setValidationError("");
                            onClearAll?.();
                            onClose();
                        }}
                    >
                        Clear all
                    </Button>
                    <div className="flex items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={onClose}>Close</Button>
                        <Button size="sm" variant="primary" onClick={handleApply}>Apply &amp; Done</Button>
                    </div>
                </div>
            </div>
        </div>
    );

    return typeof document !== "undefined" ? createPortal(drawer, document.body) : drawer;
}
