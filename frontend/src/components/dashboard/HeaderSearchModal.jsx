import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    Search,
    X,
    Database,
    LayoutDashboard,
    Compass,
    MessageSquareCode,
    BrainCircuit,
    Clock,
    Settings,
    FileSpreadsheet,
    ArrowRight,
    CheckCircle2,
    Sparkles
} from "lucide-react";

const WORKSPACE_VIEWS = [
    {
        id: "overview",
        label: "Workspace Home",
        subtitle: "Overview, streak & quick actions",
        keywords: "home dashboard overview stats streak activity",
        Icon: LayoutDashboard
    },
    {
        id: "my-datasets",
        label: "My Datasets",
        subtitle: "Browse, filter & upload datasets",
        keywords: "datasets files csv xlsx upload manage",
        Icon: Database
    },
    {
        id: "explorations",
        label: "Explorations",
        subtitle: "Visual profiling, trends & distributions",
        keywords: "explore charts eda distributions correlations trends quality",
        Icon: Compass
    },
    {
        id: "ask-sightloom",
        label: "Ask Sightloom",
        subtitle: "Conversational analytics assistant",
        keywords: "ai chat assistant nlp ask query questions",
        Icon: MessageSquareCode
    },
    {
        id: "predictions",
        label: "Predictive Studio",
        subtitle: "Train & evaluate ML models",
        keywords: "ml model train forecast classification regression predict",
        Icon: BrainCircuit
    },
    {
        id: "activity",
        label: "Recent Activity",
        subtitle: "Uploads, runs & session timeline",
        keywords: "history timeline logs events",
        Icon: Clock
    },
    {
        id: "settings",
        label: "Workspace Settings",
        subtitle: "Account, photo, theme & palette",
        keywords: "settings profile avatar photo theme palette dark light",
        Icon: Settings
    }
];

export default function HeaderSearchModal({
    isOpen,
    onClose,
    datasets = [],
    predictionJobs = [],
    onSelectDataset,
    onSelectTab
}) {
    const [query, setQuery] = useState("");
    const [category, setCategory] = useState("all");
    const [activeIndex, setActiveIndex] = useState(0);
    const inputRef = useRef(null);

    // Focus input when opened
    useEffect(() => {
        if (!isOpen) return;
        const t = setTimeout(() => {
            inputRef.current?.focus();
        }, 20);
        return () => clearTimeout(t);
    }, [isOpen]);

    const handleClose = () => {
        setQuery("");
        setCategory("all");
        setActiveIndex(0);
        onClose();
    };

    const { items, counts } = useMemo(() => {
        const q = query.trim().toLowerCase();

        const matchedDatasets = datasets
            .filter((ds) => {
                if (!q) return true;
                const name = (ds.original_filename || ds.name || "").toLowerCase();
                const fmt = (ds.file_type || "csv").toLowerCase();
                return name.includes(q) || fmt.includes(q);
            })
            .map((ds) => {
                const name = ds.original_filename || ds.name || "Untitled Dataset";
                const fmt = (ds.file_type || "csv").toUpperCase();
                const meta = `${fmt}${ds.row_count ? ` · ${ds.row_count.toLocaleString()} rows` : ""}`;
                return {
                    key: `ds-${ds.id}`,
                    type: "dataset",
                    title: name,
                    meta,
                    status: "Dataset",
                    Icon: FileSpreadsheet,
                    onSelect: () => {
                        onSelectDataset?.(String(ds.id));
                        setQuery("");
                        setCategory("all");
                        setActiveIndex(0);
                        onClose();
                    }
                };
            });

        const matchedViews = WORKSPACE_VIEWS.filter((view) => {
            if (!q) return true;
            return (
                view.label.toLowerCase().includes(q) ||
                view.subtitle.toLowerCase().includes(q) ||
                view.keywords.toLowerCase().includes(q)
            );
        }).map((view) => ({
            key: `view-${view.id}`,
            type: "view",
            title: view.label,
            meta: view.subtitle,
            status: "Section",
            Icon: view.Icon,
            onSelect: () => {
                onSelectTab?.(view.id);
                setQuery("");
                setCategory("all");
                setActiveIndex(0);
                onClose();
            }
        }));

        const matchedModels = predictionJobs
            .filter((job) => {
                if (!q) return true;
                const haystack = [
                    job.target_column,
                    job.best_model_name,
                    job.model_type,
                    job.task_type,
                    job.objective,
                    job.status,
                    `#${job.id}`
                ]
                    .filter(Boolean)
                    .join(" ")
                    .toLowerCase();
                return haystack.includes(q);
            })
            .map((job) => {
                const title = job.target_column
                    ? `Predict ${job.target_column}`
                    : `Prediction Job #${job.id}`;
                const meta = [job.task_type || job.objective, job.best_model_name || job.model_type, job.status]
                    .filter(Boolean)
                    .join(" · ");
                return {
                    key: `job-${job.id}`,
                    type: "model",
                    title,
                    meta: meta || "Predictive Studio",
                    status: job.status || "Model",
                    Icon: BrainCircuit,
                    onSelect: () => {
                        onSelectTab?.("predictions");
                        setQuery("");
                        setCategory("all");
                        setActiveIndex(0);
                        onClose();
                    }
                };
            });

        const combined =
            category === "datasets"
                ? matchedDatasets
                : category === "views"
                ? matchedViews
                : category === "models"
                ? matchedModels
                : [...matchedDatasets, ...matchedViews, ...matchedModels];

        return {
            items: combined.slice(0, 18),
            counts: {
                all: matchedDatasets.length + matchedViews.length + matchedModels.length,
                datasets: matchedDatasets.length,
                views: matchedViews.length,
                models: matchedModels.length
            }
        };
    }, [query, category, datasets, predictionJobs, onSelectDataset, onSelectTab, onClose]);

    const clampedIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

    // Keyboard navigation
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                setQuery("");
                setCategory("all");
                setActiveIndex(0);
                onClose();
            } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => (items.length > 0 ? (prev - 1 + items.length) % items.length : 0));
            } else if (e.key === "Enter" && items[clampedIndex]) {
                e.preventDefault();
                items[clampedIndex].onSelect();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, items, clampedIndex, onClose]);

    if (!isOpen || typeof document === "undefined") return null;

    const tabs = [
        { id: "all", label: "All", count: counts.all },
        { id: "datasets", label: "Datasets", count: counts.datasets },
        { id: "views", label: "Workspace", count: counts.views },
        { id: "models", label: "Predictions", count: counts.models }
    ];

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Global workspace search"
            className="fixed inset-0 z-[110] flex items-start justify-center pt-[10vh] px-4"
        >
            {/* Soft Glass Backdrop */}
            <div
                onClick={handleClose}
                className="fixed inset-0 bg-black/45 backdrop-blur-xs transition-opacity"
            />

            {/* Floating Frosted Glass Spotlight Modal */}
            <div className="relative z-10 w-full max-w-2xl rounded-2xl border border-white/50 dark:border-white/[0.14] bg-white/80 dark:bg-[#131720]/70 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.16)] overflow-hidden animate-auth-card">
                {/* Search Input Row (Zero focus-visible purple outline; subtle glass focus highlight) */}
                <div className="flex items-center gap-3 px-4 py-3.5 border-b border-neutral-200/70 dark:border-white/[0.08] bg-white/40 dark:bg-white/[0.03] focus-within:bg-white/65 dark:focus-within:bg-white/[0.05] transition-colors">
                    <Search className="w-5 h-5 text-neutral-500 dark:text-neutral-300 shrink-0" />
                    <input
                        ref={inputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setActiveIndex(0);
                        }}
                        placeholder="Search datasets, sections, or prediction models..."
                        className="flex-1 bg-transparent text-sm sm:text-[15px] font-medium text-neutral-900 dark:text-white placeholder-neutral-500 dark:placeholder-neutral-400 !outline-none focus:!outline-none focus-visible:!outline-none"
                    />
                    {query && (
                        <button
                            type="button"
                            onClick={() => {
                                setQuery("");
                                setActiveIndex(0);
                                inputRef.current?.focus();
                            }}
                            aria-label="Clear search"
                            className="p-1 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] transition cursor-pointer"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleClose}
                        className="px-2 py-0.5 rounded-md border border-neutral-300/70 dark:border-white/[0.14] bg-white/60 dark:bg-white/[0.07] text-[11px] font-mono text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white cursor-pointer transition"
                    >
                        Esc
                    </button>
                </div>

                {/* Category Filter Tabs */}
                <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-neutral-200/60 dark:border-white/[0.07] overflow-x-auto no-scrollbar bg-white/20 dark:bg-white/[0.015]">
                    {tabs.map((tab) => {
                        const active = category === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => {
                                    setCategory(tab.id);
                                    setActiveIndex(0);
                                }}
                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                                    active
                                        ? "bg-sky-500/15 text-sky-700 dark:bg-white/[0.14] dark:text-white ring-1 ring-inset ring-sky-500/20 dark:ring-white/[0.12]"
                                        : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.06]"
                                }`}
                            >
                                <span>{tab.label}</span>
                                <span className={`text-[10px] font-mono tabular-nums ${active ? "opacity-80" : "opacity-60"}`}>
                                    {tab.count}
                                </span>
                            </button>
                        );
                    })}
                </div>

                {/* Results List */}
                <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
                    {items.length === 0 ? (
                        <div className="py-12 text-center text-sm text-neutral-500 dark:text-neutral-400">
                            No matching datasets, views, or models found for &ldquo;{query}&rdquo;.
                        </div>
                    ) : (
                        items.map((item, index) => {
                            const Icon = item.Icon;
                            const isHighlighted = index === clampedIndex;
                            return (
                                <button
                                    key={item.key}
                                    type="button"
                                    onMouseEnter={() => setActiveIndex(index)}
                                    onClick={item.onSelect}
                                    className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition cursor-pointer ${
                                        isHighlighted
                                            ? "bg-sky-500/12 dark:bg-white/[0.1] ring-1 ring-inset ring-sky-500/20 dark:ring-white/[0.12] text-neutral-950 dark:text-white"
                                            : "text-neutral-700 dark:text-neutral-200 hover:bg-black/5 dark:hover:bg-white/[0.05]"
                                    }`}
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        {item.type === "dataset" ? (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                                        ) : item.type === "model" ? (
                                            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                                        ) : (
                                            <Icon className="w-4 h-4 text-sky-600 dark:text-[#38BDF8] shrink-0" />
                                        )}
                                        <span className="text-[13.5px] font-semibold truncate">
                                            {item.title}
                                        </span>
                                    </div>

                                    <div className="flex items-center gap-3 shrink-0 text-xs">
                                        <span className="hidden sm:inline text-neutral-500 dark:text-neutral-400 font-medium">
                                            {item.meta}
                                        </span>
                                        <span className="px-2 py-0.5 rounded-md bg-black/5 dark:bg-white/[0.08] text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                                            {item.status}
                                        </span>
                                        <ArrowRight className={`w-3.5 h-3.5 transition-opacity ${isHighlighted ? "opacity-100 text-sky-600 dark:text-[#38BDF8]" : "opacity-0"}`} />
                                    </div>
                                </button>
                            );
                        })
                    )}
                </div>

                {/* Translucent Glass Footer */}
                <div className="flex items-center justify-between px-4 py-2 border-t border-neutral-200/60 dark:border-white/[0.07] text-[11px] text-neutral-500 dark:text-neutral-400 bg-white/30 dark:bg-white/[0.02]">
                    <div className="flex items-center gap-3">
                        <span><strong className="font-mono">↑↓</strong> Navigate</span>
                        <span><strong className="font-mono">↵</strong> Open</span>
                        <span><strong className="font-mono">Esc</strong> Close</span>
                    </div>
                    <span className="font-mono">{counts.datasets} datasets</span>
                </div>
            </div>
        </div>,
        document.body
    );
}
