import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from "react";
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
    toggleTheme: () => { }
});

function resolveSystemDark() {
    if (typeof window !== "undefined" && window.matchMedia) {
        return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return true;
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

    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        const onChange = (e) => setSystemDark(e.matches);
        mq.addEventListener?.("change", onChange);
        return () => mq.removeEventListener?.("change", onChange);
    }, []);

    const resolvedTheme = themeMode === "system" ? (systemDark ? "dark" : "light") : themeMode;

    useEffect(() => {
        const root = document.documentElement;
        if (resolvedTheme === "dark") {
            root.classList.add("dark");
        } else {
            root.classList.remove("dark");
        }
        root.classList.toggle("chart-always-dark", chartSurface === "always-dark");
        root.classList.toggle("reduce-effects", reduceEffects);
        try {
            localStorage.setItem("sightloom_theme_mode", themeMode);
            localStorage.setItem("sightloom_theme", resolvedTheme);
            localStorage.setItem("sightloom_chart_surface", chartSurface);
            localStorage.setItem("sightloom_reduce_effects", String(reduceEffects));
        } catch {
            // ignore
        }
    }, [themeMode, resolvedTheme, chartSurface, reduceEffects]);

    const setThemeMode = useCallback((mode) => {
        if (mode === "light" || mode === "dark" || mode === "system") {
            setThemeModeState(mode);
            if (getStoredToken()) {
                updateUserPreferences({ themeMode: mode }).catch(() => {});
            }
        }
    }, []);

    const setChartSurface = useCallback((val) => {
        if (val === "auto" || val === "always-dark") {
            setChartSurfaceState(val);
            if (getStoredToken()) {
                updateUserPreferences({ chartSurface: val }).catch(() => {});
            }
        }
    }, []);

    const setReduceEffects = useCallback((val) => {
        const next = Boolean(val);
        setReduceEffectsState(next);
        if (getStoredToken()) {
            updateUserPreferences({ reduceEffects: next }).catch(() => {});
        }
    }, []);

    const toggleTheme = useCallback(() => {
        setThemeModeState((prev) => {
            const curr = prev === "system" ? (systemDark ? "dark" : "light") : prev;
            const next = curr === "dark" ? "light" : "dark";
            if (getStoredToken()) {
                updateUserPreferences({ themeMode: next }).catch(() => {});
            }
            return next;
        });
    }, [systemDark]);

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
            toggleTheme
        }),
        [resolvedTheme, themeMode, chartSurface, reduceEffects, setThemeMode, setChartSurface, setReduceEffects, toggleTheme]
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
