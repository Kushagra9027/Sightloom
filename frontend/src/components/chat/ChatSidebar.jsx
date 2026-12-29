import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
    Check,
    Clock,
    Compass,
    Database,
    FileSpreadsheet,
    MessageSquare,
    PanelLeft,
    Pencil,
    Plus,
    Search,
    Trash2,
    Upload,
    X
} from "lucide-react";
import GlassSelect from "../common/GlassSelect";

function formatRelativeAge(isoString) {
    if (!isoString) return "now";
    const diffMs = Date.now() - new Date(isoString).getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return "now";
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "now";
    if (mins < 60) return `${mins}m`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d`;
    return `${Math.floor(days / 30)}mo`;
}

function formatHoverTimestamp(isoString) {
    if (!isoString) return "Just now";
    try {
        return new Date(isoString).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    } catch {
        return "Recently";
    }
}

export default function ChatSidebar({
    conversations = [],
    selectedId,
    onSelectConversation,
    onCreateConversation,
    onRenameConversation,
    onDeleteConversation,
    datasets = [],
    selectedDatasetId,
    onSelectDataset,
    onNavigateExplorations,
    onOpenUpload,
    isCollapsed = false,
    onToggleCollapse,
    loading = false,
    embedded = false
}) {
    const navigate = useNavigate();
    const [threadFilter, setThreadFilter] = useState("");
    const [showFilterInput, setShowFilterInput] = useState(false);
    const [hoveredPreview, setHoveredPreview] = useState(null);
    const [editingId, setEditingId] = useState(null);
    const [editingTitle, setEditingTitle] = useState("");

    const activeDataset = datasets.find((d) => String(d.id) === String(selectedDatasetId));
    const activeDatasetName = activeDataset?.original_filename || activeDataset?.name || "Workspace Dataset";

    const filteredConversations = useMemo(() => {
        const q = threadFilter.trim().toLowerCase();
        if (!q) return conversations;
        return conversations.filter((c) => (c.title || "Untitled Analysis").toLowerCase().includes(q));
    }, [conversations, threadFilter]);

    const { recentGroup, earlierGroup } = useMemo(() => {
        const now = Date.now();
        const oneDayMs = 24 * 60 * 60 * 1000;
        const recent = [];
        const earlier = [];
        filteredConversations.forEach((conv) => {
            const stamp = conv.updated_at || conv.created_at;
            const age = stamp ? now - new Date(stamp).getTime() : 0;
            if (!stamp || age <= oneDayMs || String(conv.id) === String(selectedId)) {
                recent.push(conv);
            } else {
                earlier.push(conv);
            }
        });
        return { recentGroup: recent, earlierGroup: earlier };
    }, [filteredConversations, selectedId]);

    const handleRowMouseEnter = (conv, e) => {
        if (isCollapsed) return;
        const rect = e.currentTarget.getBoundingClientRect();
        setHoveredPreview({
            conv,
            top: Math.max(72, Math.min(rect.top, window.innerHeight - 160)),
            left: rect.right + 10
        });
    };

    const commitRename = async (convId) => {
        const clean = editingTitle.trim();
        setEditingId(null);
        setEditingTitle("");
        if (!clean || !onRenameConversation) return;
        const existing = conversations.find((c) => String(c.id) === String(convId));
        if (existing && (existing.title || "").trim() === clean) return;
        await onRenameConversation(convId, clean);
    };

    const renderThreadRow = (conv, idx) => {
        const isSelected = String(conv.id) === String(selectedId);
        const isEditing = editingId === String(conv.id);
        const ageLabel = formatRelativeAge(conv.updated_at || conv.created_at);

        if (isEditing) {
            return (
                <div
                    key={conv.id || idx}
                    className="flex items-center gap-1.5 rounded-xl px-2 py-1.5 bg-neutral-100 dark:bg-white/[0.08] border border-sky-500/50"
                >
                    <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                commitRename(conv.id);
                            } else if (e.key === "Escape") {
                                setEditingId(null);
                                setEditingTitle("");
                            }
                        }}
                        onBlur={() => commitRename(conv.id)}
                        autoFocus
                        className="flex-1 min-w-0 bg-transparent text-[13px] font-medium text-neutral-900 dark:text-white !outline-none focus-visible:!outline-none"
                    />
                    <button
                        type="button"
                        onMouseDown={(e) => {
                            e.preventDefault();
                            commitRename(conv.id);
                        }}
                        aria-label="Save title"
                        className="p-0.5 text-emerald-500 hover:text-emerald-400 cursor-pointer shrink-0"
                    >
                        <Check className="w-3.5 h-3.5" />
                    </button>
                </div>
            );
        }

        return (
            <div
                key={conv.id || idx}
                role="button"
                tabIndex={0}
                onClick={() => {
                    setHoveredPreview(null);
                    onSelectConversation(conv.id);
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setHoveredPreview(null);
                        onSelectConversation(conv.id);
                    }
                }}
                onMouseEnter={(e) => handleRowMouseEnter(conv, e)}
                onMouseLeave={() => setHoveredPreview(null)}
                className={`group relative flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13px] leading-snug transition-all duration-150 cursor-pointer border ${
                    isSelected
                        ? "bg-neutral-200/70 text-neutral-950 border-neutral-300/80 font-semibold dark:bg-white/[0.09] dark:text-white dark:border-white/[0.12] shadow-xs"
                        : "text-neutral-600 dark:text-[#D1D5DB] border-transparent font-medium hover:bg-neutral-200/45 dark:hover:bg-white/[0.05] hover:text-neutral-950 dark:hover:text-white"
                }`}
            >
                <span className="truncate flex-1 min-w-0">
                    {conv.title || "Untitled Analysis"}
                </span>

                {/* Uniform Right-Aligned Slot (Status Dot / Timestamp / Hover Rename & Delete) */}
                <div className="shrink-0 flex items-center justify-end gap-0.5">
                    {isSelected ? (
                        <span
                            className="h-2 w-2 rounded-full bg-sky-500 dark:bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.65)] group-hover:hidden mr-1"
                            aria-hidden="true"
                        />
                    ) : (
                        <span className="text-[11px] font-mono tabular-nums text-neutral-400 dark:text-[#777F8C] group-hover:hidden">
                            {ageLabel}
                        </span>
                    )}

                    {onRenameConversation && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setHoveredPreview(null);
                                setEditingId(String(conv.id));
                                setEditingTitle(conv.title || "");
                            }}
                            className="hidden group-hover:inline-flex p-1 text-neutral-400 hover:text-sky-500 hover:bg-sky-500/10 rounded-lg transition-colors cursor-pointer"
                            title="Rename thread"
                            aria-label="Rename thread"
                        >
                            <Pencil className="w-3 h-3" />
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setHoveredPreview(null);
                            onDeleteConversation(conv.id);
                        }}
                        className="hidden group-hover:inline-flex p-1 text-neutral-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                        title="Delete thread"
                        aria-label="Delete thread"
                    >
                        <Trash2 className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>
        );
    };

    return (
        <aside
            aria-label="Ask Sightloom threads sidebar"
            className={`shrink-0 border-r border-neutral-200/80 dark:border-white/[0.08] bg-neutral-50/75 dark:bg-[#08090B] flex flex-col justify-between transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] h-full overflow-hidden font-sans ${
                isCollapsed ? "w-14 p-2.5" : "w-64 p-3"
            }`}
        >
            {/* Top Area */}
            <div className="flex flex-col min-h-0 flex-1">
                {/* Header Row: New Analysis CTA + Collapse Toggle */}
                <div className={`flex items-center gap-2 mb-3 ${isCollapsed ? "justify-center flex-col" : ""}`}>
                    {!embedded && !isCollapsed && (
                        <button
                            type="button"
                            onClick={() => navigate("/")}
                            aria-label="Sightloom home"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white font-black text-xs shadow-xs cursor-pointer"
                        >
                            S
                        </button>
                    )}

                    {!isCollapsed && (
                        <button
                            type="button"
                            onClick={onCreateConversation}
                            disabled={loading || !selectedDatasetId}
                            className="flex-1 flex items-center gap-2 rounded-xl border border-neutral-200/90 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:bg-neutral-100 dark:hover:bg-white/[0.08] hover:border-neutral-300 dark:hover:border-white/[0.2] px-3 py-2 text-[13px] font-semibold text-neutral-900 dark:text-[#F7F8FA] transition-all cursor-pointer disabled:opacity-45 shadow-xs"
                            title="Start a new analytical conversation"
                        >
                            <Plus className="w-4 h-4 text-neutral-500 dark:text-[#CBD5E1] shrink-0" strokeWidth={2} />
                            <span className="truncate">New Analysis</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onToggleCollapse}
                        className="shrink-0 rounded-xl p-2 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-200/70 dark:hover:bg-white/[0.08] hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
                        title={isCollapsed ? "Expand threads panel" : "Collapse threads panel"}
                        aria-label={isCollapsed ? "Expand threads panel" : "Collapse threads panel"}
                    >
                        <PanelLeft className="w-[17px] h-[17px]" strokeWidth={1.75} />
                    </button>

                    {isCollapsed && (
                        <button
                            type="button"
                            onClick={onCreateConversation}
                            disabled={loading || !selectedDatasetId}
                            className="h-9 w-9 inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:bg-neutral-100 dark:hover:bg-white/[0.08] text-neutral-700 dark:text-white transition cursor-pointer disabled:opacity-45"
                            title="New Analysis"
                            aria-label="New Analysis"
                        >
                            <Plus className="w-4 h-4" />
                        </button>
                    )}
                </div>

                {/* Dataset Context Selector */}
                {!isCollapsed && (
                    <div className="mb-3 px-0.5">
                        <div className="flex items-center justify-between px-1 mb-1">
                            <label
                                htmlFor="ask-dataset-context"
                                className="text-[10.5px] font-semibold uppercase tracking-[0.07em] text-neutral-500 dark:text-[#777F8C] flex items-center gap-1"
                            >
                                <Database className="w-3 h-3" />
                                <span>Dataset</span>
                            </label>
                            {onOpenUpload && (
                                <button
                                    type="button"
                                    onClick={onOpenUpload}
                                    className="text-[10.5px] font-semibold text-sky-600 dark:text-[#38BDF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
                                    title="Upload a new dataset"
                                >
                                    <Upload className="w-2.5 h-2.5" />
                                    <span>Upload</span>
                                </button>
                            )}
                        </div>

                        {datasets.length > 0 ? (
                            <GlassSelect
                                id="ask-dataset-context"
                                value={selectedDatasetId || ""}
                                onChange={(e) => onSelectDataset(e.target.value)}
                                className="w-full"
                                options={datasets.map((ds) => ({
                                    value: String(ds.id),
                                    label: `${ds.original_filename || ds.name} (${ds.row_count?.toLocaleString()} rows)`
                                }))}
                            />
                        ) : (
                            <div className="rounded-xl border border-dashed border-neutral-300 dark:border-[#20232A] p-2.5 text-[11px] text-neutral-500 dark:text-[#9CA3AF] text-center">
                                No datasets uploaded yet.
                            </div>
                        )}
                    </div>
                )}

                {/* Grouped Conversations Header + Search Toggle */}
                {!isCollapsed && (
                    <div className="flex-1 flex flex-col min-h-0">
                        <div className="flex items-center justify-between px-1.5 mb-1.5">
                            <span className="text-[11px] font-semibold tracking-wide text-neutral-500 dark:text-[#777F8C]">
                                Recent
                            </span>

                            <div className="flex items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowFilterInput((prev) => {
                                            if (prev) setThreadFilter("");
                                            return !prev;
                                        });
                                    }}
                                    className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                        showFilterInput || threadFilter
                                            ? "text-sky-600 dark:text-[#38BDF8] bg-sky-500/10"
                                            : "text-neutral-400 dark:text-[#777F8C] hover:text-neutral-800 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-white/[0.06]"
                                    }`}
                                    title="Filter conversations"
                                    aria-label="Filter conversations"
                                >
                                    <Search className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>

                        {(showFilterInput || threadFilter) && (
                            <div className="relative mb-2 px-0.5">
                                <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                    type="text"
                                    value={threadFilter}
                                    onChange={(e) => setThreadFilter(e.target.value)}
                                    placeholder="Filter threads..."
                                    autoFocus
                                    className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.10] bg-white dark:bg-[#0D0F13] pl-8 pr-7 py-1.5 text-xs text-neutral-900 dark:text-[#F7F8FA] placeholder-neutral-400 dark:placeholder-neutral-500 !outline-none focus:!outline-none focus-visible:!outline-none focus:border-sky-500/60"
                                />
                                {threadFilter && (
                                    <button
                                        type="button"
                                        onClick={() => setThreadFilter("")}
                                        aria-label="Clear thread filter"
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                )}
                            </div>
                        )}

                        <div className="overflow-y-auto space-y-0.5 pr-0.5 flex-1 min-h-0">
                            {filteredConversations.length === 0 ? (
                                <div className="text-center py-8 px-2 text-xs text-neutral-500 dark:text-[#777F8C]">
                                    {conversations.length === 0
                                        ? "No conversations yet. Start asking questions to create a thread."
                                        : `No threads matching "${threadFilter}".`}
                                </div>
                            ) : (
                                <>
                                    {recentGroup.map((conv, idx) => renderThreadRow(conv, idx))}

                                    {earlierGroup.length > 0 && (
                                        <div className="pt-3 pb-1 px-1.5 text-[11px] font-semibold tracking-wide text-neutral-500 dark:text-[#777F8C]">
                                            Earlier
                                        </div>
                                    )}
                                    {earlierGroup.map((conv, idx) => renderThreadRow(conv, `e-${idx}`))}
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Bottom Dataset Summary & Explorations Link */}
            {!isCollapsed && activeDataset && (
                <div className="pt-3 mt-2 border-t border-neutral-200/80 dark:border-white/[0.08] space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500 dark:text-[#8E96A4] px-1">
                        <span>{activeDataset.file_type?.toUpperCase() || "CSV"}</span>
                        <span>{activeDataset.row_count?.toLocaleString()} rows · {activeDataset.column_count} cols</span>
                    </div>
                    {onNavigateExplorations && (
                        <button
                            type="button"
                            onClick={onNavigateExplorations}
                            className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 dark:border-white/[0.10] bg-white dark:bg-[#0D0F13] hover:border-sky-500/40 px-2.5 py-1.5 text-[11.5px] font-semibold text-neutral-700 dark:text-[#CBD5E1] hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
                        >
                            <Compass className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                            <span>Open in Explorations</span>
                        </button>
                    )}
                </div>
            )}

            {/* Antigravity-Style Floating Hover Preview Popover */}
            {hoveredPreview && typeof document !== "undefined" &&
                createPortal(
                    <div
                        style={{ top: `${hoveredPreview.top}px`, left: `${hoveredPreview.left}px` }}
                        className="hidden md:block fixed z-[95] w-64 rounded-2xl border border-neutral-200/90 dark:border-white/[0.12] bg-white/95 dark:bg-[#11141B]/95 backdrop-blur-xl p-3.5 shadow-2xl pointer-events-none animate-fadeIn"
                    >
                        <div className="text-[13px] font-semibold text-neutral-900 dark:text-white truncate mb-2">
                            {hoveredPreview.conv.title || "Untitled Analysis"}
                        </div>
                        <div className="space-y-1.5 text-[11px] text-neutral-500 dark:text-[#9CA3AF]">
                            <div className="flex items-center gap-2">
                                <FileSpreadsheet className="w-3.5 h-3.5 text-sky-600 dark:text-[#38BDF8] shrink-0" />
                                <span className="truncate">{activeDatasetName}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>Updated {formatHoverTimestamp(hoveredPreview.conv.updated_at || hoveredPreview.conv.created_at)}</span>
                            </div>
                            <div className="flex items-center gap-2">
                                <MessageSquare className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                <span>
                                    {hoveredPreview.conv.message_count ?? 0}{" "}
                                    {hoveredPreview.conv.message_count === 1 ? "message" : "messages"}
                                </span>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}
        </aside>
    );
}
