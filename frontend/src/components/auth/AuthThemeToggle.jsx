import React from "react";
import { Sun, Moon } from "lucide-react";
import { useTheme } from "../../context/ThemeContext";

export default function AuthThemeToggle({ className = "" }) {
    const { isDark, toggleTheme } = useTheme();

    return (
        <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            className={`group relative inline-flex items-center gap-1 rounded-full p-1 transition-all duration-200 border cursor-pointer ${
                isDark
                    ? "bg-[#14151B]/90 border-neutral-800 hover:border-neutral-700"
                    : "bg-neutral-100 border-neutral-300 hover:border-neutral-400"
            } ${className}`}
        >
            {/* Sun Indicator */}
            <span
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-all duration-200 ${
                    !isDark
                        ? "bg-white text-neutral-950 shadow-sm"
                        : "text-neutral-500 group-hover:text-neutral-400"
                }`}
            >
                <Sun className="h-3.5 w-3.5" />
            </span>

            {/* Moon Indicator */}
            <span
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-all duration-200 ${
                    isDark
                        ? "bg-neutral-800 text-white shadow-sm"
                        : "text-neutral-400 group-hover:text-neutral-600"
                }`}
            >
                <Moon className="h-3.5 w-3.5" />
            </span>
        </button>
    );
}

