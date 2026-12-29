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

            {/* Modal Card: Independent foreground layer positioned above backdrop */}
            <div
                onClick={(e) => e.stopPropagation()}
                className={`relative z-10 w-full ${maxWidth} max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3rem)] rounded-2xl border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#121319] shadow-2xl flex flex-col overflow-hidden transition-all duration-200 animate-scale-in ${className}`}
            >
                {/* Modal Header */}
                {(title || onClose) && (
                    <div className="shrink-0 px-5 pt-5 pb-4 border-b border-neutral-200 dark:border-white/5 flex items-start justify-between gap-4">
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

                {/* Modal Body with Internal Scrolling */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6 overscroll-contain">
                    {children}
                </div>
            </div>
        </div>
    );

    return createPortal(modalContent, document.body);
}
