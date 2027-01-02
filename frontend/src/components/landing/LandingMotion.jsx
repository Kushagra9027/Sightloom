import React, { useEffect, useRef, useState } from "react";

/**
 * Lightweight one-shot IntersectionObserver scroll reveal hook.
 * Zero scroll listeners; unobserves immediately after revealing.
 */
export function useInViewReveal({ threshold = 0.12, rootMargin = "0px 0px -40px 0px" } = {}) {
    const ref = useRef(null);
    const [isVisible, setIsVisible] = useState(() => {
        if (typeof window === "undefined") return true;
        return Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
    });

    useEffect(() => {
        if (isVisible || !ref.current || typeof IntersectionObserver === "undefined") {
            return;
        }
        const el = ref.current;
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setIsVisible(true);
                    observer.unobserve(el);
                }
            },
            { threshold, rootMargin }
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, [isVisible, threshold, rootMargin]);

    return [ref, isVisible];
}

/**
 * Smooth GPU scroll-entrance wrapper (transform + opacity only).
 */
export function RevealBlock({ children, delay = 0, className = "" }) {
    const [ref, isVisible] = useInViewReveal();

    return (
        <div
            ref={ref}
            style={{ transitionDelay: isVisible ? `${delay}ms` : "0ms" }}
            className={`transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
                isVisible ? "opacity-100 translate-y-0 scale-100" : "opacity-0 translate-y-5 scale-[0.985]"
            } ${className}`}
        >
            {children}
        </div>
    );
}

const ACCENT_SPOTLIGHTS = {
    sky: "rgba(56, 189, 248, 0.16)",
    violet: "rgba(139, 92, 246, 0.16)",
    emerald: "rgba(16, 185, 129, 0.16)",
    indigo: "rgba(99, 102, 241, 0.16)"
};

/**
 * Cursor-tracked luminous glass card (zero layout reflow, zero outer rectangular shade).
 * Tracks pointer inside the single hovered card using rAF + CSS variables (--mx, --my).
 */
export function SpotlightGlassCard({
    children,
    className = "",
    accent = "sky",
    highlightTop = true,
    onMouseEnter,
    onMouseLeave,
    ...rest
}) {
    const cardRef = useRef(null);
    const rafRef = useRef(null);
    const pendingCoordsRef = useRef(null);
    const [hovered, setHovered] = useState(false);

    useEffect(() => {
        return () => {
            if (rafRef.current) cancelAnimationFrame(rafRef.current);
        };
    }, []);

    const handlePointerMove = (e) => {
        const el = cardRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        pendingCoordsRef.current = {
            x: Math.round(e.clientX - rect.left),
            y: Math.round(e.clientY - rect.top)
        };
        if (!rafRef.current) {
            rafRef.current = requestAnimationFrame(() => {
                rafRef.current = null;
                if (cardRef.current && pendingCoordsRef.current) {
                    cardRef.current.style.setProperty("--mx", `${pendingCoordsRef.current.x}px`);
                    cardRef.current.style.setProperty("--my", `${pendingCoordsRef.current.y}px`);
                }
            });
        }
    };

    const topEdgeColor =
        accent === "violet"
            ? "via-violet-500/40 dark:via-violet-400/35"
            : accent === "emerald"
              ? "via-emerald-500/40 dark:via-emerald-400/35"
              : "via-sky-500/40 dark:via-sky-400/35";

    return (
        <div
            ref={cardRef}
            onPointerMove={handlePointerMove}
            onMouseEnter={(e) => {
                setHovered(true);
                onMouseEnter?.(e);
            }}
            onMouseLeave={(e) => {
                setHovered(false);
                onMouseLeave?.(e);
            }}
            className={`relative rounded-3xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/88 dark:bg-[#090D16]/82 shadow-[0_18px_50px_rgba(15,23,42,0.06)] dark:shadow-[0_22px_58px_rgba(0,0,0,0.46)] overflow-hidden transition-[transform,border-color,background-color] duration-200 ${className}`}
            {...rest}
        >
            {/* Precision top edge specular accent */}
            {highlightTop && (
                <div
                    className={`pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent ${topEdgeColor} to-transparent`}
                    aria-hidden="true"
                />
            )}

            {/* Dynamic pointer-tracked glass glow */}
            <div
                className="pointer-events-none absolute inset-0 transition-opacity duration-300"
                aria-hidden="true"
                style={{
                    opacity: hovered ? 1 : 0,
                    background: `radial-gradient(360px circle at var(--mx, 50%) var(--my, 20%), ${
                        ACCENT_SPOTLIGHTS[accent] || ACCENT_SPOTLIGHTS.sky
                    }, transparent 72%)`
                }}
            />

            <div className="relative z-10 h-full">{children}</div>
        </div>
    );
}
