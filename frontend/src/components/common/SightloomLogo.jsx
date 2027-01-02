import React, { useState, useEffect, useCallback, useRef, useContext } from "react";
import { flushSync } from "react-dom";
import { UNSAFE_LocationContext, UNSAFE_NavigationContext } from "react-router-dom";

const WORDMARK_LETTERS = ["S", "I", "G", "H", "T", "L", "O", "O", "M"];

export default function SightloomLogo({
    size = "default",
    className = "",
    clickable = true,
    showWordmark = true,
    onClick,
    ariaLabel = "Sightloom home",
}) {
    const isSmall = size === "small";
    const isLarge = size === "large";

    const iconSizeClass = isSmall ? "w-6 h-6" : isLarge ? "w-10 h-10" : "w-7 h-7";
    const textSizeClass = isSmall
        ? "text-sm tracking-[0.12em]"
        : isLarge
        ? "text-2xl tracking-[0.12em]"
        : "text-lg tracking-[0.12em]";

    // Track hovered character index (0 to 8, or null)
    const [hoveredIndex, setHoveredIndex] = useState(null);

    // Magnetic cursor offsets within the hovered character
    const [magneticOffset, setMagneticOffset] = useState({ x: 0, y: 0, tiltY: 0 });

    // Track if current interaction is touch to suppress sticky hover
    const isTouchRef = useRef(false);

    // Reduced motion preference detection
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
        setPrefersReducedMotion(mediaQuery.matches);
        const handler = (e) => setPrefersReducedMotion(e.matches);
        mediaQuery.addEventListener("change", handler);
        return () => mediaQuery.removeEventListener("change", handler);
    }, []);

    // Safe router context lookup (works seamlessly inside Router and gracefully outside)
    const navigationCtx = useContext(UNSAFE_NavigationContext);
    const locationCtx = useContext(UNSAFE_LocationContext);
    const navigator = navigationCtx?.navigator || null;
    const location = locationCtx?.location || null;

    // Unified optical-dissolve navigation handler to Landing Page
    const handleNavigate = useCallback(
        (e) => {
            if (!clickable) return;
            if (onClick) {
                onClick(e);
                if (e?.defaultPrevented) return;
            }

            const currentPath = location?.pathname || (typeof window !== "undefined" ? window.location.pathname : "/");
            if (currentPath === "/" || currentPath === "/landing") {
                if (typeof window !== "undefined") {
                    const landingScroll = document.getElementById("landing-scroll-container");
                    if (landingScroll) {
                        landingScroll.scrollTo({ top: 0, behavior: "smooth" });
                    } else {
                        window.scrollTo({ top: 0, behavior: "smooth" });
                    }
                }
                return;
            }

            const targetRoute = "/landing";
            const canViewTransition =
                !prefersReducedMotion &&
                typeof document !== "undefined" &&
                typeof document.startViewTransition === "function";

            if (navigator) {
                if (canViewTransition) {
                    const root = document.documentElement;
                    root.classList.add("theme-switching");
                    try {
                        const transition = document.startViewTransition(() => {
                            flushSync(() => {
                                navigator.push(targetRoute);
                            });
                        });
                        const cleanup = () => root.classList.remove("theme-switching");
                        transition.finished.finally(cleanup);
                        setTimeout(cleanup, 600);
                    } catch {
                        root.classList.remove("theme-switching");
                        navigator.push(targetRoute);
                    }
                } else {
                    navigator.push(targetRoute);
                }
            } else if (typeof window !== "undefined") {
                window.location.href = targetRoute;
            }
        },
        [clickable, onClick, location, navigator, prefersReducedMotion]
    );

    const handleKeyDown = useCallback(
        (e) => {
            if (!clickable) return;
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handleNavigate();
            }
        },
        [clickable, handleNavigate]
    );

    // Dynamic magnetic cursor tracking within letter bounds
    const updateMagneticOffset = useCallback((e) => {
        if (prefersReducedMotion || isTouchRef.current) return;
        const rect = e.currentTarget.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        // Normalized offsets from -1 to 1 relative to center of letter
        const relX = Math.max(-1, Math.min(1, (e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2)));
        const relY = Math.max(-1, Math.min(1, (e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2)));
        // Controlled magnetic offset (1–2px) and perspective tilt (3–5 degrees)
        setMagneticOffset({
            x: Number((relX * 1.5).toFixed(2)),
            y: Number((relY * 1.2).toFixed(2)),
            tiltY: Number((relX * 4.0).toFixed(2)),
        });
    }, [prefersReducedMotion]);

    const handleLetterPointerEnter = useCallback((e, index) => {
        if (e.pointerType === "touch") {
            isTouchRef.current = true;
            return;
        }
        isTouchRef.current = false;
        setHoveredIndex(index);
        updateMagneticOffset(e);
    }, [updateMagneticOffset]);

    const handleLetterPointerMove = useCallback((e) => {
        if (isTouchRef.current) return;
        updateMagneticOffset(e);
    }, [updateMagneticOffset]);

    const handleWordmarkLeave = useCallback(() => {
        setHoveredIndex(null);
        setMagneticOffset({ x: 0, y: 0, tiltY: 0 });
    }, []);

    // Compute dynamic 3D depth transform, scale (1.18), tilt, and sequential cascading
    const getLetterConfig = (index) => {
        if (prefersReducedMotion) {
            return {
                style: {
                    display: "inline-block",
                    transform: "none",
                },
                className: "sightloom-letter cursor-pointer",
            };
        }

        if (hoveredIndex === null) {
            return {
                style: {
                    display: "inline-block",
                    transform: "translate3d(0, 0, 0px) scale(1) rotateY(0deg)",
                    transition: "transform 260ms cubic-bezier(0.25, 1, 0.5, 1)",
                    transitionDelay: "0ms",
                    transformOrigin: "center center",
                    willChange: "transform, filter",
                    zIndex: 1,
                    position: "relative",
                },
                className: "sightloom-letter cursor-pointer",
            };
        }

        const distance = Math.abs(hoveredIndex - index);

        if (distance === 0) {
            // Direct hover: Subtle crisp lift without clipping or overlapping adjacent glyphs
            const mx = Math.max(-0.5, Math.min(0.5, magneticOffset.x || 0));
            const my = Math.max(-0.8, Math.min(0.8, magneticOffset.y || 0));
            const tilt = magneticOffset.tiltY || 0;
            return {
                style: {
                    display: "inline-block",
                    transform: `translate3d(${mx}px, ${my - 0.5}px, 8px) scale(1.10) rotateY(${tilt}deg)`,
                    transition: "transform 140ms cubic-bezier(0.2, 0.8, 0.2, 1)",
                    transitionDelay: "0ms",
                    transformOrigin: "center center",
                    willChange: "transform, filter",
                    zIndex: 30,
                    position: "relative",
                },
                className: "sightloom-letter sightloom-letter-hovered cursor-pointer",
            };
        }

        if (distance === 1) {
            // Immediate adjacent: gentle outward nudge prevents letter overlap on hover
            const nudgeX = index < hoveredIndex ? -1.5 : 1.5;
            return {
                style: {
                    display: "inline-block",
                    transform: `translate3d(${nudgeX}px, 0, 3px) scale(1.03) rotateY(0deg)`,
                    transition: "transform 260ms cubic-bezier(0.34, 1.25, 0.64, 1)",
                    transitionDelay: "25ms",
                    transformOrigin: "center center",
                    willChange: "transform, filter",
                    zIndex: 10,
                    position: "relative",
                },
                className: "sightloom-letter sightloom-letter-adjacent cursor-pointer",
            };
        }

        if (distance === 2) {
            // Secondary ripple: cascading 50ms delay, translateZ(1.5px), scale(1.02)
            return {
                style: {
                    display: "inline-block",
                    transform: "translate3d(0, 0, 1.5px) scale(1.02) rotateY(0deg)",
                    transition: "transform 280ms cubic-bezier(0.34, 1.25, 0.64, 1)",
                    transitionDelay: "50ms",
                    transformOrigin: "center center",
                    willChange: "transform, filter",
                    zIndex: 5,
                    position: "relative",
                },
                className: "sightloom-letter cursor-pointer",
            };
        }

        // Distant resting letters
        return {
            style: {
                display: "inline-block",
                transform: "translate3d(0, 0, 0px) scale(1) rotateY(0deg)",
                transition: "transform 260ms cubic-bezier(0.25, 1, 0.5, 1)",
                transitionDelay: `${distance * 20}ms`,
                transformOrigin: "center center",
                willChange: "transform, filter",
                zIndex: 1,
                position: "relative",
            },
            className: "sightloom-letter cursor-pointer",
        };
    };

    return (
        <div
            role={clickable ? "link" : undefined}
            tabIndex={clickable ? 0 : undefined}
            onClick={clickable ? handleNavigate : undefined}
            onKeyDown={clickable ? handleKeyDown : undefined}
            aria-label={clickable ? ariaLabel : undefined}
            className={`group inline-flex items-center ${
                showWordmark ? "gap-3" : "gap-0"
            } select-none text-neutral-900 dark:text-white transition-[gap,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                clickable
                    ? "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#09090B] rounded-lg p-0.5"
                    : ""
            } ${className}`}
        >
            {/* Minimalist folded bookmark / speech intelligence mark */}
            <div
                className={`${iconSizeClass} flex-shrink-0 relative flex items-center justify-center transition-transform duration-300 ${
                    prefersReducedMotion ? "" : "group-hover:scale-105"
                }`}
            >
                <svg
                    viewBox="0 0 32 32"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    className="w-full h-full text-current transition-colors"
                    aria-hidden="true"
                >
                    <path
                        fillRule="evenodd"
                        clipRule="evenodd"
                        d="M11 2C7.68629 2 5 4.68629 5 8V24.5C5 25.7 6.4 26.4 7.3 25.6L11.5 22.5H21C24.3137 22.5 27 19.8137 27 16.5V8C27 4.68629 24.3137 2 21 2H11ZM11.5 4.5H18L11.5 11V4.5Z"
                        fill="currentColor"
                    />
                </svg>
            </div>

            {/* SIGHTLOOM Wordmark with isolated 3D perspective context & smooth collapse (unclipped when expanded) */}
            <span
                className={`sightloom-wordmark font-extrabold font-sans uppercase relative inline-flex items-center leading-none transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${textSizeClass} ${
                    showWordmark
                        ? "max-w-[220px] px-1.5 -mx-1.5 py-1 -my-1 overflow-visible opacity-100 translate-x-0"
                        : "max-w-0 overflow-hidden opacity-0 -translate-x-2 pointer-events-none"
                }`}
                style={{ perspective: "800px", transformStyle: "preserve-3d" }}
                onMouseLeave={handleWordmarkLeave}
                onPointerLeave={handleWordmarkLeave}
                aria-hidden="true"
            >
                {WORDMARK_LETTERS.map((char, index) => {
                    const { style, className: letterClass } = getLetterConfig(index);
                    return (
                        <span
                            key={`sightloom-char-${char}-${index}`}
                            data-letter={char}
                            data-index={index}
                            className={letterClass}
                            style={style}
                            onPointerEnter={(e) => handleLetterPointerEnter(e, index)}
                            onPointerMove={handleLetterPointerMove}
                        >
                            {char}
                        </span>
                    );
                })}
            </span>
        </div>
    );
}
