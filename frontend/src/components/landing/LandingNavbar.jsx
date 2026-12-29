import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Menu, X, ArrowRight, LayoutDashboard } from "lucide-react";
import SightloomLogo from "../common/SightloomLogo";
import AuthThemeToggle from "../auth/AuthThemeToggle";
import { useAuth } from "../../context/AuthContext";

export default function LandingNavbar({ onScrollToTop, onScrollToSection }) {
    const navigate = useNavigate();
    const { isAuthenticated } = useAuth();
    const [scrolled, setScrolled] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);

    // Track scroll position to enhance navbar backdrop
    useEffect(() => {
        const handleScroll = (e) => {
            const target = e.target;
            const scrollPos = target.scrollTop || window.scrollY || 0;
            setScrolled(scrollPos > 24);
        };

        // Listen on both window and possible scroll containers
        window.addEventListener("scroll", handleScroll, { passive: true });
        const rootContainer = document.getElementById("landing-scroll-container");
        if (rootContainer) {
            rootContainer.addEventListener("scroll", handleScroll, { passive: true });
        }

        return () => {
            window.removeEventListener("scroll", handleScroll);
            if (rootContainer) {
                rootContainer.removeEventListener("scroll", handleScroll);
            }
        };
    }, []);

    const handleLogoClick = (e) => {
        e.preventDefault();
        if (onScrollToTop) {
            onScrollToTop();
        } else {
            window.scrollTo({ top: 0, behavior: "smooth" });
        }
        setMobileOpen(false);
    };

    const handleNavClick = (sectionId) => {
        setMobileOpen(false);
        if (onScrollToSection) {
            onScrollToSection(sectionId);
        } else {
            const el = document.getElementById(sectionId);
            if (el) {
                el.scrollIntoView({ behavior: "smooth" });
            }
        }
    };

    return (
        <header
            className={`sticky top-0 z-40 w-full transition-all duration-300 ${
                scrolled
                    ? "bg-white/85 dark:bg-[#09090B]/85 backdrop-blur-md border-b border-neutral-200/80 dark:border-neutral-800/80 shadow-sm"
                    : "bg-white/50 dark:bg-[#09090B]/50 backdrop-blur-sm border-b border-transparent"
            }`}
        >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
                {/* Left: Brand Logo & Wordmark */}
                <SightloomLogo
                    size="default"
                    onClick={handleLogoClick}
                    className="py-1 px-1.5 -ml-1.5"
                    ariaLabel="Sightloom - Return to top"
                />

                {/* Center: Editorial Navigation Links (Desktop) */}
                <nav className="hidden md:flex items-center gap-1 lg:gap-2 px-3 py-1.5 rounded-full border border-neutral-200/60 dark:border-neutral-800/80 bg-neutral-100/50 dark:bg-[#121319]/60 backdrop-blur-md text-xs font-medium text-neutral-600 dark:text-neutral-300">
                    <button
                        type="button"
                        onClick={() => handleNavClick("product")}
                        className="px-3 py-1.5 rounded-full hover:text-neutral-900 dark:hover:text-white hover:bg-white dark:hover:bg-neutral-800/80 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                        Product
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavClick("capabilities")}
                        className="px-3 py-1.5 rounded-full hover:text-neutral-900 dark:hover:text-white hover:bg-white dark:hover:bg-neutral-800/80 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                        Features
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavClick("how-it-works")}
                        className="px-3 py-1.5 rounded-full hover:text-neutral-900 dark:hover:text-white hover:bg-white dark:hover:bg-neutral-800/80 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                        How it works
                    </button>
                    <button
                        type="button"
                        onClick={() => handleNavClick("about")}
                        className="px-3 py-1.5 rounded-full hover:text-neutral-900 dark:hover:text-white hover:bg-white dark:hover:bg-neutral-800/80 transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
                    >
                        About
                    </button>
                </nav>

                {/* Right: Actions, Theme Toggle & Auth Buttons */}
                <div className="flex items-center gap-2 sm:gap-3">
                    <AuthThemeToggle className="scale-90 sm:scale-100" />

                    {isAuthenticated ? (
                        <button
                            type="button"
                            onClick={() => navigate("/dashboard")}
                            className="inline-flex items-center gap-2 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-3.5 sm:px-4 py-2 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 transition shadow-sm cursor-pointer"
                        >
                            <LayoutDashboard className="w-3.5 h-3.5" />
                            <span>Workspace</span>
                        </button>
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={() => navigate("/login")}
                                className="hidden sm:inline-flex items-center rounded-xl px-3 sm:px-3.5 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800/60 transition cursor-pointer"
                            >
                                Sign in
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate("/signup")}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-3.5 sm:px-4 py-2 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.98] transition shadow-sm cursor-pointer"
                            >
                                <span>Get started</span>
                                <ArrowRight className="w-3.5 h-3.5 hidden sm:inline-block" />
                            </button>
                        </>
                    )}

                    {/* Mobile Hamburger Toggle */}
                    <button
                        type="button"
                        onClick={() => setMobileOpen((prev) => !prev)}
                        className="md:hidden inline-flex items-center justify-center p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition"
                        aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
                    >
                        {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                    </button>
                </div>
            </div>

            {/* Mobile Drawer Menu */}
            {mobileOpen && (
                <div className="md:hidden border-b border-neutral-200 dark:border-neutral-800 bg-white/95 dark:bg-[#0E0F14]/95 backdrop-blur-xl px-4 pt-3 pb-6 space-y-3 transition-all animate-auth-card">
                    <div className="flex flex-col space-y-1">
                        <button
                            type="button"
                            onClick={() => handleNavClick("product")}
                            className="text-left px-3 py-2.5 rounded-xl text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/70"
                        >
                            Product
                        </button>
                        <button
                            type="button"
                            onClick={() => handleNavClick("capabilities")}
                            className="text-left px-3 py-2.5 rounded-xl text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/70"
                        >
                            Features &amp; Capabilities
                        </button>
                        <button
                            type="button"
                            onClick={() => handleNavClick("how-it-works")}
                            className="text-left px-3 py-2.5 rounded-xl text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/70"
                        >
                            How it works
                        </button>
                        <button
                            type="button"
                            onClick={() => handleNavClick("about")}
                            className="text-left px-3 py-2.5 rounded-xl text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800/70"
                        >
                            About Sightloom
                        </button>
                    </div>

                    {!isAuthenticated && (
                        <div className="pt-2 border-t border-neutral-200/80 dark:border-neutral-800 grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setMobileOpen(false);
                                    navigate("/login");
                                }}
                                className="w-full text-center py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-800 dark:text-neutral-200"
                            >
                                Sign in
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setMobileOpen(false);
                                    navigate("/signup");
                                }}
                                className="w-full text-center py-2.5 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold"
                            >
                                Get started
                            </button>
                        </div>
                    )}
                </div>
            )}
        </header>
    );
}

