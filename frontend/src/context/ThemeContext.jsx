import React, { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from "react";
import { flushSync } from "react-dom";
import { getStoredToken, updateUserPreferences } from "../services/api";

const ThemeContext = createContext({
    theme: "dark",
    themeMode: "dark",
    isDark: true,
    chartSurface: "auto",
    reduceEffects: false,
    setThemeMode: () => { },
    setChartSurface: () => { },
    setReduceEffects: () => { },
    hydrateThemePreferences: () => { },
    toggleTheme: () => { }
});

function resolveSystemDark() {
    if (typeof window !== "undefined" && window.matchMedia) {
        return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return true;
}

function applyDocumentThemeClasses(resolvedTheme, chartSurface, reduceEffects) {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (resolvedTheme === "dark") {
        root.classList.add("dark");
    } else {
        root.classList.remove("dark");
    }
    root.classList.toggle("chart-always-dark", chartSurface === "always-dark");
    root.classList.toggle("reduce-effects", Boolean(reduceEffects));
}

export function ThemeProvider({ children }) {
    const [themeMode, setThemeModeState] = useState(() => {
        try {
            const saved = localStorage.getItem("sightloom_theme_mode") || localStorage.getItem("sightloom_theme");
            if (saved === "light" || saved === "dark" || saved === "system") return saved;
        } catch {
            // ignore
        }
        return "dark";
    });

    const [systemDark, setSystemDark] = useState(resolveSystemDark);

    const [chartSurface, setChartSurfaceState] = useState(() => {
        try {
            const saved = localStorage.getItem("sightloom_chart_surface");
            if (saved === "always-dark" || saved === "auto") return saved;
        } catch {
            // ignore
        }
        return "auto";
    });

    const [reduceEffects, setReduceEffectsState] = useState(() => {
        try {
            const saved = localStorage.getItem("sightloom_reduce_effects");
            if (saved === "true" || saved === "false") return saved === "true";
            if (typeof window !== "undefined" && window.matchMedia) {
                return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
            }
        } catch {
            // ignore
        }
        return false;
    });

    const prefTimerRef = useRef(null);
    const pendingPrefsRef = useRef({});
    const pointerRef = useRef({ x: null, y: null });

    // Record pointer origin globally so any theme toggle radiates smoothly from the user's tap
    useEffect(() => {
        if (typeof document === "undefined") return;
        const capturePointer = (e) => {
            pointerRef.current = { x: e.clientX, y: e.clientY };
        };
        document.addEventListener("pointerdown", capturePointer, { passive: true, capture: true });
        return () => document.removeEventListener("pointerdown", capturePointer, { capture: true });
    }, []);

    const queuePreferencePersist = useCallback((patch) => {
        if (!getStoredToken()) return;
        pendingPrefsRef.current = { ...pendingPrefsRef.current, ...patch };
        if (prefTimerRef.current) clearTimeout(prefTimerRef.current);
        prefTimerRef.current = setTimeout(() => {
            const payload = pendingPrefsRef.current;
            pendingPrefsRef.current = {};
            if (Object.keys(payload).length > 0) {
                updateUserPreferences(payload).catch(() => {});
            }
        }, 120);
    }, []);

    useEffect(() => {
        return () => {
            if (prefTimerRef.current) clearTimeout(prefTimerRef.current);
        };
    }, []);

    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const onChange = (e) => setSystemDark(e.matches);
        mq.addEventListener?.("change", onChange);
        return () => mq.removeEventListener?.("change", onChange);
    }, []);

    const resolvedTheme = themeMode === "system" ? (systemDark ? "dark" : "light") : themeMode;

    useEffect(() => {
        applyDocumentThemeClasses(resolvedTheme, chartSurface, reduceEffects);
        try {
            localStorage.setItem("sightloom_theme_mode", themeMode);
            localStorage.setItem("sightloom_theme", resolvedTheme);
            localStorage.setItem("sightloom_chart_surface", chartSurface);
            localStorage.setItem("sightloom_reduce_effects", String(reduceEffects));
        } catch {
            // ignore
        }
    }, [themeMode, resolvedTheme, chartSurface, reduceEffects]);

    const runWithThemeDissolve = useCallback(
        (nextResolved, nextSurface, nextReduce, updateState) => {
            if (typeof document === "undefined" || typeof window === "undefined") {
                updateState();
                return;
            }
            const root = document.documentElement;
            const prefersReduced =
                Boolean(nextReduce) ||
                window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

            if (prefersReduced || typeof document.startViewTransition !== "function") {
                root.classList.add("theme-switching");
                updateState();
                applyDocumentThemeClasses(nextResolved, nextSurface, nextReduce);
                void root.offsetHeight;
                window.requestAnimationFrame(() => root.classList.remove("theme-switching"));
                return;
            }

            const w = window.innerWidth;
            const h = window.innerHeight;
            const px = pointerRef.current.x ?? Math.round(w * 0.9);
            const py = pointerRef.current.y ?? 28;
            const radius = Math.hypot(Math.max(px, w - px), Math.max(py, h - py));

            root.style.setProperty("--vt-x", `${px}px`);
            root.style.setProperty("--vt-y", `${py}px`);
            root.style.setProperty("--vt-r", `${Math.ceil(radius)}px`);
            root.classList.add("theme-switching");

            try {
                const transition = document.startViewTransition(() => {
                    flushSync(() => {
                        updateState();
                    });
                    applyDocumentThemeClasses(nextResolved, nextSurface, nextReduce);
                });

                const cleanup = () => root.classList.remove("theme-switching");
                transition.finished.finally(cleanup);
                setTimeout(cleanup, 650);
            } catch {
                updateState();
                applyDocumentThemeClasses(nextResolved, nextSurface, nextReduce);
                root.classList.remove("theme-switching");
            }
        },
        []
    );

    const hydrateThemePreferences = useCallback(
        ({ themeMode: m, chartSurface: s, reduceEffects: r }) => {
            const nextMode = m === "light" || m === "dark" || m === "system" ? m : themeMode;
            const nextSurface = s === "auto" || s === "always-dark" ? s : chartSurface;
            const nextReduce = typeof r === "boolean" ? r : reduceEffects;
            const nextResolved = nextMode === "system" ? (systemDark ? "dark" : "light") : nextMode;

            applyDocumentThemeClasses(nextResolved, nextSurface, nextReduce);
            if (m === "light" || m === "dark" || m === "system") setThemeModeState(m);
            if (s === "auto" || s === "always-dark") setChartSurfaceState(s);
            if (typeof r === "boolean") setReduceEffectsState(r);
        },
        [themeMode, chartSurface, reduceEffects, systemDark]
    );

    const setThemeMode = useCallback(
        (mode) => {
            if (mode === "light" || mode === "dark" || mode === "system") {
                const nextResolved = mode === "system" ? (systemDark ? "dark" : "light") : mode;
                if (nextResolved === resolvedTheme) {
                    setThemeModeState(mode);
                    queuePreferencePersist({ themeMode: mode });
                    return;
                }
                runWithThemeDissolve(nextResolved, chartSurface, reduceEffects, () => {
                    setThemeModeState(mode);
                });
                queuePreferencePersist({ themeMode: mode });
            }
        },
        [systemDark, resolvedTheme, chartSurface, reduceEffects, runWithThemeDissolve, queuePreferencePersist]
    );

    const setChartSurface = useCallback(
        (val) => {
            if (val === "auto" || val === "always-dark") {
                applyDocumentThemeClasses(resolvedTheme, val, reduceEffects);
                setChartSurfaceState(val);
                queuePreferencePersist({ chartSurface: val });
            }
        },
        [resolvedTheme, reduceEffects, queuePreferencePersist]
    );

    const setReduceEffects = useCallback(
        (val) => {
            const next = Boolean(val);
            applyDocumentThemeClasses(resolvedTheme, chartSurface, next);
            setReduceEffectsState(next);
            queuePreferencePersist({ reduceEffects: next });
        },
        [resolvedTheme, chartSurface, queuePreferencePersist]
    );

    const toggleTheme = useCallback(() => {
        const nextResolved = resolvedTheme === "dark" ? "light" : "dark";
        runWithThemeDissolve(nextResolved, chartSurface, reduceEffects, () => {
            setThemeModeState(nextResolved);
        });
        queuePreferencePersist({ themeMode: nextResolved });
    }, [resolvedTheme, chartSurface, reduceEffects, runWithThemeDissolve, queuePreferencePersist]);

    const value = useMemo(
        () => ({
            theme: resolvedTheme,
            themeMode,
            isDark: resolvedTheme === "dark",
            chartSurface,
            reduceEffects,
            setThemeMode,
            setChartSurface,
            setReduceEffects,
            hydrateThemePreferences,
            toggleTheme
        }),
        [resolvedTheme, themeMode, chartSurface, reduceEffects, setThemeMode, setChartSurface, setReduceEffects, hydrateThemePreferences, toggleTheme]
    );

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error("useTheme must be used within a ThemeProvider");
    }
    return context;
}
