import React from "react";
import { ShieldCheck, Cpu, Database, Zap, Lock, Code2 } from "lucide-react";

export default function WhySightloomSection() {
    const pillars = [
        {
            icon: Cpu,
            title: "Deterministic Computation",
            subtitle: "Zero Mathematical Hallucinations",
            description: "Traditional LLM chat tools guess numbers. Sightloom isolates the model to intent translation, delegating all calculations to deterministic Python and SQL execution environments."
        },
        {
            icon: Lock,
            title: "Private Data Sovereignty",
            subtitle: "Never Used for Public Model Training",
            description: "Your proprietary datasets stay confidential. Data is processed in your isolated tenant session and never transmitted to train foundational AI models."
        },
        {
            icon: Database,
            title: "Unified Analytical Continuum",
            subtitle: "Eliminating Multi-Tool Friction",
            description: "Move from file ingestion to automated statistical profiling, multi-dimensional correlations, and predictive modeling in one fluid workflow instead of five siloed tools."
        },
        {
            icon: Zap,
            title: "Sub-Second In-Memory Latency",
            subtitle: "Fast Iteration on Real Data",
            description: "Engineered with optimized column-oriented processing for rapid statistical summaries, responsive chart updates, and low-latency conversational feedback."
        },
        {
            icon: Code2,
            title: "Auditable & Transparent",
            subtitle: "Verifiable Formulas & Step Logs",
            description: "Inspect the exact mathematical formulas, statistical tests, and query parameters generated behind every insight. Every finding is verifiable and reproducible."
        },
        {
            icon: ShieldCheck,
            title: "Enterprise Architecture",
            subtitle: "Role-Based Access & Cryptographic Security",
            description: "JWT access and HttpOnly refresh tokens, rate-limited endpoints, CSRF safeguards, and encrypted database connections built for production standards."
        }
    ];

    return (
        <section 
            id="about" 
            className="py-16 sm:py-24 md:py-28 border-t border-neutral-200/80 dark:border-neutral-800/80 bg-neutral-50/50 dark:bg-[#0B0B0E]/60 transition-colors scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Section Header */}
                <div className="text-center max-w-3xl mx-auto space-y-4 mb-16 sm:mb-20">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-100 dark:bg-[#14151B] border border-neutral-300/80 dark:border-neutral-800 text-xs font-mono font-medium text-neutral-800 dark:text-neutral-300">
                        <span>ARCHITECTURAL PRINCIPLES</span>
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 dark:text-white">
                        Designed for precision, privacy, and speed.
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        Sightloom is built from the ground up for teams who require mathematically sound, auditable intelligence rather than creative approximations.
                    </p>
                </div>

                {/* Pillars Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
                    {pillars.map((pillar, idx) => {
                        const Icon = pillar.icon;

                        return (
                            <div
                                key={idx}
                                className="rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111116] p-7 sm:p-8 shadow-sm hover:shadow-md dark:shadow-none hover:border-neutral-300 dark:hover:border-neutral-700 transition-all duration-300 flex flex-col justify-between group"
                            >
                                <div className="space-y-4">
                                    <div className="w-11 h-11 rounded-2xl bg-neutral-100 dark:bg-[#171822] text-neutral-900 dark:text-white flex items-center justify-center group-hover:bg-violet-600 group-hover:text-white transition-colors duration-300">
                                        <Icon className="w-5 h-5" />
                                    </div>

                                    <div className="space-y-1">
                                        <h3 className="text-base sm:text-lg font-bold text-neutral-950 dark:text-white">
                                            {pillar.title}
                                        </h3>
                                        <div className="text-xs font-mono font-semibold text-violet-700 dark:text-violet-400">
                                            {pillar.subtitle}
                                        </div>
                                    </div>

                                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                                        {pillar.description}
                                    </p>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}

