import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export default function Modal({
    isOpen,
    onClose,
    title,
    description,
    children,
    maxWidth = "max-w-xl",
    className = ""
}) {
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    // Escape key listener to close modal
    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                e.stopPropagation();
                onClose?.();
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, onClose]);

    // Prevent background page scrolling while modal is open, restore cleanly on close/unmount
    useEffect(() => {
        if (!isOpen) return;

        const originalOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        return () => {
            document.body.style.overflow = originalOverflow || "";
        };
    }, [isOpen]);

    if (!isOpen || !mounted || typeof document === "undefined") return null;

    const modalContent = (
        <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? "modal-title" : undefined}
            aria-describedby={description ? "modal-description" : undefined}
            className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 md:p-6"
        >
            {/* Backdrop: Independent background layer with blur restricted strictly behind modal */}
            <div
                onClick={onClose}
                aria-hidden="true"
                className="fixed inset-0 bg-black/70 backdrop-blur-sm transition-opacity duration-200 animate-fade-in"
            />

            {/* Modal Card: Deep Frosted Obsidian Glass with Ambient Aurora Depth */}
            <div
                onClick={(e) => e.stopPropagation()}
                className={`relative z-10 w-full ${maxWidth} max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] rounded-3xl border border-neutral-200/80 dark:border-white/[0.11] bg-white/92 dark:bg-[#05070B]/84 backdrop-blur-2xl backdrop-saturate-[165%] shadow-[0_28px_84px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.16)] flex flex-col overflow-hidden transition-all duration-200 animate-scale-in ${className}`}
            >
                {/* Dynamic Multi-Tone Obsidian Background Mix */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
                    <div className="obsidian-mesh-a absolute -top-24 -left-16 h-56 w-72 rounded-full bg-sky-500/[0.07] dark:bg-sky-500/[0.11] blur-[75px]" />
                    <div className="obsidian-mesh-b absolute -bottom-24 -right-12 h-56 w-72 rounded-full bg-indigo-500/[0.06] dark:bg-violet-500/[0.10] blur-[80px]" />
                    <span className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/80 dark:via-white/25 to-transparent" />
                </div>

                {/* Modal Header */}
                {(title || onClose) && (
                    <div className="relative z-10 shrink-0 px-6 pt-5 pb-4 border-b border-neutral-200/70 dark:border-white/[0.06] flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                            {title && (
                                <h3
                                    id="modal-title"
                                    className="text-base sm:text-lg font-bold text-neutral-950 dark:text-white tracking-tight"
                                >
                                    {title}
                                </h3>
                            )}
                            {description && (
                                <p
                                    id="modal-description"
                                    className="mt-1 text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal"
                                >
                                    {description}
                                </p>
                            )}
                        </div>

                        {onClose && (
                            <button
                                type="button"
                                onClick={onClose}
                                aria-label="Close dialog"
                                className="shrink-0 -mr-1 -mt-1 p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                )}

                {/* Modal Body with Clean Scroll */}
                <div className="flex-1 overflow-y-auto no-scrollbar p-6 overscroll-contain">
                    {children}
                </div>
            </div>
        </div>
    );

    return createPortal(modalContent, document.body);
}
