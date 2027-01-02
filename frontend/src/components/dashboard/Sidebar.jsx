import React, { useEffect, useState } from "react";
import {
    LayoutDashboard,
    Database,
    Compass,
    MessageSquareCode,
    BrainCircuit,
    Clock,
    Settings,
    X,
    ChevronLeft,
    ChevronRight,
    ChevronDown,
    Plus,
    FileSpreadsheet
} from "lucide-react";
import SightloomLogo from "../common/SightloomLogo";

export default function Sidebar({
    activeTab = "overview",
    onTabChange,
    datasetCount = 0,
    datasets = [],
    selectedDatasetId = "",
    onSelectDataset,
    onOpenUpload,
    insightsCount: _insightsCount = 0,
    mobileOpen = false,
    onCloseMobile,
    isCollapsed: propIsCollapsed,
    onToggleCollapse: propOnToggleCollapse
}) {
    const [collapsedInternal, setCollapsedInternal] = useState(false);
    const [datasetsExpanded, setDatasetsExpanded] = useState(true);
    const isCollapsed = propIsCollapsed !== undefined ? propIsCollapsed : collapsedInternal;
    const handleToggleCollapse = propOnToggleCollapse || (() => setCollapsedInternal((prev) => !prev));

    // Close mobile drawer on escape
    useEffect(() => {
        if (!mobileOpen) return;
        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                onCloseMobile?.();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [mobileOpen, onCloseMobile]);

    const primaryNavItems = [
        {
            id: "overview",
            label: "Workspace Home",
            aliases: ["overview"],
            Icon: LayoutDashboard
        },
        {
            id: "my-datasets",
            label: "My Datasets",
            aliases: ["my-datasets", "datasets"],
            badge: datasetCount > 0 ? datasetCount : null,
            Icon: Database
        },
        {
            id: "explorations",
            label: "Explorations",
            aliases: ["explorations", "explorer"],
            Icon: Compass
        },
        {
            id: "ask-sightloom",
            label: "Ask Sightloom",
            aliases: ["ask-sightloom", "ask-datavyn"],
            pill: "Beta",
            Icon: MessageSquareCode
        },
        {
            id: "predictions",
            label: "Predictive Studio",
            aliases: ["predictions", "predictive"],
            Icon: BrainCircuit
        }
    ];

    const utilityNavItems = [
        {
            id: "activity",
            label: "Recent Activity",
            aliases: ["activity"],
            Icon: Clock
        },
        {
            id: "settings",
            label: "Settings",
            aliases: ["settings"],
            Icon: Settings
        }
    ];

    const isItemActive = (item) => {
        return item.aliases ? item.aliases.includes(activeTab) : activeTab === item.id;
    };

    const recentDatasets = Array.isArray(datasets) ? datasets.slice(0, 2) : [];

    const [ripples, setRipples] = useState({});

    const triggerNavRipple = (itemId, e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
        const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
        const id = `${Date.now()}-${Math.random()}`;
        setRipples((prev) => ({ ...prev, [itemId]: { id, x, y } }));
        window.setTimeout(() => {
            setRipples((prev) => {
                if (prev[itemId]?.id !== id) return prev;
                const next = { ...prev };
                delete next[itemId];
                return next;
            });
        }, 560);
    };

    const renderNavButton = (item, showLabels = true) => {
        const active = isItemActive(item);
        const Icon = item.Icon;
        const ripple = ripples[item.id];
        return (
            <button
                key={item.id}
                type="button"
                title={!showLabels ? item.label : undefined}
                aria-label={!showLabels ? item.label : undefined}
                aria-current={active ? "page" : undefined}
                onClick={(e) => {
                    triggerNavRipple(item.id, e);
                    onTabChange(item.id);
                    onCloseMobile?.();
                }}
                className={`relative w-full h-[42px] px-3 flex items-center justify-between rounded-xl text-[14px] font-sans tracking-[-0.01em] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer group overflow-hidden !outline-none focus-visible:ring-1 focus-visible:ring-sky-500/40 dark:focus-visible:ring-white/25 ${
                    active
                        ? "bg-sky-50/90 text-sky-700 font-semibold border border-sky-200/80 dark:bg-white/[0.08] dark:text-white dark:border-white/[0.12] shadow-[0_2px_10px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[0_6px_18px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.10)]"
                        : "border border-transparent font-medium text-neutral-700 dark:text-[#D1D5DB] hover:bg-neutral-100/80 dark:hover:bg-white/[0.05] hover:text-neutral-950 dark:hover:text-white"
                }`}
            >
                {ripple && (
                    <>
                        <span
                            key={ripple.id}
                            className="nav-disperse-ripple"
                            style={{ left: ripple.x, top: ripple.y }}
                            aria-hidden="true"
                        />
                        {[
                            { dx: "-22px", dy: "-14px" },
                            { dx: "24px", dy: "-12px" },
                            { dx: "-18px", dy: "16px" },
                            { dx: "20px", dy: "14px" },
                            { dx: "32px", dy: "2px" },
                            { dx: "-30px", dy: "0px" },
                        ].map((d, idx) => (
                            <span
                                key={`${ripple.id}-d-${idx}`}
                                className="nav-disperse-dot"
                                style={{
                                    left: ripple.x,
                                    top: ripple.y,
                                    "--dx": d.dx,
                                    "--dy": d.dy,
                                }}
                                aria-hidden="true"
                            />
                        ))}
                    </>
                )}
                <div className="relative z-10 flex items-center min-w-0 flex-1 pr-2">
                    <Icon
                        className={`w-[19px] h-[19px] shrink-0 transition-all duration-200 group-hover:scale-105 group-active:scale-95 ${
                            active
                                ? "text-sky-600 dark:text-[#38BDF8]"
                                : "text-neutral-500 dark:text-[#D1D5DB] group-hover:text-neutral-900 dark:group-hover:text-white"
                        }`}
                        strokeWidth={active ? 2.15 : 1.9}
                    />
                    <span
                        className={`truncate leading-snug transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            showLabels
                                ? "ml-3.5 max-w-[160px] opacity-100 translate-x-0"
                                : "ml-0 max-w-0 opacity-0 -translate-x-2 pointer-events-none"
                        }`}
                    >
                        {item.label}
                    </span>
                </div>

                {item.badge !== null && item.badge !== undefined && (
                    <span
                        className={`relative z-10 shrink-0 inline-flex items-center justify-center rounded-full text-[10.5px] font-bold tabular-nums leading-none transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden ${
                            showLabels
                                ? "min-w-[34px] h-[20px] px-1.5 opacity-100 scale-100"
                                : "min-w-0 w-0 h-0 px-0 opacity-0 scale-75 pointer-events-none"
                        } ${
                            active
                                ? "bg-sky-600/15 text-sky-700 dark:bg-[#38BDF8]/20 dark:text-[#7DD3FC]"
                                : "bg-neutral-200/80 text-neutral-700 dark:bg-white/[0.08] dark:text-[#D1D5DB]"
                        }`}
                    >
                        {item.badge}
                    </span>
                )}

                {item.pill && (
                    <span
                        className={`relative z-10 shrink-0 inline-flex items-center justify-center rounded-full text-[10.5px] font-bold uppercase tracking-wide leading-none bg-sky-600 text-white dark:bg-[#0284C7] dark:text-white transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] overflow-hidden ${
                            showLabels
                                ? "min-w-[34px] h-[20px] px-1.5 opacity-100 scale-100"
                                : "min-w-0 w-0 h-0 px-0 opacity-0 scale-75 pointer-events-none"
                        }`}
                    >
                        {item.pill}
                    </span>
                )}
            </button>
        );
    };

    const renderSidebarBody = (collapsed) => (
        <div className="flex flex-col h-full overflow-hidden select-none">
            {/* 1. Sidebar Header (Anchored Brand Logo + Smooth Collapse/Expand Control) */}
            <div className="shrink-0 px-5 pt-5 pb-4">
                <div className="flex items-center justify-between min-h-[32px]">
                    <div className="flex items-center min-w-0 shrink-0">
                        <SightloomLogo
                            onClick={() => {
                                onCloseMobile?.();
                            }}
                            showWordmark={!collapsed}
                        />
                    </div>

                    <div className="flex items-center gap-1 shrink-0 mr-[6.5px]">
                        {/* Desktop Collapse Toggle (smoothly fades out when collapsed) */}
                        <button
                            type="button"
                            onClick={handleToggleCollapse}
                            title="Collapse sidebar"
                            aria-label="Collapse sidebar"
                            tabIndex={collapsed ? -1 : 0}
                            className={`hidden md:inline-flex items-center justify-center w-[34px] h-7 rounded-xl text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                                collapsed
                                    ? "opacity-0 scale-75 w-0 p-0 overflow-hidden pointer-events-none"
                                    : "opacity-100 scale-100"
                            }`}
                        >
                            <ChevronLeft className="w-4 h-4" />
                        </button>

                        {/* Mobile Drawer Close Button */}
                        {onCloseMobile && (
                            <button
                                type="button"
                                onClick={onCloseMobile}
                                aria-label="Close sidebar"
                                className="md:hidden p-1.5 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                </div>

                {/* Smoothly revealed Expand button directly below centered logo when collapsed */}
                <div
                    aria-hidden={!collapsed}
                    className={`hidden md:grid transition-[grid-template-rows,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        collapsed
                            ? "grid-rows-[1fr] opacity-100 mt-2.5"
                            : "grid-rows-[0fr] opacity-0 mt-0 pointer-events-none"
                    }`}
                >
                    <div className="min-h-0 overflow-hidden flex justify-center">
                        <button
                            type="button"
                            onClick={handleToggleCollapse}
                            title="Expand sidebar"
                            aria-label="Expand sidebar"
                            tabIndex={collapsed ? 0 : -1}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-xl text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                        >
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Subtle Header Divider in Collapsed State */}
            <div
                className={`mx-auto border-t border-neutral-200/80 dark:border-white/[0.08] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    collapsed ? "w-8 opacity-100 mb-2" : "w-0 opacity-0 mb-0"
                }`}
            />

            {/* 2. Static Navigation Section (Zero horizontal icon jump on collapse/expand) */}
            <nav
                aria-label="Sidebar navigation"
                className="flex-1 overflow-y-auto no-scrollbar px-4 py-2 min-h-0 flex flex-col"
            >
                {/* Primary Workspace Navigation */}
                <div className="space-y-1.5">
                    <div
                        aria-hidden={collapsed}
                        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            collapsed
                                ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                                : "grid-rows-[1fr] opacity-100"
                        }`}
                    >
                        <div className="min-h-0 overflow-hidden">
                            <div className="text-[10.5px] font-bold uppercase tracking-[0.10em] text-neutral-500 dark:text-[#8E96A4] px-3 pb-2 whitespace-nowrap">
                                Platform
                            </div>
                        </div>
                    </div>

                    {primaryNavItems.map((item) => renderNavButton(item, !collapsed))}
                </div>

                {/* Section Divider */}
                <div
                    className={`border-t border-neutral-200/80 dark:border-white/[0.08] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        collapsed ? "my-3 w-8 mx-auto" : "my-3 mx-2"
                    }`}
                />

                {/* Smoothly Collapsible Quick Datasets Switcher (Capped at 2 recent datasets) */}
                <div
                    aria-hidden={collapsed}
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        collapsed
                            ? "grid-rows-[0fr] opacity-0 pointer-events-none"
                            : "grid-rows-[1fr] opacity-100"
                    }`}
                >
                    <div className="min-h-0 overflow-hidden">
                        <div className="flex items-center justify-between px-[10.5px] mb-1.5">
                            <button
                                type="button"
                                onClick={() => setDatasetsExpanded((prev) => !prev)}
                                className="flex items-center gap-1.5 text-[12px] font-bold tracking-wide text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                            >
                                <span>Recent Datasets</span>
                                {datasetsExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5" />
                                ) : (
                                    <ChevronRight className="w-3.5 h-3.5" />
                                )}
                            </button>

                            {onOpenUpload && (
                                <div className="w-[34px] shrink-0 flex items-center justify-center">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            onOpenUpload();
                                            onCloseMobile?.();
                                        }}
                                        title="Upload dataset"
                                        aria-label="Upload dataset"
                                        className="p-1 rounded-md text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                                    >
                                        <Plus className="w-4 h-4" strokeWidth={2.2} />
                                    </button>
                                </div>
                            )}
                        </div>

                        <div
                            className={`grid transition-[grid-template-rows,opacity] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                datasetsExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0 pointer-events-none"
                            }`}
                        >
                            <div className="min-h-0 overflow-hidden space-y-1">
                                {recentDatasets.length > 0 ? (
                                    recentDatasets.map((ds) => {
                                        const dsId = String(ds.id);
                                        const isSelected = String(selectedDatasetId) === dsId;
                                        const dsName = ds.original_filename || ds.name || "Dataset";
                                        return (
                                            <button
                                                key={dsId}
                                                type="button"
                                                onClick={() => {
                                                    onSelectDataset?.(dsId);
                                                    onTabChange?.("explorations");
                                                    onCloseMobile?.();
                                                }}
                                                title={dsName}
                                                className={`w-full flex items-center justify-between px-[10.5px] py-1.5 rounded-xl text-[13.5px] font-semibold transition-all duration-150 cursor-pointer group ${
                                                    isSelected
                                                        ? "bg-neutral-100 text-neutral-950 dark:bg-white/[0.07] dark:text-white"
                                                        : "text-neutral-600 dark:text-[#CBD5E1] hover:bg-neutral-100/80 dark:hover:bg-white/[0.05] hover:text-neutral-950 dark:hover:text-white"
                                                }`}
                                            >
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <span
                                                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border text-xs transition-colors ${
                                                            isSelected
                                                                ? "bg-sky-500/15 border-sky-500/30 text-sky-600 dark:text-[#38BDF8]"
                                                                : "bg-neutral-100 dark:bg-white/[0.06] border-neutral-200/80 dark:border-white/[0.08] text-neutral-500 dark:text-[#9CA3AF] group-hover:text-neutral-900 dark:group-hover:text-white"
                                                        }`}
                                                    >
                                                        <FileSpreadsheet className="w-3.5 h-3.5" strokeWidth={2} />
                                                    </span>
                                                    <span className="truncate">{dsName}</span>
                                                </div>
                                                {isSelected && (
                                                    <span className="w-[34px] shrink-0 inline-flex items-center justify-center">
                                                        <span className="h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-[#38BDF8]" />
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (onOpenUpload) {
                                                onOpenUpload();
                                            } else {
                                                onTabChange?.("my-datasets");
                                            }
                                            onCloseMobile?.();
                                        }}
                                        className="w-full flex items-center gap-3 px-[10.5px] py-1.5 rounded-xl text-[13.5px] font-semibold text-neutral-500 dark:text-[#9CA3AF] hover:bg-neutral-100/80 dark:hover:bg-white/[0.05] hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
                                    >
                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-dashed border-neutral-300 dark:border-white/20">
                                            <Plus className="w-3.5 h-3.5" />
                                        </span>
                                        <span className="truncate">Upload a dataset</span>
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="my-4 mx-2 border-t border-neutral-200/80 dark:border-white/[0.07]" />
                    </div>
                </div>

                {/* Secondary / Utility Navigation */}
                <div className="space-y-1.5 pb-4">
                    {utilityNavItems.map((item) => renderNavButton(item, !collapsed))}
                </div>
            </nav>
        </div>
    );

    return (
        <>
            {/* Desktop Fixed/Sticky Viewport-Height Static Sidebar */}
            <aside
                className={`hidden md:flex shrink-0 h-screen h-[100dvh] sticky top-0 border-r border-neutral-200/70 dark:border-white/[0.07] bg-white/75 dark:bg-[#07080C]/78 backdrop-blur-2xl backdrop-saturate-150 flex-col transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-20 overflow-hidden ${
                    isCollapsed ? "w-[74px]" : "w-[272px]"
                }`}
            >
                {renderSidebarBody(isCollapsed)}
            </aside>

            {/* Mobile Drawer with Backdrop */}
            {mobileOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    className="md:hidden fixed inset-0 z-50 flex animate-fade-in"
                >
                    {/* Backdrop */}
                    <div
                        onClick={onCloseMobile}
                        className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
                    />

                    {/* Drawer Panel */}
                    <div className="relative w-72 max-w-[85vw] h-full bg-white/88 dark:bg-[#07080C]/90 backdrop-blur-2xl border-r border-neutral-200/80 dark:border-white/[0.08] shadow-2xl flex flex-col z-10 animate-slide-in">
                        {renderSidebarBody(false)}
                    </div>
                </div>
            )}
        </>
    );
}
