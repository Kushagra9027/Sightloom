import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

function extractOptionsFromChildren(children) {
    const opts = [];
    React.Children.forEach(children, (child) => {
        if (!React.isValidElement(child)) return;
        if (child.type === React.Fragment) {
            opts.push(...extractOptionsFromChildren(child.props.children));
            return;
        }
        if (child.type === "optgroup") {
            opts.push(...extractOptionsFromChildren(child.props.children));
            return;
        }
        if (child.type === "option") {
            const label =
                typeof child.props.children === "string" || typeof child.props.children === "number"
                    ? String(child.props.children)
                    : React.Children.toArray(child.props.children)
                          .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : ""))
                          .join("")
                          .trim();
            const val = child.props.value !== undefined ? String(child.props.value) : label;
            opts.push({
                value: val,
                label: label || val,
                disabled: Boolean(child.props.disabled)
            });
        }
    });
    return opts;
}

/**
 * Drop-in frosted-glass replacement for native HTML <select>.
 * Supports either `options={[{ value, label, sublabel?, disabled? }]}`
 * or standard `<option>` children with `onChange={(e) => ...}` receiving `{ target: { value } }`.
 */
export default function GlassSelect({
    value,
    defaultValue,
    onChange,
    options,
    children,
    placeholder = "Select...",
    disabled = false,
    className = "",
    menuClassName = "",
    id,
    name,
    title,
    "aria-label": ariaLabel,
    "data-testid": dataTestId,
    align = "left"
}) {
    const [open, setOpen] = useState(false);
    const [internalVal, setInternalVal] = useState(defaultValue !== undefined ? String(defaultValue) : "");
    const [activeIndex, setActiveIndex] = useState(-1);
    const [coords, setCoords] = useState({ top: 0, left: 0, width: 180, openUp: false, maxHeight: 260 });

    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    const parsedOptions = useMemo(() => {
        if (Array.isArray(options)) {
            return options.map((o) =>
                typeof o === "string" || typeof o === "number"
                    ? { value: String(o), label: String(o), disabled: false }
                    : { ...o, value: String(o.value), label: String(o.label ?? o.value), disabled: Boolean(o.disabled) }
            );
        }
        return extractOptionsFromChildren(children);
    }, [options, children]);

    const currentValue = value !== undefined ? String(value) : internalVal;
    const selectedOption = parsedOptions.find((o) => o.value === currentValue) || null;
    const displayLabel = selectedOption ? selectedOption.label : placeholder;

    const updatePosition = () => {
        if (!triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const vh = window.innerHeight;
        const vw = window.innerWidth;
        const spaceBelow = vh - rect.bottom - 12;
        const spaceAbove = rect.top - 12;
        const estimatedHeight = Math.min(280, parsedOptions.length * 36 + 16);
        const openUp = spaceBelow < Math.min(estimatedHeight, 180) && spaceAbove > spaceBelow;
        const maxHeight = Math.max(120, Math.min(280, openUp ? spaceAbove - 6 : spaceBelow - 6));
        const width = Math.max(rect.width, 168);
        let left = align === "right" ? rect.right - width : rect.left;
        if (left + width > vw - 12) left = Math.max(12, vw - width - 12);
        if (left < 12) left = 12;

        setCoords({
            top: openUp ? rect.top - 6 : rect.bottom + 6,
            left,
            width,
            openUp,
            maxHeight
        });
    };

    useLayoutEffect(() => {
        if (!open) return;
        updatePosition();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, parsedOptions.length]);

    useEffect(() => {
        if (!open) return;
        const handleOutside = (e) => {
            if (
                triggerRef.current &&
                !triggerRef.current.contains(e.target) &&
                menuRef.current &&
                !menuRef.current.contains(e.target)
            ) {
                setOpen(false);
            }
        };
        const handleReposition = () => updatePosition();
        const handleKey = (e) => {
            if (e.key === "Escape") {
                setOpen(false);
                triggerRef.current?.focus();
            } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((prev) => {
                    const next = prev + 1;
                    return next >= parsedOptions.length ? 0 : next;
                });
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((prev) => {
                    const next = prev - 1;
                    return next < 0 ? parsedOptions.length - 1 : next;
                });
            } else if (e.key === "Enter" && activeIndex >= 0) {
                e.preventDefault();
                const opt = parsedOptions[activeIndex];
                if (opt && !opt.disabled) selectOption(opt.value);
            }
        };
        window.addEventListener("mousedown", handleOutside);
        window.addEventListener("keydown", handleKey);
        window.addEventListener("resize", handleReposition);
        window.addEventListener("scroll", handleReposition, true);
        return () => {
            window.removeEventListener("mousedown", handleOutside);
            window.removeEventListener("keydown", handleKey);
            window.removeEventListener("resize", handleReposition);
            window.removeEventListener("scroll", handleReposition, true);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, activeIndex, parsedOptions]);

    const selectOption = (nextVal) => {
        if (value === undefined) setInternalVal(nextVal);
        setOpen(false);
        if (onChange) {
            onChange({
                target: { value: nextVal, name, id },
                currentTarget: { value: nextVal, name, id }
            });
        }
    };

    const toggleOpen = () => {
        if (disabled) return;
        setOpen((prev) => {
            const next = !prev;
            if (next) {
                const idx = parsedOptions.findIndex((o) => o.value === currentValue);
                setActiveIndex(idx >= 0 ? idx : 0);
            }
            return next;
        });
    };

    return (
        <>
            <button
                ref={triggerRef}
                id={id}
                name={name}
                type="button"
                disabled={disabled}
                title={title || displayLabel}
                aria-label={ariaLabel}
                aria-haspopup="listbox"
                aria-expanded={open}
                data-testid={dataTestId}
                onClick={toggleOpen}
                className={`inline-flex items-center justify-between gap-2 text-left rounded-xl border border-neutral-200 dark:border-white/[0.11] bg-white dark:bg-[#090B10]/85 hover:border-neutral-300 dark:hover:border-white/[0.22] px-2.5 py-1.5 text-xs font-medium text-neutral-900 dark:text-[#E5E7EB] transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed !outline-none focus:!outline-none focus-visible:!outline-none focus:border-sky-500/60 shadow-xs ${className}`}
            >
                <span className={`truncate flex-1 min-w-0 ${!selectedOption ? "text-neutral-400 dark:text-neutral-500" : ""}`}>
                    {displayLabel}
                </span>
                <ChevronDown
                    className={`w-3.5 h-3.5 text-neutral-400 dark:text-[#8E96A4] shrink-0 transition-transform duration-200 ${
                        open ? "rotate-180" : ""
                    }`}
                />
            </button>

            {open &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        ref={menuRef}
                        role="listbox"
                        style={{
                            position: "fixed",
                            top: coords.openUp ? undefined : `${coords.top}px`,
                            bottom: coords.openUp ? `${window.innerHeight - coords.top}px` : undefined,
                            left: `${coords.left}px`,
                            minWidth: `${coords.width}px`,
                            maxWidth: "min(380px, calc(100vw - 24px))",
                            maxHeight: `${coords.maxHeight}px`
                        }}
                        className={`z-[10050] overflow-y-auto rounded-2xl border border-white/60 dark:border-white/[0.14] bg-white/92 dark:bg-[#07090D]/92 backdrop-blur-2xl backdrop-saturate-150 p-1.5 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.12)] animate-fadeIn ${menuClassName}`}
                    >
                        {parsedOptions.length === 0 ? (
                            <div className="px-3 py-2 text-xs text-neutral-400 dark:text-[#777F8C]">
                                No options available
                            </div>
                        ) : (
                            parsedOptions.map((opt, idx) => {
                                const isSelected = opt.value === currentValue;
                                const isActive = idx === activeIndex;
                                return (
                                    <button
                                        key={`${opt.value}-${idx}`}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        disabled={opt.disabled}
                                        onMouseEnter={() => setActiveIndex(idx)}
                                        onClick={() => !opt.disabled && selectOption(opt.value)}
                                        className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                            isSelected
                                                ? "bg-sky-500/15 text-sky-900 dark:bg-sky-500/20 dark:text-white font-semibold"
                                                : isActive
                                                ? "bg-neutral-900/[0.06] dark:bg-white/[0.08] text-neutral-950 dark:text-white"
                                                : "text-neutral-700 dark:text-[#E5E7EB]"
                                        }`}
                                    >
                                        <span className="truncate flex-1 min-w-0">
                                            {opt.label}
                                        </span>
                                        {isSelected && (
                                            <Check className="w-3.5 h-3.5 text-sky-600 dark:text-[#38BDF8] shrink-0" />
                                        )}
                                    </button>
                                );
                            })
                        )}
                    </div>,
                    document.body
                )}
        </>
    );
}
