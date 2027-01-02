import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense } from "react";
import {
    Database,
    Filter,
    RefreshCw,
    Download,
    Keyboard,
    Upload,
    LayoutGrid,
    Table2,
    BarChart3,
    ScatterChart,
    TrendingUp,
    GitCompare,
    ShieldCheck
} from "lucide-react";
import DatasetPickerState from "./DatasetPickerState";
import SectionErrorBoundary from "../common/SectionErrorBoundary";
import PalettePopover from "./PalettePopover";
import lazyWithRetry from "../../utils/lazyWithRetry";

const GlobalFilterDrawer = lazyWithRetry(() => import("./GlobalFilterDrawer"));
const CommandPalette = lazyWithRetry(() => import("./CommandPalette"));
const ShortcutSheetModal = lazyWithRetry(() => import("./ShortcutSheetModal"));
const HowCalculatedDrawer = lazyWithRetry(() => import("./HowCalculatedDrawer"));
const ParseWarningsDrawer = lazyWithRetry(() => import("./ParseWarningsDrawer"));
const ExplorationOverviewTab = lazyWithRetry(() => import("./ExplorationOverviewTab"));
const DataProfileTab = lazyWithRetry(() => import("./DataProfileTab"));
const DistributionsTab = lazyWithRetry(() => import("./DistributionsTab"));
const RelationshipsTab = lazyWithRetry(() => import("./RelationshipsTab"));
const TrendsTab = lazyWithRetry(() => import("./TrendsTab"));
const ComparisonsTab = lazyWithRetry(() => import("./ComparisonsTab"));
const DataQualityTab = lazyWithRetry(() => import("./DataQualityTab"));
import { useExplorationsStore } from "../../hooks/useExplorationsStore";
import { useTheme } from "../../context/ThemeContext";
import { usePalette } from "../../context/PaletteContext";
import { exportDashboardPng } from "../../utils/exportDashboardPng";
import {
    exportFilteredDataset,
    invalidateClientQueryCache,
    updateDatasetOverrides,
    uploadDataset,
    formatApiError
} from "../../services/api";
import { Button, IconButton, Popover, Select, Toast, Chip } from "../ui";

const TAB_ORDER = ["overview", "profile", "distributions", "relationships", "trends", "comparisons", "quality"];

function formatConditionChip(cond) {
    if (!cond || !cond.column) return "";
    const op = cond.operator || "in";
    if (op === "is_null" || op === "is_missing") return `${cond.column} is empty`;
    if (op === "is_not_null") return `${cond.column} is not empty`;
    if (op === "is_true") return `${cond.column} is true`;
    if (op === "is_false") return `${cond.column} is false`;
    if (op === "between") {
        return `${cond.column}: ${cond.min ?? cond.value ?? "…"} – ${cond.max ?? cond.valueTo ?? "…"}`;
    }
    if (op === "between_dates") {
        return `${cond.column}: ${cond.start ?? cond.value ?? "…"} → ${cond.end ?? cond.valueTo ?? "…"}`;
    }
    if (op === "after" || op === "on_date") {
        return `${cond.column} ${op.replace(/_/g, " ")} ${cond.start ?? cond.value ?? ""}`.trim();
    }
    if (op === "before") {
        return `${cond.column} before ${cond.end ?? cond.value ?? ""}`.trim();
    }
    const listVals = Array.isArray(cond.value) ? cond.value : Array.isArray(cond.values) ? cond.values : null;
    if (listVals && listVals.length > 0) {
        const preview = listVals.slice(0, 3).join(", ");
        const extra = listVals.length > 3 ? ` +${listVals.length - 3}` : "";
        return `${cond.column} ${op === "not_in" ? "not in" : "in"} (${preview}${extra})`;
    }
    return `${cond.column} ${op.replace(/_/g, " ")} ${cond.value ?? ""}`.trim();
}

export default function ExplorationsWorkspace({
    datasets = [],
    selectedId = "",
    onSelectDataset,
    profile,
    advancedEda,
    insightsData,
    loading = false,
    profileProgress = null,
    onRefresh,
    onOpenUpload,
    onAskFollowUp
}) {
    const { toggleTheme } = useTheme();
    const { activePalette } = usePalette();
    const store = useExplorationsStore(selectedId);
    const {
        activeTab,
        setActiveTab,
        filters,
        setFilters,
        filterLogic,
        setFilterLogic,
        filterConditions,
        setFilterConditions,
        crossFilter,
        setCrossFilter,
        toggleCrossFilter,
        combinedFilters,
        selectedMeasure,
        aggregation,
        granularity,
        clearAllFilters,
        undoClearFilters,
        canUndoClear,
        resetForDatasetSwitch,
        filteredRowCount,
        setFilteredRowCount,
        kpiOverrides,
        updateKpiOverride,
        cleaningSteps,
        activeCleaningSteps,
        addCleaningStep,
        toggleCleaningStep,
        removeCleaningStep,
        undoCleaning,
        redoCleaning,
        canUndoCleaning,
        canRedoCleaning
    } = store;

    const [visitedTabs, setVisitedTabs] = useState(() => new Set([activeTab || "overview"]));
    const [exporting, setExporting] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
    const [isPaletteOpen, setIsPaletteOpen] = useState(false);
    const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
    const [jumpColumn, setJumpColumn] = useState(null);
    const [calcDrawerSpec, setCalcDrawerSpec] = useState(null);
    const [isScrolled, setIsScrolled] = useState(false);

    const workspaceRef = useRef(null);
    const sentinelRef = useRef(null);
    const chromeRef = useRef(null);
    const abortControllerRef = useRef(null);

    // Measure sticky chrome height -> --chrome-h
    useEffect(() => {
        const el = chromeRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        const ro = new ResizeObserver((entries) => {
            const h = Math.ceil(entries[0]?.contentRect?.height || 0);
            if (h > 0) document.documentElement.style.setProperty("--chrome-h", `${h}px`);
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // IntersectionObserver on 1px sentinel inside scroll container
    useEffect(() => {
        const sentinel = sentinelRef.current;
        if (!sentinel || typeof IntersectionObserver === "undefined") return;
        const scrollParent = sentinel.closest("main") || null;
        const io = new IntersectionObserver(
            ([entry]) => setIsScrolled(!entry.isIntersecting),
            { root: scrollParent, threshold: 0 }
        );
        io.observe(sentinel);
        return () => io.disconnect();
    }, []);
    const [toast, setToast] = useState(null); // { tone, message, showUndo }
    const [headerHidden, setHeaderHidden] = useState(false);
    const [isWarningsOpen, setIsWarningsOpen] = useState(false);
    const [resolvedWarningIds, setResolvedWarningIds] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem("sightloom_resolved_warnings") || "{}");
        } catch {
            return {};
        }
    });
    const hasUnresolvedWarnings =
        profile?.parse_warnings?.length > 0 &&
        !profile?.overrides?.parse_warnings_resolved &&
        !resolvedWarningIds[String(selectedId)];

    // Smart auto-hide sticky header on scroll down, reveal on scroll up
    useEffect(() => {
        const sentinel = sentinelRef.current;
        const scrollEl = sentinel?.closest("main") || window;
        const getScrollTop = () =>
            scrollEl === window ? window.scrollY : scrollEl.scrollTop;

        let lastY = getScrollTop();
        let ticking = false;

        const onScroll = () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => {
                const y = getScrollTop();
                const delta = y - lastY;
                if (y <= 56) {
                    setHeaderHidden(false);
                } else if (delta > 14) {
                    setHeaderHidden(true);
                } else if (delta < -10) {
                    setHeaderHidden(false);
                }
                lastY = y;
                ticking = false;
            });
        };

        scrollEl.addEventListener("scroll", onScroll, { passive: true });
        return () => scrollEl.removeEventListener("scroll", onScroll);
    }, []);
    const [lastUpdatedAt, setLastUpdatedAt] = useState(() => Date.now());
    const [secondsAgo, setSecondsAgo] = useState(0);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(null);

    // Tick freshness every 15s using Intl.RelativeTimeFormat
    useEffect(() => {
        if (profile) setLastUpdatedAt(Date.now());
    }, [profile]);

    useEffect(() => {
        const id = setInterval(() => {
            setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastUpdatedAt) / 1000)));
        }, 15000);
        return () => clearInterval(id);
    }, [lastUpdatedAt]);

    const showToast = useCallback((message, tone = "neutral", showUndo = false) => {
        setToast({ message, tone, showUndo });
        setTimeout(() => {
            setToast((curr) => (curr?.message === message ? null : curr));
        }, 4500);
    }, []);

    const handleApplyTabFilter = useCallback(
        (col, val) => {
            if (val && typeof val === "object" && !Array.isArray(val)) {
                setFilters((prev) => ({ ...prev, [col]: val }));
                showToast(`Applied range filter on ${col}`, "success");
            } else {
                toggleCrossFilter(col, Array.isArray(val) ? val[0] : val, false);
            }
        },
        [setFilters, toggleCrossFilter, showToast]
    );

    const handleTabChange = useCallback(
        (tab) => {
            setActiveTab(tab);
            setVisitedTabs((prev) => {
                if (prev.has(tab)) return prev;
                const next = new Set(prev);
                next.add(tab);
                return next;
            });
        },
        [setActiveTab]
    );

    const handleProfileQuickAction = useCallback(
        (actionType, col) => {
            if (!col?.column) return;
            if (actionType === "filter_by") {
                setIsFilterDrawerOpen(true);
            } else if (actionType === "use_as_measure") {
                store.setSelectedMeasure(col.column);
                handleTabChange("overview");
                showToast(`Primary measure set to ${col.column}`, "success");
            } else if (actionType === "group_by") {
                handleTabChange("comparisons");
                showToast(`Switched to Comparisons for ${col.column}`, "neutral");
            }
        },
        [store, handleTabChange, showToast]
    );

    const handleSelectDataset = useCallback(
        (newId) => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            abortControllerRef.current = new AbortController();
            resetForDatasetSwitch();
            setVisitedTabs(new Set(["overview"]));
            invalidateClientQueryCache();
            onSelectDataset?.(newId);
        },
        [onSelectDataset, resetForDatasetSwitch]
    );

    const activeDataset = useMemo(
        () => datasets.find((d) => String(d.id) === String(selectedId)) || null,
        [datasets, selectedId]
    );

    const datasetName = activeDataset?.original_filename || activeDataset?.name || (selectedId ? `Dataset #${selectedId}` : "");
    const cleanSlug = (datasetName || "dataset").replace(/\.[^/.]+$/, "").replace(/[^a-zA-Z0-9_-]/g, "_");
    const rowCount = activeDataset?.row_count ?? profile?.overview?.total_rows ?? null;
    const colCount = activeDataset?.column_count ?? profile?.overview?.total_columns ?? profile?.columns?.length ?? null;

    const hasTemporal = useMemo(() => {
        if (!profile?.columns) return false;
        return profile.columns.some((c) => c.semantic_type === "temporal" || c.semantic_type === "datetime" || c.role === "date");
    }, [profile]);

    const flatFilterEntries = useMemo(
        () => Object.entries(combinedFilters || {}).filter(([k]) => k !== "__logic" && k !== "__conditions"),
        [combinedFilters]
    );

    const activeFilterCount = useMemo(() => {
        const flatCount = flatFilterEntries.reduce((count, [, val]) => {
            if (Array.isArray(val)) return count + val.length;
            if (val && typeof val === "object" && (val.min != null || val.max != null || val.start != null || val.end != null)) return count + 1;
            if (val != null && val !== "") return count + 1;
            return count;
        }, 0);
        return (filterConditions?.length || 0) + flatCount;
    }, [flatFilterEntries, filterConditions]);

    const handleRemoveCondition = useCallback(
        (condId) => {
            setFilterConditions((prev) => prev.filter((c) => c.id !== condId));
        },
        [setFilterConditions]
    );

    const handleRemoveFilter = useCallback(
        (column, specificVal = null) => {
            if (crossFilter?.column === column) {
                if (specificVal == null) setCrossFilter(null);
                else {
                    const rem = crossFilter.values.filter((v) => v !== specificVal);
                    setCrossFilter(rem.length > 0 ? { column, values: rem } : null);
                }
            }
            setFilters((prev) => {
                const updated = { ...prev };
                if (specificVal != null && Array.isArray(updated[column])) {
                    const nextArr = updated[column].filter((v) => v !== specificVal);
                    if (nextArr.length === 0) delete updated[column];
                    else updated[column] = nextArr;
                } else {
                    delete updated[column];
                }
                return updated;
            });
        },
        [crossFilter, setCrossFilter, setFilters]
    );

    const handleClearAllWithUndo = useCallback(() => {
        clearAllFilters();
        showToast("Cleared all filters", "neutral", true);
    }, [clearAllFilters, showToast]);

    const handleRefreshClick = useCallback(async () => {
        if (refreshing || loading || !selectedId) return;
        setRefreshing(true);
        try {
            invalidateClientQueryCache(selectedId);
            const res = await onRefresh?.(true);
            if (res && res.ok === false) {
                throw res.error || new Error("Failed to refresh dataset profile");
            }
            setLastUpdatedAt(Date.now());
            setSecondsAgo(0);
            showToast("Dataset profile & metrics refreshed", "success");
        } catch {
            showToast("Failed to refresh dataset profile — kept last valid data", "danger");
        } finally {
            setRefreshing(false);
        }
    }, [refreshing, loading, selectedId, onRefresh, showToast]);

    // Export handlers: CSV (filtered rows), JSON snapshot, Dashboard PNG, Copy link
    const buildExportFilename = useCallback(
        (ext) => `${cleanSlug}-${activeTab}-${new Date().toISOString().slice(0, 10)}.${ext}`,
        [cleanSlug, activeTab]
    );

    const handleExportCSV = useCallback(async () => {
        if (!selectedId || exporting) return;
        setExporting(true);
        try {
            const res = await exportFilteredDataset(selectedId, {
                filters: combinedFilters,
                filterLogic,
                conditions: filterConditions
            });
            const blob = new Blob([res.data], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", buildExportFilename("csv"));
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            const filteredHdr = res.headers?.["x-filtered-row-count"];
            showToast(
                filteredHdr != null
                    ? `Exported ${Number(filteredHdr).toLocaleString()} filtered CSV rows`
                    : "Exported filtered CSV",
                "success"
            );
        } catch {
            showToast("CSV export failed", "danger");
        } finally {
            setExporting(false);
        }
    }, [selectedId, exporting, combinedFilters, filterLogic, filterConditions, buildExportFilename, showToast]);

    const handleExportJSON = useCallback(() => {
        try {
            const payload = {
                schemaVersion: 1,
                datasetId: selectedId,
                datasetName,
                exportedAt: new Date().toISOString(),
                activeTab,
                paletteId: activePalette?.id || "sightloom-default",
                filterLogic,
                activeConditions: filterConditions,
                crossFilter,
                viewState: { selectedMeasure, aggregation, granularity },
                rowCounts: {
                    filtered: activeFilterCount > 0 ? filteredRowCount : rowCount,
                    total: rowCount
                },
                profileSummary: profile?.overview || null,
                columns: (profile?.columns || []).map((c) => ({
                    column: c.column,
                    semantic_type: c.semantic_type,
                    role: c.role,
                    missing_pct: c.missing_pct,
                    distinct_count: c.distinct_count
                }))
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.setAttribute("download", buildExportFilename("json"));
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            showToast("Exported JSON snapshot", "success");
        } catch {
            showToast("JSON snapshot export failed", "danger");
        }
    }, [
        selectedId,
        datasetName,
        activeTab,
        activePalette,
        filterLogic,
        filterConditions,
        crossFilter,
        selectedMeasure,
        aggregation,
        granularity,
        activeFilterCount,
        filteredRowCount,
        rowCount,
        profile,
        buildExportFilename,
        showToast
    ]);

    const handleExportPNG = useCallback(async () => {
        if (exporting) return;
        setExporting(true);
        try {
            const filterSummary =
                activeFilterCount > 0
                    ? `${activeFilterCount} filter(s) (${filterLogic})`
                    : "All rows";
            const { blob, width, height } = await exportDashboardPng({
                containerEl: workspaceRef.current,
                datasetName,
                activeTab,
                filterSummary,
                paletteName: activePalette?.name || ""
            });
            const pngUrl = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = pngUrl;
            link.setAttribute("download", buildExportFilename("png"));
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(pngUrl);
            showToast(`Exported PNG dashboard (${width}×${height})`, "success");
        } catch (err) {
            showToast(err?.message || "PNG export failed", "danger");
        } finally {
            setExporting(false);
        }
    }, [exporting, activeFilterCount, filterLogic, datasetName, activeTab, activePalette, buildExportFilename, showToast]);

    const handleCopyLink = useCallback(async () => {
        try {
            if (!navigator.clipboard?.writeText) {
                throw new Error("Clipboard unavailable");
            }
            await navigator.clipboard.writeText(window.location.href);
            showToast("Copied shareable link to this view", "success");
        } catch {
            showToast("Could not access clipboard — copy URL from the address bar", "warning");
        }
    }, [showToast]);

    // Unified keyboard shortcuts handler
    useEffect(() => {
        const onKeyDown = (e) => {
            const tag = (e.target?.tagName || "").toLowerCase();
            const isTyping = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;
            const mod = e.metaKey || e.ctrlKey;
            const k = e.key.toLowerCase();

            if (mod && k === "k") {
                e.preventDefault();
                setIsPaletteOpen((o) => !o);
                return;
            }
            if (mod && e.shiftKey && k === "u") {
                e.preventDefault();
                onOpenUpload?.();
                return;
            }
            if (mod && !e.shiftKey && k === "e") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("sightloom:toggle-export"));
                return;
            }
            if (mod && e.shiftKey && k === "f") {
                e.preventDefault();
                setIsFilterDrawerOpen(true);
                return;
            }
            if (e.key === "Escape") {
                if (isShortcutsOpen) setIsShortcutsOpen(false);
                else if (isFilterDrawerOpen) setIsFilterDrawerOpen(false);
                else if (isPaletteOpen) setIsPaletteOpen(false);
                else if (crossFilter) {
                    setCrossFilter(null);
                    showToast("Cleared cross-filter", "neutral");
                }
                return;
            }
            if (isTyping || mod || e.altKey) return;

            if (e.key === "/") {
                e.preventDefault();
                setIsPaletteOpen(true);
            } else if (k === "f") {
                e.preventDefault();
                setIsFilterDrawerOpen(true);
            } else if (k === "r") {
                e.preventDefault();
                handleRefreshClick();
            } else if (k === "e") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("sightloom:toggle-export"));
            } else if (k === "p") {
                e.preventDefault();
                window.dispatchEvent(new CustomEvent("sightloom:toggle-palette"));
            } else if (e.key === "?") {
                e.preventDefault();
                setIsShortcutsOpen((o) => !o);
            } else if (/^[1-7]$/.test(e.key)) {
                const targetTab = TAB_ORDER[Number(e.key) - 1];
                if (targetTab) {
                    e.preventDefault();
                    handleTabChange(targetTab);
                }
            }
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [
        isPaletteOpen,
        isShortcutsOpen,
        isFilterDrawerOpen,
        crossFilter,
        setCrossFilter,
        handleTabChange,
        handleRefreshClick,
        onOpenUpload,
        showToast
    ]);

    // Drag-and-drop upload anywhere on page
    const handleDropFile = async (e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        const workspaceId = activeDataset?.workspace_id || 1;
        setUploadProgress(15);
        try {
            const formData = new FormData();
            formData.append("file", file);
            const res = await uploadDataset(workspaceId, formData, (evt) => {
                if (evt.total) setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
            });
            setUploadProgress(null);
            const newId = res.data?.id;
            showToast(`Uploaded ${file.name}`, "success");
            await onRefresh?.();
            if (newId) handleSelectDataset(String(newId));
        } catch (err) {
            setUploadProgress(null);
            showToast(formatApiError(err, "Upload failed"), "danger");
        }
    };

    if (!selectedId) {
        return (
            <DatasetPickerState
                datasets={datasets}
                onSelectDataset={handleSelectDataset}
                onOpenUpload={onOpenUpload}
            />
        );
    }

    const updatedLabel = (() => {
        if (secondsAgo < 10) return "Just now";
        try {
            const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
            if (secondsAgo < 60) return rtf.format(-secondsAgo, "second");
            const mins = Math.floor(secondsAgo / 60);
            if (mins < 60) return rtf.format(-mins, "minute");
            const hrs = Math.floor(mins / 60);
            if (hrs < 24) return rtf.format(-hrs, "hour");
            return rtf.format(-Math.floor(hrs / 24), "day");
        } catch {
            return `${secondsAgo}s ago`;
        }
    })();

    return (
        <div
            ref={workspaceRef}
            onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingFile(true);
            }}
            onDragLeave={(e) => {
                if (e.currentTarget === e.target) setIsDraggingFile(false);
            }}
            onDrop={handleDropFile}
            className="max-w-[1600px] mx-auto w-full space-y-3 relative overflow-x-clip"
        >
            {/* 1px scroll sentinel for sticky chrome border & compact state */}
            <div ref={sentinelRef} className="h-px w-full pointer-events-none" aria-hidden="true" />
            {/* Live region for screen-reader filter & toast announcements */}
            <div aria-live="polite" className="sr-only">
                {toast?.message ? String(toast.message) : ""}
                {activeFilterCount > 0 ? ` ${activeFilterCount} active filters.` : ""}
            </div>
            {/* Drag-and-drop overlay */}
            {isDraggingFile && (
                <div
                    style={{ zIndex: "var(--z-modal)" }}
                    className="fixed inset-0 bg-black/50 flex items-center justify-center p-6 pointer-events-none"
                >
                    <div className="p-8 rounded-[var(--radius-xl)] bg-[var(--surface)] border-2 border-dashed border-[var(--accent)] text-center space-y-2">
                        <Upload size={28} strokeWidth={1.5} className="mx-auto text-[var(--accent)]" />
                        <p className="text-sm font-semibold text-[var(--text)]">Drop dataset file to upload</p>
                        <p className="text-xs text-[var(--text-muted)]">CSV, TSV, XLSX, JSON, or Parquet</p>
                    </div>
                </div>
            )}

            {uploadProgress != null && (
                <div className="p-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] space-y-1.5">
                    <div className="flex justify-between text-xs text-[var(--text-muted)]">
                        <span>Uploading dataset...</span>
                        <span className="font-mono tabular-nums">{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded bg-[var(--surface-raised)] overflow-hidden">
                        <div className="h-full bg-[var(--accent)] transition-all" style={{ width: `${uploadProgress}%` }} />
                    </div>
                </div>
            )}

            {/* Compact Single Glass Header */}
            <div
                ref={chromeRef}
                style={{
                    zIndex: 45,
                    transform: headerHidden ? "translate3d(0, -110%, 0)" : "translate3d(0, 0, 0)",
                    opacity: headerHidden ? 0 : 1,
                    transition:
                        "transform 380ms cubic-bezier(0.32, 0.72, 0, 1), opacity 320ms cubic-bezier(0.32, 0.72, 0, 1)",
                    willChange: "transform, opacity",
                }}
                className={`sticky top-0 -mx-4 sm:-mx-6 md:-mx-8 px-4 sm:px-6 md:px-8 pt-1.5 pb-1 space-y-1.5 ${
                    headerHidden ? "pointer-events-none" : ""
                }`}
            >
                <div
                    style={{
                        backgroundColor: "color-mix(in srgb, var(--surface) 92%, transparent)",
                        backdropFilter: "blur(24px) saturate(180%)",
                        WebkitBackdropFilter: "blur(24px) saturate(180%)",
                    }}
                    className="relative rounded-[20px] border border-neutral-200/60 dark:border-white/[0.09] shadow-[0_12px_36px_rgba(15,23,42,0.10),inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.10)] px-3 py-1.5 transition-all"
                >
                    {/* Clipped decorative ultra-soft refraction glow (no harsh white edge) */}
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[20px]">
                        <div className="absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                        <div className="absolute -top-12 left-4 h-24 w-52 rounded-full bg-[var(--accent)]/12 blur-3xl" />
                    </div>
                    <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                        {/* Left: Dataset Switcher & Refined Typographic Metadata Strip */}
                        <div className="flex flex-wrap items-center gap-3 min-w-0">
                            <div className="flex items-center gap-2.5 min-w-0">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center text-[var(--accent)] drop-shadow-[0_0_10px_color-mix(in_srgb,var(--accent)_55%,transparent)] transition-transform duration-200 hover:scale-110">
                                    <Database size={18} strokeWidth={1.75} />
                                </span>
                                <Select
                                    size="sm"
                                    value={String(selectedId)}
                                    onChange={(e) => handleSelectDataset(e.target.value)}
                                    aria-label="Select dataset"
                                    className="max-w-[270px] truncate text-[13px] font-semibold tracking-[-0.015em]"
                                >
                                    {datasets.map((ds) => (
                                        <option key={ds.id} value={String(ds.id)}>
                                            {ds.original_filename || ds.name}
                                        </option>
                                    ))}
                                </Select>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[12px] tracking-[-0.01em] tabular-nums text-[var(--text-muted)]">
                                {rowCount != null && (
                                    <span className="font-medium text-[var(--text)]/85">
                                        {activeFilterCount > 0 && filteredRowCount != null
                                            ? `${filteredRowCount.toLocaleString()} / ${rowCount.toLocaleString()} rows`
                                            : `${rowCount.toLocaleString()} rows`}
                                    </span>
                                )}
                                {rowCount != null && colCount != null && (
                                    <span className="text-[var(--text-faint)]/60" aria-hidden="true">&middot;</span>
                                )}
                                {colCount != null && (
                                    <button
                                        type="button"
                                        onClick={() => handleTabChange("profile")}
                                        title="Open Data Profile"
                                        aria-label="Open Data Profile"
                                        className="font-medium text-[var(--text-muted)] hover:text-[var(--accent)] cursor-pointer transition-colors"
                                    >
                                        {colCount.toLocaleString()} cols
                                    </button>
                                )}
                                {(() => {
                                    const hRaw =
                                        profile?.health?.score ??
                                        profile?.overview?.health_score ??
                                        profile?.health_score ??
                                        advancedEda?.data_quality?.health_score ??
                                        advancedEda?.data_quality?.overall_score ??
                                        profile?.quality_score;
                                    if (hRaw == null || Number.isNaN(Number(hRaw))) return null;
                                    const hVal = Math.round(Number(hRaw));
                                    const textTone =
                                        hVal >= 85
                                            ? "text-emerald-600 dark:text-emerald-400"
                                            : hVal >= 65
                                                ? "text-amber-600 dark:text-amber-400"
                                                : "text-rose-600 dark:text-rose-400";
                                    const dotTone =
                                        hVal >= 85
                                            ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]"
                                            : hVal >= 65
                                                ? "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.7)]"
                                                : "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)]";
                                    return (
                                        <>
                                            <span className="text-[var(--text-faint)]/60" aria-hidden="true">&middot;</span>
                                            <button
                                                type="button"
                                                onClick={() => handleTabChange("quality")}
                                                title="Open Data Quality"
                                                className={`inline-flex items-center gap-1.5 font-semibold cursor-pointer transition-opacity hover:opacity-80 ${textTone}`}
                                            >
                                                <span className={`h-1.5 w-1.5 rounded-full animate-pulse ${dotTone}`} />
                                                <span>Health {hVal}%</span>
                                            </button>
                                        </>
                                    );
                                })()}
                            </div>
                        </div>

                        {/* Right: Actions (no duplicate theme toggle or search; top bar owns both) */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="hidden lg:block h-4 w-px bg-neutral-300/60 dark:bg-white/[0.10] mr-0.5" aria-hidden="true" />
                            <span
                                className="text-[11.5px] tracking-[-0.01em] text-[var(--text-faint)] hidden xl:inline tabular-nums"
                                title={`Last refreshed: ${new Date(lastUpdatedAt).toLocaleString()}`}
                            >
                                {updatedLabel}
                            </span>

                            {hasUnresolvedWarnings && (
                                <button
                                    type="button"
                                    onClick={() => setIsWarningsOpen(true)}
                                    title={`${profile.parse_warnings.length} parse warnings — click to inspect & fix`}
                                    aria-label={`Open ${profile.parse_warnings.length} parse warnings`}
                                    className="h-7 px-1.5 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-transform duration-150 hover:scale-105 tabular-nums bg-transparent border-0"
                                >
                                    <span className="relative flex h-2 w-2 shrink-0">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-65" />
                                        <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.85)]" />
                                    </span>
                                    <span className="warn-red-live">{profile.parse_warnings.length}</span>
                                </button>
                            )}

                            <PalettePopover onNotify={showToast} />

                            <Button
                                size="sm"
                                variant={activeFilterCount > 0 ? "primary" : "secondary"}
                                icon={<Filter size={14} strokeWidth={1.5} />}
                                onClick={() => setIsFilterDrawerOpen(true)}
                            >
                                <span>Filters</span>
                                {activeFilterCount > 0 && (
                                    <span className="ml-0.5 font-mono tabular-nums">({activeFilterCount})</span>
                                )}
                            </Button>

                            <IconButton
                                label="Refresh dataset profile (R)"
                                size="sm"
                                loading={loading || refreshing}
                                onClick={handleRefreshClick}
                            >
                                <RefreshCw size={16} strokeWidth={1.5} />
                            </IconButton>

                            <Popover
                                toggleEvent="sightloom:toggle-export"
                                trigger={
                                    <Button size="sm" variant="secondary" loading={exporting} icon={<Download size={14} strokeWidth={1.5} />}>
                                        Export
                                    </Button>
                                }
                            >
                                {(close) => (
                                    <div className="w-52 space-y-1">
                                        <button
                                            type="button"
                                            onClick={() => { close(); handleExportCSV(); }}
                                            className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[var(--surface-hover)] text-xs cursor-pointer"
                                        >
                                            CSV (filtered rows)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { close(); handleExportJSON(); }}
                                            className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[var(--surface-hover)] text-xs cursor-pointer"
                                        >
                                            JSON snapshot
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { close(); handleExportPNG(); }}
                                            className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[var(--surface-hover)] text-xs cursor-pointer"
                                        >
                                            PNG of dashboard
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                close();
                                                handleCopyLink();
                                            }}
                                            className="w-full text-left px-2.5 py-1.5 rounded hover:bg-[var(--surface-hover)] text-xs cursor-pointer border-t border-[var(--border)] mt-1 pt-2"
                                        >
                                            Copy link to this view
                                        </button>
                                    </div>
                                )}
                            </Popover>

                            <IconButton label="Keyboard shortcuts (?)" size="sm" onClick={() => setIsShortcutsOpen(true)}>
                                <Keyboard size={16} strokeWidth={1.5} />
                            </IconButton>
                        </div>
                    </div>

                    {/* Header detection banner */}
                    {profile?.header_info &&
                        profile.header_info.confidence < 0.62 &&
                        !profile?.overrides?.header_banner_dismissed && (
                            <div className="px-3.5 py-2.5 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface-raised)] flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="text-[var(--text)]">
                                    Couldn&apos;t confirm a header row. Using generated column names.
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                    <Button size="sm" variant="secondary" onClick={() => handleTabChange("profile")}>
                                        Edit names
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="primary"
                                        onClick={async () => {
                                            await updateDatasetOverrides(selectedId, { use_first_row_as_header: true });
                                            onRefresh?.();
                                        }}
                                    >
                                        Use first row as header
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        onClick={async () => {
                                            await updateDatasetOverrides(selectedId, { header_banner_dismissed: true });
                                            onRefresh?.();
                                        }}
                                    >
                                        Dismiss
                                    </Button>
                                </div>
                            </div>
                        )}

                    {/* Multi-sheet selector */}
                    {profile?.sheets?.length > 1 && (
                        <div className="flex items-center gap-2 text-xs">
                            <span className="text-[var(--text-muted)]">Sheet:</span>
                            <Select
                                size="sm"
                                value={profile.selected_sheet || profile.sheets[0]}
                                onChange={async (e) => {
                                    await updateDatasetOverrides(selectedId, { selected_sheet: e.target.value });
                                    onRefresh?.();
                                }}
                            >
                                {profile.sheets.map((s) => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </Select>
                        </div>
                    )}

                    {/* Parse warnings moved to subtle inline header popover for razor-slim single-row chrome */}

                    {/* Active Filter & Cross-Filter Chips */}
                    {activeFilterCount > 0 && (
                        <div className="pt-2.5 border-t border-[var(--border)] flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-medium text-[var(--text-muted)]">
                                Active Filters:
                            </span>
                            {filterConditions.length > 1 && (
                                <button
                                    type="button"
                                    onClick={() => setFilterLogic(filterLogic === "AND" ? "OR" : "AND")}
                                    className="px-2 py-0.5 rounded-[var(--radius-sm)] bg-[var(--accent-subtle)] text-[var(--accent)] text-[10px] font-mono font-semibold cursor-pointer hover:opacity-80"
                                    title="Click to toggle AND / OR logic"
                                >
                                    {filterLogic}
                                </button>
                            )}

                            {filterConditions.map((cond) => (
                                <Chip key={cond.id} active onRemove={() => handleRemoveCondition(cond.id)}>
                                    {formatConditionChip(cond)}
                                </Chip>
                            ))}

                            {flatFilterEntries.map(([col, val]) => {
                                if (Array.isArray(val)) {
                                    return val.map((item) => (
                                        <Chip key={`${col}-${item}`} active onRemove={() => handleRemoveFilter(col, item)}>
                                            {col} = {item}
                                        </Chip>
                                    ));
                                }
                                if (val && typeof val === "object") {
                                    const rangeText =
                                        val.min != null && val.max != null
                                            ? `${val.min} – ${val.max}`
                                            : val.start != null && val.end != null
                                                ? `${val.start} → ${val.end}`
                                                : JSON.stringify(val);
                                    return (
                                        <Chip key={col} active onRemove={() => handleRemoveFilter(col)}>
                                            {col}: {rangeText}
                                        </Chip>
                                    );
                                }
                                return (
                                    <Chip key={col} active onRemove={() => handleRemoveFilter(col)}>
                                        {col}: {String(val)}
                                    </Chip>
                                );
                            })}

                            <Button size="sm" variant="ghost" onClick={handleClearAllWithUndo}>
                                Clear all
                            </Button>
                        </div>
                    )}
                </div>

                {/* Tablet & Mobile (<1024px): Horizontally scrolling glass section bar */}
                <nav
                    aria-label="Exploration sections"
                    className="flex min-[1024px]:hidden items-center gap-1 overflow-x-auto overflow-y-hidden no-scrollbar rounded-2xl border border-white/75 dark:border-white/[0.09] bg-white/78 dark:bg-[rgba(14,18,28,0.82)] backdrop-blur-[20px] backdrop-saturate-[180%] shadow-[0_6px_20px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.88)] p-1 text-xs"
                >
                    {[
                        { id: "overview", label: "Overview", Icon: LayoutGrid },
                        { id: "profile", label: "Data Profile", Icon: Table2 },
                        { id: "distributions", label: "Distributions", Icon: BarChart3 },
                        { id: "relationships", label: "Relationships", Icon: ScatterChart },
                        { id: "trends", label: "Trends", Icon: TrendingUp, dot: hasTemporal },
                        { id: "comparisons", label: "Comparisons", Icon: GitCompare },
                        { id: "quality", label: "Data Quality", Icon: ShieldCheck }
                    ].map((t) => {
                        const isAct = activeTab === t.id;
                        const TabIcon = t.Icon;
                        return (
                            <button
                                key={t.id}
                                type="button"
                                onClick={() => handleTabChange(t.id)}
                                className={`min-h-[38px] px-3 py-1.5 rounded-lg font-medium whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-all ${isAct
                                    ? "bg-[var(--accent)]/15 text-[var(--text)] ring-1 ring-[var(--accent)]/35 font-semibold"
                                    : "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-neutral-200/50 dark:hover:bg-white/[0.05]"
                                    }`}
                            >
                                <TabIcon size={13} strokeWidth={1.7} />
                                <span>{t.label}</span>
                                {t.dot && <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />}
                            </button>
                        );
                    })}
                </nav>
            </div>

            {/* Active Tab Content + Desktop Floating Right Glass Dock */}
            <div className="flex items-start gap-3.5 w-full min-w-0">
                <div className="flex-1 min-w-0">
            {loading && !profile ? (
                <div className="py-20 flex flex-col items-center justify-center text-xs text-[var(--text-muted)] space-y-3 max-w-md mx-auto">
                    <div className="w-6 h-6 rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)] animate-spin" />
                    {profileProgress ? (
                        <div className="w-full space-y-2 text-center">
                            <div className="flex items-center justify-between text-[11px] font-mono">
                                <span className="truncate pr-2">{profileProgress.stage || "Profiling dataset..."}</span>
                                <span className="tabular-nums font-semibold text-[var(--text)]">{profileProgress.progress}%</span>
                            </div>
                            <div
                                role="progressbar"
                                aria-valuenow={profileProgress.progress}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                className="h-2 w-full rounded-full bg-neutral-200/70 dark:bg-white/[0.08] overflow-hidden"
                            >
                                <div
                                    className="h-full rounded-full bg-gradient-to-r from-blue-500 to-sky-400 transition-all duration-300"
                                    style={{ width: `${Math.max(8, Math.min(100, profileProgress.progress || 0))}%` }}
                                />
                            </div>
                        </div>
                    ) : (
                        <span>Loading dataset profile...</span>
                    )}
                </div>
            ) : (
                <div className="relative w-full">
                    {visitedTabs.has("overview") && (
                        <div className={activeTab === "overview" ? "block" : "hidden"}>
                            <Suspense
                                fallback={
                                    <div className="min-h-[420px] rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                                        Loading overview...
                                    </div>
                                }
                            >
                                <SectionErrorBoundary label="Overview" resetKey={`overview-${selectedId}`}>
                                    <ExplorationOverviewTab
                                        datasetId={selectedId}
                                        profile={profile}
                                        advancedEda={advancedEda}
                                        insightsData={insightsData}
                                        activeFilters={combinedFilters}
                                        crossFilter={crossFilter}
                                        onCrossFilter={toggleCrossFilter}
                                        onApplyFilter={(col, val) => toggleCrossFilter(col, Array.isArray(val) ? val[0] : val, false)}
                                        onClearFilters={handleClearAllWithUndo}
                                        onFilteredRowCountChange={setFilteredRowCount}
                                        kpiOverrides={kpiOverrides}
                                        onUpdateKpiOverride={updateKpiOverride}
                                        onNavigateTab={handleTabChange}
                                        onAskFollowUp={onAskFollowUp}
                                        onNotify={showToast}
                                    />
                                </SectionErrorBoundary>
                            </Suspense>
                        </div>
                    )}

                    <Suspense
                        fallback={
                            <div className="min-h-[420px] rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                                Loading view...
                            </div>
                        }
                    >
                        {visitedTabs.has("profile") && (
                            <div className={activeTab === "profile" ? "block" : "hidden"}>
                                <SectionErrorBoundary label="Data Profile" resetKey={`profile-${selectedId}`}>
                                    <DataProfileTab
                                        datasetId={selectedId}
                                        profile={profile}
                                        initialHighlightCol={jumpColumn}
                                        filters={combinedFilters}
                                        cleaningSteps={activeCleaningSteps}
                                        filteredRowCount={filteredRowCount}
                                        onQuickAction={handleProfileQuickAction}
                                        onOpenCalculation={setCalcDrawerSpec}
                                        onRefresh={onRefresh}
                                    />
                                </SectionErrorBoundary>
                            </div>
                        )}

                        {visitedTabs.has("distributions") && (
                            <div className={activeTab === "distributions" ? "block" : "hidden"}>
                                <SectionErrorBoundary label="Distributions" resetKey={`distributions-${selectedId}`}>
                                    <DistributionsTab
                                        datasetId={selectedId}
                                        profile={profile}
                                        advancedEda={advancedEda}
                                        activeFilters={combinedFilters}
                                        cleaningSteps={activeCleaningSteps}
                                        filteredRowCount={filteredRowCount}
                                        onApplyFilter={handleApplyTabFilter}
                                        onOpenCalculation={setCalcDrawerSpec}
                                        onRefresh={onRefresh}
                                    />
                                </SectionErrorBoundary>
                            </div>
                        )}

                        {visitedTabs.has("relationships") && (
                            <div className={activeTab === "relationships" ? "block" : "hidden"}>
                                <SectionErrorBoundary label="Relationships" resetKey={`relationships-${selectedId}`}>
                                    <RelationshipsTab
                                        datasetId={selectedId}
                                        profile={profile}
                                        advancedEda={advancedEda}
                                        activeFilters={combinedFilters}
                                        cleaningSteps={activeCleaningSteps}
                                        filteredRowCount={filteredRowCount}
                                        onApplyFilter={handleApplyTabFilter}
                                        onNavigateTab={handleTabChange}
                                        onOpenCalculation={setCalcDrawerSpec}
                                    />
                                </SectionErrorBoundary>
                            </div>
                        )}

                        {visitedTabs.has("trends") && (
                            <div className={activeTab === "trends" ? "block" : "hidden"}>
                                <SectionErrorBoundary label="Trends" resetKey={`trends-${selectedId}`}>
                                    <TrendsTab
                                        datasetId={selectedId}
                                        profile={profile}
                                        activeFilters={combinedFilters}
                                        cleaningSteps={activeCleaningSteps}
                                        filteredRowCount={filteredRowCount}
                                        onApplyFilter={handleApplyTabFilter}
                                        onRefresh={onRefresh}
                                        onNavigateTab={handleTabChange}
                                        onOpenCalculation={setCalcDrawerSpec}
                                    />
                                </SectionErrorBoundary>
                            </div>
                        )}

                        {visitedTabs.has("comparisons") && (
                            <div className={activeTab === "comparisons" ? "block" : "hidden"}>
                                <SectionErrorBoundary label="Comparisons" resetKey={`comparisons-${selectedId}`}>
                                    <ComparisonsTab
                                        datasetId={selectedId}
                                        profile={profile}
                                        activeFilters={combinedFilters}
                                        cleaningSteps={activeCleaningSteps}
                                        filteredRowCount={filteredRowCount}
                                        onApplyFilter={handleApplyTabFilter}
                                        onNavigateTab={handleTabChange}
                                        onOpenCalculation={setCalcDrawerSpec}
                                    />
                                </SectionErrorBoundary>
                            </div>
                        )}

                        {visitedTabs.has("quality") && (
                            <div className={activeTab === "quality" ? "block" : "hidden"}>
                                <SectionErrorBoundary label="Data Quality" resetKey={`quality-${selectedId}`}>
                                    <DataQualityTab
                                        profile={profile}
                                        advancedEda={advancedEda}
                                        cleaningSteps={cleaningSteps}
                                        onAddCleaningStep={(step) => {
                                            addCleaningStep(step);
                                            showToast(`Added cleaning step: ${step.label}`, "success");
                                        }}
                                        onToggleCleaningStep={toggleCleaningStep}
                                        onRemoveCleaningStep={removeCleaningStep}
                                        onUndoCleaning={undoCleaning}
                                        onRedoCleaning={redoCleaning}
                                        canUndoCleaning={canUndoCleaning}
                                        canRedoCleaning={canRedoCleaning}
                                        filteredRowCount={filteredRowCount}
                                    />
                                </SectionErrorBoundary>
                            </div>
                        )}
                    </Suspense>
                </div>
            )}
                </div>

                {/* Desktop (>=1024px): Premium Animated Floating Glass Dock */}
                <nav
                    aria-label="Exploration sections"
                    style={{
                        transform: headerHidden ? "translate3d(0, -48px, 0)" : "translate3d(0, 0, 0)",
                        transition: "transform 380ms cubic-bezier(0.32, 0.72, 0, 1)",
                        willChange: "transform",
                    }}
                    className="hidden min-[1024px]:flex sticky top-[64px] self-start shrink-0 z-30 flex-col p-2 w-[164px] rounded-[22px] border border-white/55 dark:border-white/[0.07] bg-white/72 dark:bg-[rgba(10,13,20,0.72)] backdrop-blur-[24px] backdrop-saturate-[180%] shadow-[0_12px_36px_rgba(15,23,42,0.06),inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[0_22px_56px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[22px]">
                        <div className="absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />
                    </div>
                    <div className="px-2.5 pt-0.5 pb-1.5 flex items-center justify-between border-b border-neutral-200/60 dark:border-white/[0.06] mb-1.5">
                        <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[var(--text-faint)]">
                            Sections
                        </span>
                        <span className="text-[9.5px] font-mono text-[var(--text-faint)] tabular-nums">
                            1–7
                        </span>
                    </div>

                    {(() => {
                        const dockTabs = [
                            { id: "overview", label: "Overview", Icon: LayoutGrid },
                            { id: "profile", label: "Data Profile", Icon: Table2 },
                            { id: "distributions", label: "Distributions", Icon: BarChart3 },
                            { id: "relationships", label: "Relationships", Icon: ScatterChart },
                            { id: "trends", label: "Trends", Icon: TrendingUp, dot: hasTemporal },
                            { id: "comparisons", label: "Comparisons", Icon: GitCompare },
                            { id: "quality", label: "Data Quality", Icon: ShieldCheck }
                        ];
                        const activeIdx = Math.max(0, dockTabs.findIndex((t) => t.id === activeTab));
                        return (
                            <div className="relative flex flex-col gap-0.5">
                                {/* Moving soft ambient glow behind active pill */}
                                <div
                                    aria-hidden="true"
                                    style={{
                                        transform: `translateY(${activeIdx * 36}px)`,
                                        transition: "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)"
                                    }}
                                    className="pointer-events-none absolute inset-x-2 top-0 h-[34px] rounded-full bg-[var(--accent)]/25 blur-lg opacity-70"
                                />
                                {/* Gliding GPU-accelerated active glass indicator pill */}
                                <div
                                    aria-hidden="true"
                                    style={{
                                        transform: `translateY(${activeIdx * 36}px)`,
                                        transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
                                    }}
                                    className="pointer-events-none absolute left-0 right-0 top-0 h-[34px] rounded-xl bg-[var(--accent)]/[0.13] dark:bg-[linear-gradient(135deg,rgba(139,92,246,0.18)_0%,rgba(34,211,238,0.06)_100%)] border border-[var(--accent)]/35 shadow-[0_0_20px_rgba(139,92,246,0.15),inset_0_1px_0_rgba(255,255,255,0.10)]"
                                />
                                {/* Active left accent bar */}
                                <div
                                    aria-hidden="true"
                                    style={{
                                        transform: `translateY(${activeIdx * 36 + 9}px)`,
                                        transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
                                    }}
                                    className="pointer-events-none absolute left-0 top-0 w-[2.5px] h-4 rounded-full bg-[var(--accent)] shadow-[0_0_10px_var(--accent)]"
                                />

                                {dockTabs.map((t, idx) => {
                                    const isAct = activeTab === t.id;
                                    const TabIcon = t.Icon;
                                    return (
                                        <button
                                            key={t.id}
                                            type="button"
                                            onClick={() => handleTabChange(t.id)}
                                            aria-current={isAct ? "page" : undefined}
                                            className={`group relative z-10 w-full h-[34px] px-2.5 rounded-xl text-[12px] tracking-[-0.01em] whitespace-nowrap flex items-center gap-2.5 cursor-pointer outline-none focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]/50 transition-colors duration-150 ${isAct
                                                ? "text-[var(--text)] font-semibold"
                                                : "text-[var(--text-muted)] font-medium hover:text-[var(--text)]"
                                                }`}
                                        >
                                            <TabIcon
                                                size={14}
                                                strokeWidth={isAct ? 2 : 1.6}
                                                className={`shrink-0 transition-transform duration-150 group-hover:scale-110 ${isAct
                                                    ? "text-[var(--accent)]"
                                                    : "text-[var(--text-faint)] group-hover:text-[var(--text)]"
                                                    }`}
                                            />
                                            <span className="truncate transition-transform duration-150 group-hover:translate-x-[1.5px]">
                                                {t.label}
                                            </span>
                                            {t.dot && !isAct && (
                                                <span className="ml-auto w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0 animate-pulse" />
                                            )}
                                            <span
                                                className={`ml-auto text-[9.5px] font-mono tabular-nums px-1 py-0.5 rounded bg-neutral-200/70 dark:bg-white/[0.06] text-[var(--text-faint)] transition-opacity duration-150 ${
                                                    t.dot && !isAct ? "hidden" : isAct ? "opacity-60" : "opacity-0 group-hover:opacity-80"
                                                }`}
                                            >
                                                {idx + 1}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        );
                    })()}
                </nav>
            </div>

            {/* Parse Warnings & Dataset Fix Drawer */}
            <Suspense fallback={null}>
            {isWarningsOpen && (
            <ParseWarningsDrawer
                isOpen={isWarningsOpen}
                onClose={() => setIsWarningsOpen(false)}
                warnings={profile?.parse_warnings || []}
                datasetName={activeDataset?.original_filename || activeDataset?.name || ""}
                onApplyFix={(step, mode) => {
                    addCleaningStep(step);
                    showToast(
                        mode === "permanent"
                            ? `Queued permanent fix: ${step.label}`
                            : `Applied locally: ${step.label}`,
                        "success"
                    );
                }}
                onAllResolved={async (mode, fixIds) => {
                    const nextMap = { ...resolvedWarningIds, [String(selectedId)]: true };
                    setResolvedWarningIds(nextMap);
                    try {
                        localStorage.setItem("sightloom_resolved_warnings", JSON.stringify(nextMap));
                    } catch {
                        // ignore storage errors
                    }
                    if (mode === "permanent" && selectedId) {
                        try {
                            await updateDatasetOverrides(selectedId, {
                                parse_warnings_resolved: true,
                                applied_fixes: fixIds
                            });
                            showToast("Saved fixes permanently to dataset preferences", "success");
                        } catch {
                            showToast("Resolved locally (could not save permanently)", "warning");
                        }
                    } else {
                        showToast("All warnings resolved locally", "success");
                    }
                }}
                onOpenQuality={() => handleTabChange("quality")}
            />
            )}

            {/* Global Filter Builder Drawer */}
            {isFilterDrawerOpen && (
            <GlobalFilterDrawer
                isOpen={isFilterDrawerOpen}
                onClose={() => setIsFilterDrawerOpen(false)}
                profile={profile}
                activeConditions={filterConditions}
                activeFilters={filters}
                filterLogic={filterLogic}
                onChangeLogic={setFilterLogic}
                onApplyFilters={(nextConditions, nextLogic, nextQuickFilters) => {
                    if (nextQuickFilters !== undefined) {
                        setFilters(nextQuickFilters || {});
                    }
                    setFilterConditions(nextConditions || []);
                    setFilterLogic(nextLogic || "AND");
                }}
                onClearAll={handleClearAllWithUndo}
            />
            )}

            {/* Command Palette */}
            {isPaletteOpen && (
            <CommandPalette
                isOpen={isPaletteOpen}
                onClose={() => setIsPaletteOpen(false)}
                datasets={datasets}
                profile={profile}
                onSelectDataset={handleSelectDataset}
                onSelectTab={handleTabChange}
                onJumpToColumn={(col) => {
                    setJumpColumn(col);
                    handleTabChange("profile");
                }}
                onOpenFilters={() => setIsFilterDrawerOpen(true)}
                onExportCSV={handleExportCSV}
                onToggleTheme={toggleTheme}
                onRefresh={handleRefreshClick}
            />
            )}

            {/* Keyboard Shortcuts Modal */}
            {isShortcutsOpen && (
            <ShortcutSheetModal isOpen={isShortcutsOpen} onClose={() => setIsShortcutsOpen(false)} />
            )}

            {/* How is this calculated? Lineage Drawer */}
            {calcDrawerSpec && (
            <HowCalculatedDrawer
                isOpen={Boolean(calcDrawerSpec)}
                onClose={() => setCalcDrawerSpec(null)}
                spec={calcDrawerSpec}
            />
            )}
            </Suspense>

            {/* Floating Toast with optional Undo */}
            {toast && (
                <div style={{ zIndex: "var(--z-toast)" }} className="fixed bottom-5 right-5 flex items-center gap-2">
                    <Toast
                        tone={toast.tone}
                        message={
                            <span className="flex items-center gap-2">
                                <span>{toast.message}</span>
                                {toast.showUndo && canUndoClear && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            undoClearFilters();
                                            setToast(null);
                                        }}
                                        className="underline font-semibold text-[var(--accent)] cursor-pointer"
                                    >
                                        Undo
                                    </button>
                                )}
                            </span>
                        }
                        onClose={() => setToast(null)}
                    />
                </div>
            )}
        </div>
    );
}
