import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Loader2, X, Inbox } from "lucide-react";

const CONTROL_HEIGHTS = {
    sm: "h-[28px] px-2.5 text-xs",
    md: "h-[32px] px-3 text-xs",
    lg: "h-[36px] px-4 text-sm"
};

const ICON_HEIGHTS = {
    sm: "h-[28px] w-[28px]",
    md: "h-[32px] w-[32px]",
    lg: "h-[36px] w-[36px]"
};

export function Button({
    variant = "secondary",
    size = "md",
    loading = false,
    disabled = false,
    icon = null,
    children,
    className = "",
    type = "button",
    ...props
}) {
    const isDisabled = disabled || loading;
    const baseStyle = {
        borderRadius: "var(--radius-md)",
        transition: "color 150ms ease, background-color 150ms ease, border-color 150ms ease"
    };

    const variantClasses = {
        primary: "bg-[var(--accent)] text-white dark:text-slate-950 hover:bg-[var(--accent-hover)] border border-transparent font-medium",
        secondary: "bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)] font-medium",
        ghost: "bg-transparent text-[var(--text-muted)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--text)] font-medium",
        danger: "bg-[var(--danger)] text-white border border-transparent hover:opacity-90 font-medium"
    };

    return (
        <button
            type={type}
            disabled={isDisabled}
            style={baseStyle}
            className={`inline-flex items-center justify-center gap-1.5 font-sans whitespace-nowrap select-none cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${CONTROL_HEIGHTS[size] || CONTROL_HEIGHTS.md} ${variantClasses[variant] || variantClasses.secondary} ${className}`}
            {...props}
        >
            {loading ? <Loader2 size={16} strokeWidth={1.5} className="animate-spin shrink-0" /> : icon}
            {children}
        </button>
    );
}

export function IconButton({
    variant = "secondary",
    size = "sm",
    loading = false,
    disabled = false,
    label,
    children,
    className = "",
    type = "button",
    ...props
}) {
    const isDisabled = disabled || loading;
    const variantClasses = {
        primary: "bg-[var(--accent)] text-white dark:text-slate-950 hover:bg-[var(--accent-hover)] border border-transparent",
        secondary: "bg-[var(--surface)] text-[var(--text-muted)] border border-[var(--border)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)] hover:border-[var(--border-strong)]",
        ghost: "bg-transparent text-[var(--text-muted)] border border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--text)]",
        danger: "bg-[var(--danger)] text-white border border-transparent hover:opacity-90"
    };

    return (
        <button
            type={type}
            disabled={isDisabled}
            title={label}
            aria-label={label}
            style={{
                borderRadius: "var(--radius-md)",
                transition: "color 150ms ease, background-color 150ms ease, border-color 150ms ease"
            }}
            className={`inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45 disabled:pointer-events-none ${ICON_HEIGHTS[size] || ICON_HEIGHTS.sm} ${variantClasses[variant] || variantClasses.secondary} ${className}`}
            {...props}
        >
            {loading ? <Loader2 size={16} strokeWidth={1.5} className="animate-spin" /> : children}
        </button>
    );
}

export function SegmentedControl({ options = [], value, onChange, size = "sm", className = "" }) {
    const hCls = size === "lg" ? "h-[36px]" : size === "md" ? "h-[32px]" : "h-[28px]";
    return (
        <div
            role="group"
            style={{ borderRadius: "var(--radius-md)" }}
            className={`inline-flex items-center p-0.5 bg-[var(--surface-raised)] border border-[var(--border)] shrink-0 ${hCls} ${className}`}
        >
            {options.map((opt) => {
                const active = opt.value === value;
                return (
                    <button
                        key={opt.value}
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => onChange?.(opt.value)}
                        title={opt.title || opt.label}
                        aria-pressed={active}
                        style={{
                            borderRadius: "var(--radius-sm)",
                            transition: "color 150ms ease, background-color 150ms ease"
                        }}
                        className={`h-full px-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-sans font-medium cursor-pointer disabled:opacity-45 ${
                            active
                                ? "bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow-1)]"
                                : "text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                    >
                        {opt.icon}
                        {opt.label && <span>{opt.label}</span>}
                    </button>
                );
            })}
        </div>
    );
}

import GlassSelect from "../common/GlassSelect";

export function Select({ size = "sm", className = "", children, ...props }) {
    return (
        <GlassSelect
            className={`font-sans ${CONTROL_HEIGHTS[size] || CONTROL_HEIGHTS.sm} ${className}`}
            {...props}
        >
            {children}
        </GlassSelect>
    );
}

export function Chip({ active = false, onRemove, onClick, children, className = "" }) {
    return (
        <span
            onClick={onClick}
            style={{ borderRadius: "var(--radius-md)" }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-sans border ${
                onClick ? "cursor-pointer" : ""
            } ${
                active
                    ? "bg-[var(--accent-subtle)] text-[var(--accent)] border-[var(--accent)] font-medium"
                    : "bg-[var(--surface-raised)] text-[var(--text-muted)] border-[var(--border)]"
            } ${className}`}
        >
            {children}
            {onRemove && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onRemove();
                    }}
                    aria-label="Remove"
                    className="hover:text-[var(--text)] cursor-pointer"
                >
                    <X size={12} strokeWidth={1.5} />
                </button>
            )}
        </span>
    );
}

export function Badge({ tone = "neutral", children, className = "" }) {
    const tones = {
        neutral: "bg-[var(--surface-raised)] text-[var(--text-muted)] border-[var(--border)]",
        accent: "bg-[var(--accent-subtle)] text-[var(--accent)] border-transparent",
        success: "bg-[var(--surface-raised)] text-[var(--success)] border-[var(--border)]",
        warning: "bg-[var(--surface-raised)] text-[var(--warning)] border-[var(--border)]",
        danger: "bg-[var(--surface-raised)] text-[var(--danger)] border-[var(--border)]"
    };
    return (
        <span
            style={{ borderRadius: "var(--radius-sm)" }}
            className={`inline-flex items-center px-2 py-0.5 text-[11px] font-sans font-medium border shrink-0 ${tones[tone] || tones.neutral} ${className}`}
        >
            {children}
        </span>
    );
}

export function Card({ children, className = "", style = {} }) {
    return (
        <div
            style={{
                borderRadius: "var(--radius-xl)",
                boxShadow: "var(--shadow-1)",
                transition: "color 150ms ease, background-color 150ms ease, border-color 150ms ease",
                ...style
            }}
            className={`flex flex-col bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] ${className}`}
        >
            {children}
        </div>
    );
}

export function CardHeader({ title, subtitle, eyebrow, actions, className = "" }) {
    return (
        <div className={`flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--border)] ${className}`}>
            <div className="min-w-0 flex-1">
                {eyebrow && (
                    <div className="text-[11px] font-sans font-semibold uppercase tracking-[0.06em] text-[var(--text-faint)] mb-1">
                        {eyebrow}
                    </div>
                )}
                {title && (
                    <h4 className="text-sm font-semibold font-sans text-[var(--text)] truncate">
                        {title}
                    </h4>
                )}
                {subtitle && (
                    <p className="text-xs font-sans text-[var(--text-muted)] mt-0.5 truncate">
                        {subtitle}
                    </p>
                )}
            </div>
            {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
    );
}

export function CardBody({ children, className = "" }) {
    return <div className={`p-5 flex-1 ${className}`}>{children}</div>;
}

export function CardFooter({ children, className = "" }) {
    return (
        <div className={`px-5 py-3 border-t border-[var(--border)] text-xs text-[var(--text-muted)] ${className}`}>
            {children}
        </div>
    );
}

export function Tabs({ tabs = [], activeId, onChange, className = "" }) {
    return (
        <div className={`flex items-center gap-1 border-b border-[var(--border)] overflow-x-auto no-scrollbar ${className}`}>
            {tabs.map((tab) => {
                const active = tab.id === activeId;
                return (
                    <button
                        key={tab.id}
                        type="button"
                        disabled={tab.disabled}
                        onClick={() => onChange?.(tab.id)}
                        className={`px-3.5 py-2.5 text-xs font-sans font-medium whitespace-nowrap inline-flex items-center gap-2 border-b-2 -mb-px cursor-pointer disabled:opacity-45 ${
                            active
                                ? "border-[var(--accent)] text-[var(--text)] font-semibold"
                                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                    >
                        {tab.icon}
                        <span>{tab.label}</span>
                    </button>
                );
            })}
        </div>
    );
}

export function Tooltip({ content, children }) {
    const [open, setOpen] = useState(false);
    return (
        <span
            className="relative inline-flex"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
        >
            {children}
            {open && content && (
                <span
                    role="tooltip"
                    style={{
                        borderRadius: "var(--radius-md)",
                        boxShadow: "var(--shadow-2)",
                        zIndex: "var(--z-dropdown)"
                    }}
                    className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 px-2.5 py-1 text-[11px] font-sans whitespace-nowrap bg-[var(--surface-raised)] text-[var(--text)] border border-[var(--border-strong)] pointer-events-none"
                >
                    {content}
                </span>
            )}
        </span>
    );
}

export function Popover({ trigger, children, align = "right", toggleEvent = "" }) {
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState({ top: 0, left: 0, openUp: false });
    const ref = useRef(null);
    const panelRef = useRef(null);

    const updatePosition = useCallback(() => {
        const el = ref.current;
        if (!el || typeof window === "undefined") return;
        const rect = el.getBoundingClientRect();
        const estimatedWidth = panelRef.current?.offsetWidth || 224;
        const preferredLeft = align === "left" ? rect.left : rect.right - estimatedWidth;
        const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - estimatedWidth - 8));
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const openUp = spaceBelow < 200 && rect.top > spaceBelow;
        setCoords({
            top: openUp ? rect.top - 6 : rect.bottom + 6,
            left,
            openUp
        });
    }, [align]);

    useEffect(() => {
        if (!toggleEvent) return;
        const onToggle = () => setOpen((v) => !v);
        window.addEventListener(toggleEvent, onToggle);
        return () => window.removeEventListener(toggleEvent, onToggle);
    }, [toggleEvent]);

    useEffect(() => {
        if (!open) return;
        updatePosition();
        requestAnimationFrame(updatePosition);
        const onDoc = (e) => {
            const inTrigger = ref.current && ref.current.contains(e.target);
            const inPanel = panelRef.current && panelRef.current.contains(e.target);
            if (!inTrigger && !inPanel) setOpen(false);
        };
        const onKey = (e) => {
            if (e.key === "Escape") setOpen(false);
        };
        const onReposition = () => updatePosition();
        document.addEventListener("mousedown", onDoc);
        window.addEventListener("keydown", onKey);
        window.addEventListener("resize", onReposition);
        window.addEventListener("scroll", onReposition, true);
        return () => {
            document.removeEventListener("mousedown", onDoc);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("resize", onReposition);
            window.removeEventListener("scroll", onReposition, true);
        };
    }, [open, updatePosition]);

    return (
        <div ref={ref} className="relative inline-block">
            <span onClick={() => setOpen((v) => !v)}>{trigger}</span>
            {open &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        ref={panelRef}
                        style={{
                            position: "fixed",
                            top: coords.openUp ? undefined : `${coords.top}px`,
                            bottom: coords.openUp ? `${window.innerHeight - coords.top}px` : undefined,
                            left: `${coords.left}px`,
                            zIndex: 9990
                        }}
                        className="p-2.5 rounded-2xl border border-neutral-200/90 dark:border-white/[0.14] bg-white/95 dark:bg-[#07090D]/94 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)] text-xs text-[var(--text)] animate-fadeIn"
                    >
                        {typeof children === "function" ? children(() => setOpen(false)) : children}
                    </div>,
                    document.body
                )}
        </div>
    );
}

export function Toast({ tone = "neutral", message, onClose }) {
    if (!message) return null;
    const toneColor = {
        neutral: "text-[var(--text)]",
        success: "text-[var(--success)]",
        warning: "text-[var(--warning)]",
        danger: "text-[var(--danger)]"
    }[tone];

    return (
        <div
            role="status"
            style={{ borderRadius: "var(--radius-lg)", boxShadow: "var(--shadow-2)", zIndex: "var(--z-toast)" }}
            className="inline-flex items-center gap-3 px-3.5 py-2.5 bg-[var(--surface-raised)] border border-[var(--border-strong)] text-xs font-sans"
        >
            <span className={toneColor}>{message}</span>
            {onClose && (
                <button type="button" onClick={onClose} className="text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer">
                    <X size={14} strokeWidth={1.5} />
                </button>
            )}
        </div>
    );
}

export function Skeleton({ className = "h-4 w-full" }) {
    return (
        <div
            style={{ borderRadius: "var(--radius-md)" }}
            className={`animate-pulse bg-[var(--surface-raised)] ${className}`}
        />
    );
}

export function EmptyState({ title, description, action, icon }) {
    return (
        <div className="flex flex-col items-center justify-center text-center p-8 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]">
            <div className="mb-3 text-[var(--text-faint)]">
                {icon || <Inbox size={24} strokeWidth={1.5} />}
            </div>
            <h3 className="text-sm font-semibold font-sans text-[var(--text)]">{title}</h3>
            {description && (
                <p className="text-xs font-sans text-[var(--text-muted)] mt-1 max-w-sm">{description}</p>
            )}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
