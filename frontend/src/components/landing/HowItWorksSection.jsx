import React from "react";
import { UploadCloud, Sparkles, LineChart, CheckCircle2, ArrowRight } from "lucide-react";

export default function HowItWorksSection({ onGetStartedClick }) {
    const steps = [
        {
            number: "01",
            title: "Connect your data",
            subtitle: "Instant Ingest & Automated Schema Profiling",
            description: "Upload supported CSV, XLSX, and XLS datasets in seconds. Sightloom immediately parses columns, detects numerical vs categorical dimensions, handles nulls, and validates schema integrity.",
            badge: "CSV & Excel Formats",
            icon: UploadCloud,
            highlight: "Sub-second ingest for files up to 100MB"
        },
        {
            number: "02",
            title: "Discover insights",
            subtitle: "Autonomous Statistical Synthesis",
            description: "Sightloom's analytical engine inspects distribution metrics, computes multi-dimensional correlation matrices, flags statistically significant anomalies, and synthesizes key business takeaways.",
            badge: "Zero Hallucination EDA",
            icon: Sparkles,
            highlight: "18+ statistical indices computed simultaneously"
        },
        {
            number: "03",
            title: "Make informed decisions",
            subtitle: "Conversational Q&A & Horizon Forecasting",
            description: "Query your datasets conversationally with natural language, interact with real-time responsive charts, evaluate trained predictive models, and formulate evidence-backed strategic actions.",
            badge: "Actionable Outputs",
            icon: LineChart,
            highlight: "Predictive forecasts with 95% confidence intervals"
        }
    ];

    return (
        <section 
            id="how-it-works" 
            className="py-16 sm:py-24 md:py-28 border-t border-neutral-200/80 dark:border-neutral-800/80 bg-neutral-50/50 dark:bg-[#0B0B0E]/60 transition-colors scroll-mt-20 sm:scroll-mt-24"
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                {/* Section Header */}
                <div className="text-center max-w-3xl mx-auto space-y-4 mb-16 sm:mb-20">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-100 dark:bg-[#14151B] border border-neutral-300/80 dark:border-neutral-800 text-xs font-mono font-medium text-neutral-800 dark:text-neutral-300">
                        <span>SIMPLIFIED ANALYTICAL PIPELINE</span>
                    </div>
                    <h2 className="text-3xl sm:text-5xl font-black tracking-tight text-neutral-950 dark:text-white">
                        From raw records to strategic decisions in minutes.
                    </h2>
                    <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        No brittle ETL pipelines or complex query languages required. Upload your spreadsheet and let Sightloom's deterministic engine do the heavy lifting.
                    </p>
                </div>

                {/* 3-Step Visual Progression Grid */}
                <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10">
                    {/* Visual connecting line behind cards on desktop */}
                    <div className="hidden md:block absolute top-1/2 left-[15%] right-[15%] h-0.5 border-t-2 border-dashed border-neutral-200 dark:border-neutral-800 -translate-y-16 pointer-events-none z-0" />

                    {steps.map((step, idx) => {
                        const IconComponent = step.icon;

                        return (
                            <div
                                key={idx}
                                className="relative z-10 rounded-3xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111116] p-7 sm:p-8 shadow-md hover:shadow-xl dark:shadow-none hover:border-neutral-300 dark:hover:border-neutral-700 transition-all duration-300 flex flex-col justify-between group"
                            >
                                <div className="space-y-5">
                                    {/* Top Step Row: Icon & Large Number */}
                                    <div className="flex items-center justify-between">
                                        <div className="w-12 h-12 rounded-2xl bg-neutral-100 dark:bg-[#191924] border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-white flex items-center justify-center group-hover:scale-105 group-hover:bg-violet-600 group-hover:text-white group-hover:border-violet-600 transition-all duration-300">
                                            <IconComponent className="w-5 h-5" />
                                        </div>

                                        <span className="font-mono text-3xl sm:text-4xl font-black text-neutral-300 dark:text-neutral-800 select-none">
                                            {step.number}
                                        </span>
                                    </div>

                                    {/* Headings */}
                                    <div className="space-y-1.5">
                                        <h3 className="text-lg sm:text-xl font-bold text-neutral-950 dark:text-white">
                                            {step.title}
                                        </h3>
                                        <div className="text-xs font-mono font-medium text-violet-700 dark:text-violet-400">
                                            {step.subtitle}
                                        </div>
                                    </div>

                                    {/* Description */}
                                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                                        {step.description}
                                    </p>
                                </div>

                                {/* Bottom Meta Highlight */}
                                <div className="pt-6 mt-6 border-t border-neutral-100 dark:border-neutral-800/80 flex items-center gap-2 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                    <span>{step.highlight}</span>
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* Bottom Callout */}
                <div className="mt-14 text-center">
                    <button
                        type="button"
                        onClick={onGetStartedClick}
                        className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-neutral-900 dark:text-white hover:text-violet-600 dark:hover:text-violet-400 transition cursor-pointer"
                    >
                        <span>Ready to see it in action? Connect your first dataset</span>
                        <ArrowRight className="w-4 h-4" />
                    </button>
                </div>
            </div>
        </section>
    );
}
