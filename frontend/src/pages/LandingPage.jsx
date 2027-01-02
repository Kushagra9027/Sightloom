import React, { useRef, useCallback, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import LandingNavbar from "../components/landing/LandingNavbar";
import LandingHero from "../components/landing/LandingHero";
import DataShowcaseSection from "../components/landing/DataShowcaseSection";
import ProductCapabilitiesSection from "../components/landing/ProductCapabilitiesSection";
import HowItWorksSection from "../components/landing/HowItWorksSection";
import InteractiveProductPreview from "../components/landing/InteractiveProductPreview";
import WhySightloomSection from "../components/landing/WhySightloomSection";
import LandingCtaSection from "../components/landing/LandingCtaSection";
import LandingFooter from "../components/landing/LandingFooter";
import { useAuth } from "../context/AuthContext";

/**
 * LandingPage
 * 
 * Production-grade public landing page for Sightloom.
 * Combines Higgsfield cinematic motion, Kaggle editorial clarity, and ChatGPT-style monochrome refinement.
 * 
 * Features:
 * - Full vertical scrollability with hidden native scrollbars (cross-browser)
 * - Pinned sticky navbar with backdrop-blur
 * - Continuous animated multi-curve Canvas data visualization
 * - Interactive data showcase, 3 deep-dive capability demonstrations, and mini workspace preview
 * - Seamless theme switching between Dark (#09090B) and Light (#FFFFFF)
 * - Zero layout shifts and strict prefers-reduced-motion support
 */
export default function LandingPage() {
    const containerRef = useRef(null);
    const navigate = useNavigate();
    const location = useLocation();
    const { isAuthenticated } = useAuth();

    // Route authenticated visitors at root / directly to Workspace Overview
    useEffect(() => {
        if (isAuthenticated && location.pathname !== "/landing") {
            navigate("/dashboard", { replace: true });
        }
    }, [isAuthenticated, location.pathname, navigate]);

    // Smooth scroll helper for inside the container
    const scrollToSection = useCallback((sectionId) => {
        if (!containerRef.current) return;
        if (sectionId === "top") {
            containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
            return;
        }

        const targetEl = document.getElementById(sectionId);
        if (targetEl) {
            targetEl.scrollIntoView({ behavior: "smooth" });
        }
    }, []);

    const scrollToTop = useCallback(() => {
        if (containerRef.current) {
            containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
        }
    }, []);

    // Handle hash in URL if present on mount
    useEffect(() => {
        if (location.hash) {
            const targetId = location.hash.replace("#", "");
            setTimeout(() => {
                scrollToSection(targetId);
            }, 100);
        }
    }, [location.hash, scrollToSection]);

    return (
        <div
            id="landing-scroll-container"
            ref={containerRef}
            className="relative h-full h-screen h-[100dvh] w-full overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden overscroll-contain bg-[#F6F8FC] dark:bg-[#030508] text-neutral-900 dark:text-[#F5F5F5] font-sans antialiased transition-colors duration-200 selection:bg-sky-500/20 selection:text-sky-950 dark:selection:text-sky-100"
        >
            {/* GPU-Composited Moving Multi-Layer Ambient Mix Spanning Full Page Depth (Zero sharp boxes or blur filters) */}
            <div
                className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none"
                aria-hidden="true"
                style={{ contain: "strict" }}
            >
                {/* Moving Aurora Mesh A: Mint / Teal / Palette Accent */}
                <div
                    className="absolute -top-[20%] -left-[12%] w-[95vw] max-w-[1250px] h-[720px] obsidian-mesh-a"
                    style={{
                        background:
                            "radial-gradient(ellipse 56% 52% at 45% 48%, color-mix(in srgb, var(--accent) 24%, transparent) 0%, rgba(20, 184, 166, 0.15) 36%, rgba(56, 189, 248, 0.06) 60%, transparent 74%)"
                    }}
                />

                {/* Moving Aurora Mesh B: Indigo / Violet / Warm Coral Counter-Current */}
                <div
                    className="absolute top-[14%] -right-[14%] w-[90vw] max-w-[1180px] h-[720px] obsidian-mesh-b"
                    style={{
                        background:
                            "radial-gradient(ellipse 56% 52% at 54% 48%, rgba(139, 92, 246, 0.22) 0%, rgba(59, 130, 246, 0.12) 38%, rgba(244, 114, 182, 0.07) 60%, transparent 76%)"
                    }}
                />

                {/* Mid-Scroll Ambient Sweep (Energizes #capabilities, #how-it-works, #preview) */}
                <div
                    className="absolute top-[44%] -left-[10%] w-[92vw] max-w-[1200px] h-[680px] obsidian-mesh-b"
                    style={{
                        background:
                            "radial-gradient(ellipse 58% 52% at 46% 50%, rgba(56, 189, 248, 0.16) 0%, rgba(99, 102, 241, 0.11) 42%, rgba(16, 185, 129, 0.05) 62%, transparent 76%)"
                    }}
                />

                {/* Lower Moving Emerald / Violet Sanctuary Bloom */}
                <div
                    className="absolute -bottom-[20%] right-[6%] w-[90vw] max-w-[1180px] h-[660px] obsidian-mesh-a"
                    style={{
                        background:
                            "radial-gradient(ellipse 60% 52% at 52% 52%, rgba(16, 185, 129, 0.18) 0%, rgba(139, 92, 246, 0.11) 44%, transparent 76%)"
                    }}
                />

                {/* Subtle Edge Vignette for Obsidian/Pearl Depth */}
                <div
                    className="absolute inset-0 dark:bg-[radial-gradient(ellipse_92%_80%_at_50%_24%,transparent_46%,rgba(2,4,8,0.62)_100%)] bg-[radial-gradient(ellipse_92%_80%_at_50%_24%,transparent_54%,rgba(236,242,252,0.62)_100%)]"
                />
            </div>

            {/* Top Anchor Marker */}
            <div id="top" className="h-0 w-0 relative z-10" />

            {/* Sticky Minimal Navbar */}
            <LandingNavbar
                onScrollToTop={scrollToTop}
                onScrollToSection={scrollToSection}
            />

            {/* Main Landing Sections Flow (overflow-x-clip preserves vertical bleed behind sticky navbar) */}
            <main className="relative z-10 w-full overflow-x-clip">
                {/* 1. Cinematic Hero Section with Unboxed Editorial Slot Marquee & Continuous Data Stream */}
                <LandingHero
                    onDiscoverClick={() => scrollToSection("product")}
                />

                {/* 2. Interactive Analytical Data Showcase */}
                <DataShowcaseSection />

                {/* 3. Product Capabilities: Explore, Predict, Ask Sightloom */}
                <ProductCapabilitiesSection />

                {/* 4. How It Works: 3-Step Pipeline */}
                <HowItWorksSection
                    onGetStartedClick={() => navigate(isAuthenticated ? "/dashboard" : "/signup")}
                />

                {/* 5. Realistic Workspace Mockup Preview */}
                <InteractiveProductPreview />

                {/* 6. Why Sightloom: Architectural & Data Sovereignty Pillars */}
                <WhySightloomSection />

                {/* 7. Final Strategic Call to Action */}
                <LandingCtaSection />
            </main>

            {/* 8. Editorial Footer */}
            <LandingFooter
                onScrollToSection={scrollToSection}
            />
        </div>
    );
}

