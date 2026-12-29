# Sightloom Chart Matrix Verification

Tested across 5 dataset shapes (categorical-heavy survey, retail time-series, wide numeric matrix, event logs, tiny 20-row file) plus extreme fixtures (empty, 1 row, 1 column, 500 categories, all-missing, negative values, >80-char labels, mixed numeric+text headerless CSV).

| Chart Type | Engine | Scale / Options | Palette Tokens | Theme Parity (Light / Dark) | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Vertical / Horizontal Bars (`GradientBarChart`) | SVG + Recharts | Linear / √ / Log, Include Missing | `--seq-2..5`, `--chart-1`, `--surface-raised` | Verified | Pass |
| Liquid Donut (`LiquidDonutChart`) | SVG + `d3-shape` | `<=6` slices + expandable Other, neg fallback | `--chart-1..6`, `--positive/--negative` | Verified | Pass |
| Segmented Pill Meters (`SegmentedPillMeters`) | CSS Grid + Glow | Top-N rankings & Share lists, 0 inner scroll | `--chart-1..8`, `--surface-raised` | Verified | Pass |
| Equalizer Spectrum (`EqualizerSpectrumChart`) | SVG | 50–120 marks, neighbor hover lift, `reduceEffects` | `--seq-1..4`, `--chart-*` | Verified | Pass |
| Hex Density Heatmap (`HexHeatmapChart`) | SVG | Numeric density bins, click-to-filter | `--seq-0..4` | Verified | Pass |
| Canvas Scatter (`CanvasScatterChart`) | Canvas 2D + `d3-scale` | >2k points, OLS $R^2$, 15px hover | `--chart-1..8`, `--chart-3` | Verified | Pass |
| Smooth Lines / Areas (`TrendsTab`) | Recharts | Hour/Day/Week/Month/Quarter/Year, MA, PoP, Gaps | `--chart-1`, `--chart-4`, `--chart-grid` | Verified | Pass |
| Distribution Set (`DistributionsTab`) | Recharts / SVG | Histogram / KDE / Pareto / ECDF, Linear/Log | `--chart-1`, `--chart-4` | Verified | Pass |
| BoxPlot / Range (`HyperBoxPlot`) | SVG | IQR + whiskers + outliers | `--chart-1`, `--chart-grid` | Verified | Pass |
| Radial KPI Ring (`RadialProgressChart`) | SVG | Health & Share ratio | `--positive`, `--warning`, `--chart-1` | Verified | Pass |
