import React, { useMemo } from "react";
import { usePalette } from "../../../context/PaletteContext";
import { getPaletteCssVars } from "../../../theme/palettes";
import GradientBarChart from "./GradientBarChart";
import LiquidDonutChart from "./LiquidDonutChart";
import EqualizerSpectrumChart from "./EqualizerSpectrumChart";
import SegmentedPillMeters from "./SegmentedPillMeters";
import HexHeatmapChart from "./HexHeatmapChart";
import CanvasScatterChart from "./CanvasScatterChart";
import RadialProgressChart from "./RadialProgressChart";
import ParetoHyperChart from "./ParetoHyperChart";
import HyperBoxPlot from "./HyperBoxPlot";

/**
 * Unified Spec-Driven <Chart /> API
 * spec = {
 *   type: "bar" | "hbar" | "equalizer" | "pills" | "candlestick" | "hex" | "line" | "area" | "donut" | "radial" | "pareto" | "scatter" | "boxplot",
 *   data: Array,
 *   encodings: { x, y, color, size, split },
 *   scale: "linear" | "sqrt" | "log",
 *   paletteOverride: string | null
 * }
 */
export default function HyperChart({ spec, height = 300, onSelect, activeItem = null, className = "" }) {
    const { getCardPalette, effectiveChartTheme } = usePalette();
    const {
        type = "bar",
        data = [],
        encodings = {},
        paletteOverride = null,
        metricName = "",
        totalObservations = 0,
        regression = null
    } = spec || {};

    const overrideVars = useMemo(() => {
        if (!paletteOverride) return undefined;
        const pal = getCardPalette(paletteOverride);
        return getPaletteCssVars(pal, effectiveChartTheme);
    }, [paletteOverride, getCardPalette, effectiveChartTheme]);

    const xKey = encodings.x || "name";
    const yKey = encodings.y || "value";

    return (
        <div style={overrideVars} className={`w-full ${className}`}>
            {type === "donut" && (
                <LiquidDonutChart
                    data={data}
                    totalObservations={totalObservations}
                    metricName={metricName}
                    onSliceClick={(name) => onSelect?.(name)}
                    activeCategory={activeItem}
                    height={height}
                />
            )}
            {(type === "bar" || type === "hbar") && (
                <GradientBarChart
                    data={data}
                    xKey={xKey}
                    yKey={yKey}
                    metricName={metricName}
                    layout={type === "hbar" ? "vertical" : "auto"}
                    height={height}
                    onBarClick={(entry) => onSelect?.(entry?.[xKey] ?? entry?.name)}
                    activeItemName={activeItem}
                />
            )}
            {type === "equalizer" && (
                <EqualizerSpectrumChart
                    data={data}
                    xKey={xKey}
                    yKey={yKey}
                    height={height}
                    onBarClick={(entry) => onSelect?.(entry?.[xKey] ?? entry?.name)}
                    activeItemName={activeItem}
                />
            )}
            {type === "pills" && (
                <SegmentedPillMeters
                    items={data}
                    onItemClick={(item) => onSelect?.(item?.label ?? item?.name)}
                    activeItemName={activeItem}
                />
            )}
            {type === "hex" && (
                <HexHeatmapChart
                    points={data}
                    xLabel={xKey}
                    yLabel={yKey}
                    height={height}
                    onBinClick={(bin) => onSelect?.(bin)}
                />
            )}
            {type === "scatter" && (
                <CanvasScatterChart
                    points={data}
                    xLabel={xKey}
                    yLabel={yKey}
                    regression={regression}
                    height={height}
                    totalValidPairs={totalObservations}
                    onPointClick={(pt) => onSelect?.(pt)}
                />
            )}
            {type === "radial" && (
                <RadialProgressChart
                    value={Number(data?.[0]?.[yKey] ?? 0)}
                    label={data?.[0]?.[xKey] || metricName}
                />
            )}
            {type === "pareto" && <ParetoHyperChart data={data} height={height} />}
            {(type === "boxplot" || type === "candlestick") && <HyperBoxPlot data={data?.[0] || data} />}
        </div>
    );
}
