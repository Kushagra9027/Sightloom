import React, { useState, useRef, useEffect, useMemo } from "react";
import {
    Menu,
    Search,
    Bell,
    Settings,
    LogOut,
    Database,
    Compass,
    BrainCircuit,
    FileSpreadsheet
} from "lucide-react";
import AuthThemeToggle from "../auth/AuthThemeToggle";
import UserAvatar from "../common/UserAvatar";
import HeaderSearchModal from "./HeaderSearchModal";

export default function DashboardHeader({
    activeTab = "overview",
    onTabChange,
    datasets = [],
    predictionJobs = [],
    onSelectDataset,
    user,
    isAuthenticated = false,
    onSignOut,
    onSignIn,
    onOpenMobileMenu,
    datasetName
}) {
    const [searchOpen, setSearchOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);
    const [notifSeenCount, setNotifSeenCount] = useState(() => {
        if (typeof window === "undefined") return 0;
        return Number(localStorage.getItem("sightloom_notif_seen_count") || "0");
    });

    const notifRef = useRef(null);
    const profileMenuRef = useRef(null);

    const sectionTitles = {
        overview: "Workspace Overview",
        "my-datasets": "My Datasets",
        datasets: "My Datasets",
        explorations: "Explorations",
        explorer: "Explorations",
        "ask-sightloom": "Ask Sightloom",
        "ask-datavyn": "Ask Sightloom",
        predictions: "Predictive Studio",
        activity: "Recent Activity",
        settings: "Workspace Settings"
    };

    const currentSectionName = sectionTitles[activeTab] || "Overview";

    const notifications = useMemo(() => {
        const items = [];
        datasets.slice(0, 4).forEach((ds) => {
            items.push({
                id: `ds-${ds.id}`,
                title: ds.original_filename || ds.name || "Dataset uploaded",
                subtitle: `${(ds.file_type || "CSV").toUpperCase()}${ds.row_count ? ` · ${ds.row_count.toLocaleString()} rows` : ""}`,
                type: "dataset",
                onClick: () => {
                    onSelectDataset?.(String(ds.id));
                    setNotifOpen(false);
                }
            });
        });
        predictionJobs.slice(0, 3).forEach((job) => {
            items.push({
                id: `job-${job.id}`,
                title: job.target_column ? `Prediction: ${job.target_column}` : `Prediction Job #${job.id}`,
                subtitle: `${job.status || "Queued"}${job.best_model_name ? ` · ${job.best_model_name}` : ""}`,
                type: "prediction",
                onClick: () => {
                    onTabChange?.("predictions");
                    setNotifOpen(false);
                }
            });
        });
        return items.slice(0, 6);
    }, [datasets, predictionJobs, onSelectDataset, onTabChange]);

    const hasUnreadNotifs = notifications.length > notifSeenCount;

    // Global keyboard shortcut: Ctrl+K / Cmd+K opens Spotlight Search
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                setNotifOpen(false);
                setProfileMenuOpen(false);
                setSearchOpen((prev) => !prev);
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    // Close popovers on outside click
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (notifOpen && notifRef.current && !notifRef.current.contains(e.target)) {
                setNotifOpen(false);
            }
            if (profileMenuOpen && profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
                setProfileMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, [notifOpen, profileMenuOpen]);

    const handleOpenNotifs = () => {
        const next = !notifOpen;
        setNotifOpen(next);
        setProfileMenuOpen(false);
        if (next) {
            setNotifSeenCount(notifications.length);
            try {
                localStorage.setItem("sightloom_notif_seen_count", String(notifications.length));
            } catch {
                // ignore storage failures
            }
        }
    };

    return (
        <>
            <header className="shrink-0 sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-neutral-200/70 dark:border-white/[0.07] bg-white/72 dark:bg-[#07080C]/76 px-4 sm:px-6 py-2.5 backdrop-blur-2xl backdrop-saturate-150 shadow-[inset_0_-1px_0_rgba(255,255,255,0.03)] transition-colors">
                {/* Left: Mobile hamburger & Section Breadcrumb */}
                <div className="flex items-center gap-3 min-w-0">
                    {onOpenMobileMenu && (
                        <button
                            type="button"
                            onClick={onOpenMobileMenu}
                            aria-label="Open sidebar menu"
                            className="md:hidden p-2 rounded-xl border border-neutral-200 dark:border-white/[0.1] text-neutral-600 dark:text-[#A7ADB8] hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                        >
                            <Menu className="w-4 h-4" />
                        </button>
                    )}

                    <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-medium text-neutral-400 dark:text-[#777F8C] hidden sm:inline">
                            Workspace
                        </span>
                        <span className="text-xs text-neutral-300 dark:text-neutral-700 hidden sm:inline">/</span>
                        <h1 className="text-sm sm:text-base font-bold tracking-tight text-neutral-900 dark:text-[#F7F8FA] truncate font-display heading-depth">
                            {currentSectionName}
                        </h1>

                        {(activeTab === "explorations" || activeTab === "explorer") && datasetName && (
                            <div className="hidden lg:flex items-center gap-1.5 ml-2 px-2.5 py-0.5 rounded-lg bg-neutral-100 dark:bg-white/[0.06] text-neutral-700 dark:text-[#F7F8FA] border border-neutral-200 dark:border-white/[0.08] text-xs font-semibold max-w-[200px] truncate font-mono">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                <span className="truncate">{datasetName}</span>
                            </div>
                        )}
                    </div>
                </div>

                {/* Right: Compact Utility Cluster (Search Icon, Notification Bell, Theme Toggle, User Photo Avatar) */}
                <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                    {/* Search Icon Button -> Opens Centered Spotlight Modal */}
                    <button
                        type="button"
                        onClick={() => {
                            setNotifOpen(false);
                            setProfileMenuOpen(false);
                            setSearchOpen(true);
                        }}
                        title="Search (Ctrl+K)"
                        aria-label="Open search"
                        className="inline-flex items-center justify-center h-9 w-9 rounded-full text-neutral-600 dark:text-[#C5CAD3] hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer shrink-0"
                    >
                        <Search className="w-[18px] h-[18px]" strokeWidth={2} />
                    </button>

                    {/* Notification Bell */}
                    <div className="relative flex items-center h-9 shrink-0" ref={notifRef}>
                        <button
                            type="button"
                            onClick={handleOpenNotifs}
                            title="Notifications"
                            aria-label="Notifications"
                            aria-expanded={notifOpen}
                            className="relative inline-flex items-center justify-center h-9 w-9 rounded-full text-neutral-600 dark:text-[#C5CAD3] hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                        >
                            <Bell className="w-[18px] h-[18px]" strokeWidth={2} />
                            {hasUnreadNotifs && (
                                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#08090B]" />
                            )}
                        </button>

                        {notifOpen && (
                            <div className="absolute right-0 top-full mt-2 w-80 rounded-2xl border border-white/70 dark:border-white/[0.11] bg-white/88 dark:bg-[#090B10]/88 backdrop-blur-2xl backdrop-saturate-150 p-2.5 shadow-2xl z-50 animate-auth-card">
                                <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-neutral-100 dark:border-white/[0.08]">
                                    <span className="text-xs font-bold text-neutral-900 dark:text-white">
                                        Notifications
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setNotifOpen(false);
                                            onTabChange?.("activity");
                                        }}
                                        className="text-[11px] font-semibold text-sky-600 dark:text-[#38BDF8] hover:underline cursor-pointer"
                                    >
                                        View all
                                    </button>
                                </div>

                                <div className="mt-1.5 max-h-64 overflow-y-auto space-y-1">
                                    {notifications.length === 0 ? (
                                        <div className="py-6 text-center text-xs text-neutral-500 dark:text-neutral-400">
                                            No recent dataset or model activity yet.
                                        </div>
                                    ) : (
                                        notifications.map((item) => (
                                            <button
                                                key={item.id}
                                                type="button"
                                                onClick={item.onClick}
                                                className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left hover:bg-neutral-100/80 dark:hover:bg-white/[0.06] transition cursor-pointer"
                                            >
                                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-[#38BDF8]">
                                                    {item.type === "prediction" ? (
                                                        <BrainCircuit className="w-3.5 h-3.5" />
                                                    ) : (
                                                        <FileSpreadsheet className="w-3.5 h-3.5" />
                                                    )}
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                                        {item.title}
                                                    </div>
                                                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                                                        {item.subtitle}
                                                    </div>
                                                </div>
                                            </button>
                                        ))
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Theme Toggle */}
                    <div className="flex items-center h-9 shrink-0">
                        <AuthThemeToggle className="shrink-0" />
                    </div>

                    {/* User Photo Avatar + Account Menu */}
                    {isAuthenticated ? (
                        <div className="relative flex items-center h-9 shrink-0" ref={profileMenuRef}>
                            <button
                                type="button"
                                onClick={() => {
                                    setProfileMenuOpen((prev) => !prev);
                                    setNotifOpen(false);
                                }}
                                aria-expanded={profileMenuOpen}
                                aria-label="User account menu"
                                className="relative inline-flex items-center justify-center h-9 w-9 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400/50 transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] hover:scale-110 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/20 dark:hover:shadow-black/60 active:scale-95 cursor-pointer"
                            >
                                <UserAvatar user={user} sizeClass="h-8 w-8 text-xs" />
                                <span className="absolute top-0 right-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#08090B]" />
                            </button>

                            {profileMenuOpen && (
                                <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-white/70 dark:border-white/[0.11] bg-white/88 dark:bg-[#090B10]/88 backdrop-blur-2xl backdrop-saturate-150 p-2 shadow-2xl z-50 animate-auth-card">
                                    {/* User Info Header */}
                                    <div className="px-2.5 py-2.5 border-b border-neutral-100 dark:border-white/[0.08] flex items-center gap-3">
                                        <UserAvatar user={user} sizeClass="h-10 w-10 text-sm" />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-xs font-bold text-neutral-900 dark:text-[#F7F8FA] truncate font-display">
                                                {user?.name || "Workspace Member"}
                                            </div>
                                            <div className="text-[11px] text-neutral-500 dark:text-[#A7ADB8] truncate mt-0.5 font-mono">
                                                {user?.email || "user@sightloom.ai"}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Menu Items */}
                                    <div className="py-1.5 space-y-0.5">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProfileMenuOpen(false);
                                                onTabChange?.("overview");
                                            }}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-[#D1D5DB] hover:bg-neutral-100 dark:hover:bg-white/[0.06] hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
                                        >
                                            <Compass className="w-4 h-4 text-neutral-500 dark:text-[#9CA3AF]" />
                                            <span>Overview Hub</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProfileMenuOpen(false);
                                                onTabChange?.("my-datasets");
                                            }}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-[#D1D5DB] hover:bg-neutral-100 dark:hover:bg-white/[0.06] hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
                                        >
                                            <Database className="w-4 h-4 text-neutral-500 dark:text-[#9CA3AF]" />
                                            <span>My Datasets</span>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProfileMenuOpen(false);
                                                onTabChange?.("settings");
                                            }}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-700 dark:text-[#D1D5DB] hover:bg-neutral-100 dark:hover:bg-white/[0.06] hover:text-neutral-950 dark:hover:text-white transition cursor-pointer"
                                        >
                                            <Settings className="w-4 h-4 text-neutral-500 dark:text-[#9CA3AF]" />
                                            <span>Workspace Settings</span>
                                        </button>
                                    </div>

                                    {/* Sign Out Footer */}
                                    <div className="pt-1.5 border-t border-neutral-100 dark:border-white/[0.08]">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setProfileMenuOpen(false);
                                                onSignOut?.();
                                            }}
                                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer"
                                        >
                                            <LogOut className="w-4 h-4" />
                                            <span>Sign out</span>
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={onSignIn}
                            className="rounded-full border border-neutral-300 dark:border-white/15 bg-white dark:bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-neutral-900 dark:text-white hover:bg-neutral-50 dark:hover:bg-white/[0.1] transition cursor-pointer"
                        >
                            Sign in
                        </button>
                    )}
                </div>
            </header>

            {/* Centered Spotlight Command Search Modal */}
            <HeaderSearchModal
                isOpen={searchOpen}
                onClose={() => setSearchOpen(false)}
                datasets={datasets}
                predictionJobs={predictionJobs}
                onSelectDataset={(dsId) => onSelectDataset?.(dsId)}
                onSelectTab={(tabId) => onTabChange?.(tabId)}
            />
        </>
    );
}
