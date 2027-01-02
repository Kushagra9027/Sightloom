import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Search, Database, Columns, Compass, Zap, Clock } from "lucide-react";

const RECENT_KEY = "sightloom_cmd_recent";

function loadRecent() {
    try {
        const raw = localStorage.getItem(RECENT_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch {
        return [];
    }
}

export default function CommandPalette({
    isOpen,
    onClose,
    datasets = [],
    profile,
    onSelectDataset,
    onSelectTab,
    onJumpToColumn,
    onOpenFilters,
    onExportCSV,
    onToggleTheme,
    onRefresh
}) {
    const [query, setQuery] = useState("");
    const [activeIndex, setActiveIndex] = useState(0);
    const [recentIds, setRecentIds] = useState(() => loadRecent());
    const inputRef = useRef(null);

    useEffect(() => {
        if (isOpen) {
            setQuery("");
            setActiveIndex(0);
            setTimeout(() => inputRef.current?.focus(), 20);
        }
    }, [isOpen]);

    const allItems = useMemo(() => {
        const items = [];
        // 1. Tabs
        const tabs = [
            { id: "tab:overview", group: "Tabs", label: "Overview", action: () => onSelectTab?.("overview") },
            { id: "tab:profile", group: "Tabs", label: "Data Profile", action: () => onSelectTab?.("profile") },
            { id: "tab:distributions", group: "Tabs", label: "Distributions", action: () => onSelectTab?.("distributions") },
            { id: "tab:relationships", group: "Tabs", label: "Relationships", action: () => onSelectTab?.("relationships") },
            { id: "tab:trends", group: "Tabs", label: "Trends", action: () => onSelectTab?.("trends") },
            { id: "tab:comparisons", group: "Tabs", label: "Comparisons", action: () => onSelectTab?.("comparisons") },
            { id: "tab:quality", group: "Tabs", label: "Data Quality", action: () => onSelectTab?.("quality") }
        ];
        tabs.forEach((t) => items.push({ ...t, icon: <Compass size={15} strokeWidth={1.5} /> }));

        // 2. Actions
        const actions = [
            { id: "act:filter", group: "Actions", label: "Add filter condition", action: () => onOpenFilters?.() },
            { id: "act:export", group: "Actions", label: "Export filtered CSV", action: () => onExportCSV?.() },
            { id: "act:theme", group: "Actions", label: "Toggle light / dark theme", action: () => onToggleTheme?.() },
            { id: "act:refresh", group: "Actions", label: "Refresh dataset profile", action: () => onRefresh?.() }
        ];
        actions.forEach((a) => items.push({ ...a, icon: <Zap size={15} strokeWidth={1.5} /> }));

        // 3. Datasets
        datasets.forEach((ds) => {
            items.push({
                id: `ds:${ds.id}`,
                group: "Datasets",
                label: ds.original_filename || ds.name,
                meta: ds.row_count != null ? `${ds.row_count.toLocaleString()} rows` : "",
                icon: <Database size={15} strokeWidth={1.5} />,
                action: () => onSelectDataset?.(String(ds.id))
            });
        });

        // 4. Columns
        (profile?.columns || []).forEach((col) => {
            items.push({
                id: `col:${col.column}`,
                group: "Columns",
                label: col.display_name || col.column,
                meta: `${col.type || col.semantic_type} · ${col.role || ""}`,
                icon: <Columns size={15} strokeWidth={1.5} />,
                action: () => onJumpToColumn?.(col.column)
            });
        });

        return items;
    }, [datasets, profile, onSelectTab, onOpenFilters, onExportCSV, onToggleTheme, onRefresh, onSelectDataset, onJumpToColumn]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) {
            const recentItems = recentIds
                .map((id) => allItems.find((it) => it.id === id))
                .filter(Boolean)
                .map((it) => ({ ...it, isRecent: true }));
            const others = allItems.filter((it) => !recentIds.includes(it.id)).slice(0, 12);
            return [...recentItems, ...others];
        }
        return allItems
            .filter(
                (it) =>
                    it.label.toLowerCase().includes(q) ||
                    it.group.toLowerCase().includes(q) ||
                    (it.meta || "").toLowerCase().includes(q)
            )
            .slice(0, 16);
    }, [allItems, query, recentIds]);

    const executeItem = (item) => {
        if (!item) return;
        const nextRecent = [item.id, ...recentIds.filter((id) => id !== item.id)].slice(0, 5);
        setRecentIds(nextRecent);
        try {
            localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecent));
        } catch {
            // ignore
        }
        onClose();
        item.action?.();
    };

    const handleKeyDown = (e) => {
        if (e.key === "Escape") {
            e.preventDefault();
            onClose();
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
        } else if (e.key === "Enter") {
            e.preventDefault();
            executeItem(filtered[activeIndex]);
        }
    };

    if (!isOpen || typeof document === "undefined") return null;

    return createPortal(
        <div
            style={{ zIndex: 9999 }}
            className="modal-backdrop-in fixed inset-0 bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[14vh] p-4"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Command palette"
                className="modal-glass-in w-full max-w-lg rounded-2xl border border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#050609]/94 backdrop-blur-2xl shadow-[0_28px_72px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleKeyDown}
            >
                <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border)]">
                    <Search size={16} strokeWidth={1.5} className="text-[var(--text-muted)] shrink-0" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActiveIndex(0);
                        }}
                        placeholder="Search datasets, columns, tabs, or actions..."
                        className="flex-1 bg-transparent text-sm text-[var(--text)] placeholder-[var(--text-faint)] focus:outline-none font-sans"
                    />
                    <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-[var(--surface-raised)] text-[var(--text-muted)] rounded border border-[var(--border)]">
                        Esc
                    </kbd>
                </div>

                <div className="max-h-80 overflow-y-auto no-scrollbar py-1.5">
                    {filtered.length === 0 ? (
                        <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                            No matching datasets, columns, or actions.
                        </div>
                    ) : (
                        filtered.map((item, idx) => {
                            const selected = idx === activeIndex;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onMouseEnter={() => setActiveIndex(idx)}
                                    onClick={() => executeItem(item)}
                                    className={`w-full px-4 py-2 flex items-center justify-between gap-3 text-left text-xs cursor-pointer ${
                                        selected ? "bg-[var(--accent-subtle)] text-[var(--text)]" : "text-[var(--text)] hover:bg-[var(--surface-raised)]"
                                    }`}
                                >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className="text-[var(--text-muted)] shrink-0">
                                            {item.isRecent ? <Clock size={14} strokeWidth={1.5} /> : item.icon}
                                        </span>
                                        <span className="truncate font-medium">{item.label}</span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        {item.meta && (
                                            <span className="text-[11px] font-mono text-[var(--text-muted)]">
                                                {item.meta}
                                            </span>
                                        )}
                                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-raised)] text-[var(--text-faint)]">
                                            {item.isRecent ? "Recent" : item.group}
                                        </span>
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}
