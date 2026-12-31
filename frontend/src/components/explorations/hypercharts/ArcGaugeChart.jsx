import React, { useId } from "react";
import { HyperChartDefs, formatCompactNumber, formatValueWithContext } from "./chartTheme";

/**
 * ArcGaugeChart: Matches Reference Image 3
 * Features:
 * - 180° to 220° glowing semicircular arc gauge
 * - Neon gradient stroke (Rainbow, Mint, Cyan, Ruby)
 * - Luminous glowing marker dot at the active tip
 * - High-contrast central KPI metric typography
 * - Bounded [0, 100] percentage or normalized metric
 */
export default function ArcGaugeChart({
    value = 75,
    min = 0,
    max = 100,
    title = "",
    subtitle = "",
    metricName = "",
    unit = "%",
    variant = "rainbow", // "rainbow" | "mint" | "cyan" | "ruby"
    size = 180,
    strokeWidth = 14,
    className = ""
}) {
    const idPrefix = useId().replace(/:/g, "_");

    // Clamp value
    const numericVal = Number(value) || 0;
    const clampedVal = Math.max(min, Math.min(max, numericVal));
    const range = (max - min) || 1;
    const percent = Math.max(0, Math.min(1, (clampedVal - min) / range));

    // Arc geometry: 220-degree sweep (-200° to 20°)
    const startAngleDeg = -200;
    const endAngleDeg = 20;
    const totalSweepDeg = endAngleDeg - startAngleDeg; // 220 deg
    const currentSweepDeg = totalSweepDeg * percent;
    const currentAngleDeg = startAngleDeg + currentSweepDeg;

    // Scale stroke & typography proportionally so the glowing tip dot never overlaps the label
    const effStroke = Math.min(strokeWidth, Math.max(6, Math.round(size * 0.085)));
    const radius = (size / 2) - effStroke - 4;
    const cx = size / 2;
    const cy = (size / 2) + (size <= 120 ? 8 : 12);
    const centerFontPx = Math.max(14, Math.round(size * 0.19));

    const degToRad = (deg) => (deg * Math.PI) / 180;

    const describeArc = (startDeg, endDeg, r) => {
        const startRad = degToRad(startDeg);
        const endRad = degToRad(endDeg);
        const x1 = cx + r * Math.cos(startRad);
        const y1 = cy + r * Math.sin(startRad);
        const x2 = cx + r * Math.cos(endRad);
        const y2 = cy + r * Math.sin(endRad);
        const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
        return `M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2}`;
    };

    const bgPath = describeArc(startAngleDeg, endAngleDeg, radius);
    const activePath = percent > 0.005 ? describeArc(startAngleDeg, currentAngleDeg, radius) : "";

    // Coordinates of current tip dot
    const tipRad = degToRad(currentAngleDeg);
    const tipX = cx + radius * Math.cos(tipRad);
    const tipY = cy + radius * Math.sin(tipRad);

    const gradMap = {
        rainbow: `${idPrefix}_sightloomArcRainbowGrad`,
        mint: `${idPrefix}_sightloomNeonMintGrad`,
        cyan: `${idPrefix}_sightloomElectricCyanGrad`,
        ruby: `${idPrefix}_sightloomRubyCoralGrad`
    };
    const activeGradId = gradMap[variant] || gradMap.rainbow;

    return (
        <div className={`flex flex-col items-center justify-center select-none ${className}`}>
            <div className="relative" style={{ width: size, height: size * 0.80 }}>
                <svg
                    width={size}
                    height={size * 0.85}
                    viewBox={`0 0 ${size} ${size * 0.85}`}
                    className="overflow-visible"
                >
                    <HyperChartDefs prefix={idPrefix} />

                    {/* Background Track */}
                    <path
                        d={bgPath}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={effStroke}
                        strokeLinecap="round"
                        className="text-neutral-200/60 dark:text-neutral-800/80"
                    />

                    {/* Active Gradient Arc with Glow */}
                    {percent > 0.005 && (
                        <path
                            d={activePath}
                            fill="none"
                            stroke={`url(#${activeGradId})`}
                            strokeWidth={effStroke}
                            strokeLinecap="round"
                            filter={`url(#${idPrefix}_chartGlow)`}
                            className="transition-all duration-700 ease-out"
                        />
                    )}

                    {/* Glowing Tip Marker Dot */}
                    {percent > 0.01 && (
                        <circle
                            cx={tipX}
                            cy={tipY}
                            r={effStroke * 0.42}
                            fill="#FFFFFF"
                            stroke="#00F59B"
                            strokeWidth="2"
                            filter={`url(#${idPrefix}_chartGlow)`}
                            className="transition-all duration-700 ease-out"
                        />
                    )}
                </svg>

                {/* Center Metric Callout */}
                <div
                    className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none"
                    style={{ paddingTop: effStroke + 2 }}
                >
                    <span
                        className="font-extrabold font-mono tabular-nums tracking-tight leading-none text-neutral-900 dark:text-white"
                        style={{ fontSize: `${centerFontPx}px` }}
                    >
                        {unit === "%" ? `${Math.round(clampedVal)}%` : formatValueWithContext(clampedVal, metricName)}
                    </span>
                    {title && (
                        <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400 mt-1 max-w-[120px] text-center truncate">
                            {title}
                        </span>
                    )}
                </div>
            </div>

            {subtitle && (
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 text-center font-mono mt-1">
                    {subtitle}
                </p>
            )}
        </div>
    );
}
