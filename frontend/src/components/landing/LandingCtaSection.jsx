import React from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Sparkles, CheckCircle2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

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
        <section className="py-20 sm:py-28 relative overflow-hidden">
            {/* Ambient Background Gradient Glow */}
            <div className="absolute inset-0 bg-gradient-to-b from-transparent via-violet-500/5 to-transparent pointer-events-none" />

            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                <div className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-neutral-950 text-white dark:bg-[#121319] p-8 sm:p-14 lg:p-16 text-center space-y-7 shadow-2xl relative overflow-hidden">
                    {/* Interior Radial Glow */}
                    <div className="absolute top-0 right-1/4 w-96 h-96 bg-violet-600/20 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

                    {/* Small Badge */}
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 dark:bg-white/5 border border-white/15 text-xs font-mono text-neutral-300">
                        <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                        <span>START EXPLORING WITH SIGHTLOOM</span>
                    </div>

                    {/* Headline */}
                    <h2 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight text-white leading-[1.1] max-w-3xl mx-auto">
                        Transform your data into <br className="hidden sm:inline" />
                        decisive direction today.
                    </h2>

                    {/* Description */}
                    <p className="text-sm sm:text-base md:text-lg text-neutral-400 max-w-xl mx-auto leading-relaxed">
                        Join data teams, executives, and analysts who rely on Sightloom for evidence-backed intelligence and predictive forecasting.
                    </p>

                    {/* Action Buttons */}
                    <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
                        <button
                            type="button"
                            onClick={handlePrimaryClick}
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-2xl bg-white text-neutral-950 px-7 py-3.5 text-sm font-semibold hover:bg-neutral-100 active:scale-[0.98] transition shadow-lg shadow-white/10 cursor-pointer group"
                        >
                            <span>{isAuthenticated ? "Open Workspace" : "Start exploring free"}</span>
                            <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                        </button>

                        {!isAuthenticated && (
                            <button
                                type="button"
                                onClick={() => navigate("/login")}
                                className="w-full sm:w-auto inline-flex items-center justify-center rounded-2xl border border-neutral-700 bg-neutral-900/80 hover:bg-neutral-800 text-white px-6 py-3.5 text-sm font-medium transition cursor-pointer"
                            >
                                Sign in to workspace
                            </button>
                        )}
                    </div>

                    {/* Micro Highlights */}
                    <div className="pt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-neutral-400 font-mono">
                        <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>No credit card required</span>
                        </span>
                        <span className="hidden sm:inline text-neutral-700">•</span>
                        <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Instant setup with CSV/Excel</span>
                        </span>
                        <span className="hidden sm:inline text-neutral-700">•</span>
                        <span className="flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Local &amp; private data processing</span>
                        </span>
                    </div>
                </div>
            </div>
        </section>
    );
}

