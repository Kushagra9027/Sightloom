import { useState, useEffect, useCallback, useRef } from "react";
import {
    getDatasetUniversalIntelligence,
    regenerateDatasetIntelligence
} from "../services/api";

/**
 * Modular React hook for loading, caching, retrying, and regenerating Universal Dataset Intelligence.
 * Prevents duplicate concurrent requests and guards against stale dataset switches.
 */
export function useDatasetIntelligence(datasetId, { enabled = true, filters = null } = {}) {
    const [intelligence, setIntelligence] = useState(null);
    const [loading, setLoading] = useState(false);
    const [regenerating, setRegenerating] = useState(false);
    const [error, setError] = useState("");
    const abortRef = useRef(null);
    const regeneratingRef = useRef(false);
    const activeDatasetRef = useRef(datasetId);
    const filtersJson = filters && Object.keys(filters).length > 0 ? JSON.stringify(filters) : "";

    useEffect(() => {
        activeDatasetRef.current = datasetId;
    }, [datasetId]);

    const fetchIntelligence = useCallback(async () => {
        if (!datasetId || !enabled) {
            setIntelligence(null);
            return;
        }
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        const targetDsId = datasetId;
        setLoading(true);
        setError("");
        try {
            const config = { signal: ctrl.signal };
            if (filtersJson) {
                config.params = { filters: filtersJson };
            }
            const res = await getDatasetUniversalIntelligence(targetDsId, config);
            if (!ctrl.signal.aborted && String(activeDatasetRef.current) === String(targetDsId)) {
                const payload = res?.data || null;
                if (!payload || !payload.understanding) {
                    setError("Received an incomplete intelligence response.");
                    return;
                }
                setIntelligence(payload);
            }
        } catch (err) {
            if (err?.name === "AbortError" || err?.code === "ERR_CANCELED" || ctrl.signal.aborted) return;
            if (String(activeDatasetRef.current) === String(targetDsId)) {
                setError(err?.response?.data?.detail || "Unable to load dataset intelligence.");
            }
        } finally {
            if (!ctrl.signal.aborted && String(activeDatasetRef.current) === String(targetDsId)) {
                setLoading(false);
            }
        }
    }, [datasetId, enabled, filtersJson]);

    const regenerate = useCallback(async () => {
        if (!datasetId || regeneratingRef.current) return null;
        regeneratingRef.current = true;
        const targetDsId = datasetId;
        setRegenerating(true);
        setError("");
        try {
            const config = filtersJson ? { params: { filters: filtersJson } } : undefined;
            const res = await regenerateDatasetIntelligence(targetDsId, config);
            if (String(activeDatasetRef.current) !== String(targetDsId)) return null;
            const payload = res?.data || null;
            if (!payload || !payload.understanding) {
                setError("Regeneration returned an empty response.");
                return null;
            }
            setIntelligence(payload);
            return payload;
        } catch (err) {
            if (String(activeDatasetRef.current) === String(targetDsId)) {
                const msg = err?.response?.data?.detail || "Regeneration failed. Previous insights preserved.";
                setError(msg);
            }
            return null;
        } finally {
            regeneratingRef.current = false;
            setRegenerating(false);
        }
    }, [datasetId, filtersJson]);

    useEffect(() => {
        fetchIntelligence();
        return () => abortRef.current?.abort();
    }, [fetchIntelligence]);

    return {
        intelligence,
        loading,
        regenerating,
        error,
        refetch: fetchIntelligence,
        regenerate
    };
}
