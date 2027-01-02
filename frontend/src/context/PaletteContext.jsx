import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from "react";
import { BUILTIN_PALETTES, buildCustomPaletteFromColors, getPaletteTokens, getPaletteCssVars } from "../theme/palettes";
import { getUserPreferences, updateUserPreferences, getStoredToken } from "../services/api";
import { useTheme } from "./ThemeContext";
import { useAuth } from "./AuthContext";

const PaletteContext = createContext({
    paletteId: "sightloom-default",
    activePalette: BUILTIN_PALETTES["sightloom-default"],
    activeTokens: BUILTIN_PALETTES["sightloom-default"].dark,
    allPalettes: Object.values(BUILTIN_PALETTES),
    customPalettes: [],
    cardPalettes: {},
    setPaletteId: () => {},
    saveCustomPalette: () => {},
    deleteCustomPalette: () => {},
    restoreDefaultPalettes: () => {},
    getCardPalette: () => BUILTIN_PALETTES["sightloom-default"],
    setCardPalette: () => {},
    effectiveChartTheme: "dark"
});

export function PaletteProvider({ children }) {
    const { theme, chartSurface, hydrateThemePreferences } = useTheme();
    const { token } = useAuth();
    const effectiveChartTheme = chartSurface === "always-dark" ? "dark" : theme;
    const syncedFromServerRef = useRef(false);
    const persistTimerRef = useRef(null);
    const pendingPatchRef = useRef({});

    const [customPalettes, setCustomPalettes] = useState(() => {
        try {
            const raw = localStorage.getItem("sightloom_custom_palettes");
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    const [paletteId, setPaletteIdState] = useState(() => {
        try {
            const urlPal = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("palette") : null;
            return urlPal || localStorage.getItem("sightloom_palette_id") || "sightloom-default";
        } catch {
            return "sightloom-default";
        }
    });

    const [cardPalettes, setCardPalettes] = useState(() => {
        try {
            const raw = localStorage.getItem("sightloom_card_palettes");
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    });

    // Hydrate from authenticated user preferences on sign-in / mount
    useEffect(() => {
        const activeToken = token || getStoredToken();
        if (!activeToken) {
            syncedFromServerRef.current = false;
            return;
        }
        if (syncedFromServerRef.current) return;
        syncedFromServerRef.current = true;
        getUserPreferences()
            .then((res) => {
                const prefs = res?.data;
                if (!prefs || typeof prefs !== "object") return;
                if (Array.isArray(prefs.customPalettes)) setCustomPalettes(prefs.customPalettes);
                if (prefs.paletteId) setPaletteIdState(prefs.paletteId);
                if (prefs.cardPalettes && typeof prefs.cardPalettes === "object") setCardPalettes(prefs.cardPalettes);
                hydrateThemePreferences({
                    themeMode: prefs.themeMode,
                    chartSurface: prefs.chartSurface,
                    reduceEffects: prefs.reduceEffects
                });
            })
            .catch(() => {
                // Non-blocking fallback to localStorage
            });
    }, [token, hydrateThemePreferences]);

    useEffect(() => {
        return () => {
            if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
        };
    }, []);

    const persistPreferences = useCallback((patch) => {
        if (!getStoredToken()) return;
        pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
        if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
        persistTimerRef.current = setTimeout(() => {
            const payload = pendingPatchRef.current;
            pendingPatchRef.current = {};
            if (Object.keys(payload).length > 0) {
                updateUserPreferences(payload).catch(() => {});
            }
        }, 120);
    }, []);

    const allPalettes = useMemo(
        () => [...Object.values(BUILTIN_PALETTES), ...customPalettes],
        [customPalettes]
    );

    const resolvePalette = useCallback(
        (id) => allPalettes.find((p) => p.id === id) || BUILTIN_PALETTES["sightloom-default"],
        [allPalettes]
    );

    const activePalette = useMemo(() => resolvePalette(paletteId), [resolvePalette, paletteId]);
    const activeTokens = useMemo(
        () => getPaletteTokens(activePalette, effectiveChartTheme),
        [activePalette, effectiveChartTheme]
    );

    useEffect(() => {
        const root = document.documentElement;
        const vars = getPaletteCssVars(activePalette, effectiveChartTheme);
        Object.entries(vars).forEach(([k, v]) => {
            root.style.setProperty(k, v);
        });
        try {
            localStorage.setItem("sightloom_palette_id", paletteId);
            if (typeof window !== "undefined") {
                const url = new URL(window.location.href);
                if (paletteId && paletteId !== "sightloom-default") {
                    url.searchParams.set("palette", paletteId);
                } else {
                    url.searchParams.delete("palette");
                }
                window.history.replaceState(null, "", url.pathname + url.search);
            }
        } catch {
            // ignore
        }
    }, [activePalette, effectiveChartTheme, paletteId]);

    const setPaletteId = useCallback(
        (id, options = {}) => {
            setPaletteIdState(id);
            if (!options.keepCardOverrides) {
                setCardPalettes({});
                try {
                    localStorage.removeItem("sightloom_card_palettes");
                } catch {
                    // ignore
                }
                persistPreferences({ paletteId: id, cardPalettes: {} });
            } else {
                persistPreferences({ paletteId: id });
            }
        },
        [persistPreferences]
    );

    const saveCustomPalette = useCallback(
        ({ id, name, colors }) => {
            const built = buildCustomPaletteFromColors({ id, name, colors });
            setCustomPalettes((prev) => {
                const exists = prev.some((p) => p.id === built.id);
                const next = exists ? prev.map((p) => (p.id === built.id ? built : p)) : [...prev, built];
                try {
                    localStorage.setItem("sightloom_custom_palettes", JSON.stringify(next));
                } catch {
                    // ignore
                }
                persistPreferences({ customPalettes: next, paletteId: built.id });
                return next;
            });
            setPaletteIdState(built.id);
            return built;
        },
        [persistPreferences]
    );

    const deleteCustomPalette = useCallback(
        (id) => {
            setCustomPalettes((prev) => {
                const next = prev.filter((p) => p.id !== id);
                try {
                    localStorage.setItem("sightloom_custom_palettes", JSON.stringify(next));
                } catch {
                    // ignore
                }
                const nextPid = paletteId === id ? "sightloom-default" : paletteId;
                if (paletteId === id) setPaletteIdState("sightloom-default");
                persistPreferences({ customPalettes: next, paletteId: nextPid });
                return next;
            });
        },
        [paletteId, persistPreferences]
    );

    const restoreDefaultPalettes = useCallback(() => {
        setCustomPalettes([]);
        setCardPalettes({});
        setPaletteIdState("sightloom-default");
        try {
            localStorage.removeItem("sightloom_custom_palettes");
            localStorage.removeItem("sightloom_card_palettes");
            localStorage.setItem("sightloom_palette_id", "sightloom-default");
        } catch {
            // ignore
        }
        persistPreferences({ customPalettes: [], cardPalettes: {}, paletteId: "sightloom-default" });
    }, [persistPreferences]);

    const setCardPalette = useCallback(
        (cardKey, palId) => {
            setCardPalettes((prev) => {
                const next = { ...prev };
                if (!palId || palId === "__global__") delete next[cardKey];
                else next[cardKey] = palId;
                try {
                    localStorage.setItem("sightloom_card_palettes", JSON.stringify(next));
                } catch {
                    // ignore
                }
                persistPreferences({ cardPalettes: next });
                return next;
            });
        },
        [persistPreferences]
    );

    const getCardPalette = useCallback(
        (cardKey) => resolvePalette(cardPalettes[cardKey] || paletteId),
        [cardPalettes, paletteId, resolvePalette]
    );

    const value = useMemo(
        () => ({
            paletteId,
            activePalette,
            activeTokens,
            allPalettes,
            customPalettes,
            cardPalettes,
            setPaletteId,
            saveCustomPalette,
            deleteCustomPalette,
            restoreDefaultPalettes,
            getCardPalette,
            setCardPalette,
            effectiveChartTheme
        }),
        [
            paletteId,
            activePalette,
            activeTokens,
            allPalettes,
            customPalettes,
            cardPalettes,
            setPaletteId,
            saveCustomPalette,
            deleteCustomPalette,
            restoreDefaultPalettes,
            getCardPalette,
            setCardPalette,
            effectiveChartTheme
        ]
    );

    return <PaletteContext.Provider value={value}>{children}</PaletteContext.Provider>;
}

export function usePalette() {
    return useContext(PaletteContext);
}
