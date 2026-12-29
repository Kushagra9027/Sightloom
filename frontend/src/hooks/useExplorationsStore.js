import { useState, useEffect, useCallback, useMemo } from "react";

const PREFS_KEY_PREFIX = "sightloom_ds_prefs_";

function readDatasetPrefs(datasetId) {
    if (!datasetId) return {};
    try {
        const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${datasetId}`);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function writeDatasetPrefs(datasetId, patch) {
    if (!datasetId) return;
    try {
        const prev = readDatasetPrefs(datasetId);
        localStorage.setItem(`${PREFS_KEY_PREFIX}${datasetId}`, JSON.stringify({ ...prev, ...patch }));
    } catch {
        // ignore quota errors
    }
}

function readUrlState() {
    if (typeof window === "undefined") return {};
    const params = new URLSearchParams(window.location.search);
    let parsedFilters = {};
    let parsedConditions = [];
    try {
        const fRaw = params.get("filters");
        if (fRaw) parsedFilters = JSON.parse(fRaw);
    } catch {
        parsedFilters = {};
    }
    try {
        const condRaw = params.get("conditions");
        if (condRaw) parsedConditions = JSON.parse(condRaw);
    } catch {
        parsedConditions = [];
    }
    let parsedCross = null;
    try {
        const cRaw = params.get("cross");
        if (cRaw) parsedCross = JSON.parse(cRaw);
    } catch {
        parsedCross = null;
    }
    return {
        expTab: params.get("expTab") || "overview",
        filters: parsedFilters,
        filterLogic: params.get("logic") === "OR" ? "OR" : "AND",
        filterConditions: Array.isArray(parsedConditions) ? parsedConditions : [],
        crossFilter: parsedCross,
        selectedMeasure: params.get("measure") || "",
        aggregation: params.get("agg") || "",
        granularity: params.get("gran") || "month"
    };
}

/**
 * Single source of truth store for Explorations global state:
 * - Syncs filters, crossFilter, selection, and activeTab to URL search params
 * - Persists user preferences (layout, aggregation defaults, KPI overrides) per dataset in localStorage
 * - Supports Undo for filter clearing and Shift-click multi-select cross-filtering
 */
export function useExplorationsStore(selectedId) {
    const initialUrl = useMemo(() => readUrlState(), []);
    const initialPrefs = useMemo(() => readDatasetPrefs(selectedId), [selectedId]);

    const [activeTab, setActiveTab] = useState(initialUrl.expTab || "overview");
    const [filters, setFilters] = useState(initialUrl.filters || {});
    const [filterLogic, setFilterLogic] = useState(initialUrl.filterLogic || "AND"); // "AND" | "OR"
    const [filterConditions, setFilterConditions] = useState(initialUrl.filterConditions || []); // [{ id, column, operator, value, min, max, start, end }]
    const [crossFilter, setCrossFilter] = useState(initialUrl.crossFilter || null); // { column, values: [] }
    const [selectedMeasure, setSelectedMeasure] = useState(
        initialUrl.selectedMeasure || initialPrefs.selectedMeasure || ""
    );
    const [aggregation, setAggregation] = useState(
        initialUrl.aggregation || initialPrefs.aggregation || ""
    );
    const [granularity, setGranularity] = useState(
        initialUrl.granularity || initialPrefs.granularity || "month"
    );
    const [layout, setLayout] = useState(initialPrefs.layout || "default");
    const [kpiOverrides, setKpiOverrides] = useState(initialPrefs.kpiOverrides || {});
    const [lastClearedSnapshot, setLastClearedSnapshot] = useState(null);
    const [filteredRowCount, setFilteredRowCount] = useState(null);

    // Load dataset-specific preferences when switching datasets
    useEffect(() => {
        if (!selectedId) return;
        const prefs = readDatasetPrefs(selectedId);
        setLayout(prefs.layout || "default");
        setKpiOverrides(prefs.kpiOverrides || {});
        if (prefs.selectedMeasure) setSelectedMeasure(prefs.selectedMeasure);
        if (prefs.aggregation) setAggregation(prefs.aggregation);
    }, [selectedId]);

    // Persist preferences per dataset id
    useEffect(() => {
        if (!selectedId) return;
        writeDatasetPrefs(selectedId, {
            layout,
            selectedMeasure,
            aggregation,
            granularity,
            kpiOverrides
        });
    }, [selectedId, layout, selectedMeasure, aggregation, granularity, kpiOverrides]);

    // Sync activeTab, filters, crossFilter, measure, aggregation to URL search params
    useEffect(() => {
        if (typeof window === "undefined") return;
        const params = new URLSearchParams(window.location.search);
        if (activeTab && activeTab !== "overview") params.set("expTab", activeTab);
        else params.delete("expTab");

        if (filters && Object.keys(filters).length > 0) params.set("filters", JSON.stringify(filters));
        else params.delete("filters");

        if (filterConditions && filterConditions.length > 0) params.set("conditions", JSON.stringify(filterConditions));
        else params.delete("conditions");

        if (filterLogic && filterLogic !== "AND") params.set("logic", filterLogic);
        else params.delete("logic");

        if (crossFilter && crossFilter.values?.length > 0) params.set("cross", JSON.stringify(crossFilter));
        else params.delete("cross");

        if (selectedMeasure) params.set("measure", selectedMeasure);
        else params.delete("measure");

        if (aggregation) params.set("agg", aggregation);
        else params.delete("agg");

        if (granularity && granularity !== "month") params.set("gran", granularity);
        else params.delete("gran");

        const nextUrl = `${window.location.pathname}?${params.toString()}`;
        window.history.replaceState(null, "", nextUrl);
    }, [activeTab, filters, filterConditions, filterLogic, crossFilter, selectedMeasure, aggregation, granularity]);

    // Combined filters object passed to backend queries (carries __logic & __conditions + flat/cross-filters)
    const combinedFilters = useMemo(() => {
        const merged = { ...(filters || {}) };
        if (crossFilter?.column && crossFilter.values?.length > 0) {
            const existing = Array.isArray(merged[crossFilter.column]) ? merged[crossFilter.column] : [];
            merged[crossFilter.column] = Array.from(new Set([...existing, ...crossFilter.values]));
        }
        if (filterConditions.length > 0) {
            merged.__logic = filterLogic;
            merged.__conditions = filterConditions;
        }
        return merged;
    }, [filters, filterConditions, filterLogic, crossFilter]);

    // Cross-filter toggle (supports Shift-click multi-select)
    const toggleCrossFilter = useCallback((column, value, multiSelect = false) => {
        if (!column || value == null) return;
        setCrossFilter((prev) => {
            if (!prev || prev.column !== column) {
                return { column, values: [value] };
            }
            const exists = prev.values.includes(value);
            if (multiSelect) {
                const nextVals = exists ? prev.values.filter((v) => v !== value) : [...prev.values, value];
                return nextVals.length > 0 ? { column, values: nextVals } : null;
            }
            // Single click: if already sole selected item, clear; otherwise select it
            if (exists && prev.values.length === 1) return null;
            return { column, values: [value] };
        });
    }, []);

    const clearAllFilters = useCallback(() => {
        setLastClearedSnapshot({ filters, filterConditions, crossFilter });
        setFilters({});
        setFilterConditions([]);
        setCrossFilter(null);
    }, [filters, filterConditions, crossFilter]);

    const undoClearFilters = useCallback(() => {
        if (!lastClearedSnapshot) return;
        setFilters(lastClearedSnapshot.filters || {});
        setFilterConditions(lastClearedSnapshot.filterConditions || []);
        setCrossFilter(lastClearedSnapshot.crossFilter || null);
        setLastClearedSnapshot(null);
    }, [lastClearedSnapshot]);

    const resetForDatasetSwitch = useCallback(() => {
        setFilters({});
        setFilterConditions([]);
        setCrossFilter(null);
        setSelectedMeasure("");
        setAggregation("");
        setFilteredRowCount(null);
        setActiveTab("overview");
    }, []);

    const updateKpiOverride = useCallback((kpiId, patch) => {
        setKpiOverrides((prev) => ({
            ...prev,
            [kpiId]: { ...(prev[kpiId] || {}), ...patch }
        }));
    }, []);

    // Step 4: Non-destructive cleaning steps (Undo/Redo + localStorage persistence per dataset)
    const [cleaningSteps, setCleaningSteps] = useState(() => {
        if (!selectedId) return [];
        try {
            const raw = localStorage.getItem(`sightloom_ds_cleaning_${selectedId}`);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });
    const [cleaningHistory, setCleaningHistory] = useState([]);
    const [cleaningFuture, setCleaningFuture] = useState([]);

    useEffect(() => {
        if (!selectedId) return;
        try {
            const raw = localStorage.getItem(`sightloom_ds_cleaning_${selectedId}`);
            setCleaningSteps(raw ? JSON.parse(raw) : []);
            setCleaningHistory([]);
            setCleaningFuture([]);
        } catch {
            setCleaningSteps([]);
        }
    }, [selectedId]);

    useEffect(() => {
        if (!selectedId) return;
        try {
            localStorage.setItem(`sightloom_ds_cleaning_${selectedId}`, JSON.stringify(cleaningSteps));
        } catch {
            // ignore
        }
    }, [selectedId, cleaningSteps]);

    const commitCleaningSteps = useCallback((updater) => {
        setCleaningSteps((prev) => {
            const next = typeof updater === "function" ? updater(prev) : updater;
            setCleaningHistory((h) => [...h.slice(-19), prev]);
            setCleaningFuture([]);
            return next;
        });
    }, []);

    const addCleaningStep = useCallback((step) => {
        commitCleaningSteps((prev) => [
            ...prev,
            { id: `cs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, enabled: true, ...step }
        ]);
    }, [commitCleaningSteps]);

    const toggleCleaningStep = useCallback((stepId) => {
        commitCleaningSteps((prev) =>
            prev.map((s) => (s.id === stepId ? { ...s, enabled: s.enabled === false } : s))
        );
    }, [commitCleaningSteps]);

    const removeCleaningStep = useCallback((stepId) => {
        commitCleaningSteps((prev) => prev.filter((s) => s.id !== stepId));
    }, [commitCleaningSteps]);

    const undoCleaning = useCallback(() => {
        setCleaningHistory((h) => {
            if (h.length === 0) return h;
            const prev = h[h.length - 1];
            setCleaningFuture((f) => [cleaningSteps, ...f]);
            setCleaningSteps(prev);
            return h.slice(0, -1);
        });
    }, [cleaningSteps]);

    const redoCleaning = useCallback(() => {
        setCleaningFuture((f) => {
            if (f.length === 0) return f;
            const next = f[0];
            setCleaningHistory((h) => [...h, cleaningSteps]);
            setCleaningSteps(next);
            return f.slice(1);
        });
    }, [cleaningSteps]);

    const activeCleaningSteps = useMemo(
        () => cleaningSteps.filter((s) => s.enabled !== false),
        [cleaningSteps]
    );

    return {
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
        setSelectedMeasure,
        aggregation,
        setAggregation,
        granularity,
        setGranularity,
        layout,
        setLayout,
        kpiOverrides,
        updateKpiOverride,
        clearAllFilters,
        undoClearFilters,
        canUndoClear: Boolean(lastClearedSnapshot),
        resetForDatasetSwitch,
        filteredRowCount,
        setFilteredRowCount,
        cleaningSteps,
        activeCleaningSteps,
        addCleaningStep,
        toggleCleaningStep,
        removeCleaningStep,
        undoCleaning,
        redoCleaning,
        canUndoCleaning: cleaningHistory.length > 0,
        canRedoCleaning: cleaningFuture.length > 0,
        clearCleaningSteps: () => commitCleaningSteps([])
    };
}
