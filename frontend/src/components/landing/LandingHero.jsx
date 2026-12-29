import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Sparkles, Database, ChevronDown, ShieldCheck, Binary } from "lucide-react";
import HeroDataVisualization from "./HeroDataVisualization";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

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
            className="relative pt-8 sm:pt-10 md:pt-12 pb-8 sm:pb-10 overflow-hidden scroll-mt-20 sm:scroll-mt-24"
        >
            {/* Scoped Ambient Glow Animation: Single-Source Subtle Stationary Drift (No Orbiting, No Rotation) */}
            <style>{`
                @keyframes heroAmbientStationaryDrift {
                    0%, 100% {
                        transform: translate(-50%, -50%) translate3d(0px, 0px, 0px) scale(1.0);
                        opacity: 0.94;
                    }
                    50% {
                        transform: translate(-50%, -50%) translate3d(5px, -4px, 0px) scale(1.012);
                        opacity: 1.0;
                    }
                }

                .animate-hero-atmosphere-drift {
                    animation: heroAmbientStationaryDrift 28s cubic-bezier(0.42, 0, 0.58, 1) infinite;
                    will-change: transform, opacity;
                }

                @media (prefers-reduced-motion: reduce) {
                    .animate-hero-atmosphere-drift {
                        animation: none;
                    }
                }
            `}</style>

            {/* Ambient Atmosphere Wrapper - Confined Strictly to Hero Heading Zone */}
            <div 
                className="absolute inset-0 pointer-events-none overflow-hidden z-0 select-none" 
                aria-hidden="true"
                style={{
                    maskImage: "radial-gradient(ellipse 90% 75% at 50% 28%, black 40%, rgba(0,0,0,0.7) 65%, transparent 95%)",
                    WebkitMaskImage: "radial-gradient(ellipse 90% 75% at 50% 28%, black 40%, rgba(0,0,0,0.7) 65%, transparent 95%)"
                }}
            >
                {/* Single Multicoloured Ambient Glow Behind Headline (Mint, Teal, Cyan, Sky Blue, Warm Yellow, Coral) */}
                <div 
                    className="absolute top-[26%] sm:top-[28%] left-[50%] w-[860px] sm:w-[1080px] md:w-[1240px] h-[460px] sm:h-[540px] rounded-full blur-[110px] sm:blur-[140px] animate-hero-atmosphere-drift pointer-events-none"
                    style={{
                        background: isDark
                            ? "radial-gradient(ellipse 50% 45% at 36% 38%, rgba(134, 234, 197, 0.28) 0%, rgba(20, 184, 166, 0.20) 38%, transparent 72%), radial-gradient(ellipse 48% 45% at 64% 36%, rgba(244, 229, 164, 0.22) 0%, rgba(245, 166, 160, 0.18) 35%, transparent 70%), radial-gradient(ellipse 55% 50% at 50% 50%, rgba(56, 189, 248, 0.22) 0%, rgba(59, 130, 246, 0.16) 45%, transparent 80%)"
                            : "radial-gradient(ellipse 50% 45% at 36% 38%, rgba(134, 234, 197, 0.42) 0%, rgba(20, 184, 166, 0.30) 38%, transparent 72%), radial-gradient(ellipse 48% 45% at 64% 36%, rgba(244, 229, 164, 0.35) 0%, rgba(245, 166, 160, 0.26) 35%, transparent 70%), radial-gradient(ellipse 55% 50% at 50% 50%, rgba(56, 189, 248, 0.32) 0%, rgba(59, 130, 246, 0.22) 45%, transparent 80%)"
                    }}
                />
            </div>

            <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="text-center max-w-3xl mx-auto space-y-3 sm:space-y-4">
                    {/* Announcement Badge Pill */}
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-neutral-300/80 dark:border-neutral-800 bg-neutral-100/90 dark:bg-[#121319]/90 backdrop-blur-md text-[11px] font-medium text-neutral-800 dark:text-neutral-300 shadow-sm animate-auth-card select-none">
                        <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                        <span className="font-semibold tracking-wide">SIGHTLOOM INTELLIGENCE ENGINE</span>
                        <span className="w-1 h-1 rounded-full bg-neutral-400 dark:bg-neutral-600 hidden sm:inline-block" />
                        <span className="text-neutral-500 dark:text-neutral-400 hidden sm:inline-block">Autonomous BI &amp; Predictive Modeling</span>
                    </div>

                    {/* Main Cinematic Headline */}
                    <h1 className="text-3xl xs:text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.12] sm:leading-[1.06] auth-stagger-1 px-1 dark:drop-shadow-[0_2px_16px_rgba(0,0,0,0.7)]">
                        Turn data into <br className="hidden sm:inline" />
                        <span className="bg-gradient-to-r from-neutral-950 via-neutral-800 to-neutral-700 dark:from-white dark:via-neutral-100 dark:to-neutral-200 bg-clip-text text-transparent">
                            direction.
                        </span>
                    </h1>

                    {/* Supporting Editorial Description */}
                    <p className="text-sm sm:text-base md:text-lg text-neutral-700 dark:text-neutral-200 max-w-2xl mx-auto leading-relaxed font-normal auth-stagger-2 px-2 dark:drop-shadow-[0_1px_8px_rgba(0,0,0,0.8)]">
                        Bring your data together, uncover meaningful patterns, and make smarter decisions with intelligent analytics.
                    </p>

                    {/* Action CTAs */}
                    <div className="pt-2 sm:pt-4 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 auth-stagger-3 w-full max-w-md mx-auto sm:max-w-none">
                        <button
                            type="button"
                            onClick={handlePrimaryClick}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-6 sm:px-7 py-3.5 text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 active:scale-[0.98] transition-all shadow-lg shadow-neutral-950/15 dark:shadow-white/10 cursor-pointer group"
                        >
                            <span>{isAuthenticated ? "Open Workspace" : "Start exploring"}</span>
                            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                        </button>

                        <button
                            type="button"
                            onClick={onDiscoverClick}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl border border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-700 bg-white dark:bg-[#111114] text-neutral-800 dark:text-neutral-200 px-6 py-3.5 text-sm font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800/70 active:scale-[0.98] transition cursor-pointer"
                        >
                            <span>Discover the platform</span>
                            <ChevronDown className="w-4 h-4 text-neutral-500" />
                        </button>
                    </div>

                    {/* Trust / Compatibility Indicators */}
                    <div className="pt-3 sm:pt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-neutral-600 dark:text-neutral-300 auth-stagger-4 px-2">
                        <span className="flex items-center gap-1.5">
                            <Database className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                            <span>CSV, XLSX, XLS Ingest</span>
                        </span>
                        <span className="hidden sm:inline text-neutral-300 dark:text-neutral-700">•</span>
                        <span className="flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                            <span>Zero Public LLM Training</span>
                        </span>
                        <span className="hidden sm:inline text-neutral-300 dark:text-neutral-700">•</span>
                        <span className="flex items-center gap-1.5">
                            <Binary className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                            <span>Deterministic Math Engines</span>
                        </span>
                    </div>
                </div>

                {/* Hero Animated Analytics Visualization */}
                <div className="mt-6 sm:mt-8 md:mt-9 auth-stagger-5">
                    <HeroDataVisualization />
                </div>
            </div>
        </section>
    );
}
