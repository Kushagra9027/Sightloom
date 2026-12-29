import React from "react";
import { useLocation } from "react-router-dom";
import AuthBrandPanel from "./AuthBrandPanel";
import AuthThemeToggle from "./AuthThemeToggle";

const CURRENT_YEAR = new Date().getFullYear();

export default function AuthLayout({ children }) {
    const location = useLocation();

    return (
        <div className="h-full min-h-screen md:h-screen md:h-[100dvh] w-full bg-white dark:bg-[#0B0C0E] text-neutral-900 dark:text-white transition-colors duration-200 overflow-x-hidden md:overflow-hidden">
            {/* Responsive Split-Screen Grid: 1 column on mobile, 12 columns on md+ */}
            <div className="h-full min-h-screen md:h-full w-full grid grid-cols-1 md:grid-cols-12">
                {/* Left Authentication Column */}
                {/* Mobile: 12 cols, Tablet: 6 cols (50%), Desktop: 5 cols (41.6%) */}
                <main className="col-span-1 md:col-span-6 lg:col-span-5 xl:col-span-5 min-h-screen md:min-h-0 md:h-full flex flex-col justify-between px-6 py-4 sm:px-10 lg:px-12 xl:px-16 relative z-10 overflow-y-auto md:overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden animate-auth-card">
                    {/* Mobile Floating Theme Toggle */}
                    <div className="md:hidden absolute top-6 right-6 z-20">
                        <AuthThemeToggle />
                    </div>

                    {/* Authentication Form Wrapper with route-aware smooth transition */}
                    <div
                        key={location.pathname}
                        className="w-full max-w-sm sm:max-w-md mx-auto my-auto py-1 sm:py-2 animate-auth-form-switch"
                    >
                        {children}
                    </div>

                    {/* Subtle System Footer */}
                    <footer className="w-full max-w-sm sm:max-w-md mx-auto pt-2 pb-2 text-center text-[11px] font-medium text-neutral-500 dark:text-neutral-600 shrink-0">
                        © {CURRENT_YEAR} Sightloom Inc. All rights reserved.
                    </footer>
                </main>

                {/* Right Brand Showcase Column */}
                {/* Hidden on mobile, visible on tablet (6 cols) and desktop (7 cols) */}
                <div className="hidden md:flex md:col-span-6 lg:col-span-7 xl:col-span-7 h-full md:max-h-[100dvh] relative overflow-hidden border-l border-neutral-200 dark:border-white/5 animate-brand-panel">
                    <AuthBrandPanel />
                </div>
            </div>
        </div>
    );
}
