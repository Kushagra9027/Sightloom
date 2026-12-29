import React, { useId } from "react";
import { CHART_PALETTE, formatCompactNumber } from "./chartTheme";

/**
 * MultiRingChart: Concentric Radial Progress Rings (Reference Image 3)
 * Displays 2-4 proportional rings with distinct glowing palette colors.
 */
export default function MultiRingChart({
    rings = [], // Array of { label, value, max, color }
    size = 190,
    strokeWidth = 10,
    gap = 4,
    centerLabel = "",
    centerValue = "",
    className = ""
}) {
    const idPrefix = useId().replace(/:/g, "_");

    const defaultColors = [
        CHART_PALETTE.mint,
        CHART_PALETTE.cyan,
        CHART_PALETTE.violet,
        CHART_PALETTE.amber
    ];

    const cx = size / 2;
    const cy = size / 2;

    const degToRad = (deg) => (deg * Math.PI) / 180;

    // Describe full circular or 300-degree arc
    const startAngleDeg = -90; // Start at 12 o'clock

    const validRings = rings.slice(0, 4).map((r, i) => {
        const val = Number(r.value) || 0;
        const max = Number(r.max) || 100;
        const pct = Math.max(0, Math.min(1, val / (max || 1)));
        const color = r.color || defaultColors[i % defaultColors.length];
        const radius = (size / 2) - 10 - i * (strokeWidth + gap);
        return {
            ...r,
            pct,
            color,
            radius,
            circumference: 2 * Math.PI * radius
        };
    });

    if (validRings.length === 0) {
        return (
            <div className="flex h-36 items-center justify-center text-xs text-neutral-500">
                No dimensional rings to display.
            </div>
        );
    }

    return (
        <div className={`flex flex-col items-center justify-center select-none ${className}`}>
            <div className="relative" style={{ width: size, height: size }}>
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                    {validRings.map((ring, idx) => {
                        const dashoffset = ring.circumference * (1 - ring.pct);
                        return (
                            <g key={idx}>
                                {/* Background track */}
                                <circle
                                    cx={cx}
                                    cy={cy}
                                    r={ring.radius}
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth={strokeWidth}
                                    className="text-neutral-200/50 dark:text-neutral-800/80"
                                />
                                {/* Active progress ring */}
                                <circle
                                    cx={cx}
                                    cy={cy}
                                    r={ring.radius}
                                    fill="none"
                                    stroke={ring.color}
                                    strokeWidth={strokeWidth}
                                    strokeDasharray={ring.circumference}
                                    strokeDashoffset={dashoffset}
                                    strokeLinecap="round"
                                    transform={`rotate(-90 ${cx} ${cy})`}
                                    className="transition-all duration-700 ease-out"
                                />
                            </g>
                        );
                    })}
                </svg>

                {/* Center Callout */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    {centerValue && (
                        <span className="text-xl font-bold font-mono tracking-tight text-neutral-900 dark:text-white">
                            {centerValue}
                        </span>
                    )}
                    {centerLabel && (
                        <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 uppercase tracking-wider">
                            {centerLabel}
                        </span>
                    )}
                </div>
            </div>

            {/* Compact Ring Legend */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px]">
                {validRings.map((ring, idx) => (
                    <div key={idx} className="flex items-center gap-1.5 font-mono">
                        <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: ring.color }}
                        />
                        <span className="text-neutral-600 dark:text-neutral-300 max-w-[90px] truncate">
                            {ring.label || `Series ${idx + 1}`}
                        </span>
                        <span className="font-semibold text-neutral-900 dark:text-white">
                            {Math.round(ring.pct * 100)}%
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}
