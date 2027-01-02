import { lazy } from "react";

const CHUNK_RELOAD_STORAGE_KEY = "sightloom_chunk_reload_at";
const CHUNK_RELOAD_COOLDOWN_MS = 15000;

export function isChunkLoadError(error) {
    const msg = String(error?.message || error || "").toLowerCase();
    return (
        msg.includes("failed to fetch dynamically imported module") ||
        msg.includes("importing a module script failed") ||
        msg.includes("error loading dynamically imported module") ||
        msg.includes("chunkloaderror") ||
        msg.includes("loading chunk")
    );
}

/**
 * Triggers a single guarded full-page reload when stale hashed JS/CSS chunks
 * from an older build are requested after a fresh deployment.
 */
export function triggerChunkRecoveryReload() {
    if (typeof window === "undefined") return false;
    try {
        const now = Date.now();
        const prev = Number(window.sessionStorage?.getItem(CHUNK_RELOAD_STORAGE_KEY) || "0");
        if (!Number.isFinite(prev) || now - prev > CHUNK_RELOAD_COOLDOWN_MS) {
            window.sessionStorage?.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
            window.location.reload();
            return true;
        }
    } catch {
        // Ignore storage restrictions and skip automatic reload
    }
    return false;
}

/**
 * Drop-in replacement for React.lazy that automatically reloads the tab once
 * if a newly deployed build invalidated the previous dynamic chunk hash.
 */
export default function lazyWithRetry(importer) {
    return lazy(async () => {
        try {
            return await importer();
        } catch (error) {
            if (isChunkLoadError(error) && triggerChunkRecoveryReload()) {
                return new Promise(() => {});
            }
            throw error;
        }
    });
}
