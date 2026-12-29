import React from "react";
import { BarChart3, Sparkles, MessageSquare, MoreHorizontal } from "lucide-react";
import AuthThemeToggle from "./AuthThemeToggle";

export default function AuthBrandPanel() {
    return (
        <aside
            aria-label="Sightloom Product Highlights"
            className="relative w-full h-full min-h-screen md:min-h-0 flex flex-col justify-between p-5 sm:p-6 lg:p-7 xl:p-10 bg-neutral-50 dark:bg-[#070709] overflow-hidden select-none"
        >
            {/* Ambient Radial Violet & Indigo Glow (Strictly bounded) */}
            <div
                className="pointer-events-none absolute inset-0 overflow-hidden opacity-40 dark:opacity-60"
                aria-hidden="true"
                style={{
                    background:
                        "radial-gradient(circle at 65% 45%, rgba(124, 58, 237, 0.16) 0%, rgba(99, 102, 241, 0.06) 40%, transparent 75%)"
                }}
            />

            {/* Abstract Wave Lines (Continuous flowing data streams) */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-75 dark:opacity-30" aria-hidden="true">
                <svg
                    viewBox="0 0 1000 1000"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-full h-full object-cover scale-105"
                >
                    <path
                        d="M -100 600 C 200 450, 400 750, 700 550 C 900 400, 1000 650, 1200 500"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        className="text-violet-500/65 dark:text-violet-400 animate-wave-stream-1"
                    />
                    <path
                        d="M -100 640 C 200 490, 420 790, 720 590 C 920 440, 1020 690, 1200 540"
                        stroke="currentColor"
                        strokeWidth="1.1"
                        className="text-indigo-500/55 dark:text-indigo-300 animate-wave-stream-2"
                    />
                    <path
                        d="M -100 680 C 220 530, 440 830, 740 630 C 940 480, 1040 730, 1200 580"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        className="text-violet-600/50 dark:text-violet-500 animate-wave-stream-3"
                    />
                </svg>
            </div>

            {/* Top Bar with Theme Toggle */}
            <header className="relative z-20 flex justify-end items-center h-8 sm:h-9 shrink-0">
                <AuthThemeToggle />
            </header>

            {/* Main Showcase Section */}
            <section className="relative z-10 flex flex-col justify-center my-auto py-1 sm:py-2 w-full max-w-lg mx-auto">
                {/* Headline & Subtitle */}
                <h1 className="text-2xl sm:text-3xl lg:text-4xl xl:text-[42px] font-bold tracking-tight text-neutral-950 dark:text-white leading-[1.15] max-w-md">
                    Turn data into<br className="hidden sm:inline" /> direction.
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-neutral-700 dark:text-neutral-400 max-w-md leading-relaxed font-normal">
                    Bring your data together, uncover patterns, and make smarter decisions with AI-powered analytics.
                </p>

                {/* Glassmorphic Dataset Overview Card */}
                <div className="mt-4 sm:mt-5 w-full rounded-2xl border border-neutral-300/80 dark:border-white/10 bg-white/95 dark:bg-[#121319]/90 backdrop-blur-xl p-3.5 sm:p-4 lg:p-5 shadow-lg shadow-neutral-200/50 dark:shadow-2xl transition-all duration-200">
                    {/* Card Header */}
                    <div className="flex items-center justify-between pb-2.5 sm:pb-3 border-b border-neutral-200/80 dark:border-white/5">
                        <div className="flex items-center gap-2.5">
                            <BarChart3 className="w-4 h-4 text-neutral-800 dark:text-neutral-300" />
                            <span className="text-xs sm:text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                                Dataset Overview
                            </span>
                        </div>
                        <button
                            type="button"
                            aria-label="Dataset options"
                            className="text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-300 p-1 transition-colors cursor-pointer"
                        >
                            <MoreHorizontal className="w-4 h-4" />
                        </button>
                    </div>

                    {/* 4-Column Metric Grid */}
                    <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:gap-4 py-2 sm:py-2.5">
                        <div>
                            <span className="block text-[10px] sm:text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                                Rows
                            </span>
                            <span className="mt-0.5 sm:mt-1 block text-base sm:text-lg lg:text-xl font-bold text-neutral-950 dark:text-white tracking-tight">
                                500
                            </span>
                        </div>
                        <div>
                            <span className="block text-[10px] sm:text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                                Columns
                            </span>
                            <span className="mt-0.5 sm:mt-1 block text-base sm:text-lg lg:text-xl font-bold text-neutral-950 dark:text-white tracking-tight">
                                6
                            </span>
                        </div>
                        <div>
                            <span className="block text-[10px] sm:text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                                Missing
                            </span>
                            <span className="mt-0.5 sm:mt-1 block text-base sm:text-lg lg:text-xl font-bold text-neutral-950 dark:text-white tracking-tight">
                                12
                            </span>
                        </div>
                        <div>
                            <span className="block text-[10px] sm:text-[11px] font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider">
                                Duplicates
                            </span>
                            <span className="mt-0.5 sm:mt-1 block text-base sm:text-lg lg:text-xl font-bold text-neutral-950 dark:text-white tracking-tight">
                                4
                            </span>
                        </div>
                    </div>

                    {/* Column Quality Progress Bar */}
                    <div className="pt-1.5">
                        <div className="flex items-center justify-between text-xs mb-1">
                            <span className="font-semibold text-neutral-700 dark:text-neutral-300 text-[11px] sm:text-xs">
                                Column quality
                            </span>
                            <span className="font-bold text-neutral-950 dark:text-white text-[11px] sm:text-xs">
                                87%
                            </span>
                        </div>
                        <div className="w-full h-1.5 sm:h-2 rounded-full bg-neutral-200/90 dark:bg-neutral-800/90 overflow-hidden relative">
                            <div
                                className="h-full rounded-full bg-neutral-950 dark:bg-white transition-all duration-700 ease-out"
                                style={{ width: "87%" }}
                            />
                        </div>
                    </div>
                </div>
            </section>

            {/* Bottom Feature Highlight Cards */}
            <footer className="relative z-10 grid grid-cols-3 gap-2 sm:gap-3 pt-3 sm:pt-4 border-t border-neutral-300/60 dark:border-white/5 w-full max-w-lg mx-auto shrink-0">
                {/* Feature 1: Explore */}
                <div className="group cursor-default">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-neutral-300/90 dark:border-white/10 bg-white/90 dark:bg-white/[0.04] shadow-sm flex items-center justify-center text-neutral-900 dark:text-white transition-transform group-hover:scale-105">
                        <BarChart3 className="w-4 h-4" />
                    </div>
                    <div className="mt-2 text-xs sm:text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                        Explore
                    </div>
                    <div className="text-[11px] sm:text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-snug font-medium">
                        Analyze your data
                    </div>
                </div>

                {/* Feature 2: Predict */}
                <div className="group cursor-default">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-neutral-300/90 dark:border-white/10 bg-white/90 dark:bg-white/[0.04] shadow-sm flex items-center justify-center text-neutral-900 dark:text-white transition-transform group-hover:scale-105">
                        <Sparkles className="w-4 h-4" />
                    </div>
                    <div className="mt-2 text-xs sm:text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                        Predict
                    </div>
                    <div className="text-[11px] sm:text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-snug font-medium">
                        Build reliable models
                    </div>
                </div>

                {/* Feature 3: Ask Sightloom */}
                <div className="group cursor-default">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-neutral-300/90 dark:border-white/10 bg-white/90 dark:bg-white/[0.04] shadow-sm flex items-center justify-center text-neutral-900 dark:text-white transition-transform group-hover:scale-105">
                        <MessageSquare className="w-4 h-4" />
                    </div>
                    <div className="mt-2 text-xs sm:text-sm font-bold text-neutral-950 dark:text-white tracking-tight">
                        Ask Sightloom
                    </div>
                    <div className="text-[11px] sm:text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 leading-snug font-medium">
                        Get AI-powered insights
                    </div>
                </div>
            </footer>
        </aside>
    );
}
