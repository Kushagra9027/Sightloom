import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Palette, Plus, Check, Sparkles, Pencil, Trash2, ArrowUp, ArrowDown, RotateCcw, X } from "lucide-react";
import { usePalette } from "../../context/PaletteContext";
import { useTheme } from "../../context/ThemeContext";
import { getPaletteTokens, isValidHexColor } from "../../theme/palettes";

export default function PalettePopover({ onNotify }) {
    const {
        paletteId,
        allPalettes,
        customPalettes,
        setPaletteId,
        saveCustomPalette,
        deleteCustomPalette,
        restoreDefaultPalettes,
        effectiveChartTheme
    } = usePalette();
    const { chartSurface, setChartSurface, reduceEffects, setReduceEffects } = useTheme();

    const [open, setOpen] = useState(false);
    const [showBuilder, setShowBuilder] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [customName, setCustomName] = useState("");
    const [colors, setColors] = useState(["#22D3EE", "#8B5CF6", "#34D399", "#FACC15", "#FB7185"]);
    const [errorMsg, setErrorMsg] = useState("");
    const [coords, setCoords] = useState({ top: 0, left: 0, width: 376, maxHeight: 520 });
    const containerRef = useRef(null);
    const panelRef = useRef(null);

    const updatePosition = useCallback(() => {
        const el = containerRef.current;
        if (!el || typeof window === "undefined") return;
        const rect = el.getBoundingClientRect();
        const panelWidth = Math.min(390, Math.max(300, window.innerWidth - 16));
        const preferredLeft = rect.right - panelWidth;
        const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - panelWidth - 8));
        const belowSpace = window.innerHeight - rect.bottom - 16;
        const top = Math.max(8, rect.bottom + 8);
        setCoords({
            top,
            left,
            width: panelWidth,
            maxHeight: Math.max(240, Math.min(560, belowSpace))
        });
    }, []);

    useEffect(() => {
        const onToggle = () => setOpen((v) => !v);
        const onKey = (e) => {
            if (e.key === "Escape") setOpen(false);
        };
        window.addEventListener("sightloom:toggle-palette", onToggle);
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("sightloom:toggle-palette", onToggle);
            window.removeEventListener("keydown", onKey);
        };
    }, []);

    useEffect(() => {
        if (!open) return;
        updatePosition();
        const onOutside = (e) => {
            const inTrigger = containerRef.current && containerRef.current.contains(e.target);
            const inPanel = panelRef.current && panelRef.current.contains(e.target);
            if (!inTrigger && !inPanel) {
                setOpen(false);
            }
        };
        const onReposition = () => updatePosition();
        document.addEventListener("mousedown", onOutside);
        window.addEventListener("resize", onReposition);
        window.addEventListener("scroll", onReposition, true);
        return () => {
            document.removeEventListener("mousedown", onOutside);
            window.removeEventListener("resize", onReposition);
            window.removeEventListener("scroll", onReposition, true);
        };
    }, [open, updatePosition]);

    const startCreate = () => {
        setEditingId(null);
        setCustomName("");
        setColors(["#22D3EE", "#8B5CF6", "#34D399", "#FACC15", "#FB7185"]);
        setErrorMsg("");
        setShowBuilder(true);
    };

    const startEdit = (pal, e) => {
        e.stopPropagation();
        setEditingId(pal.id);
        setCustomName(pal.name);
        setColors(pal.customColors || pal.dark?.categorical?.slice(0, 5) || ["#22D3EE", "#8B5CF6", "#34D399"]);
        setErrorMsg("");
        setShowBuilder(true);
    };

    const moveColor = (idx, dir) => {
        const nextIdx = idx + dir;
        if (nextIdx < 0 || nextIdx >= colors.length) return;
        const copy = [...colors];
        const tmp = copy[idx];
        copy[idx] = copy[nextIdx];
        copy[nextIdx] = tmp;
        setColors(copy);
    };

    const handleSave = () => {
        const trimmed = customName.trim();
        if (!trimmed) {
            setErrorMsg("Enter a palette name.");
            return;
        }
        if (colors.length < 2) {
            setErrorMsg("At least 2 colors are required.");
            return;
        }
        if (colors.some((c) => !isValidHexColor(c))) {
            setErrorMsg("All colors must be valid 6-digit hex values (e.g. #22D3EE).");
            return;
        }
        const saved = saveCustomPalette({ id: editingId, name: trimmed, colors });
        setShowBuilder(false);
        setErrorMsg("");
        onNotify?.(`Applied palette "${saved.name}"`, "success");
    };

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-label="Palette and chart appearance (P)"
                aria-expanded={open}
                title="Palette Engine (P)"
                className="h-8 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] text-xs font-medium text-[var(--text)] inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
                <Palette size={14} style={{ color: "var(--accent)" }} />
                <span className="hidden md:inline">Palette</span>
                <span className="flex items-center gap-0.5">
                    {[1, 2, 3].map((idx) => (
                        <span key={idx} className="w-2 h-2 rounded-full" style={{ backgroundColor: `var(--chart-${idx})` }} />
                    ))}
                </span>
            </button>

            {open &&
                typeof document !== "undefined" &&
                createPortal(
                    <div
                        ref={panelRef}
                        role="dialog"
                        aria-label="Palette Engine"
                        style={{
                            position: "fixed",
                            top: `${coords.top}px`,
                            left: `${coords.left}px`,
                            width: `${coords.width}px`,
                            maxHeight: `${coords.maxHeight}px`,
                            zIndex: 9990
                        }}
                        className="overflow-y-auto rounded-[16px] border border-neutral-200/90 dark:border-white/[0.14] bg-white/95 dark:bg-[#07090D]/94 backdrop-blur-2xl backdrop-saturate-150 p-4 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)] space-y-3 animate-fadeIn"
                    >
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--text)]">Palette Engine</span>
                        <div className="flex items-center gap-2">
                            {customPalettes.length > 0 && !showBuilder && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        restoreDefaultPalettes();
                                        onNotify?.("Restored default palettes", "neutral");
                                    }}
                                    className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                                    title="Restore default palettes"
                                >
                                    <RotateCcw size={11} />
                                    Restore
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => (showBuilder ? setShowBuilder(false) : startCreate())}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                            >
                                <Plus size={12} />
                                {showBuilder ? "Back to presets" : "Custom palette"}
                            </button>
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                aria-label="Close palette engine"
                                className="p-1 rounded hover:bg-[var(--surface-hover)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                            >
                                <X size={13} />
                            </button>
                        </div>
                    </div>

                        {!showBuilder ? (
                            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                                {allPalettes.map((pal) => {
                                    const t = getPaletteTokens(pal, effectiveChartTheme);
                                    const active = pal.id === paletteId;
                                    return (
                                        <div
                                            key={pal.id}
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => {
                                                setPaletteId(pal.id);
                                                onNotify?.(`Palette switched to ${pal.name}`, "success");
                                            }}
                                            onKeyDown={(e) => {
                                                if (e.key === "Enter" || e.key === " ") {
                                                    e.preventDefault();
                                                    setPaletteId(pal.id);
                                                    onNotify?.(`Palette switched to ${pal.name}`, "success");
                                                }
                                            }}
                                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-left text-xs transition-colors cursor-pointer ${
                                                active
                                                    ? "border-[var(--accent)] bg-[var(--accent-subtle)]"
                                                    : "border-transparent hover:bg-[var(--surface-hover)]"
                                            }`}
                                        >
                                            <span className="flex items-center gap-2 font-medium text-[var(--text)] truncate min-w-0">
                                                {active && <Check size={12} style={{ color: "var(--accent)" }} className="shrink-0" />}
                                                <span className="truncate">{pal.name}</span>
                                            </span>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="flex items-center gap-1">
                                                    {t.categorical.slice(0, 5).map((hex, i) => (
                                                        <span key={i} className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: hex }} />
                                                    ))}
                                                </span>
                                                <span
                                                    className="w-8 h-2 rounded-sm"
                                                    style={{ background: `linear-gradient(90deg, ${t.sequential[1]}, ${t.sequential[4]})` }}
                                                    title="Sequential ramp"
                                                />
                                                {pal.isCustom && (
                                                    <div className="flex items-center gap-1 ml-1">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => startEdit(pal, e)}
                                                            aria-label={`Edit ${pal.name}`}
                                                            className="p-1 rounded hover:bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
                                                        >
                                                            <Pencil size={11} />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                deleteCustomPalette(pal.id);
                                                                onNotify?.(`Deleted palette "${pal.name}"`, "neutral");
                                                            }}
                                                            aria-label={`Delete ${pal.name}`}
                                                            className="p-1 rounded hover:bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--danger)]"
                                                        >
                                                            <Trash2 size={11} />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="space-y-3 p-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)]">
                                <div>
                                    <label className="text-[11px] text-[var(--text-muted)] block mb-1">
                                        {editingId ? "Edit palette name" : "Palette name"}
                                    </label>
                                    <input
                                        type="text"
                                        value={customName}
                                        onChange={(e) => setCustomName(e.target.value)}
                                        placeholder="e.g. Executive Neon"
                                        className="w-full h-8 px-2.5 rounded border border-[var(--border)] bg-[var(--surface)] text-xs text-[var(--text)]"
                                    />
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                                        <span>Colors ({colors.length}/8)</span>
                                        {colors.length < 8 && (
                                            <button
                                                type="button"
                                                onClick={() => setColors((prev) => [...prev, "#38BDF8"])}
                                                className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer"
                                            >
                                                <Plus size={11} /> Add color
                                            </button>
                                        )}
                                    </div>
                                    <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                                        {colors.map((hex, idx) => (
                                            <div key={idx} className="flex items-center gap-1.5">
                                                <input
                                                    type="color"
                                                    value={isValidHexColor(hex) ? hex : "#22D3EE"}
                                                    onChange={(e) => {
                                                        const next = [...colors];
                                                        next[idx] = e.target.value.toUpperCase();
                                                        setColors(next);
                                                    }}
                                                    aria-label={`Color ${idx + 1} picker`}
                                                    className="w-7 h-7 rounded border border-[var(--border)] bg-transparent cursor-pointer shrink-0"
                                                />
                                                <input
                                                    type="text"
                                                    value={hex}
                                                    onChange={(e) => {
                                                        const next = [...colors];
                                                        next[idx] = e.target.value;
                                                        setColors(next);
                                                    }}
                                                    aria-label={`Color ${idx + 1} hex`}
                                                    className="flex-1 h-7 px-2 rounded border border-[var(--border)] bg-[var(--surface)] text-xs font-mono text-[var(--text)]"
                                                />
                                                <button
                                                    type="button"
                                                    disabled={idx === 0}
                                                    onClick={() => moveColor(idx, -1)}
                                                    aria-label="Move up"
                                                    className="p-1 rounded border border-[var(--border)] disabled:opacity-30 cursor-pointer"
                                                >
                                                    <ArrowUp size={11} />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={idx === colors.length - 1}
                                                    onClick={() => moveColor(idx, 1)}
                                                    aria-label="Move down"
                                                    className="p-1 rounded border border-[var(--border)] disabled:opacity-30 cursor-pointer"
                                                >
                                                    <ArrowDown size={11} />
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={colors.length <= 2}
                                                    onClick={() => setColors((prev) => prev.filter((_, i) => i !== idx))}
                                                    aria-label="Remove color"
                                                    className="p-1 rounded border border-[var(--border)] text-[var(--danger)] disabled:opacity-30 cursor-pointer"
                                                >
                                                    <Trash2 size={11} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {/* Live preview */}
                                <div className="flex items-center gap-1 pt-1">
                                    {colors.map((c, i) => (
                                        <span
                                            key={i}
                                            className="flex-1 h-4 rounded-sm border border-[var(--border)]"
                                            style={{ backgroundColor: isValidHexColor(c) ? c : "transparent" }}
                                        />
                                    ))}
                                </div>

                                {errorMsg && <div className="text-[11px] text-[var(--danger)]">{errorMsg}</div>}

                                <button
                                    type="button"
                                    onClick={handleSave}
                                    className="w-full h-8 rounded-lg bg-[var(--accent)] text-white text-xs font-semibold cursor-pointer"
                                >
                                    {editingId ? "Update & Apply" : "Save & Apply"}
                                </button>
                            </div>
                        )}

                        <div className="pt-3 border-t border-[var(--border)] space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                                <span className="text-[var(--text-muted)]">Chart surface</span>
                                <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--surface-raised)] p-0.5 text-[11px]">
                                    {[
                                        { id: "auto", label: "Auto" },
                                        { id: "always-dark", label: "Always dark" }
                                    ].map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setChartSurface(opt.id)}
                                            className={`px-2 py-0.5 rounded cursor-pointer ${
                                                chartSurface === opt.id
                                                    ? "bg-[var(--surface)] text-[var(--text)] font-semibold"
                                                    : "text-[var(--text-muted)]"
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <label className="flex items-center justify-between text-xs cursor-pointer">
                                <span className="text-[var(--text-muted)] inline-flex items-center gap-1.5">
                                    <Sparkles size={12} />
                                    Reduce effects
                                </span>
                                <input
                                    type="checkbox"
                                    checked={reduceEffects}
                                    onChange={(e) => setReduceEffects(e.target.checked)}
                                    className="cursor-pointer"
                                />
                            </label>
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}
