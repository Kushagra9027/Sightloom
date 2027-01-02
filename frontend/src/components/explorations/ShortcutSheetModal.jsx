import React, { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { IconButton } from "../ui";

function getModifierLabel() {
    if (typeof navigator === "undefined") return "Ctrl";
    const platform = navigator.platform || navigator.userAgent || "";
    return /Mac|iPod|iPhone|iPad/i.test(platform) ? "Cmd" : "Ctrl";
}

export default function ShortcutSheetModal({ isOpen, onClose }) {
    const mod = useMemo(() => getModifierLabel(), []);
    const shortcuts = useMemo(
        () => [
            { keys: `${mod} + K  or  /`, desc: "Open command palette / search" },
            { keys: `${mod} + Shift + U`, desc: "Upload a dataset" },
            { keys: `${mod} + E`, desc: "Open export menu" },
            { keys: `${mod} + Shift + F  or  F`, desc: "Open global filter builder" },
            { keys: "P", desc: "Toggle palette engine" },
            { keys: "R", desc: "Refresh dataset profile" },
            { keys: "1 – 7", desc: "Switch Explorations tabs" },
            { keys: "?", desc: "Toggle keyboard shortcuts" },
            { keys: "Esc", desc: "Close open drawer/modal or clear cross-filter" }
        ],
        [mod]
    );

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key === "Escape") {
                e.preventDefault();
                onClose();
            }
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [isOpen, onClose]);

    if (!isOpen || typeof document === "undefined") return null;

    return createPortal(
        <div
            style={{ zIndex: 9999 }}
            className="modal-backdrop-in fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Keyboard shortcuts"
                className="modal-glass-in w-full max-w-md rounded-2xl border border-neutral-200/80 dark:border-white/[0.12] bg-white/95 dark:bg-[#050609]/94 backdrop-blur-2xl shadow-[0_28px_72px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.12)] p-5 space-y-4"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                    <h3 className="text-sm font-semibold text-[var(--text)]">Keyboard shortcuts</h3>
                    <IconButton label="Close shortcuts" size="sm" onClick={onClose}>
                        <X size={16} strokeWidth={1.5} />
                    </IconButton>
                </div>
                <div className="space-y-2.5">
                    {shortcuts.map((s) => (
                        <div key={s.keys} className="flex items-center justify-between gap-3 text-xs">
                            <span className="text-[var(--text-muted)]">{s.desc}</span>
                            <kbd className="px-2 py-0.5 font-mono text-[11px] rounded bg-[var(--surface-raised)] border border-[var(--border)] text-[var(--text)] shrink-0">
                                {s.keys}
                            </kbd>
                        </div>
                    ))}
                </div>
            </div>
        </div>,
        document.body
    );
}
