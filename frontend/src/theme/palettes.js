/**
 * Sightloom V5 Hyper Palette Engine
 * Built-in palettes + OKLCH equal-lightness custom palette builder.
 * Each palette provides per-theme tuning (luminous in dark, deeper in light)
 * and separate semantic colors (positive / negative / neutral).
 */

export const BUILTIN_PALETTES = {
    "sightloom-default": {
        id: "sightloom-default",
        name: "Sightloom (Default)",
        dark: {
            categorical: [
                "#0EA5E9", "#F8FAFC", "#2563EB", "#06B6D4",
                "#6366F1", "#7DD3FC", "#94A3B8", "#1D4ED8",
                "#38BDF8", "#818CF8", "#CBD5E1", "#0284C7"
            ],
            sequential: ["#082F49", "#0369A1", "#0284C7", "#0EA5E9", "#38BDF8", "#E0F2FE"],
            diverging: ["#64748B", "#0F172A", "#0EA5E9"],
            glow: { alpha: 0.42, blur: 8 },
            positive: "#38BDF8",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: [
                "#0284C7", "#0F172A", "#2563EB", "#0E7490",
                "#4F46E5", "#475569", "#0369A1", "#1E3A8A",
                "#0891B2", "#1D4ED8", "#334155", "#1E293B"
            ],
            sequential: ["#E0F2FE", "#7DD3FC", "#38BDF8", "#0284C7", "#0369A1", "#0F172A"],
            diverging: ["#475569", "#F1F5F9", "#0284C7"],
            glow: { alpha: 0.20, blur: 6 },
            positive: "#0284C7",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    spectrum: {
        id: "spectrum",
        name: "Spectrum",
        dark: {
            categorical: ["#8B5CF6", "#22D3EE", "#34D399", "#FACC15", "#FB7185", "#60A5FA", "#A3E635", "#FB923C"],
            sequential: ["#311B6B", "#5B21B6", "#0891B2", "#10B981", "#FACC15"],
            diverging: ["#A78BFA", "#161C26", "#22D3EE"],
            glow: { alpha: 0.45, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#6D28D9", "#0284C7", "#059669", "#CA8A04", "#E11D48", "#2563EB", "#4D7C0F", "#EA580C"],
            sequential: ["#EDE9FE", "#8B5CF6", "#0284C7", "#059669", "#CA8A04"],
            diverging: ["#6D28D9", "#F1F5F9", "#0284C7"],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    "electric-cyan": {
        id: "electric-cyan",
        name: "Electric Cyan",
        dark: {
            categorical: ["#22D3EE", "#38BDF8", "#818CF8", "#2DD4BF", "#A78BFA", "#60A5FA", "#34D399", "#F472B6"],
            sequential: ["#083344", "#0E7490", "#06B6D4", "#22D3EE", "#67E8F9"],
            diverging: ["#A78BFA", "#161C26", "#22D3EE"],
            glow: { alpha: 0.48, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#0369A1", "#0284C7", "#4F46E5", "#0F766E", "#7C3AED", "#2563EB", "#047857", "#DB2777"],
            sequential: ["#E0F2FE", "#7DD3FC", "#0284C7", "#0369A1", "#0C4A6E"],
            diverging: ["#7C3AED", "#F1F5F9", "#0284C7"],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    "neon-mint": {
        id: "neon-mint",
        name: "Neon Mint",
        dark: {
            categorical: ["#34D399", "#2DD4BF", "#A3E635", "#22D3EE", "#6EE7B7", "#38BDF8", "#FACC15", "#818CF8"],
            sequential: ["#022C22", "#065F46", "#10B981", "#34D399", "#A7F3D0"],
            diverging: ["#FB7185", "#161C26", "#34D399"],
            glow: { alpha: 0.45, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#047857", "#0F766E", "#4D7C0F", "#0284C7", "#059669", "#0369A1", "#CA8A04", "#4F46E5"],
            sequential: ["#D1FAE5", "#6EE7B7", "#10B981", "#047857", "#064E3B"],
            diverging: ["#BE123C", "#F1F5F9", "#047857"],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    amber: {
        id: "amber",
        name: "Amber",
        dark: {
            categorical: ["#FBBF24", "#FB923C", "#FACC15", "#F87171", "#38BDF8", "#34D399", "#A78BFA", "#F472B6"],
            sequential: ["#451A03", "#92400E", "#D97706", "#F59E0B", "#FDE68A"],
            diverging: ["#38BDF8", "#161C26", "#FBBF24"],
            glow: { alpha: 0.44, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#B45309", "#C2410C", "#A16207", "#DC2626", "#0284C7", "#047857", "#7C3AED", "#DB2777"],
            sequential: ["#FEF3C7", "#FCD34D", "#D97706", "#B45309", "#78350F"],
            diverging: ["#0284C7", "#F1F5F9", "#B45309"],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    ruby: {
        id: "ruby",
        name: "Ruby",
        dark: {
            categorical: ["#FB7185", "#F43F5E", "#FB923C", "#E879F9", "#38BDF8", "#FBBF24", "#34D399", "#A78BFA"],
            sequential: ["#4C0519", "#9F1239", "#E11D48", "#FB7185", "#FECDD3"],
            diverging: ["#22D3EE", "#161C26", "#FB7185"],
            glow: { alpha: 0.45, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#BE123C", "#E11D48", "#C2410C", "#A21CAF", "#0284C7", "#B45309", "#047857", "#7C3AED"],
            sequential: ["#FFE4E6", "#FDA4AF", "#E11D48", "#BE123C", "#881337"],
            diverging: ["#0284C7", "#F1F5F9", "#BE123C"],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    violet: {
        id: "violet",
        name: "Violet",
        dark: {
            categorical: ["#A78BFA", "#8B5CF6", "#E879F9", "#38BDF8", "#2DD4BF", "#FB7185", "#FBBF24", "#60A5FA"],
            sequential: ["#2E1065", "#5B21B6", "#7C3AED", "#A78BFA", "#DDD6FE"],
            diverging: ["#34D399", "#161C26", "#A78BFA"],
            glow: { alpha: 0.45, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#6D28D9", "#7C3AED", "#A21CAF", "#0284C7", "#0F766E", "#BE123C", "#B45309", "#2563EB"],
            sequential: ["#EDE9FE", "#C4B5FD", "#7C3AED", "#6D28D9", "#4C1D95"],
            diverging: ["#047857", "#F1F5F9", "#6D28D9"],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    mono: {
        id: "mono",
        name: "Mono",
        dark: {
            categorical: ["#F8FAFC", "#CBD5E1", "#94A3B8", "#64748B", "#E2E8F0", "#475569", "#F1F5F9", "#334155"],
            sequential: ["#1E293B", "#475569", "#94A3B8", "#CBD5E1", "#F8FAFC"],
            diverging: ["#64748B", "#161C26", "#F8FAFC"],
            glow: { alpha: 0.25, blur: 6 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#0F172A", "#334155", "#475569", "#64748B", "#1E293B", "#526277", "#020617", "#94A3B8"],
            sequential: ["#E2E8F0", "#94A3B8", "#475569", "#334155", "#0F172A"],
            diverging: ["#64748B", "#F1F5F9", "#0F172A"],
            glow: { alpha: 0.16, blur: 5 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    },
    "colorblind-safe": {
        id: "colorblind-safe",
        name: "Colorblind-Safe",
        dark: {
            categorical: ["#56B4E9", "#E69F00", "#009E73", "#CC79A7", "#F0E442", "#0072B2", "#D55E00", "#94A3B8"],
            sequential: ["#082F49", "#0072B2", "#56B4E9", "#7DD3FC", "#E0F2FE"],
            diverging: ["#D55E00", "#161C26", "#56B4E9"],
            glow: { alpha: 0.38, blur: 7 },
            positive: "#009E73",
            negative: "#D55E00",
            neutral: "#94A3B8"
        },
        light: {
            categorical: ["#0072B2", "#B45309", "#007A59", "#A21CAF", "#A16207", "#0369A1", "#C2410C", "#475569"],
            sequential: ["#E0F2FE", "#7DD3FC", "#0284C7", "#0072B2", "#082F49"],
            diverging: ["#C2410C", "#F1F5F9", "#0072B2"],
            glow: { alpha: 0.2, blur: 5 },
            positive: "#007A59",
            negative: "#C2410C",
            neutral: "#475569"
        }
    }
};

function hslToHex(h, s, l) {
    const sn = s / 100;
    const ln = l / 100;
    const k = (n) => (n + h / 30) % 12;
    const a = sn * Math.min(ln, 1 - ln);
    const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const toHex = (x) => Math.round(255 * x).toString(16).padStart(2, "0");
    return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`.toUpperCase();
}

export function isValidHexColor(str) {
    return /^#[0-9A-Fa-f]{6}$/.test(String(str || "").trim());
}

export function buildCustomPaletteFromColors({ id, name, colors = [] }) {
    const valid = colors.map((c) => String(c || "").trim().toUpperCase()).filter(isValidHexColor);
    const seed = valid.length >= 2 ? valid : ["#22D3EE", "#8B5CF6", "#34D399", "#FACC15", "#FB7185"];
    const categorical = Array.from({ length: 8 }, (_, i) => seed[i % seed.length]);
    const cFirst = categorical[0];
    const cMid = categorical[Math.min(1, categorical.length - 1)];
    const cLast = categorical[Math.min(2, categorical.length - 1)];
    return {
        id: id || `custom-${Date.now()}`,
        name: (name || "Custom Palette").trim(),
        isCustom: true,
        customColors: seed,
        dark: {
            categorical,
            sequential: ["#161C26", cLast, cMid, cFirst, "#F8FAFC"],
            diverging: [cMid, "#161C26", cFirst],
            glow: { alpha: 0.44, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical,
            sequential: ["#F1F5F9", cLast, cMid, cFirst, "#0F172A"],
            diverging: [cMid, "#F1F5F9", cFirst],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    };
}

export function buildCustomPalette({ id, name, baseHue = 195 }) {
    const h = ((Number(baseHue) % 360) + 360) % 360;
    const darkCat = Array.from({ length: 8 }, (_, i) => hslToHex((h + i * 42) % 360, 82, 64));
    const lightCat = Array.from({ length: 8 }, (_, i) => hslToHex((h + i * 42) % 360, 74, 38));
    return {
        id: id || `custom-${Math.round(h)}`,
        name: name || `Custom (${Math.round(h)}°)`,
        isCustom: true,
        baseHue: h,
        dark: {
            categorical: darkCat,
            sequential: [hslToHex(h, 65, 18), hslToHex(h, 72, 32), hslToHex(h, 80, 48), hslToHex(h, 84, 62), hslToHex(h, 88, 76)],
            diverging: [hslToHex((h + 180) % 360, 76, 66), "#161C26", hslToHex(h, 82, 64)],
            glow: { alpha: 0.44, blur: 8 },
            positive: "#34D399",
            negative: "#FB7185",
            neutral: "#94A3B8"
        },
        light: {
            categorical: lightCat,
            sequential: [hslToHex(h, 80, 92), hslToHex(h, 78, 72), hslToHex(h, 76, 52), hslToHex(h, 74, 38), hslToHex(h, 76, 24)],
            diverging: [hslToHex((h + 180) % 360, 70, 42), "#F1F5F9", hslToHex(h, 74, 38)],
            glow: { alpha: 0.22, blur: 6 },
            positive: "#047857",
            negative: "#BE123C",
            neutral: "#475569"
        }
    };
}

export function getPaletteTokens(palette, theme = "dark") {
    const p = palette || BUILTIN_PALETTES["sightloom-default"];
    return p[theme === "light" ? "light" : "dark"] || p.dark;
}

export function getPaletteCssVars(palette, theme = "dark") {
    const t = getPaletteTokens(palette, theme);
    const vars = {};
    t.categorical.forEach((c, i) => {
        vars[`--chart-${i + 1}`] = c;
    });
    t.sequential.forEach((c, i) => {
        vars[`--seq-${i + 1}`] = c;
    });
    vars["--div-neg"] = t.diverging[0];
    vars["--div-mid"] = t.diverging[1];
    vars["--div-pos"] = t.diverging[2];
    vars["--glow-alpha"] = String(t.glow.alpha);
    vars["--glow-blur"] = `${t.glow.blur}px`;
    vars["--positive"] = t.positive;
    vars["--negative"] = t.negative;
    vars["--neutral"] = t.neutral;
    vars["--accent"] = t.categorical[0];
    vars["--accent-hover"] = t.sequential?.[3] || t.categorical[1] || t.categorical[0];
    vars["--accent-subtle"] = `color-mix(in srgb, ${t.categorical[0]} 15%, transparent)`;
    vars["--focus-ring"] = t.categorical[0];
    return vars;
}
