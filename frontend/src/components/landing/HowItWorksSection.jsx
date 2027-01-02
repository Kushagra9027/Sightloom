import React, { useEffect, useState } from "react";
import { UploadCloud, Sparkles, LineChart, CheckCircle2, ArrowRight } from "lucide-react";
import { RevealBlock, SpotlightGlassCard } from "./LandingMotion";

export default function HowItWorksSection({ onGetStartedClick }) {
    const [activeStep, setActiveStep] = useState(0);
    const [isPaused, setIsPaused] = useState(false);
    const [selectedFormat, setSelectedFormat] = useState("CSV");

    useEffect(() => {
        if (isPaused) return;
        const prefersReduced =
            typeof window !== "undefined" &&
            window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        if (prefersReduced) return;

        const timer = setInterval(() => {
            if (typeof document !== "undefined" && document.hidden) return;
            setActiveStep((prev) => (prev + 1) % 3);
        }, 3600);
        return () => clearInterval(timer);
    }, [isPaused]);

    const formatMeta = {
        CSV: "UTF-8 · Streaming Arrow Parser · 0.3s",
        XLSX: "Multi-sheet inference · Formula eval · 0.8s",
        JSON: "Nested flatten · Strict type map · 0.5s"
    };

    const steps = [
        {
            number: "01",
            accent: "sky",
            title: "Connect your data",
            subtitle: "Instant Ingest & Automated Schema Profiling",
            description:
                "Upload supported CSV, XLSX, and XLS datasets in seconds. Sightloom immediately parses columns, detects numerical vs categorical dimensions, handles nulls, and validates schema integrity.",
            icon: UploadCloud,
            highlight: "Sub-second ingest for files up to 100MB"
        },
        {
            number: "02",
            accent: "violet",
            title: "Discover insights",
            subtitle: "Autonomous Statistical Synthesis",
            description:
                "Sightloom's analytical engine inspects distribution metrics, computes multi-dimensional correlation matrices, flags statistically significant anomalies, and synthesizes key business takeaways.",
            icon: Sparkles,
            highlight: "18+ statistical indices computed simultaneously"
        },
        {
            number: "03",
            accent: "emerald",
            title: "Make informed decisions",
            subtitle: "Conversational Q&A & Horizon Forecasting",
            description:
                "Query your datasets conversationally with natural language, interact with real-time responsive charts, evaluate trained predictive models, and formulate evidence-backed strategic actions.",
            icon: LineChart,
            highlight: "Predictive forecasts with 95% confidence intervals"
        }
    ];

    return (
        <section
            id="how-it-works"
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
                        <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                        <span>SIMPLIFIED ANALYTICAL PIPELINE</span>
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 dark:text-white">
                        From raw records to strategic decisions in minutes.
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        No brittle ETL pipelines or complex query languages required. Upload your spreadsheet and let Sightloom&apos;s deterministic engine do the heavy lifting.
                    </p>
                </RevealBlock>

                {/* 3-Step Visual Progression Grid */}
                <div
                    className="relative grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10"
                    onMouseEnter={() => setIsPaused(true)}
                    onMouseLeave={() => setIsPaused(false)}
                >
                    {/* Visual connecting pipeline trace + travelling optical signal pulse */}
                    <div
                        className="hidden md:block absolute top-[48%] left-[15%] right-[15%] h-0.5 overflow-hidden pointer-events-none z-0"
                        aria-hidden="true"
                    >
                        <div className="w-full h-full border-t border-dashed border-neutral-300/80 dark:border-white/[0.12]" />
                        <div className="absolute top-0 left-0 h-full w-32 bg-gradient-to-r from-transparent via-sky-500 dark:via-cyan-400 to-transparent pipeline-beam-flow" />
                    </div>

                    {steps.map((step, idx) => {
                        const IconComponent = step.icon;
                        const isActive = activeStep === idx;

                        return (
                            <RevealBlock key={idx} delay={idx * 90} className="relative z-10 h-full">
                                <SpotlightGlassCard
                                    accent={step.accent}
                                    onClick={() => setActiveStep(idx)}
                                    onMouseEnter={() => setActiveStep(idx)}
                                    className={`h-full p-7 sm:p-8 flex flex-col justify-between cursor-pointer group ${
                                        isActive
                                            ? "border-sky-500/40 dark:border-sky-400/30 -translate-y-1"
                                            : "hover:-translate-y-0.5"
                                    }`}
                                >
                                    <div className="space-y-5">
                                        {/* Top Step Row: Icon & Large Number */}
                                        <div className="flex items-center justify-between">
                                            <div
                                                className={`w-12 h-12 rounded-2xl border flex items-center justify-center transition-colors duration-200 ${
                                                    isActive
                                                        ? "bg-sky-600 dark:bg-violet-600 text-white border-transparent shadow-md shadow-sky-500/20 dark:shadow-violet-500/20"
                                                        : "bg-neutral-950/[0.04] dark:bg-white/[0.05] border-neutral-200/70 dark:border-white/[0.08] text-neutral-900 dark:text-white group-hover:bg-sky-600 dark:group-hover:bg-violet-600 group-hover:text-white group-hover:border-transparent"
                                                }`}
                                            >
                                                <IconComponent className="w-5 h-5" />
                                            </div>

                                            <span
                                                className={`font-mono text-3xl sm:text-4xl font-black select-none transition-colors ${
                                                    isActive
                                                        ? "text-sky-600/35 dark:text-white/[0.22]"
                                                        : "text-neutral-300/80 dark:text-white/[0.10]"
                                                }`}
                                            >
                                                {step.number}
                                            </span>
                                        </div>

                                        {/* Headings */}
                                        <div className="space-y-1.5">
                                            <h3 className="text-lg sm:text-xl font-bold text-neutral-950 dark:text-white">
                                                {step.title}
                                            </h3>
                                            <div className="text-xs font-mono font-medium text-sky-700 dark:text-sky-400">
                                                {step.subtitle}
                                            </div>
                                        </div>

                                        {/* Description */}
                                        <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                                            {step.description}
                                        </p>

                                        {/* Interactive Micro-Demo Strip inside each step */}
                                        <div className="p-2.5 rounded-xl bg-neutral-50/80 dark:bg-white/[0.03] border border-neutral-200/60 dark:border-white/[0.06] text-[11px] font-mono">
                                            {idx === 0 && (
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center gap-1">
                                                        {Object.keys(formatMeta).map((fmt) => (
                                                            <button
                                                                key={fmt}
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    setSelectedFormat(fmt);
                                                                }}
                                                                className={`px-2 py-0.5 rounded text-[10px] transition cursor-pointer ${
                                                                    selectedFormat === fmt
                                                                        ? "bg-sky-600 text-white font-semibold"
                                                                        : "bg-neutral-200/70 dark:bg-white/[0.06] text-neutral-600 dark:text-neutral-300 hover:bg-neutral-300/70"
                                                                }`}
                                                            >
                                                                {fmt}
                                                            </button>
                                                        ))}
                                                    </div>
                                                    <div className="text-[10.5px] text-neutral-600 dark:text-neutral-300 truncate">
                                                        {formatMeta[selectedFormat]}
                                                    </div>
                                                </div>
                                            )}

                                            {idx === 1 && (
                                                <div className="flex items-center justify-between text-[10.5px]">
                                                    <span className="text-neutral-600 dark:text-neutral-300">Correlation Scan (Sample)</span>
                                                    <span className="text-violet-600 dark:text-violet-400 font-semibold">r = +0.82</span>
                                                </div>
                                            )}

                                            {idx === 2 && (
                                                <div className="flex items-center justify-between text-[10.5px]">
                                                    <span className="text-neutral-600 dark:text-neutral-300">Forecast Engine (Sample)</span>
                                                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">95.8% CI Preview</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Bottom Meta Highlight */}
                                    <div className="pt-5 mt-5 border-t border-neutral-200/60 dark:border-white/[0.06] flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                        <span>{step.highlight}</span>
                                    </div>
                                </SpotlightGlassCard>
                            </RevealBlock>
                        );
                    })}
                </div>

                {/* Bottom Callout */}
                <div className="mt-14 text-center">
                    <button
                        type="button"
                        onClick={onGetStartedClick}
                        className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer group"
                    >
                        <span>Ready to see it in action? Connect your first dataset</span>
                        <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                    </button>
                </div>
            </div>
        </section>
    );
}
