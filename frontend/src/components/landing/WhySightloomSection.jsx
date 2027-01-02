import React, { useState } from "react";
import { ShieldCheck, Cpu, Database, Zap, Lock, Code2 } from "lucide-react";
import { RevealBlock, SpotlightGlassCard } from "./LandingMotion";

export default function WhySightloomSection() {
    const [activePillarIdx, setActivePillarIdx] = useState(null);

    const pillars = [
        {
            icon: Cpu,
            accent: "sky",
            badge: "Python + DuckDB",
            title: "Deterministic Computation",
            subtitle: "Zero Mathematical Hallucinations",
            description:
                "Traditional LLM chat tools guess numbers. Sightloom isolates the model to intent translation, delegating all calculations to deterministic Python and SQL execution environments."
        },
        {
            icon: Lock,
            accent: "emerald",
            badge: "0% External Retention",
            title: "Private Data Sovereignty",
            subtitle: "Never Used for Public Model Training",
            description:
                "Your proprietary datasets stay confidential. Data is processed in your isolated tenant session and never transmitted to train foundational AI models."
        },
        {
            icon: Database,
            accent: "violet",
            badge: "Single Workflow",
            title: "Unified Analytical Continuum",
            subtitle: "Eliminating Multi-Tool Friction",
            description:
                "Move from file ingestion to automated statistical profiling, multi-dimensional correlations, and predictive modeling in one fluid workflow instead of five siloed tools."
        },
        {
            icon: Zap,
            accent: "sky",
            badge: "< 12ms P95 Query",
            title: "Sub-Second In-Memory Latency",
            subtitle: "Fast Iteration on Real Data",
            description:
                "Engineered with optimized column-oriented processing for rapid statistical summaries, responsive chart updates, and low-latency conversational feedback."
        },
        {
            icon: Code2,
            accent: "indigo",
            badge: "Verifiable Queries",
            title: "Auditable & Transparent",
            subtitle: "Verifiable Formulas & Step Logs",
            description:
                "Inspect the exact mathematical formulas, statistical tests, and query parameters generated behind every insight. Every finding is verifiable and reproducible."
        },
        {
            icon: ShieldCheck,
            accent: "emerald",
            badge: "SHA-256 + HttpOnly",
            title: "Enterprise Architecture",
            subtitle: "Role-Based Access & Cryptographic Security",
            description:
                "JWT access and HttpOnly refresh tokens, rate-limited endpoints, CSRF safeguards, and encrypted database connections built for production standards."
        }
    ];

    return (
        <section
            id="about"
            className="relative py-16 sm:py-24 md:py-28 bg-transparent transition-colors scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div
                    className="h-px w-full bg-gradient-to-r from-transparent via-neutral-300/70 dark:via-white/[0.08] to-transparent mb-14 sm:mb-20"
                    aria-hidden="true"
                />

                {/* Section Header */}
                <RevealBlock className="text-center max-w-3xl mx-auto space-y-4 mb-16 sm:mb-20">
                    <div className="inline-flex items-center gap-2 text-xs font-mono font-medium tracking-widest uppercase text-neutral-500 dark:text-neutral-400 select-none">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>ARCHITECTURAL PRINCIPLES</span>
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 dark:text-white">
                        Designed for precision, privacy, and speed.
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        Sightloom is built from the ground up for teams who require mathematically sound, auditable intelligence rather than creative approximations.
                    </p>
                </RevealBlock>

                {/* Pillars Grid with Cursor Spotlight & Telemetry Specs */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                    {pillars.map((pillar, idx) => {
                        const Icon = pillar.icon;
                        const isActive = activePillarIdx === idx;

                        return (
                            <RevealBlock key={idx} delay={idx * 65} className="h-full">
                                <SpotlightGlassCard
                                    accent={pillar.accent}
                                    onMouseEnter={() => setActivePillarIdx(idx)}
                                    onMouseLeave={() => setActivePillarIdx(null)}
                                    onClick={() => setActivePillarIdx(isActive ? null : idx)}
                                    className="h-full p-7 sm:p-8 hover:-translate-y-1 flex flex-col justify-between group cursor-pointer"
                                >
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="w-11 h-11 rounded-2xl bg-neutral-950/[0.04] dark:bg-white/[0.05] border border-neutral-200/60 dark:border-white/[0.07] text-neutral-900 dark:text-white flex items-center justify-center group-hover:bg-sky-600 dark:group-hover:bg-violet-600 group-hover:text-white group-hover:border-transparent transition-colors duration-200">
                                                <Icon className="w-5 h-5" />
                                            </div>

                                            <span
                                                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border transition-colors ${
                                                    isActive
                                                        ? "bg-sky-500/12 border-sky-400/40 text-sky-700 dark:text-sky-300"
                                                        : "bg-neutral-100/80 dark:bg-white/[0.04] border-neutral-200/70 dark:border-white/[0.08] text-neutral-600 dark:text-neutral-400"
                                                }`}
                                            >
                                                {pillar.badge}
                                            </span>
                                        </div>

                                        <div className="space-y-1">
                                            <h3 className="text-base sm:text-lg font-bold text-neutral-950 dark:text-white">
                                                {pillar.title}
                                            </h3>
                                            <div className="text-xs font-mono font-semibold text-sky-700 dark:text-sky-400">
                                                {pillar.subtitle}
                                            </div>
                                        </div>

                                        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                                            {pillar.description}
                                        </p>
                                    </div>
                                </SpotlightGlassCard>
                            </RevealBlock>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
