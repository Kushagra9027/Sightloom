import React, { useMemo } from "react";

/**
 * RadialProgressChart
 * Circular progress ring for proportional metrics, health indices, and completion shares.
 */
export default function RadialProgressChart({
    value = 0,
    size = 72,
    strokeWidth = 6,
    color = "var(--chart-1)", // Active palette primary
    trackColor = "currentColor",
    title = "",
    subtitle = "",
    className = ""
}) {
    const clampedValue = useMemo(() => {
        if (value == null || isNaN(value)) return 0;
        return Math.max(0, Math.min(100, Math.round(Number(value))));
    }, [value]);

    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (clampedValue / 100) * circumference;

    return (
        <div className={`inline-flex items-center gap-3 ${className}`}>
            <div className="relative shrink-0" style={{ width: size, height: size }}>
                <svg
                    width={size}
                    height={size}
                    viewBox={`0 0 ${size} ${size}`}
                    className="transform -rotate-90"
                >
                    {/* Background Track */}
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke={trackColor}
                        strokeWidth={strokeWidth}
                        className="text-neutral-200 dark:text-[#1A202A]"
                    />

                    {/* Progress Arc */}
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke={color}
                        strokeWidth={strokeWidth}
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round"
                        className="transition-all duration-700 ease-out"
                    />
                </svg>

                {/* Center Percentage Text */}
                <div className="absolute inset-0 flex items-center justify-center">
                    <span className="font-mono font-bold text-xs text-neutral-900 dark:text-white">
                        {clampedValue}%
                    </span>
                </div>
            </div>

            {(title || subtitle) && (
                <div className="text-left">
                    {title && (
                        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 block">
                            {title}
                        </span>
                    )}
                    {subtitle && (
                        <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200 block">
                            {subtitle}
                        </span>
                    )}
                </div>
            )}
        </div>
    );
}
