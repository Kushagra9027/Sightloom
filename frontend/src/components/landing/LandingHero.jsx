import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Database, ChevronDown, ShieldCheck, Binary } from "lucide-react";
import HeroDataVisualization from "./HeroDataVisualization";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

const AUDIENCE_ROLES = [
    "Solution Seekers",
    "Data Strategists",
    "Forecast Builders",
    "Standard Setters",
    "Decision Makers."
];

// Clone the first entry at the end so the vertical slot reel loops seamlessly upward
const REEL_ITEMS = [...AUDIENCE_ROLES, AUDIENCE_ROLES[0]];

function EditorialAudienceMarquee() {
    const [slotIndex, setSlotIndex] = useState(0);
    const [isAnimating, setIsAnimating] = useState(true);
    const [reducedMotion, setReducedMotion] = useState(() =>
        typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
    );

    const resetTimerRef = useRef(null);

    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        const onChange = (e) => setReducedMotion(e.matches);
        mq.addEventListener?.("change", onChange);
        return () => mq.removeEventListener?.("change", onChange);
    }, []);

    useEffect(() => {
        if (reducedMotion) return;

        const interval = setInterval(() => {
            if (typeof document !== "undefined" && document.hidden) return;
            setIsAnimating(true);
            setSlotIndex((prev) => (prev >= AUDIENCE_ROLES.length ? 1 : prev + 1));
        }, 2200);

        return () => {
            clearInterval(interval);
            if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
        };
    }, [reducedMotion]);

    const handleTransitionEnd = (e) => {
        if (e.propertyName !== "transform") return;
        if (slotIndex === AUDIENCE_ROLES.length) {
            setIsAnimating(false);
            setSlotIndex(0);
            resetTimerRef.current = setTimeout(() => {
                setIsAnimating(true);
            }, 32);
        }
    };

    return (
        <div
            className="inline-flex items-center justify-center gap-x-2 sm:gap-x-2.5 text-[12px] xs:text-sm sm:text-base md:text-[17px] font-mono tracking-tight select-none whitespace-nowrap"
            aria-live="polite"
        >
            <span className="inline-flex items-center h-[1.5em] leading-[1.5em] text-neutral-600 dark:text-neutral-300 font-normal shrink-0">
                Sightloom is for
            </span>

            {/* Matched h-[1.5em] items-center flex track so rolling phrase sits pixel-level with prefix */}
            <div
                className="relative overflow-hidden h-[1.5em] min-w-[17ch] slot-roller-mask text-left"
                style={{ contain: "layout paint" }}
            >
                <div
                    onTransitionEnd={handleTransitionEnd}
                    className="flex flex-col will-change-transform"
                    style={{
                        transform: `translate3d(0, -${slotIndex * 1.5}em, 0)`,
                        transition:
                            reducedMotion || !isAnimating
                                ? "none"
                                : "transform 520ms cubic-bezier(0.16, 1, 0.3, 1)"
                    }}
                >
                    {REEL_ITEMS.map((role, idx) => (
                        <span
                            key={`${role}-${idx}`}
                            className="h-[1.5em] leading-[1.5em] flex items-center whitespace-nowrap font-semibold text-neutral-950 dark:text-sky-300"
                            aria-hidden={idx !== slotIndex % REEL_ITEMS.length}
                        >
                            {role}
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default function LandingHero({ onDiscoverClick }) {
    const navigate = useNavigate();
    const { isAuthenticated } = useAuth();
    const { isDark } = useTheme();

    const handlePrimaryClick = () => {
        if (isAuthenticated) {
            navigate("/dashboard");
        } else {
            navigate("/signup");
        }
    };

    return (
        <section
            id="hero"
            className="relative pt-6 sm:pt-9 md:pt-10 pb-8 sm:pb-12 overflow-visible scroll-mt-20 sm:scroll-mt-24"
        >
            {/* Moving GPU-Free Soft Radial Hero Aura (Pure translate3d drift, zero blur cost) */}
            <div
                className="absolute inset-x-0 -top-28 sm:-top-32 bottom-0 pointer-events-none z-0 select-none overflow-hidden"
                aria-hidden="true"
            >
                <div
                    className="absolute -top-[10%] left-1/2 -translate-x-1/2 w-[110vw] max-w-[1320px] h-[620px] obsidian-mesh-b pointer-events-none"
                    style={{
                        background: isDark
                            ? "radial-gradient(ellipse 46% 42% at 36% 36%, rgba(134, 234, 197, 0.16) 0%, rgba(20, 184, 166, 0.07) 44%, transparent 74%), radial-gradient(ellipse 44% 42% at 66% 34%, rgba(244, 229, 164, 0.12) 0%, rgba(245, 166, 160, 0.06) 42%, transparent 72%), radial-gradient(ellipse 56% 50% at 50% 46%, rgba(56, 189, 248, 0.16) 0%, rgba(59, 130, 246, 0.07) 48%, transparent 78%)"
                            : "radial-gradient(ellipse 46% 42% at 36% 36%, rgba(134, 234, 197, 0.30) 0%, rgba(20, 184, 166, 0.14) 44%, transparent 74%), radial-gradient(ellipse 44% 42% at 66% 34%, rgba(244, 229, 164, 0.26) 0%, rgba(245, 166, 160, 0.14) 42%, transparent 72%), radial-gradient(ellipse 56% 50% at 50% 46%, rgba(56, 189, 248, 0.24) 0%, rgba(59, 130, 246, 0.11) 48%, transparent 78%)"
                    }}
                />
            </div>

            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="text-center max-w-3xl mx-auto space-y-3.5 sm:space-y-4">
                    {/* Kaggle-Style Unboxed Rolling Audience Marquee */}
                    <div className="pt-0.5 flex items-center justify-center">
                        <EditorialAudienceMarquee />
                    </div>

                    {/* Main Cinematic Headline */}
                    <h1 className="text-3xl xs:text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.08] sm:leading-[1.04] px-1">
                        Turn data into <br className="hidden sm:inline" />
                        <span className="bg-gradient-to-r from-neutral-950 via-sky-800 to-indigo-700 dark:from-white dark:via-neutral-100 dark:to-sky-200 bg-clip-text text-transparent">
                            direction.
                        </span>
                    </h1>

                    {/* Supporting Editorial Description */}
                    <p className="text-sm sm:text-base md:text-lg text-neutral-600 dark:text-neutral-300/95 max-w-2xl mx-auto leading-relaxed font-normal px-2">
                        Bring your data together, uncover meaningful patterns, and make smarter decisions with intelligent analytics.
                    </p>

                    {/* Action CTAs */}
                    <div className="pt-1 sm:pt-2 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 w-full max-w-md mx-auto sm:max-w-none">
                        <button
                            type="button"
                            onClick={handlePrimaryClick}
                            className="obsidian-cta-btn w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-6 sm:px-7 py-3.5 text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.98] transition-[transform,background-color] duration-150 shadow-lg shadow-neutral-950/15 dark:shadow-[0_10px_32px_rgba(255,255,255,0.12)] cursor-pointer group"
                        >
                            <span className="obsidian-cta-ring" aria-hidden="true" />
                            <span>{isAuthenticated ? "Open Workspace" : "Start exploring"}</span>
                            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                        </button>

                        <button
                            type="button"
                            onClick={onDiscoverClick}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl border border-neutral-300/80 hover:border-neutral-400 dark:border-white/[0.12] dark:hover:border-white/[0.22] bg-white/90 dark:bg-[#0D121C]/90 text-neutral-800 dark:text-neutral-100 px-6 py-3.5 text-sm font-medium hover:bg-white dark:hover:bg-[#131A29] active:scale-[0.98] transition-[transform,background-color,border-color] duration-150 cursor-pointer"
                        >
                            <span>Discover the platform</span>
                            <ChevronDown className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
                        </button>
                    </div>

                    {/* Open Editorial Trust Indicators */}
                    <div className="pt-2 sm:pt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-neutral-600 dark:text-neutral-400 px-2">
                        <span className="flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400/80 shrink-0" />
                            <span>CSV, XLSX, XLS Ingest</span>
                        </span>
                        <span className="hidden sm:inline text-neutral-300 dark:text-white/15">•</span>
                        <span className="flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400/80 shrink-0" />
                            <span>Tenant-Isolated Analytics</span>
                        </span>
                        <span className="hidden sm:inline text-neutral-300 dark:text-white/15">•</span>
                        <span className="flex items-center gap-1.5">
                            <Binary className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400/80 shrink-0" />
                            <span>Deterministic Math Engines</span>
                        </span>
                    </div>
                </div>

                {/* Hero Animated Analytics Visualization */}
                <div className="mt-6 sm:mt-7">
                    <HeroDataVisualization />
                </div>
            </div>
        </section>
    );
}
