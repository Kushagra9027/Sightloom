import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Plus, Trash2, Copy, X, AlertCircle } from "lucide-react";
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
    const [conditions, setConditions] = useState([]);
    const [valSearch, setValSearch] = useState("");
    const [validationError, setValidationError] = useState("");
    const [localLogic, setLocalLogic] = useState(filterLogic || "AND");
    const wasOpenRef = useRef(false);

    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            return;
        }
        if (wasOpenRef.current) return;
        wasOpenRef.current = true;
        setValidationError("");
        setLocalLogic(filterLogic || "AND");

        if (Array.isArray(activeConditions) && activeConditions.length > 0) {
            setConditions(activeConditions);
            return;
        }

        const initial = Object.entries(activeFilters || {})
            .filter(([col]) => !col.startsWith("__"))
            .map(([col, val], idx) => {
                const colObj = columns.find((c) => c.column === col);
                const kind = getColKind(colObj);
                if (Array.isArray(val)) {
                    return { id: `c_${idx}_${Date.now()}`, column: col, operator: "in", value: val };
                }
                if (val && typeof val === "object") {
                    if (kind === "date") {
                        return { id: `c_${idx}_${Date.now()}`, column: col, operator: "between_dates", start: val.start || "", end: val.end || "" };
                    }
                    return { id: `c_${idx}_${Date.now()}`, column: col, operator: "between", min: val.min ?? "", max: val.max ?? "" };
                }
                return { id: `c_${idx}_${Date.now()}`, column: col, operator: "equals", value: String(val ?? "") };
            });
        setConditions(initial);
    }, [isOpen, activeFilters, activeConditions, filterLogic, columns]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, onClose]);

    const addCondition = () => {
        const firstCol = columns[0];
        if (!firstCol) {
            setValidationError("Column metadata is still loading. Try again in a moment.");
            return;
        }
        const kind = getColKind(firstCol);
        setValidationError("");
        setConditions((prev) => [
            ...prev,
            {
                id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                column: firstCol.column,
                operator: OPERATORS_BY_TYPE[kind][0].value,
                value: kind === "categorical" ? [] : "",
                min: "",
                max: "",
                start: "",
                end: ""
            }
        ]);
    };

    const duplicateCondition = (cond) => {
        setConditions((prev) => [
            ...prev,
            { ...cond, id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}` }
        ]);
    };

    const updateCondition = (id, patch) => {
        setValidationError("");
        setConditions((prev) =>
            prev.map((c) => {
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
            })
        );
    };

    const removeCondition = (id) => {
        setValidationError("");
        setConditions((prev) => prev.filter((c) => c.id !== id));
    };

    const handleApply = () => {
        for (const c of conditions) {
            const err = validateCondition(c, columns);
            if (err) {
                setValidationError(err);
                return;
            }
        }
        onChangeLogic?.(localLogic);
        onApplyFilters?.(conditions, localLogic);
        onClose();
    };

    if (!isOpen) return null;

    const drawer = (
        <div
            style={{ zIndex: 9999 }}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px] flex justify-end"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Filter builder"
                style={{ boxShadow: "var(--shadow-2)" }}
                className="w-full max-w-lg h-full bg-[var(--surface)] border-l border-[var(--border)] flex flex-col"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between">
                    <div>
                        <h3 className="text-sm font-semibold text-[var(--text)]">Filter builder</h3>
                        <p className="text-xs text-[var(--text-muted)]">Applies across all charts, exports, and row counts</p>
                    </div>
                    <IconButton label="Close filter builder" size="sm" onClick={onClose}>
                        <X size={16} strokeWidth={1.5} />
                    </IconButton>
                </div>

                <div className="px-5 py-3 border-b border-[var(--border)] flex items-center justify-between bg-[var(--surface-raised)]">
                    <span className="text-xs text-[var(--text-muted)]">Match conditions</span>
                    <SegmentedControl
                        size="sm"
                        value={localLogic}
                        onChange={(v) => setLocalLogic(v)}
                        options={[
                            { value: "AND", label: "AND (All)" },
                            { value: "OR", label: "OR (Any)" }
                        ]}
                    />
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3">
                    {validationError && (
                        <div
                            role="alert"
                            className="p-2.5 rounded-lg border border-[var(--danger)] bg-[var(--danger)]/10 text-xs text-[var(--danger)] flex items-center gap-2"
                        >
                            <AlertCircle size={14} className="shrink-0" />
                            <span>{validationError}</span>
                        </div>
                    )}

                    {conditions.length === 0 ? (
                        <div className="py-10 text-center text-xs text-[var(--text-muted)] space-y-3">
                            <p>No filter conditions added yet.</p>
                            <Button size="sm" variant="secondary" icon={<Plus size={16} strokeWidth={1.5} />} onClick={addCondition}>
                                Add condition
                            </Button>
                        </div>
                    ) : (
                        conditions.map((cond) => {
                            const colObj = columns.find((c) => c.column === cond.column);
                            const kind = getColKind(colObj);
                            const ops = OPERATORS_BY_TYPE[kind] || OPERATORS_BY_TYPE.text;
                            const topVals = colObj?.top_values || [];
                            const stats = colObj?.statistics;
                            const hideValue = NO_VALUE_OPS.has(cond.operator);

                            return (
                                <div key={cond.id} className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface-raised)] space-y-2.5">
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
                                                            value={valSearch}
                                                            onChange={(e) => setValSearch(e.target.value)}
                                                            placeholder="Search values..."
                                                            className="w-full h-[28px] px-2.5 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                                                        />
                                                    )}
                                                    <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                                                        {topVals
                                                            .filter((tv) => !valSearch || String(tv.value).toLowerCase().includes(valSearch.toLowerCase()))
                                                            .map((tv) => {
                                                                const selected = Array.isArray(cond.value) && cond.value.includes(tv.value);
                                                                return (
                                                                    <label
                                                                        key={tv.value}
                                                                        className="flex items-center justify-between gap-2 px-2 py-1 rounded hover:bg-[var(--surface)] cursor-pointer text-xs"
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
                                                    className="w-full h-[28px] px-2.5 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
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
                                                        className="h-[28px] px-2 text-xs font-mono rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                                                    />
                                                    <input
                                                        type="number"
                                                        placeholder={stats?.max != null ? `Max (${stats.max})` : "Max"}
                                                        value={cond.max ?? ""}
                                                        onChange={(e) => updateCondition(cond.id, { max: e.target.value })}
                                                        className="h-[28px] px-2 text-xs font-mono rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                                                    />
                                                </div>
                                            ) : (
                                                <input
                                                    type="number"
                                                    placeholder="Value"
                                                    value={typeof cond.value === "string" || typeof cond.value === "number" ? cond.value : ""}
                                                    onChange={(e) => updateCondition(cond.id, { value: e.target.value })}
                                                    className="w-full h-[28px] px-2 text-xs font-mono rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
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
                                                    className="h-[28px] px-2 text-xs font-mono rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                                                />
                                            )}
                                            {(cond.operator === "between_dates" || cond.operator === "before") && (
                                                <input
                                                    type="date"
                                                    aria-label="End date"
                                                    value={cond.end || ""}
                                                    onChange={(e) => updateCondition(cond.id, { end: e.target.value })}
                                                    className="h-[28px] px-2 text-xs font-mono rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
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
                                            className="w-full h-[28px] px-2.5 text-xs rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                                        />
                                    )}
                                </div>
                            );
                        })
                    )}

                    {conditions.length > 0 && (
                        <Button size="sm" variant="secondary" icon={<Plus size={16} strokeWidth={1.5} />} onClick={addCondition}>
                            Add condition
                        </Button>
                    )}
                </div>

                <div className="px-5 py-3.5 border-t border-[var(--border)] flex items-center justify-between bg-[var(--surface-raised)]">
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                            setConditions([]);
                            setValidationError("");
                            onClearAll?.();
                            onClose();
                        }}
                    >
                        Clear all
                    </Button>
                    <div className="flex items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={onClose}>Cancel</Button>
                        <Button size="sm" variant="primary" onClick={handleApply}>Apply filters</Button>
                    </div>
                </div>
            </div>
        </div>
    );

    return typeof document !== "undefined" ? createPortal(drawer, document.body) : drawer;
}
