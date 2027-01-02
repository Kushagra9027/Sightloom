import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    ArrowLeft,
    ArrowRight,
    BarChart3,
    BrainCircuit,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    MessageSquareCode,
    Moon,
    Pause,
    Play,
    Plus,
    Sparkles,
    Sun,
    User
} from "lucide-react";
import SightloomLogo from "../common/SightloomLogo";
import { useTheme } from "../../context/ThemeContext";

const FOCUS_ROLES = [
    { id: "founder", label: "Founder & Executive", hint: "High-level KPIs & strategic bets" },
    { id: "analyst", label: "Data Analyst", hint: "Deep statistical profiling & distributions" },
    { id: "product", label: "Product & Growth", hint: "Cohorts, retention & experiments" },
    { id: "engineer", label: "Engineer & ML", hint: "Automated modeling & pipeline health" }
];

const TOPIC_OPTIONS = [
    "Revenue & Growth",
    "Customer Churn",
    "Financial Forecasting",
    "Product Analytics",
    "Marketing ROI",
    "Operations & Supply",
    "Anomaly Detection",
    "Executive Reporting"
];

const REEL_SCENES = [
    {
        id: "insights",
        code: "01",
        tag: "Instant Profiling & Living Charts",
        title: "Drop raw tables. Watch insights & charts assemble live.",
        subtitle: "Automatic type detection, anomaly flags, and palette-reactive visual hierarchies in milliseconds.",
        icon: BarChart3,
        accent: "from-sky-500 to-cyan-400"
    },
    {
        id: "ask",
        code: "02",
        tag: "Ask Sightloom Intelligence",
        title: "Ask plain questions. Get verified math—never guesses.",
        subtitle: "Multi-provider orchestration computes deterministic aggregations first, then explains every trend clearly.",
        icon: MessageSquareCode,
        accent: "from-emerald-500 to-sky-500"
    },
    {
        id: "predict",
        code: "03",
        tag: "Predictive Studio",
        title: "Train & forecast without writing a single line of pipeline code.",
        subtitle: "Automated Regression, Classification, and Time-Series models with confidence bands & instant inference.",
        icon: BrainCircuit,
        accent: "from-violet-500 to-sky-500"
    }
];

const SPATIAL_WORDS = [
    "REVENUE +24.8%",
    "R² 0.94",
    "COHORT LIFT",
    "CHURN -18%",
    "P95 LATENCY",
    "SHAP DRIVERS",
    "FORECAST",
    "QUANTILES",
    "98.6% HEALTH",
    "ANOMALY SCORE",
    "CORRELATION",
    "TIME SERIES",
    "MARGIN +31%",
    "CLUSTER #04",
    "VARIANCE",
    "LTV / CAC",
    "TREND LINE",
    "REGRESSION",
    "0 NULLS",
    "GROWTH +42%"
];

const LAUNCH_BURST_NODES = [
    { id: "rev", kind: "kpi", label: "NET REVENUE", val: "$1.42M", delta: "+24.8%", tone: "text-sky-600 dark:text-sky-300", bx: "-34vw", by: "-26vh", delay: "0ms" },
    { id: "bars", kind: "bars", label: "SEGMENT LIFT", bx: "32vw", by: "-24vh", delay: "40ms" },
    { id: "word-ai", kind: "word", label: "AI INSIGHTS · VERIFIED", bx: "-38vw", by: "4vh", delay: "70ms" },
    { id: "r2", kind: "kpi", label: "MODEL ACCURACY", val: "R² 0.94", delta: "LIVE", tone: "text-violet-600 dark:text-violet-300", bx: "36vw", by: "8vh", delay: "30ms" },
    { id: "spline", kind: "spline", label: "Q4 TRAJECTORY", bx: "-28vw", by: "28vh", delay: "55ms" },
    { id: "health", kind: "kpi", label: "DATA HEALTH", val: "98.6%", delta: "CLEAN", tone: "text-emerald-600 dark:text-emerald-300", bx: "26vw", by: "28vh", delay: "85ms" },
    { id: "word-drift", kind: "word", label: "ANOMALY DETECTION", bx: "0vw", by: "-34vh", delay: "20ms" },
    { id: "word-forecast", kind: "word", label: "90-DAY FORECAST", bx: "4vw", by: "33vh", delay: "65ms" }
];

const REEL_DURATION_MS = 4500;
const BINARY_CHARS = "01·:";

function useBinaryStatus(target, key) {
    const [display, setDisplay] = useState(target);
    useEffect(() => {
        const reduced =
            typeof window !== "undefined" &&
            window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        let f = reduced ? target.length : 0;
        const id = setInterval(() => {
            f += 1.35;
            const resolved = Math.floor(f);
            if (resolved >= target.length) {
                setDisplay(target);
                clearInterval(id);
                return;
            }
            let out = "";
            for (let i = 0; i < target.length; i += 1) {
                const c = target[i];
                if (c === " " || c === "·") out += c;
                else if (i < resolved) out += c;
                else out += BINARY_CHARS[(i + Math.floor(f)) % BINARY_CHARS.length];
            }
            setDisplay(out);
        }, 26);
        return () => clearInterval(id);
    }, [target, key]);
    return display;
}

function suggestUsername(user) {
    if (user?.profile_meta?.username) return user.profile_meta.username;
    const rawName = String(user?.name || "").trim();
    if (rawName) {
        const slug = rawName.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\.|\.$/g, "");
        if (slug.length >= 2) return slug.slice(0, 24);
    }
    const emailPrefix = String(user?.email || "").split("@")[0] || "analyst";
    return emailPrefix.toLowerCase().replace(/[^a-z0-9._-]+/g, "").slice(0, 24) || "analyst";
}

/**
 * Full-viewport 3D Z-axis spatial canvas projecting streaming analytics words,
 * floating micro-charts, and velocity streaks forward toward the viewer — adapting
 * seamlessly to both Light (frosted pearl & sapphire) and Dark (deep obsidian) themes.
 */
function SpatialAnalyticsCanvas({ targetSpeed = 3.2, topics = [], pointer, isDark = true }) {
    const canvasRef = useRef(null);
    const speedRef = useRef(targetSpeed);
    const targetSpeedRef = useRef(targetSpeed);
    const pointerRef = useRef(pointer);
    const isDarkRef = useRef(isDark);
    const wordsRef = useRef(SPATIAL_WORDS);
    const lastTimeRef = useRef(0);

    useEffect(() => {
        targetSpeedRef.current = targetSpeed;
    }, [targetSpeed]);

    useEffect(() => {
        pointerRef.current = pointer;
    }, [pointer]);

    useEffect(() => {
        isDarkRef.current = isDark;
    }, [isDark]);

    useEffect(() => {
        const topicLabels = (Array.isArray(topics) ? topics : [])
            .map((t) => String(t).trim().toUpperCase())
            .filter(Boolean);
        wordsRef.current = topicLabels.length > 0 ? [...topicLabels, ...SPATIAL_WORDS] : SPATIAL_WORDS;
    }, [topics]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas || typeof window === "undefined") return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        const COUNT = reduced ? 48 : 135;
        const MAX_Z = 2200;
        const MIN_Z = 75;
        const FOCAL = 460;

        const DARK_PALETTE = [
            "56, 189, 248",  // sky-400
            "99, 102, 241",  // indigo-500
            "34, 211, 238",  // cyan-400
            "167, 139, 250", // violet-400
            "52, 211, 153",  // emerald-400
            "226, 232, 240"  // slate-200
        ];

        const LIGHT_PALETTE = [
            "2, 132, 199",   // sky-600
            "37, 99, 235",   // blue-600
            "79, 70, 229",   // indigo-600
            "13, 148, 136",  // teal-600
            "124, 58, 237",  // violet-600
            "51, 65, 85"     // slate-700
        ];

        const makeItem = (initialZ) => {
            const roll = Math.random();
            const kind = roll < 0.42 ? "word" : roll < 0.67 ? "spark" : roll < 0.85 ? "bars" : "dot";
            const angle = Math.random() * Math.PI * 2;
            const ring = 140 + Math.pow(Math.random(), 0.72) * 1450;
            const pool = wordsRef.current;
            return {
                kind,
                x: Math.cos(angle) * ring * 1.35,
                y: Math.sin(angle) * ring * 0.9,
                z: initialZ ?? (MIN_Z + Math.random() * (MAX_Z - MIN_Z)),
                prevZ: MAX_Z,
                label: pool[Math.floor(Math.random() * pool.length)],
                colorIdx: Math.floor(Math.random() * 6),
                seed: Math.random() * 100,
                bars: [
                    0.35 + Math.random() * 0.5,
                    0.45 + Math.random() * 0.5,
                    0.3 + Math.random() * 0.6,
                    0.55 + Math.random() * 0.45,
                    0.4 + Math.random() * 0.55
                ]
            };
        };

        const items = Array.from({ length: COUNT }, () => makeItem());
        let width = 0;
        let height = 0;
        let dpr = 1;
        let rafId = 0;
        lastTimeRef.current = performance.now();

        const resize = () => {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            width = window.innerWidth;
            height = window.innerHeight;
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
            canvas.style.width = `${width}px`;
            canvas.style.height = `${height}px`;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };

        resize();
        window.addEventListener("resize", resize);

        const drawFrame = (now) => {
            const dt = Math.min(48, Math.max(8, now - lastTimeRef.current)) / 16.667;
            lastTimeRef.current = now;

            const darkMode = isDarkRef.current;
            const palette = darkMode ? DARK_PALETTE : LIGHT_PALETTE;
            const target = reduced ? 0.35 : targetSpeedRef.current;
            speedRef.current += (target - speedRef.current) * 0.085;
            const stepZ = speedRef.current * dt * 2.1;

            ctx.clearRect(0, 0, width, height);

            const px = ((pointerRef.current?.x ?? 50) - 50) * 1.9;
            const py = ((pointerRef.current?.y ?? 35) - 50) * 1.3;
            const cx = width * 0.5 - px;
            const cy = height * 0.48 - py;

            items.sort((a, b) => b.z - a.z);

            for (let i = 0; i < items.length; i += 1) {
                const it = items[i];
                it.prevZ = it.z;
                it.z -= stepZ;

                if (it.z <= MIN_Z) {
                    items[i] = makeItem(MAX_Z - Math.random() * 180);
                    continue;
                }

                const scale = FOCAL / it.z;
                const sx = cx + it.x * scale;
                const sy = cy + it.y * scale;

                if (sx < -220 || sx > width + 220 || sy < -180 || sy > height + 180) {
                    if (it.z < 360) {
                        items[i] = makeItem(MAX_Z - Math.random() * 180);
                    }
                    continue;
                }

                const depthProgress = 1 - (it.z - MIN_Z) / (MAX_Z - MIN_Z);
                const nearFade = it.z < 210 ? Math.max(0, (it.z - MIN_Z) / (210 - MIN_Z)) : 1;
                const alpha = Math.min(0.88, Math.pow(depthProgress, 1.35) * nearFade * 0.92);
                if (alpha <= 0.012) continue;

                const distFromCenter = Math.hypot((sx - width * 0.5) / Math.max(1, width * 0.38), (sy - height * 0.48) / Math.max(1, height * 0.38));
                const centerSoften = speedRef.current > 18 ? 1 : Math.min(1, 0.28 + distFromCenter * 0.72);
                const finalAlpha = alpha * centerSoften;
                const rgb = palette[it.colorIdx % palette.length];

                if (it.kind === "dot") {
                    const prevScale = FOCAL / Math.min(MAX_Z, it.prevZ + stepZ * 2.2);
                    const px2 = cx + it.x * prevScale;
                    const py2 = cy + it.y * prevScale;
                    ctx.beginPath();
                    ctx.moveTo(px2, py2);
                    ctx.lineTo(sx, sy);
                    ctx.strokeStyle = `rgba(${rgb}, ${(finalAlpha * 0.7).toFixed(3)})`;
                    ctx.lineWidth = Math.max(0.8, scale * 2.2);
                    ctx.stroke();
                    continue;
                }

                if (it.kind === "word") {
                    const fontSize = Math.max(8, Math.min(26, 13 * scale));
                    ctx.save();
                    ctx.font = `600 ${fontSize.toFixed(1)}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;
                    ctx.textAlign = "center";
                    ctx.textBaseline = "middle";
                    ctx.fillStyle = `rgba(${rgb}, ${(finalAlpha * (darkMode ? 0.72 : 0.58)).toFixed(3)})`;
                    ctx.fillText(it.label, sx, sy);
                    ctx.restore();
                    continue;
                }

                const cardW = Math.max(18, Math.min(126, 94 * scale));
                const cardH = cardW * 0.58;
                const rx = sx - cardW * 0.5;
                const ry = sy - cardH * 0.5;
                const radius = Math.min(10, cardW * 0.14);

                ctx.save();
                ctx.beginPath();
                if (typeof ctx.roundRect === "function") {
                    ctx.roundRect(rx, ry, cardW, cardH, radius);
                } else {
                    ctx.rect(rx, ry, cardW, cardH);
                }
                ctx.fillStyle = darkMode
                    ? `rgba(6, 10, 18, ${(finalAlpha * 0.52).toFixed(3)})`
                    : `rgba(255, 255, 255, ${(finalAlpha * 0.72).toFixed(3)})`;
                ctx.fill();
                ctx.lineWidth = Math.max(0.6, Math.min(1.4, scale * 1.1));
                ctx.strokeStyle = `rgba(${rgb}, ${(finalAlpha * (darkMode ? 0.32 : 0.28)).toFixed(3)})`;
                ctx.stroke();

                if (it.kind === "spark" && cardW > 28) {
                    ctx.beginPath();
                    const padX = cardW * 0.14;
                    const padY = cardH * 0.25;
                    const innerW = cardW - padX * 2;
                    const innerH = cardH - padY * 2;
                    for (let p = 0; p <= 5; p += 1) {
                        const t = p / 5;
                        const wave = Math.sin(it.seed + p * 1.1 + now * 0.0018) * 0.28 + (1 - t * 0.65);
                        const ptX = rx + padX + t * innerW;
                        const ptY = ry + padY + Math.max(0.08, Math.min(0.92, wave * 0.55)) * innerH;
                        if (p === 0) ctx.moveTo(ptX, ptY);
                        else ctx.lineTo(ptX, ptY);
                    }
                    ctx.strokeStyle = `rgba(${rgb}, ${(finalAlpha * 0.85).toFixed(3)})`;
                    ctx.lineWidth = Math.max(1, cardW * 0.025);
                    ctx.stroke();
                } else if (it.kind === "bars" && cardW > 28) {
                    const padX = cardW * 0.16;
                    const padY = cardH * 0.22;
                    const innerW = cardW - padX * 2;
                    const innerH = cardH - padY * 2;
                    const gap = innerW * 0.1;
                    const bw = (innerW - gap * 4) / 5;
                    ctx.fillStyle = `rgba(${rgb}, ${(finalAlpha * 0.68).toFixed(3)})`;
                    for (let b = 0; b < 5; b += 1) {
                        const hFrac = Math.max(0.2, Math.min(0.95, it.bars[b] + Math.sin(now * 0.002 + b + it.seed) * 0.12));
                        const bh = innerH * hFrac;
                        ctx.fillRect(
                            rx + padX + b * (bw + gap),
                            ry + cardH - padY - bh,
                            Math.max(1.5, bw),
                            bh
                        );
                    }
                }
                ctx.restore();
            }

            if (!reduced) {
                rafId = window.requestAnimationFrame(drawFrame);
            }
        };

        rafId = window.requestAnimationFrame(drawFrame);
        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener("resize", resize);
        };
    }, []);

    return (
        <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-0 opacity-95"
        />
    );
}

function MotionReelStage({ sceneIdx, username, topics }) {
    const scene = REEL_SCENES[sceneIdx] || REEL_SCENES[0];
    const [kpiTick, setKpiTick] = useState(0);

    useEffect(() => {
        const t0 = setTimeout(() => setKpiTick(0), 0);
        const t1 = setTimeout(() => setKpiTick(1), 210);
        const t2 = setTimeout(() => setKpiTick(2), 580);
        return () => {
            clearTimeout(t0);
            clearTimeout(t1);
            clearTimeout(t2);
        };
    }, [sceneIdx]);

    const firstTopic = topics?.[0] || "Revenue & Growth";

    return (
        <div className="relative h-full w-full flex flex-col justify-between p-4 sm:p-6 select-none">
            {/* Specular Top Edge Inside Glass Bezel */}
            <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-sky-500/40 dark:via-sky-300/35 to-transparent"
            />

            {/* Simulated Glass App Top Chrome */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200/80 dark:border-white/[0.07]">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.75)]" />
                    <span className="font-mono text-[10.5px] uppercase tracking-wider text-slate-500 dark:text-[#9CA3AF] truncate">
                        sightloom://{username || "workspace"}/{scene.id}
                    </span>
                </div>
                <span className="font-mono text-[10px] px-2.5 py-0.5 rounded-full border border-sky-500/25 dark:border-sky-400/25 bg-sky-500/[0.08] text-sky-700 dark:text-sky-300 shrink-0">
                    {firstTopic}
                </span>
            </div>

            {/* Scene 1: Live KPIs + Drawing Charts */}
            {scene.id === "insights" && (
                <div key={`scene-insights-${sceneIdx}`} className="onboarding-scene-depth flex-1 flex flex-col justify-center gap-3.5 py-2">
                    <div className="grid grid-cols-3 gap-2.5">
                        {[
                            { label: "Total Revenue", val: kpiTick >= 1 ? "$1.42M" : "$0.00M", delta: "+24.8%", tone: "text-sky-600 dark:text-sky-400" },
                            { label: "Data Health", val: kpiTick >= 1 ? "98.6%" : "00.0%", delta: "0 nulls", tone: "text-emerald-600 dark:text-emerald-400" },
                            { label: "Drivers Found", val: kpiTick >= 2 ? "14" : "0", delta: "Ranked", tone: "text-violet-600 dark:text-violet-400" }
                        ].map((k) => (
                            <div
                                key={k.label}
                                className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/85 dark:bg-white/[0.03] backdrop-blur-xl px-3 py-2.5 transition-all duration-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                            >
                                <div className="text-[10px] text-slate-500 dark:text-[#8E96A4] truncate">{k.label}</div>
                                <div className="mt-1 flex items-baseline justify-between gap-1">
                                    <span className="font-mono text-sm sm:text-base font-bold text-slate-900 dark:text-white tabular-nums transition-all duration-500">
                                        {k.val}
                                    </span>
                                    <span className={`font-mono text-[10px] ${k.tone}`}>{k.delta}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="grid grid-cols-12 gap-3 items-stretch h-[146px] sm:h-[164px]">
                        <div className="col-span-5 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/85 dark:bg-white/[0.025] p-3 flex flex-col justify-between">
                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-[#8E96A4]">
                                <span>SEGMENT LIFT</span>
                                <span className="text-sky-600 dark:text-sky-400">LIVE</span>
                            </div>
                            <div className="flex items-end justify-between gap-1.5 h-24 pt-2">
                                {[42, 68, 55, 92, 78, 86].map((pct, i) => (
                                    <div
                                        key={i}
                                        style={{
                                            height: `${pct}%`,
                                            animationDelay: `${i * 85}ms`
                                        }}
                                        className="reel-bar-rise flex-1 rounded-t-md bg-gradient-to-t from-blue-600/85 via-sky-500 to-cyan-300 shadow-[0_0_12px_-3px_rgba(14,165,233,0.45)]"
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="col-span-7 rounded-2xl border border-slate-200/80 dark:border-white/[0.07] bg-slate-50/85 dark:bg-white/[0.025] p-3 flex flex-col justify-between overflow-hidden">
                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-[#8E96A4]">
                                <span>TREND TRAJECTORY</span>
                                <span className="text-emerald-600 dark:text-emerald-400">+31.4% Q4</span>
                            </div>
                            <svg viewBox="0 0 300 100" className="w-full h-24 overflow-visible">
                                <defs>
                                    <linearGradient id="reelSplineFill" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.28" />
                                        <stop offset="100%" stopColor="#0EA5E9" stopOpacity="0" />
                                    </linearGradient>
                                </defs>
                                <path
                                    d="M 8 82 C 50 74, 72 52, 110 56 C 148 60, 168 32, 208 28 C 242 25, 265 14, 292 10 L 292 98 L 8 98 Z"
                                    fill="url(#reelSplineFill)"
                                    className="transition-opacity duration-700"
                                    style={{ opacity: kpiTick >= 1 ? 1 : 0 }}
                                />
                                <path
                                    d="M 8 82 C 50 74, 72 52, 110 56 C 148 60, 168 32, 208 28 C 242 25, 265 14, 292 10"
                                    fill="none"
                                    stroke="#0EA5E9"
                                    strokeWidth="2.5"
                                    strokeLinecap="round"
                                    className="reel-stroke-draw"
                                />
                                {kpiTick >= 2 && (
                                    <circle cx="292" cy="10" r="4" fill="#0EA5E9" className="animate-pulse" />
                                )}
                            </svg>
                        </div>
                    </div>
                </div>
            )}

            {/* Scene 2: Ask Sightloom Conversational Flow */}
            {scene.id === "ask" && (
                <div key={`scene-ask-${sceneIdx}`} className="onboarding-scene-depth flex-1 flex flex-col justify-center gap-3 py-2">
                    <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm border border-sky-500/30 bg-sky-500/12 backdrop-blur-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white shadow-sm">
                        Which segment drove the Q4 expansion across {firstTopic}?
                    </div>

                    <div className="rounded-2xl rounded-tl-sm border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/85 dark:bg-white/[0.03] backdrop-blur-xl p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-[#8E96A4]">
                            <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                                <Sparkles className="w-3 h-3" />
                                VERIFIED EXECUTION PLAN
                            </span>
                            <span>0.84s · Pandas + AI</span>
                        </div>

                        <p className="text-xs text-slate-700 dark:text-[#E5E7EB] leading-relaxed">
                            <strong className="text-slate-950 dark:text-white">Enterprise</strong> contributed <strong className="text-sky-600 dark:text-sky-400 font-mono">54.2%</strong> of net growth, outpacing Mid-Market by <strong className="text-emerald-600 dark:text-emerald-400 font-mono">+18.6%</strong>.
                        </p>

                        <div className="space-y-1.5 pt-1">
                            {[
                                { name: "Enterprise", share: "86%", val: "$768K" },
                                { name: "Mid-Market", share: "58%", val: "$412K" },
                                { name: "SMB", share: "34%", val: "$240K" }
                            ].map((row, i) => (
                                <div key={row.name} className="flex items-center gap-2 text-[11px]">
                                    <span className="w-20 text-slate-500 dark:text-[#9CA3AF] truncate">{row.name}</span>
                                    <div className="flex-1 h-2 rounded-full bg-slate-200/80 dark:bg-white/[0.06] overflow-hidden">
                                        <div
                                            style={{
                                                width: kpiTick >= 1 ? row.share : "8%",
                                                transitionDelay: `${i * 120}ms`
                                            }}
                                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-700"
                                        />
                                    </div>
                                    <span className="w-12 text-right font-mono text-slate-900 dark:text-white tabular-nums">{row.val}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Scene 3: Predictive Studio Forecasting */}
            {scene.id === "predict" && (
                <div key={`scene-predict-${sceneIdx}`} className="onboarding-scene-depth flex-1 flex flex-col justify-center gap-3 py-2">
                    <div className="flex items-center justify-between text-[11px]">
                        <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-full border border-violet-500/35 bg-violet-500/12 font-mono text-[10px] text-violet-700 dark:text-violet-300">
                                TIME-SERIES FORECAST
                            </span>
                            <span className="font-mono text-slate-500 dark:text-[#9CA3AF]">R² 0.94 · RMSE 2.1%</span>
                        </div>
                        <span className="font-mono text-emerald-600 dark:text-emerald-400 text-[10px]">MODEL READY</span>
                    </div>

                    <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/85 dark:bg-white/[0.025] p-3.5 h-[170px] flex flex-col justify-between">
                        <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-[#8E96A4]">
                            <span>ACTUAL vs 90-DAY PROJECTION</span>
                            <span className="flex items-center gap-3">
                                <span className="inline-flex items-center gap-1 text-slate-900 dark:text-white">
                                    <span className="w-2 h-0.5 bg-sky-500 dark:bg-sky-400" /> Actual
                                </span>
                                <span className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-300">
                                    <span className="w-2 h-0.5 border-t border-dashed border-violet-500 dark:border-violet-400" /> Forecast
                                </span>
                            </span>
                        </div>

                        <svg viewBox="0 0 360 110" className="w-full h-28 overflow-visible">
                            <path
                                d="M 185 52 L 245 34 L 305 20 L 352 10 L 352 44 L 305 46 L 245 54 L 185 52 Z"
                                fill="rgba(139, 92, 246, 0.18)"
                                className="transition-opacity duration-700"
                                style={{ opacity: kpiTick >= 1 ? 1 : 0 }}
                            />
                            <path
                                d="M 8 92 C 46 86, 76 74, 112 72 C 145 70, 160 58, 185 52"
                                fill="none"
                                stroke="#0EA5E9"
                                strokeWidth="2.5"
                                strokeLinecap="round"
                                className="reel-stroke-draw"
                            />
                            <path
                                d="M 185 52 C 228 42, 285 32, 352 24"
                                fill="none"
                                stroke="#8B5CF6"
                                strokeWidth="2.5"
                                strokeDasharray="6 5"
                                strokeLinecap="round"
                                style={{
                                    opacity: kpiTick >= 1 ? 1 : 0,
                                    transition: "opacity 600ms ease 350ms"
                                }}
                            />
                            <line x1="185" y1="8" x2="185" y2="102" stroke="rgba(148,163,184,0.28)" strokeDasharray="3 3" />
                            {kpiTick >= 2 && (
                                <>
                                    <circle cx="185" cy="52" r="3.5" fill="#0EA5E9" />
                                    <circle cx="352" cy="24" r="4" fill="#8B5CF6" className="animate-pulse" />
                                </>
                            )}
                        </svg>
                    </div>
                </div>
            )}

            {/* Ambient Floor Bar */}
            <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/[0.06] flex items-center justify-between text-[10.5px] text-slate-500 dark:text-[#8E96A4]">
                <span className="font-mono text-sky-600 dark:text-sky-400/90">{scene.code} / 03</span>
                <span className="truncate ml-2">{scene.tag}</span>
            </div>
        </div>
    );
}

function SpatialBurstOverlay() {
    return (
        <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center overflow-hidden"
        >
            {LAUNCH_BURST_NODES.map((node) => (
                <div
                    key={node.id}
                    style={{
                        "--burst-x": node.bx,
                        "--burst-y": node.by,
                        animationDelay: node.delay
                    }}
                    className="spatial-burst-card absolute rounded-2xl border border-slate-200/90 dark:border-white/[0.16] bg-white/90 dark:bg-[#04060B]/78 backdrop-blur-2xl px-3.5 py-2.5 shadow-[0_18px_50px_rgba(15,23,42,0.14)] dark:shadow-[0_18px_50px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.14)]"
                >
                    {node.kind === "word" && (
                        <div className="font-mono text-[11px] font-semibold tracking-[0.14em] text-sky-600 dark:text-sky-300 whitespace-nowrap">
                            {node.label}
                        </div>
                    )}
                    {node.kind === "kpi" && (
                        <div className="min-w-[118px]">
                            <div className="font-mono text-[9px] text-slate-500 dark:text-[#9CA3AF] tracking-wider">{node.label}</div>
                            <div className="mt-0.5 flex items-baseline justify-between gap-2">
                                <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">{node.val}</span>
                                <span className={`font-mono text-[10px] ${node.tone}`}>{node.delta}</span>
                            </div>
                        </div>
                    )}
                    {node.kind === "bars" && (
                        <div className="w-[126px]">
                            <div className="font-mono text-[9px] text-slate-500 dark:text-[#9CA3AF] mb-1.5">{node.label}</div>
                            <div className="flex items-end gap-1 h-7">
                                {[45, 72, 60, 96, 82].map((h, i) => (
                                    <span
                                        key={i}
                                        style={{ height: `${h}%` }}
                                        className="flex-1 rounded-t-sm bg-gradient-to-t from-blue-600/85 to-sky-400"
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                    {node.kind === "spline" && (
                        <div className="w-[132px]">
                            <div className="font-mono text-[9px] text-slate-500 dark:text-[#9CA3AF] mb-1">{node.label}</div>
                            <svg viewBox="0 0 110 28" className="w-full h-6">
                                <path
                                    d="M 2 24 C 24 22, 38 14, 58 15 C 76 16, 90 6, 108 3"
                                    fill="none"
                                    stroke="#0EA5E9"
                                    strokeWidth="2.2"
                                    strokeLinecap="round"
                                />
                            </svg>
                        </div>
                    )}
                </div>
            ))}
        </div>
    );
}

export default function FirstTimeOnboarding({ user, onComplete }) {
    const { isDark, toggleTheme } = useTheme();
    const [step, setStep] = useState(0); // 0: Identity, 1: Topics, 2: Animated Spatial Launch
    const [username, setUsername] = useState(() => suggestUsername(user));
    const [dateOfBirth, setDateOfBirth] = useState(() => user?.profile_meta?.date_of_birth || "");
    const [role, setRole] = useState(() => user?.profile_meta?.role || "analyst");
    const [topics, setTopics] = useState(() =>
        Array.isArray(user?.profile_meta?.topics) && user.profile_meta.topics.length > 0
            ? user.profile_meta.topics
            : ["Revenue & Growth", "Customer Churn"]
    );
    const [customTopic, setCustomTopic] = useState("");
    const [reelIndex, setReelIndex] = useState(0);
    const [reelPlaying, setReelPlaying] = useState(true);
    const [ctaHovered, setCtaHovered] = useState(false);
    const [launching, setLaunching] = useState(false);
    const [saving, setSaving] = useState(false);
    const [exiting, setExiting] = useState(false);
    const [pointer, setPointer] = useState({ x: 50, y: 35 });
    const [maxDob] = useState(() => new Date().toISOString().split("T")[0]);

    const binaryStatus = useBinaryStatus(
        step === 0
            ? "01· PERSONALIZING IDENTITY"
            : step === 1
            ? "02· CALIBRATING ANALYTICAL TOPICS"
            : "03· WORKSPACE CALIBRATED",
        step
    );

    useEffect(() => {
        if (step !== 2 || !reelPlaying || launching) return;
        const timer = setInterval(() => {
            setReelIndex((prev) => (prev + 1) % REEL_SCENES.length);
        }, REEL_DURATION_MS);
        return () => clearInterval(timer);
    }, [step, reelPlaying, launching]);

    const firstName = useMemo(() => {
        const raw = String(user?.name || "").trim();
        return raw ? raw.split(/\s+/)[0] : "there";
    }, [user?.name]);

    const toggleTopic = (t) => {
        setTopics((prev) => (prev.includes(t) ? prev.filter((item) => item !== t) : [...prev, t].slice(0, 10)));
    };

    const handleAddCustomTopic = (e) => {
        e?.preventDefault();
        const clean = customTopic.trim().slice(0, 32);
        if (!clean) return;
        if (!topics.includes(clean)) {
            setTopics((prev) => [...prev, clean].slice(0, 10));
        }
        setCustomTopic("");
    };

    const finishOnboarding = async ({ withWarp = true } = {}) => {
        if (saving || launching) return;
        setSaving(true);
        const reduced =
            typeof window !== "undefined" &&
            window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

        if (withWarp && !reduced) {
            setLaunching(true);
        }

        const warpDelay = withWarp && !reduced ? 820 : 60;

        try {
            await Promise.all([
                onComplete?.({
                    username: username.trim().replace(/^@+/, "") || suggestUsername(user),
                    date_of_birth: dateOfBirth,
                    role,
                    topics
                }),
                new Promise((resolve) => setTimeout(resolve, warpDelay))
            ]);
            setExiting(true);
        } catch {
            setLaunching(false);
            setSaving(false);
        }
    };

    const spatialSpeed = launching
        ? 44
        : step === 2 && ctaHovered
        ? 14.5
        : step === 2
        ? 6.8
        : step === 1
        ? 4.0
        : 2.6;

    const glassCardClass =
        "relative overflow-hidden rounded-3xl border border-slate-200/85 dark:border-white/[0.09] bg-white/84 dark:bg-[#04060B]/74 backdrop-blur-3xl backdrop-saturate-[160%] shadow-[0_24px_75px_rgba(15,23,42,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_28px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.12)]";

    const content = (
        <div
            onMouseMove={(e) => {
                const x = Math.round((e.clientX / Math.max(1, window.innerWidth)) * 100);
                const y = Math.round((e.clientY / Math.max(1, window.innerHeight)) * 100);
                setPointer({ x, y });
            }}
            style={{ zIndex: 10500, perspective: "1100px" }}
            className={`fixed inset-0 h-[100dvh] w-screen overflow-y-auto no-scrollbar bg-[#F3F7FD] dark:bg-[#010204] text-slate-900 dark:text-white transition-all duration-500 ${
                exiting ? "opacity-0 scale-[1.03] pointer-events-none" : "opacity-100"
            }`}
        >
            {/* 1. Dual-Mode Atmospheric Gradient & Mouse Spotlight */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
                <div
                    className="absolute inset-0 transition-opacity duration-700"
                    style={{
                        background: `radial-gradient(760px circle at ${pointer.x}% ${pointer.y}%, rgba(14, 165, 233, ${
                            isDark ? "0.09" : "0.11"
                        }), transparent 62%)`
                    }}
                />
                <div className="obsidian-mesh-a absolute -top-36 left-[10%] h-[480px] w-[620px] rounded-full bg-sky-500/[0.11] dark:bg-sky-500/[0.08] blur-[140px]" />
                <div className="obsidian-mesh-b absolute bottom-[-160px] right-[6%] h-[500px] w-[620px] rounded-full bg-indigo-500/[0.10] dark:bg-indigo-500/[0.08] blur-[150px]" />
                <div className="obsidian-mesh-a absolute top-[40%] left-[52%] h-[340px] w-[440px] rounded-full bg-violet-500/[0.06] dark:bg-violet-500/[0.055] blur-[130px]" />
            </div>

            {/* 2. Live 3D Z-Axis Streaming Words, Charts & Data Particles */}
            <SpatialAnalyticsCanvas targetSpeed={spatialSpeed} topics={topics} pointer={pointer} isDark={isDark} />

            {/* 3. Dual-Mode Vignette Depth Mask */}
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-[1]"
                style={{
                    background: isDark
                        ? "radial-gradient(circle at 50% 48%, rgba(1,2,4,0) 35%, rgba(1,2,4,0.72) 100%)"
                        : "radial-gradient(circle at 50% 48%, rgba(243,247,253,0) 35%, rgba(226,236,249,0.78) 100%)"
                }}
            />

            {/* 4. Apple-Style Radial Burst Cards On "Let's Go" */}
            {launching && <SpatialBurstOverlay />}

            <div
                className={`relative z-10 min-h-full max-w-4xl mx-auto px-5 sm:px-8 py-6 sm:py-8 flex flex-col justify-between gap-6 transition-all duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    launching ? "scale-[1.16] opacity-0 blur-[6px] pointer-events-none" : "scale-100 opacity-100 blur-0"
                }`}
            >
                {/* Top Minimal Glass Chrome */}
                <header className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <SightloomLogo />
                    </div>

                    {/* Step Progress Dots */}
                    <div className="hidden sm:flex items-center gap-2 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white/80 dark:bg-[#04060B]/70 backdrop-blur-2xl px-2 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                        {["Identity", "Topics", "Launch"].map((label, idx) => {
                            const active = step === idx;
                            const done = step > idx;
                            return (
                                <button
                                    key={label}
                                    type="button"
                                    onClick={() => idx < step && setStep(idx)}
                                    disabled={idx > step}
                                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium transition-all ${
                                        active
                                            ? "border border-sky-500/35 dark:border-sky-400/35 bg-sky-500/[0.14] text-sky-900 dark:text-white shadow-[0_0_16px_-4px_rgba(56,189,248,0.45)]"
                                            : done
                                            ? "text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-white/[0.05] cursor-pointer"
                                            : "text-slate-400 dark:text-[#64748B]"
                                    }`}
                                >
                                    <span className="font-mono text-[10px]">0{idx + 1}</span>
                                    <span>{label}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={toggleTheme}
                            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
                            title={isDark ? "Light mode" : "Dark mode"}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200/90 dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:border-sky-500/40 cursor-pointer transition"
                        >
                            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                        </button>
                        <button
                            type="button"
                            onClick={() => finishOnboarding({ withWarp: false })}
                            disabled={saving}
                            className="text-xs font-medium text-slate-500 dark:text-[#8E96A4] hover:text-slate-900 dark:hover:text-white transition cursor-pointer disabled:opacity-50"
                        >
                            Skip intro
                        </button>
                    </div>
                </header>

                {/* Main Centered Liquid-Glass Stage */}
                <main className="my-auto w-full">
                    <div className="mb-3 flex items-center gap-2 font-mono text-[10.5px] tracking-[0.09em] text-sky-600 dark:text-sky-400/95">
                        <span className="h-1.5 w-1.5 rounded-full bg-sky-500 dark:bg-sky-400 animate-pulse" />
                        <span>{binaryStatus}</span>
                    </div>

                    {/* STEP 0: USERNAME, DATE OF BIRTH, FOCUS ROLE */}
                    {step === 0 && (
                        <div key="step-0" className="onboarding-glass-rise space-y-6">
                            <div>
                                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                                    Welcome to Sightloom, {firstName}.
                                </h1>
                                <p className="mt-2 text-sm text-slate-600 dark:text-[#9CA3AF] max-w-xl leading-relaxed">
                                    Let&apos;s personalize your workspace so live profiling, insights, and predictive models feel built for your decisions.
                                </p>
                            </div>

                            <div className={`${glassCardClass} p-6 sm:p-7 space-y-5`}>
                                <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-sky-500/35 dark:via-sky-300/30 to-transparent"
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {/* Username Handle */}
                                    <div>
                                        <label
                                            htmlFor="onboarding-username"
                                            className="block text-xs font-semibold text-slate-700 dark:text-[#E2E8F0] mb-1.5"
                                        >
                                            Username
                                        </label>
                                        <div className="relative flex items-center">
                                            <User className="w-3.5 h-3.5 text-slate-400 dark:text-[#777F8C] absolute left-3.5 pointer-events-none" />
                                            <span className="absolute left-8 text-xs font-mono text-slate-400 dark:text-[#64748B] pointer-events-none">@</span>
                                            <input
                                                id="onboarding-username"
                                                type="text"
                                                value={username}
                                                onChange={(e) => setUsername(e.target.value.replace(/^@+/, ""))}
                                                placeholder="your.handle"
                                                maxLength={32}
                                                className="w-full rounded-xl border border-slate-200 dark:border-white/[0.10] bg-white/90 dark:bg-white/[0.03] pl-12 pr-3.5 py-2.5 text-xs sm:text-sm font-mono text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#64748B] !outline-none focus:border-sky-500 dark:focus:border-sky-400/60 transition-colors"
                                            />
                                        </div>
                                    </div>

                                    {/* Date of Birth */}
                                    <div>
                                        <label
                                            htmlFor="onboarding-dob"
                                            className="block text-xs font-semibold text-slate-700 dark:text-[#E2E8F0] mb-1.5"
                                        >
                                            Date of Birth <span className="text-slate-400 dark:text-[#64748B] font-normal">(optional)</span>
                                        </label>
                                        <div className="relative flex items-center">
                                            <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-[#777F8C] absolute left-3.5 pointer-events-none" />
                                            <input
                                                id="onboarding-dob"
                                                type="date"
                                                value={dateOfBirth}
                                                onChange={(e) => setDateOfBirth(e.target.value)}
                                                max={maxDob}
                                                style={{ colorScheme: isDark ? "dark" : "light" }}
                                                className="w-full rounded-xl border border-slate-200 dark:border-white/[0.10] bg-white/90 dark:bg-white/[0.03] pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-mono text-slate-900 dark:text-white !outline-none focus:border-sky-500 dark:focus:border-sky-400/60 transition-colors"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Role Focus */}
                                <div>
                                    <span className="block text-xs font-semibold text-slate-700 dark:text-[#E2E8F0] mb-2">
                                        How do you plan to use Sightloom?
                                    </span>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {FOCUS_ROLES.map((r) => {
                                            const selected = role === r.id;
                                            return (
                                                <button
                                                    key={r.id}
                                                    type="button"
                                                    onClick={() => setRole(r.id)}
                                                    className={`text-left rounded-2xl border p-3.5 transition-all duration-200 cursor-pointer ${
                                                        selected
                                                            ? "border-sky-500/60 dark:border-sky-400/55 bg-sky-500/[0.10] dark:bg-sky-500/[0.12] shadow-[0_0_24px_-8px_rgba(14,165,233,0.35)]"
                                                            : "border-slate-200/90 dark:border-white/[0.06] bg-slate-50/70 dark:bg-white/[0.02] hover:border-slate-300 dark:hover:border-white/[0.16] hover:bg-white dark:hover:bg-white/[0.045]"
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="text-xs font-semibold text-slate-900 dark:text-white">{r.label}</span>
                                                        {selected && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                                                    </div>
                                                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#8E96A4]">{r.hint}</div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="pt-2 flex justify-end">
                                    <button
                                        type="button"
                                        onClick={() => setStep(1)}
                                        className="obsidian-cta-btn group relative overflow-hidden inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.98] text-white border border-white/20 px-6 py-2.5 text-xs sm:text-sm font-semibold shadow-[0_10px_30px_-6px_rgba(37,99,235,0.45)] cursor-pointer transition-all"
                                    >
                                        <span aria-hidden="true" className="obsidian-cta-ring" />
                                        <span>Continue</span>
                                        <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* STEP 1: TOPICS & INTERESTS */}
                    {step === 1 && (
                        <div key="step-1" className="onboarding-glass-rise space-y-6">
                            <div>
                                <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                                    Pick your core topics.
                                </h1>
                                <p className="mt-2 text-sm text-slate-600 dark:text-[#9CA3AF] max-w-xl leading-relaxed">
                                    Watch your chosen focus streams weave into the intelligence stream automatically.
                                </p>
                            </div>

                            <div className={`${glassCardClass} p-6 sm:p-7 space-y-5`}>
                                <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-sky-500/35 dark:via-sky-300/30 to-transparent"
                                />
                                <div className="flex flex-wrap gap-2.5">
                                    {[...new Set([...TOPIC_OPTIONS, ...topics])].map((topic) => {
                                        const active = topics.includes(topic);
                                        return (
                                            <button
                                                key={topic}
                                                type="button"
                                                onClick={() => toggleTopic(topic)}
                                                className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition-all duration-200 cursor-pointer ${
                                                    active
                                                        ? "border-sky-500/60 dark:border-sky-400/60 bg-sky-500/14 text-sky-900 dark:text-white shadow-[0_0_20px_-6px_rgba(14,165,233,0.4)]"
                                                        : "border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.025] text-slate-600 dark:text-[#CBD5E1] hover:border-slate-300 dark:hover:border-white/[0.18] hover:text-slate-950 dark:hover:text-white"
                                                }`}
                                            >
                                                {active && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />}
                                                <span>{topic}</span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <form onSubmit={handleAddCustomTopic} className="flex items-center gap-2 pt-1 max-w-md">
                                    <input
                                        type="text"
                                        value={customTopic}
                                        onChange={(e) => setCustomTopic(e.target.value)}
                                        placeholder="Add a custom topic (e.g. Unit Economics)..."
                                        maxLength={32}
                                        className="flex-1 rounded-full border border-slate-200 dark:border-white/[0.09] bg-white/90 dark:bg-white/[0.03] px-4 py-2 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#64748B] !outline-none focus:border-sky-500 dark:focus:border-sky-400/60"
                                    />
                                    <button
                                        type="submit"
                                        disabled={!customTopic.trim()}
                                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-white/[0.12] bg-slate-100 dark:bg-white/[0.05] hover:bg-slate-200 dark:hover:bg-white/[0.1] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-white disabled:opacity-40 cursor-pointer transition"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>Add</span>
                                    </button>
                                </form>

                                <div className="pt-2 flex items-center justify-between gap-3">
                                    <button
                                        type="button"
                                        onClick={() => setStep(0)}
                                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white cursor-pointer transition"
                                    >
                                        <ArrowLeft className="w-3.5 h-3.5" />
                                        <span>Back</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            setReelIndex(0);
                                            setReelPlaying(true);
                                            setStep(2);
                                        }}
                                        className="obsidian-cta-btn group relative overflow-hidden inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.98] text-white border border-white/20 px-6 py-2.5 text-xs sm:text-sm font-semibold shadow-[0_10px_30px_-6px_rgba(37,99,235,0.45)] cursor-pointer transition-all"
                                    >
                                        <span aria-hidden="true" className="obsidian-cta-ring" />
                                        <span>See How Sightloom Works</span>
                                        <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* STEP 2: ALL SET + SPATIAL MOTION SHOWCASE + "LET'S GO" FINALE */}
                    {step === 2 && (
                        <div key="step-2" className="onboarding-glass-rise space-y-5">
                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                                <div>
                                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-950 dark:text-white">
                                        You&apos;re all set, <span className="text-sky-600 dark:text-sky-400">@{username || suggestUsername(user)}</span>.
                                    </h1>
                                    <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-[#9CA3AF] max-w-xl">
                                        {REEL_SCENES[reelIndex].title}
                                    </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => setReelPlaying((p) => !p)}
                                        aria-label={reelPlaying ? "Pause feature preview" : "Play feature preview"}
                                        className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/[0.12] bg-white/85 dark:bg-[#04060B]/70 backdrop-blur-xl hover:bg-slate-100 dark:hover:bg-white/[0.08] px-3 py-1.5 text-[11px] font-mono text-slate-700 dark:text-[#CBD5E1] cursor-pointer transition"
                                    >
                                        {reelPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                                        <span>{reelPlaying ? "Playing" : "Paused"}</span>
                                    </button>
                                </div>
                            </div>

                            {/* Motion Video Stage */}
                            <div className={`${glassCardClass} h-[306px] sm:h-[326px]`}>
                                <MotionReelStage sceneIdx={reelIndex} username={username} topics={topics} />
                            </div>

                            {/* Scrubber Chapters + Dramatic "Let's Go" Warp CTA */}
                            <div className="space-y-4">
                                <div className="grid grid-cols-3 gap-2.5">
                                    {REEL_SCENES.map((sc, idx) => {
                                        const isCur = idx === reelIndex;
                                        const Icon = sc.icon;
                                        return (
                                            <button
                                                key={sc.id}
                                                type="button"
                                                onClick={() => {
                                                    setReelIndex(idx);
                                                    setReelPlaying(false);
                                                }}
                                                className={`text-left rounded-2xl border p-3 backdrop-blur-xl transition-all cursor-pointer ${
                                                    isCur
                                                        ? "border-sky-500/55 dark:border-sky-400/50 bg-white/90 dark:bg-[#050811]/80 shadow-[0_0_24px_-8px_rgba(14,165,233,0.35)]"
                                                        : "border-slate-200/80 dark:border-white/[0.06] bg-white/65 dark:bg-[#04060B]/55 hover:bg-white/90 dark:hover:bg-white/[0.04]"
                                                }`}
                                            >
                                                <div className="h-1 w-full rounded-full bg-slate-200 dark:bg-white/[0.08] overflow-hidden mb-2">
                                                    <div
                                                        key={isCur && reelPlaying ? `fill-${reelIndex}-play` : `fill-${idx}-idle`}
                                                        style={
                                                            isCur && reelPlaying
                                                                ? {
                                                                      transformOrigin: "left center",
                                                                      animation: `reelProgressFill ${REEL_DURATION_MS}ms linear forwards`
                                                                  }
                                                                : {
                                                                      width: idx < reelIndex ? "100%" : isCur ? "100%" : "0%"
                                                                  }
                                                        }
                                                        className={`h-full rounded-full bg-gradient-to-r ${sc.accent}`}
                                                    />
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-900 dark:text-white truncate">
                                                    <Icon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                                                    <span className="truncate">{sc.tag}</span>
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex items-center justify-between gap-3 pt-1">
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setStep(1)}
                                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white cursor-pointer transition"
                                        >
                                            <ArrowLeft className="w-3.5 h-3.5" />
                                            <span>Topics</span>
                                        </button>
                                        <span className="text-slate-300 dark:text-white/15">|</span>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setReelPlaying(false);
                                                setReelIndex((p) => (p - 1 + REEL_SCENES.length) % REEL_SCENES.length);
                                            }}
                                            aria-label="Previous scene"
                                            className="p-1.5 rounded-full border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#04060B]/60 text-slate-500 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white cursor-pointer"
                                        >
                                            <ChevronLeft className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setReelPlaying(false);
                                                setReelIndex((p) => (p + 1) % REEL_SCENES.length);
                                            }}
                                            aria-label="Next scene"
                                            className="p-1.5 rounded-full border border-slate-200 dark:border-white/[0.08] bg-white/80 dark:bg-[#04060B]/60 text-slate-500 dark:text-[#9CA3AF] hover:text-slate-950 dark:hover:text-white cursor-pointer"
                                        >
                                            <ChevronRight className="w-3.5 h-3.5" />
                                        </button>
                                    </div>

                                    <button
                                        type="button"
                                        disabled={saving || launching}
                                        onMouseEnter={() => setCtaHovered(true)}
                                        onMouseLeave={() => setCtaHovered(false)}
                                        onClick={() => finishOnboarding({ withWarp: true })}
                                        className="obsidian-cta-btn group relative overflow-hidden inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 hover:brightness-110 hover:scale-[1.03] active:scale-[0.97] text-white border border-white/30 px-8 py-3 text-xs sm:text-sm font-bold shadow-[0_14px_42px_-6px_rgba(14,165,233,0.6)] cursor-pointer transition-all duration-300 disabled:opacity-60"
                                    >
                                        <span aria-hidden="true" className="obsidian-cta-ring" />
                                        <span
                                            aria-hidden="true"
                                            className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/35 to-transparent -translate-x-full group-hover:translate-x-[360%] transition-transform duration-700 ease-out"
                                        />
                                        <Sparkles className="relative z-10 w-4 h-4 text-white/95" />
                                        <span className="relative z-10 tracking-[-0.01em]">
                                            {saving || launching ? "Launching Workspace..." : "Let's Go"}
                                        </span>
                                        <ArrowRight className="relative z-10 w-4 h-4 group-hover:translate-x-1 transition-transform" />
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </main>

                {/* Minimal Footer */}
                <footer className="flex items-center justify-between text-[11px] font-mono text-slate-400 dark:text-[#64748B]">
                    <span>SIGHTLOOM INTELLIGENCE ENGINE</span>
                    <span>STEP 0{step + 1} / 03</span>
                </footer>
            </div>
        </div>
    );

    if (typeof document === "undefined") return null;
    return createPortal(content, document.body);
}
