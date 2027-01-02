import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Sparkles, CheckCircle2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { RevealBlock, SpotlightGlassCard } from "./LandingMotion";

export default function LandingCtaSection() {
    const navigate = useNavigate();
    const { isAuthenticated } = useAuth();

    const handlePrimaryClick = () => {
        if (isAuthenticated) {
            navigate("/dashboard");
        } else {
            navigate("/signup");
        }
    };

    return (
        <section className="py-20 sm:py-28 relative overflow-hidden bg-transparent">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <RevealBlock>
                    <SpotlightGlassCard
                        accent="violet"
                        className="p-8 sm:p-14 lg:p-16 text-center text-neutral-950 dark:text-white"
                    >
                        {/* Kinetic Moving Internal Aurora Waves (Zero blur filter cost) */}
                        <div
                            className="pointer-events-none absolute -top-24 -left-16 w-[560px] h-[360px] obsidian-mesh-a"
                            aria-hidden="true"
                            style={{
                                background:
                                    "radial-gradient(ellipse at center, rgba(139, 92, 246, 0.16) 0%, rgba(56, 189, 248, 0.08) 45%, transparent 72%)"
                            }}
                        />
                        <div
                            className="pointer-events-none absolute -bottom-24 -right-16 w-[560px] h-[360px] obsidian-mesh-b"
                            aria-hidden="true"
                            style={{
                                background:
                                    "radial-gradient(ellipse at center, rgba(16, 185, 129, 0.14) 0%, rgba(56, 189, 248, 0.08) 45%, transparent 72%)"
                            }}
                        />

                        <div className="relative z-10 space-y-7">
                            {/* Unboxed Editorial Eyebrow */}
                            <div className="inline-flex items-center gap-2 text-xs font-mono tracking-widest uppercase text-neutral-500 dark:text-neutral-300 select-none">
                                <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                                <span>START EXPLORING WITH SIGHTLOOM</span>
                            </div>

                            {/* Headline */}
                            <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-neutral-950 dark:text-white leading-[1.1] max-w-3xl mx-auto">
                                Transform your data into <br className="hidden sm:inline" />
                                decisive direction today.
                            </h2>

                            {/* Description */}
                            <p className="text-sm sm:text-base md:text-lg text-neutral-600 dark:text-neutral-300 max-w-xl mx-auto leading-relaxed">
                                Join data teams, executives, and analysts who rely on Sightloom for evidence-backed intelligence and predictive forecasting.
                            </p>

                            {/* Action Buttons */}
                            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
                                <button
                                    type="button"
                                    onClick={handlePrimaryClick}
                                    className="obsidian-cta-btn w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-7 py-3.5 text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.98] transition-[transform,background-color] duration-150 shadow-lg shadow-neutral-950/15 dark:shadow-[0_10px_32px_rgba(255,255,255,0.12)] cursor-pointer group"
                                >
                                    <span className="obsidian-cta-ring" aria-hidden="true" />
                                    <span>{isAuthenticated ? "Open Workspace" : "Start exploring free"}</span>
                                    <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                                </button>

                                {!isAuthenticated && (
                                    <button
                                        type="button"
                                        onClick={() => navigate("/login")}
                                        className="w-full sm:w-auto inline-flex items-center justify-center rounded-2xl border border-neutral-300/75 dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.05] hover:bg-white dark:hover:bg-white/[0.10] text-neutral-900 dark:text-white px-6 py-3.5 text-sm font-medium transition-colors cursor-pointer"
                                    >
                                        Sign in to workspace
                                    </button>
                                )}
                            </div>

                            {/* Micro Highlights */}
                            <div className="pt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                                <span className="flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                                    <span>No credit card required</span>
                                </span>
                                <span className="hidden sm:inline text-neutral-300 dark:text-white/15">•</span>
                                <span className="flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                                    <span>Instant setup with CSV/Excel</span>
                                </span>
                                <span className="hidden sm:inline text-neutral-300 dark:text-white/15">•</span>
                                <span className="flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                                    <span>Local &amp; private data processing</span>
                                </span>
                            </div>
                        </div>
                    </SpotlightGlassCard>
                </RevealBlock>
            </div>
        </section>
    );
}
