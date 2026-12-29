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
            className="h-full h-screen h-[100dvh] w-full overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden scroll-smooth overscroll-contain bg-white dark:bg-[#09090B] text-neutral-900 dark:text-[#F5F5F5] font-sans antialiased transition-colors duration-300 selection:bg-indigo-500/20 selection:text-indigo-900 dark:selection:text-indigo-100"
        >
            {/* Top Anchor Marker */}
            <div id="top" className="h-0 w-0" />

            {/* Sticky Minimal Navbar */}
            <LandingNavbar
                onScrollToTop={scrollToTop}
                onScrollToSection={scrollToSection}
            />

            {/* Main Landing Sections Flow */}
            <main className="w-full overflow-x-hidden">
                {/* 1. Cinematic Hero Section with Continuous Data Stream Visual */}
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

