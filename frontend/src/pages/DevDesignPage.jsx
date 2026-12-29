import React from "react";
import { useTheme } from "../context/ThemeContext";
import { usePalette } from "../context/PaletteContext";
import HyperChart from "../components/explorations/hypercharts/HyperChart";
import HyperChartCard from "../components/explorations/hypercharts/HyperChartCard";
import PalettePopover from "../components/explorations/PalettePopover";

const SAMPLE_BARS = [
    { name: "Segment Alpha", value: 32134, share_pct: 36.2 },
    { name: "Segment Beta", value: 24810, share_pct: 28.0 },
    { name: "Segment Gamma", value: 16420, share_pct: 18.5 },
    { name: "Segment Delta", value: 9850, share_pct: 11.1 },
    { name: "Segment Epsilon", value: 5490, share_pct: 6.2 }
];

const SAMPLE_SPECTRUM = Array.from({ length: 42 }, (_, i) => ({
    name: `T${i + 1}`,
    value: Math.round(45 + Math.sin(i * 0.4) * 30 + (i % 5) * 6)
}));

const SAMPLE_SCATTER = Array.from({ length: 120 }, (_, i) => ({
    x: i * 1.4,
    y: i * 1.8 + Math.sin(i) * 18,
    group: i % 3 === 0 ? "Group A" : i % 3 === 1 ? "Group B" : "Group C"
}));

export default function DevDesignPage() {
    const { themeMode, setThemeMode, chartSurface, setChartSurface, reduceEffects, setReduceEffects } = useTheme();
    const { allPalettes, paletteId, setPaletteId } = usePalette();

    return (
        <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] p-6">
            <div className="max-w-[1440px] mx-auto space-y-6">
                <header className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-[14px] border border-[var(--border)] bg-[var(--surface-ink)]">
                    <div>
                        <div className="text-[11px] uppercase tracking-[0.08em] text-[var(--text-faint)]">Sightloom Design System</div>
                        <h1 className="text-xl font-semibold">Hyper Components & Palette Gallery</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                        <PalettePopover />
                        <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-0.5 text-xs">
                            {["light", "dark", "system"].map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    onClick={() => setThemeMode(m)}
                                    className={`px-2.5 py-1 rounded cursor-pointer capitalize ${
                                        themeMode === m ? "bg-[var(--surface)] text-[var(--accent)] font-semibold" : "text-[var(--text-muted)]"
                                    }`}
                                >
                                    {m}
                                </button>
                            ))}
                        </div>
                        <button
                            type="button"
                            onClick={() => setChartSurface(chartSurface === "auto" ? "always-dark" : "auto")}
                            className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
                        >
                            Surface: {chartSurface}
                        </button>
                        <button
                            type="button"
                            onClick={() => setReduceEffects(!reduceEffects)}
                            className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer"
                        >
                            Reduce effects: {reduceEffects ? "On" : "Off"}
                        </button>
                    </div>
                </header>

                {/* Palette Swatches */}
                <section className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
                    {allPalettes.map((pal) => (
                        <button
                            key={pal.id}
                            type="button"
                            onClick={() => setPaletteId(pal.id)}
                            className={`p-3 rounded-[14px] border text-left cursor-pointer ${
                                paletteId === pal.id ? "border-[var(--accent)] bg-[var(--accent-subtle)]" : "border-[var(--border)] bg-[var(--surface-ink)]"
                            }`}
                        >
                            <div className="text-xs font-semibold truncate">{pal.name}</div>
                            <div className="flex gap-1 mt-2">
                                {pal.dark.categorical.slice(0, 5).map((c, i) => (
                                    <span key={i} className="w-3 h-3 rounded-sm" style={{ backgroundColor: c }} />
                                ))}
                            </div>
                        </button>
                    ))}
                </section>

                {/* Chart Gallery */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                    <HyperChartCard title="Gradient Vertical Bars" subtitle="Ghost track + linear gradient" data={SAMPLE_BARS} className="lg:col-span-6">
                        <HyperChart spec={{ type: "bar", data: SAMPLE_BARS, encodings: { x: "name", y: "value" } }} height={260} />
                    </HyperChartCard>

                    <HyperChartCard title="Liquid Donut Lens" subtitle="Two-wave SVG + spring level" data={SAMPLE_BARS} className="lg:col-span-6">
                        <HyperChart spec={{ type: "donut", data: SAMPLE_BARS, totalObservations: 88704 }} height={240} />
                    </HyperChartCard>

                    <HyperChartCard title="Segmented Pill Meters" subtitle="6-segment proportional meters" data={SAMPLE_BARS} className="lg:col-span-6">
                        <HyperChart spec={{ type: "pills", data: SAMPLE_BARS }} />
                    </HyperChartCard>

                    <HyperChartCard title="Equalizer Spectrum" subtitle="42-point dense spectrum" data={SAMPLE_SPECTRUM} className="lg:col-span-6">
                        <HyperChart spec={{ type: "equalizer", data: SAMPLE_SPECTRUM, encodings: { x: "name", y: "value" } }} height={220} />
                    </HyperChartCard>

                    <HyperChartCard title="Hex Density Heatmap" subtitle="Sequential palette ramp" data={SAMPLE_SCATTER} className="lg:col-span-6">
                        <HyperChart spec={{ type: "hex", data: SAMPLE_SCATTER, encodings: { x: "X", y: "Y" } }} height={240} />
                    </HyperChartCard>

                    <HyperChartCard title="Canvas Scatter + OLS" subtitle="High-density Canvas 2D" data={SAMPLE_SCATTER} className="lg:col-span-6">
                        <HyperChart spec={{ type: "scatter", data: SAMPLE_SCATTER, encodings: { x: "X", y: "Y" }, regression: { slope: 1.8, intercept: 0 } }} height={240} />
                    </HyperChartCard>
                </section>
            </div>
        </div>
    );
}
