import React, { useMemo } from "react";

/**
 * LiquidFillGauge
 * An SVG-based liquid fill gauge designed for bounded [0, 100] percentage metrics:
 * - Data Health Score
 * - Missing Value Ratio
 * - Category Dominance / Cohort Share
 * - Goal Fulfillment / Completion Rate
 *
 * Enforces strict 0-100% denominator validity. Never renders on unbounded values.
 */
export default function LiquidFillGauge({
    value = 0,
    size = 110,
    title = "",
    subtitle = "",
    color = "var(--chart-1)", // Active palette primary
    waveColor = "rgba(16, 185, 129, 0.45)",
    waveColorSecondary = "rgba(0, 245, 155, 0.35)", // Mint secondary
    className = ""
}) {
    // Clamp to valid [0, 100] range
    const clampedValue = useMemo(() => {
        if (value == null || isNaN(value)) return 0;
        return Math.max(0, Math.min(100, Math.round(Number(value))));
    }, [value]);

    const radius = size / 2;
    const innerRadius = radius - 6;

    // Fill level: 0% is at bottom (y = size), 100% is at top (y = 0)
    // In SVG coordinate space, y increases downwards.
    const fillY = size - (clampedValue / 100) * (innerRadius * 2) - 6;

    const clipId = useMemo(() => `liquid-clip-${Math.random().toString(36).substring(2, 9)}`, []);

    return (
        <div className={`flex flex-col items-center justify-center ${className}`}>
            <div className="relative" style={{ width: size, height: size }}>
                <svg
                    width={size}
                    height={size}
                    viewBox={`0 0 ${size} ${size}`}
                    className="overflow-visible"
                >
                    <defs>
                        {/* Circle Clip Path for inner liquid container */}
                        <clipPath id={clipId}>
                            <circle cx={radius} cy={radius} r={innerRadius} />
                        </clipPath>

                        {/* Liquid Wave Path 1 */}
                        <path
                            id={`wave-path-1-${clipId}`}
                            d={`M 0 0 
                                C ${innerRadius * 0.5} -5, ${innerRadius * 0.8} 5, ${innerRadius * 1.5} 0 
                                C ${innerRadius * 2.2} -5, ${innerRadius * 2.6} 5, ${innerRadius * 3} 0 
                                V ${size * 2} H 0 Z`}
                        />

                        {/* Liquid Gradient */}
                        <linearGradient id={`liquid-grad-${clipId}`} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={color} stopOpacity="0.85" />
                            <stop offset="100%" stopColor={color} stopOpacity="0.5" />
                        </linearGradient>
                    </defs>

                    {/* Outer Gauge Track Ring */}
                    <circle
                        cx={radius}
                        cy={radius}
                        r={radius - 2}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        className="text-neutral-200 dark:text-[#1A202A]"
                    />

                    {/* Inner Background */}
                    <circle
                        cx={radius}
                        cy={radius}
                        r={innerRadius}
                        className="fill-neutral-50 dark:fill-[#080B10]"
                    />

                    {/* Masked Liquid Wave Fill */}
                    <g clipPath={`url(#${clipId})`}>
                        {/* Secondary Wave Layer (Mint Accent) */}
                        <g
                            className="transition-transform duration-700 ease-out animate-wave-stream-1 opacity-70"
                            style={{
                                transform: `translateY(${fillY}px)`
                            }}
                        >
                            <path
                                d={`M -${size} 0 
                                    Q -${size / 2} -4, 0 0 
                                    T ${size} 0 
                                    T ${size * 2} 0 
                                    V ${size * 2} H -${size} Z`}
                                fill={waveColorSecondary}
                            />
                        </g>

                        {/* Primary Wave Layer (Emerald) */}
                        <g
                            className="transition-transform duration-700 ease-out animate-wave-stream-2"
                            style={{
                                transform: `translateY(${fillY}px)`
                            }}
                        >
                            <path
                                d={`M -${size} 0 
                                    Q -${size / 2} 4, 0 0 
                                    T ${size} 0 
                                    T ${size * 2} 0 
                                    V ${size * 2} H -${size} Z`}
                                fill={`url(#liquid-grad-${clipId})`}
                            />
                        </g>
                    </g>

                    {/* Subtle Inner Border Glow */}
                    <circle
                        cx={radius}
                        cy={radius}
                        r={innerRadius}
                        fill="none"
                        stroke={color}
                        strokeWidth="1"
                        strokeOpacity="0.3"
                    />

                    {/* Center Percentage Display */}
                    <text
                        x={radius}
                        y={radius + 5}
                        textAnchor="middle"
                        className="font-mono font-extrabold text-sm sm:text-base fill-neutral-900 dark:fill-white drop-shadow-xs pointer-events-none select-none"
                    >
                        {clampedValue}%
                    </text>
                </svg>
            </div>

            {/* Optional Title / Caption */}
            {(title || subtitle) && (
                <div className="mt-1.5 text-center">
                    {title && (
                        <span className="text-[11px] font-bold font-mono text-neutral-800 dark:text-neutral-200 block truncate max-w-[130px]">
                            {title}
                        </span>
                    )}
                    {subtitle && (
                        <span className="text-[10px] text-neutral-400 block truncate max-w-[130px]">
                            {subtitle}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
