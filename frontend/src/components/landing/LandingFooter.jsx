import React from "react";
import { Link } from "react-router-dom";
import SightloomLogo from "../common/SightloomLogo";
import AuthThemeToggle from "../auth/AuthThemeToggle";

const CURRENT_YEAR = new Date().getFullYear();

export default function LandingFooter({ onScrollToSection }) {
    const handleLinkClick = (e, sectionId) => {
        e.preventDefault();
        if (onScrollToSection) {
            onScrollToSection(sectionId);
        } else {
            const el = document.getElementById(sectionId);
            if (el) el.scrollIntoView({ behavior: "smooth" });
        }
    };

    return (
        <footer className="relative z-10 border-t border-neutral-200/70 dark:border-white/[0.07] bg-white/90 dark:bg-[#04060A]/92 text-neutral-600 dark:text-neutral-400 text-xs transition-colors">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12">
                    {/* Brand Column */}
                    <div className="md:col-span-5 space-y-4">
                        <SightloomLogo size="default" />
                        <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 max-w-sm leading-relaxed">
                            Autonomous business intelligence, exploratory data analysis, and predictive modeling platform. Turn data into direction.
                        </p>

                        <div className="flex items-center gap-2 pt-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            <span className="font-mono text-[11px] text-neutral-700 dark:text-neutral-300">
                                Systems Operational &bull; Latency: 182ms
                            </span>
                        </div>
                    </div>

                    {/* Navigation Columns */}
                    <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8">
                        {/* Product */}
                        <div className="space-y-3">
                            <div className="text-[11px] font-mono uppercase font-bold text-neutral-900 dark:text-white tracking-wider">
                                Platform
                            </div>
                            <ul className="space-y-2">
                                <li>
                                    <a
                                        href="#product"
                                        onClick={(e) => handleLinkClick(e, "product")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Live Showcase
                                    </a>
                                </li>
                                <li>
                                    <a
                                        href="#capabilities"
                                        onClick={(e) => handleLinkClick(e, "capabilities")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Explore Profiler
                                    </a>
                                </li>
                                <li>
                                    <a
                                        href="#capabilities"
                                        onClick={(e) => handleLinkClick(e, "capabilities")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Predictive Studio
                                    </a>
                                </li>
                                <li>
                                    <a
                                        href="#capabilities"
                                        onClick={(e) => handleLinkClick(e, "capabilities")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Ask Sightloom
                                    </a>
                                </li>
                                <li>
                                    <a
                                        href="#preview"
                                        onClick={(e) => handleLinkClick(e, "preview")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Interactive Workspace
                                    </a>
                                </li>
                            </ul>
                        </div>

                        {/* Architecture */}
                        <div className="space-y-3">
                            <div className="text-[11px] font-mono uppercase font-bold text-neutral-900 dark:text-white tracking-wider">
                                Architecture
                            </div>
                            <ul className="space-y-2">
                                <li>
                                    <a
                                        href="#about"
                                        onClick={(e) => handleLinkClick(e, "about")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Deterministic Math
                                    </a>
                                </li>
                                <li>
                                    <a
                                        href="#how-it-works"
                                        onClick={(e) => handleLinkClick(e, "how-it-works")}
                                        className="hover:text-neutral-950 dark:hover:text-white transition"
                                    >
                                        Automated Pipeline
                                    </a>
                                </li>
                                <li>
                                    <span className="text-neutral-400 dark:text-neutral-600 cursor-default">
                                        REST API Client
                                    </span>
                                </li>
                                <li>
                                    <span className="text-neutral-400 dark:text-neutral-600 cursor-default">
                                        Multi-tenant Isolation
                                    </span>
                                </li>
                            </ul>
                        </div>

                        {/* Security & Legal */}
                        <div className="space-y-3">
                            <div className="text-[11px] font-mono uppercase font-bold text-neutral-900 dark:text-white tracking-wider">
                                Trust &amp; Legal
                            </div>
                            <ul className="space-y-2">
                                <li>
                                    <Link to="/terms" className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition">
                                        Terms of Service
                                    </Link>
                                </li>
                                <li>
                                    <Link to="/privacy" className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition">
                                        Privacy Policy
                                    </Link>
                                </li>
                                <li>
                                    <a href="mailto:support@sightloom.ai" className="text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition">
                                        support@sightloom.ai
                                    </a>
                                </li>
                                <li>
                                    <span className="text-neutral-600 dark:text-neutral-400">
                                        HttpOnly Cookie Auth
                                    </span>
                                </li>
                            </ul>
                        </div>
                    </div>
                </div>

                {/* Bottom Bar: Copyright & Theme Toggle */}
                <div className="mt-12 pt-8 border-t border-neutral-200/80 dark:border-neutral-800/80 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="text-[11px] font-mono text-neutral-500">
                        &copy; {CURRENT_YEAR} SIGHTLOOM. All rights reserved. Deterministic data intelligence.
                    </div>

                    <div className="flex items-center gap-4">
                        <span className="text-[11px] text-neutral-500 font-mono">Theme:</span>
                        <AuthThemeToggle className="scale-75 origin-right" />
                    </div>
                </div>
            </div>
        </footer>
    );
}

