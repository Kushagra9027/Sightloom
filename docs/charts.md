# Sightloom V5 HyperCharts Specification

All chart rendering is unified behind `<HyperChart spec={...} />` (`frontend/src/components/explorations/hypercharts/HyperChart.jsx`).

## 1. Spec API

```ts
type ChartSpec = {
  type:
    | "bar"
    | "hbar"
    | "equalizer"
    | "pills"
    | "candlestick"
    | "hex"
    | "line"
    | "area"
    | "donut"
    | "radial"
    | "pareto"
    | "scatter"
    | "boxplot";
  data: Array<Record<string, unknown>>;
  encodings?: {
    x?: string;
    y?: string;
    color?: string;
    size?: string;
    split?: string;
  };
  scale?: "linear" | "sqrt" | "log";
  paletteOverride?: string | null;
  metricName?: string;
  totalObservations?: number;
  regression?: { slope: number; intercept: number; r_squared?: number } | null;
};
```

## 2. Chart Catalog

| Type | Engine | Key Visual & Interaction Features |
| :--- | :--- | :--- |
| `bar` / `hbar` | SVG (`GradientBarChart`) | Palette sequential vertical gradient, rounded ghost track, 3px data-end radius, `ResizeObserver` axis margins, middle-ellipsis + full tooltip, collision-safe value labels (`<= 18` marks), `rAF`-throttled hover dim. |
| `donut` | SVG + `d3-shape` (`LiquidDonutChart`) | ~28% ring thickness, rounded slice ends, 2px gap, <=6 slices + expandable `Other`, 2-wave SVG sine-wave liquid lens with spring level settling, `IntersectionObserver` + `reduceEffects` pause, negative/zero-sum bar fallback. |
| `equalizer` | SVG (`EqualizerSpectrumChart`) | 2–12px dense spectrum columns with ghost tracks, sequential gradient glow, neighbor hover lift, reduced-motion pause. |
| `pills` | DOM (`SegmentedPillMeters`) | 6-segment proportional glowing pill meters for Top-N rankings & share lists, keyboard accessible, click-to-cross-filter. |
| `hex` | SVG (`HexHeatmapChart`) | Hexagonal density grid mapped to `palette.sequential`, hover bin count & range readout, click-to-filter. |
| `scatter` | Canvas 2D + `d3-scale` (`CanvasScatterChart`) | High-density Canvas rendering (`>2k` points), 15px radius hover lookup, OLS regression dashed line, `"Showing X of Y points"` footer. |
| `radial` | SVG (`RadialProgressChart`) | Round-cap glowing KPI arc over dim track with mono center metric. |
| `pareto` | Recharts (`ParetoHyperChart`) | Ranked bars + cumulative % curve + 80% threshold line. |
| `boxplot` / `candlestick` | SVG (`HyperBoxPlot`) | IQR box, median marker, whiskers, and outlier fences. |
