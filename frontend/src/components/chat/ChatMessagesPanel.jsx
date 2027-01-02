import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
    AlertTriangle,
    ArrowLeft,
    ArrowUp,
    ArrowUpRight,
    BarChart3,
    Check,
    ChevronDown,
    ChevronRight,
    Clock,
    Copy,
    ExternalLink,
    FileSpreadsheet,
    Gauge,
    Hash,
    Info,
    Lock,
    Plus,
    RefreshCw,
    Sparkles,
    Upload,
    X
} from "lucide-react";
import UserAvatar from "../common/UserAvatar";

/* -------------------------------------------------------------------------- */
/* Bespoke Sightloom AI Mark & Authentic Model Brand Logos                     */
/* -------------------------------------------------------------------------- */
function SightloomAutoMark({ className = "w-4 h-4", thinking = false, idSuffix = "a" }) {
    const gradId = `slOrbGrad-${idSuffix}`;
    return (
        <svg viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
            <defs>
                <linearGradient id={gradId} x1="2" y1="2" x2="26" y2="26" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#38BDF8" />
                    <stop offset="52%" stopColor="#3B82F6" />
                    <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
            </defs>
            {/* Outer orbital ring with subtle arc gap */}
            <g className={thinking ? "sightloom-ai-orbit-fast" : "sightloom-ai-orbit"}>
                <circle
                    cx="14"
                    cy="14"
                    r="10.5"
                    stroke={`url(#${gradId})`}
                    strokeWidth="1.5"
                    strokeDasharray="46 20"
                    strokeLinecap="round"
                    opacity="0.88"
                />
                <circle cx="24.5" cy="14" r="1.9" fill="#38BDF8" />
            </g>
            {/* Interlocking Sightloom lens diamond core */}
            <path
                d="M14 6.8L16.3 11.7L21.2 14L16.3 16.3L14 21.2L11.7 16.3L6.8 14L11.7 11.7L14 6.8Z"
                fill={`url(#${gradId})`}
            />
            <circle cx="14" cy="14" r="2.1" fill="#FFFFFF" opacity="0.92" />
        </svg>
    );
}

function GeminiBrandMark({ className = "w-4 h-4", idSuffix = "g" }) {
    const gradIdA = `geminiGradA-${idSuffix}`;
    const gradIdB = `geminiGradB-${idSuffix}`;
    return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
            <defs>
                <linearGradient id={gradIdA} x1="1" y1="12" x2="23" y2="12" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#34A853" />
                    <stop offset="28%" stopColor="#4285F4" />
                    <stop offset="72%" stopColor="#9B72CB" />
                    <stop offset="100%" stopColor="#EA4335" />
                </linearGradient>
                <linearGradient id={gradIdB} x1="12" y1="1" x2="12" y2="23" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#4285F4" />
                    <stop offset="48%" stopColor="#7B61FF" />
                    <stop offset="100%" stopColor="#F4B400" stopOpacity="0.9" />
                </linearGradient>
            </defs>
            <path
                d="M12 1.5C12.35 7.25 16.75 11.65 22.5 12C16.75 12.35 12.35 16.75 12 22.5C11.65 16.75 7.25 12.35 1.5 12C7.25 11.65 11.65 7.25 12 1.5Z"
                fill={`url(#${gradIdA})`}
            />
            <path
                d="M12 1.5C12.35 7.25 16.75 11.65 22.5 12C16.75 12.35 12.35 16.75 12 22.5C11.65 16.75 7.25 12.35 1.5 12C7.25 11.65 11.65 7.25 12 1.5Z"
                fill={`url(#${gradIdB})`}
                opacity="0.45"
            />
        </svg>
    );
}

function OpenAIBrandMark({ className = "w-4 h-4" }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
            <path
                d="M19.8 10.2a4.6 4.6 0 0 0-.4-3.78 4.68 4.68 0 0 0-5.04-2.24A4.64 4.64 0 0 0 10.87 2.6a4.68 4.68 0 0 0-4.46 3.24 4.64 4.64 0 0 0-3.1 2.25 4.68 4.68 0 0 0 .58 5.49 4.6 4.6 0 0 0 .4 3.78 4.68 4.68 0 0 0 5.04 2.24 4.64 4.64 0 0 0 3.49 1.58 4.68 4.68 0 0 0 4.46-3.24 4.64 4.64 0 0 0 3.1-2.25 4.68 4.68 0 0 0-.58-5.49ZM12.82 19.6a3.46 3.46 0 0 1-2.22-.8l.11-.06 3.69-2.13a.6.6 0 0 0 .3-.52v-5.2l1.56.9a.05.05 0 0 1 .03.04v4.3a3.48 3.48 0 0 1-3.47 3.47Zm-7.46-3.18a3.46 3.46 0 0 1-.41-2.32l.11.07 3.69 2.13a.6.6 0 0 0 .6 0l4.51-2.6v1.8a.05.05 0 0 1-.02.05l-3.74 2.16a3.48 3.48 0 0 1-4.74-1.29ZM4.39 8.37a3.46 3.46 0 0 1 1.81-1.52v4.39a.6.6 0 0 0 .3.52l4.5 2.6-1.56.9a.05.05 0 0 1-.05 0L5.66 13.1a3.48 3.48 0 0 1-1.27-4.73Zm12.82 2.98-4.5-2.6 1.55-.9a.05.05 0 0 1 .06 0l3.73 2.16a3.48 3.48 0 0 1-.54 6.27v-4.4a.6.6 0 0 0-.3-.53Zm1.55-2.33-.11-.07-3.69-2.13a.6.6 0 0 0-.6 0l-4.5 2.6v-1.8a.05.05 0 0 1 .02-.04l3.73-2.16a3.48 3.48 0 0 1 5.15 3.6Zm-9.76 3.2-1.56-.9a.05.05 0 0 1-.03-.04V6.98a3.48 3.48 0 0 1 5.7-2.67l-.11.06-3.69 2.13a.6.6 0 0 0-.3.52v5.2Zm.84-1.82L12 9.15l2.16 1.25v2.5L12 14.15l-2.16-1.25v-2.5Z"
                fill="currentColor"
            />
        </svg>
    );
}

function ClaudeBrandMark({ className = "w-4 h-4" }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
            <path
                d="M12 2.4V21.6M2.4 12H21.6M5.21 5.21L18.79 18.79M18.79 5.21L5.21 18.79M8.33 3.13L15.67 20.87M20.87 8.33L3.13 15.67"
                stroke="#D97757"
                strokeWidth="1.95"
                strokeLinecap="round"
            />
        </svg>
    );
}

function OpenRouterBrandMark({ className = "w-4 h-4" }) {
    return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
            <path
                d="M4 12H9.5M14.5 7L20 12L14.5 17M9.5 12L14.5 7M9.5 12L14.5 17"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-sky-500 dark:text-[#38BDF8]"
            />
            <circle cx="4" cy="12" r="1.8" fill="#10B981" />
        </svg>
    );
}

function ModelBrandIcon({ brand, className = "w-4 h-4", thinking = false, idSuffix = "m" }) {
    if (brand === "openai") return <OpenAIBrandMark className={`${className} text-neutral-900 dark:text-neutral-100`} />;
    if (brand === "gemini") return <GeminiBrandMark className={className} idSuffix={idSuffix} />;
    if (brand === "claude") return <ClaudeBrandMark className={className} />;
    if (brand === "openrouter") return <OpenRouterBrandMark className={className} />;
    return <SightloomAutoMark className={className} thinking={thinking} idSuffix={idSuffix} />;
}

const INCLUDED_MODELS = [
    {
        id: "sightloom-auto",
        name: "Sightloom Auto",
        variant: "Medium",
        badge: "New",
        providerKey: "groq_primary",
        info: "Smart routing across Sightloom's fast deterministic & AI engines.",
        brand: "sightloom"
    },
    {
        id: "gpt-oss-20b",
        name: "GPT-OSS 20B",
        variant: "High",
        providerKey: "groq_fallback",
        info: "Low-latency OpenAI-compatible reasoning for tabular metrics.",
        brand: "openai"
    },
    {
        id: "openrouter-free",
        name: "OpenRouter",
        variant: "Lite",
        providerKey: "openrouter",
        info: "Free-tier open-weight analytical planner.",
        brand: "openrouter"
    }
];

const PAID_MODELS = [
    { id: "sightloom-pro-120b", name: "Sightloom Pro 120B", brand: "sightloom", providerKey: "groq_primary" },
    { id: "gemini-3-5-pro", name: "Gemini 3.5 Pro", brand: "gemini", providerKey: "gemini" },
    { id: "claude-opus-4-5", name: "Claude Opus 4.5", brand: "claude", providerKey: "openrouter" },
    { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5", brand: "claude", providerKey: "openrouter" }
];

const DEFAULT_SUGGESTIONS = [
    { title: "Summary Statistics", query: "What are the key statistical metrics for this dataset?" },
    { title: "Detect Outliers", query: "Are there any outliers or unusual values?" },
    { title: "Correlation", query: "What is the correlation between key metrics?" },
    { title: "Missing Values", query: "How many missing or null records are there?" }
];

const QUICK_PROMPTS = [
    { label: "Summary stats", query: "What are the key statistical metrics for this dataset?" },
    { label: "Find outliers", query: "Are there any outliers or unusual values?" },
    { label: "Top correlations", query: "Which columns are most strongly correlated?" },
    { label: "Data quality", query: "Are there any missing values or duplicates?" }
];

function computeUtcResetLabel() {
    const now = new Date();
    const nextMidnightUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
    const diffMs = Math.max(0, nextMidnightUtc - now.getTime());
    const totalMins = Math.ceil(diffMs / 60000);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hours <= 0) return `${mins}m`;
    return `${hours}h ${mins}m`;
}

function isComplexInquiry(text = "", op = "") {
    const q = (text || "").toLowerCase();
    const complexOps = [
        "correlation",
        "outlier_summary",
        "distribution_summary",
        "group_by_aggregation",
        "compare_groups",
        "compare_categories",
        "compare_metrics",
        "highest_lowest_groups",
        "time_aggregation",
        "trend_summary",
        "period_over_period",
        "quantiles"
    ];
    if (op && complexOps.includes(op)) return true;
    const complexWords = [
        "correlat",
        "outlier",
        "trend",
        "compar",
        "distribut",
        "anomal",
        "variance",
        "group",
        "breakdown",
        "relationship",
        "highest",
        "lowest",
        "why",
        "pattern"
    ];
    if (complexWords.some((w) => q.includes(w))) return true;
    return q.trim().split(/\s+/).length >= 8;
}

/* -------------------------------------------------------------------------- */
/* Editorial Live Thinking Indicator (Simple vs Complex)                       */
/* -------------------------------------------------------------------------- */
function LiveThinkingStream({ queryText = "", datasetName = "" }) {
    const complex = useMemo(() => isComplexInquiry(queryText), [queryText]);
    const [phaseIdx, setPhaseIdx] = useState(0);

    const phases = useMemo(() => {
        const dsLabel = datasetName || "active dataset";
        if (!complex) {
            return ["Thinking...", "Computing answer..."];
        }
        return [
            `Inspecting ${dsLabel} schema & columns...`,
            "Selecting deterministic statistical method...",
            "Running verified Python computations...",
            "Checking sample bounds and variance..."
        ];
    }, [complex, datasetName]);

    useEffect(() => {
        const timer = setInterval(() => {
            setPhaseIdx((prev) => (prev < phases.length - 1 ? prev + 1 : prev));
        }, complex ? 720 : 850);
        return () => clearInterval(timer);
    }, [phases.length, complex]);

    return (
        <div className="max-w-[740px] mx-auto w-full px-1 py-1.5" data-testid="ask-live-thinking">
            <div className="flex items-center gap-2.5">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 dark:bg-white/[0.06] border border-sky-500/20 dark:border-white/[0.10]">
                    <SightloomAutoMark className="w-4 h-4" thinking idSuffix="think" />
                </span>
                <span className="text-[13px] font-medium ask-text-shimmer tracking-[-0.01em]">
                    {phases[phaseIdx]}
                </span>
            </div>

            {complex && (
                <div className="mt-2 ml-8 pl-3 border-l border-neutral-200 dark:border-white/[0.10] space-y-1">
                    {phases.slice(0, phaseIdx + 1).map((step, i) => {
                        const isCurrent = i === phaseIdx;
                        return (
                            <div
                                key={step}
                                className={`text-[11.5px] leading-snug transition-opacity duration-300 ${
                                    isCurrent
                                        ? "text-neutral-700 dark:text-[#CBD5E1] font-medium"
                                        : "text-neutral-400 dark:text-[#64748B]"
                                }`}
                            >
                                {step}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* Smooth Word-by-Word Output Transition                                      */
/* -------------------------------------------------------------------------- */
function StreamingMarkdown({ content = "", animate = false, markdownComponents, onComplete }) {
    const tokens = useMemo(() => (content ? content.split(/(\s+)/) : []), [content]);
    const [visibleCount, setVisibleCount] = useState(() => (animate ? 0 : tokens.length));
    const completedRef = useRef(!animate);

    useEffect(() => {
        if (!animate) {
            completedRef.current = true;
            return;
        }
        completedRef.current = false;
        const stepSize = Math.max(2, Math.ceil(tokens.length / 42));
        const timer = setInterval(() => {
            setVisibleCount((prev) => {
                const next = Math.min(tokens.length, prev + stepSize);
                if (next >= tokens.length) {
                    clearInterval(timer);
                }
                return next;
            });
        }, 20);

        return () => clearInterval(timer);
    }, [content, animate, tokens.length]);

    useEffect(() => {
        if (animate && visibleCount >= tokens.length && !completedRef.current) {
            completedRef.current = true;
            onComplete?.();
        }
    }, [animate, visibleCount, tokens.length, onComplete]);

    const displayedText = animate ? tokens.slice(0, visibleCount).join("") : content;
    const isStreaming = animate && visibleCount < tokens.length;

    return (
        <div className="transition-opacity duration-200">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                {displayedText}
            </ReactMarkdown>
            {isStreaming && (
                <span
                    className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-full bg-sky-500 dark:bg-[#38BDF8] animate-pulse"
                    aria-hidden="true"
                />
            )}
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* Assistant Message Item (Minimal, Clean Alignment & Indentation)             */
/* -------------------------------------------------------------------------- */
function AssistantResponseItem({
    msg,
    index,
    askedSet,
    sending,
    activeMsgId,
    copiedMsgId,
    onCopyAnswer,
    onSendMessage,
    onSelectAnalyticalResult
}) {
    const plan = msg.query_plan;
    const execResult = msg.execution_result;
    const [streamDone, setStreamDone] = useState(!msg.animateStream);
    const [reasoningOpen, setReasoningOpen] = useState(false);

    const isClarificationOrUnsupported =
        msg.intent === "greeting" ||
        msg.intent === "platform_help" ||
        msg.intent === "general_conversation" ||
        msg.intent === "clarification" ||
        msg.intent === "unsupported" ||
        plan?.intent === "greeting" ||
        plan?.intent === "platform_help" ||
        plan?.intent === "general_conversation" ||
        plan?.intent === "clarification" ||
        plan?.intent === "unsupported" ||
        plan?.operation === "clarification_needed" ||
        plan?.operation === "unsupported" ||
        msg.status === "clarification_needed" ||
        msg.status === "unsupported" ||
        msg.status === "greeting" ||
        msg.status === "platform_help" ||
        msg.status === "general_conversation" ||
        msg.status === "error";

    const hasAnalytics = Boolean(
        !isClarificationOrUnsupported &&
        execResult &&
        !execResult.is_empty &&
        (execResult.summary_metric !== null || (execResult.data_points && execResult.data_points.length > 0))
    );

    const complex = useMemo(
        () => !isClarificationOrUnsupported && isComplexInquiry(msg.queryText || "", plan?.operation),
        [isClarificationOrUnsupported, msg.queryText, plan?.operation]
    );

    const rawMsgSuggestions = msg.suggested_questions || plan?.suggested_questions || [];
    const msgSuggestions = rawMsgSuggestions
        .filter((sq) => {
            const norm = (sq || "").toLowerCase().replace(/[^a-z0-9]/g, "");
            return norm && !askedSet.has(norm);
        })
        .slice(0, complex ? 3 : 2);

    const markdownComponents = useMemo(
        () => ({
            h1: ({ ...props }) => <h1 className="text-[15px] font-bold text-neutral-900 dark:text-white mt-3 mb-1.5 tracking-[-0.015em]" {...props} />,
            h2: ({ ...props }) => <h2 className="text-[13.5px] font-semibold text-sky-700 dark:text-[#7DD3FC] mt-2.5 mb-1" {...props} />,
            h3: ({ ...props }) => <h3 className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-200 mt-2 mb-1" {...props} />,
            p: ({ ...props }) => <p className="mb-2.5 last:mb-0 leading-[1.68]" {...props} />,
            ul: ({ ...props }) => <ul className="list-disc pl-4 space-y-1.5 my-2 text-neutral-700 dark:text-[#D1D5DB]" {...props} />,
            ol: ({ ...props }) => <ol className="list-decimal pl-4 space-y-1.5 my-2 text-neutral-700 dark:text-[#D1D5DB]" {...props} />,
            li: ({ ...props }) => <li className="leading-[1.6]" {...props} />,
            strong: ({ ...props }) => <strong className="font-semibold text-neutral-950 dark:text-white" {...props} />,
            em: ({ ...props }) => <em className="italic text-neutral-600 dark:text-neutral-300" {...props} />,
            blockquote: ({ ...props }) => (
                <blockquote className="border-l-2 border-sky-500/60 pl-3.5 my-2.5 text-neutral-600 dark:text-neutral-400 py-0.5" {...props} />
            ),
            code: ({ inline, ...props }) =>
                inline ? (
                    <code className="font-mono text-[12px] bg-neutral-100 dark:bg-white/[0.07] text-sky-700 dark:text-[#7DD3FC] px-1.5 py-0.5 rounded-md" {...props} />
                ) : (
                    <div className="my-2.5 rounded-xl bg-neutral-100 dark:bg-[#0D1017] p-3 font-mono text-[12px] text-neutral-800 dark:text-neutral-300 overflow-x-auto border border-neutral-200/80 dark:border-white/[0.08]">
                        <code {...props} />
                    </div>
                ),
            table: ({ ...props }) => (
                <div className="w-full my-3 overflow-x-auto rounded-xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#0D1017]">
                    <table className="w-full text-left text-xs border-collapse" {...props} />
                </div>
            ),
            thead: ({ ...props }) => (
                <thead className="border-b border-neutral-200 dark:border-white/[0.08] bg-neutral-50 dark:bg-white/[0.04] text-[10.5px] font-semibold text-neutral-600 dark:text-neutral-300 uppercase tracking-wider" {...props} />
            ),
            tbody: ({ ...props }) => (
                <tbody className="divide-y divide-neutral-200/60 dark:divide-white/[0.06] text-[12px] text-neutral-700 dark:text-neutral-300" {...props} />
            ),
            tr: ({ ...props }) => <tr className="hover:bg-neutral-50 dark:hover:bg-white/[0.03] transition-colors" {...props} />,
            th: ({ ...props }) => <th className="py-2 px-3 font-semibold font-mono text-neutral-800 dark:text-neutral-200" {...props} />,
            td: ({ ...props }) => <td className="py-2 px-3 font-mono" {...props} />
        }),
        []
    );

    const msgId = msg.id || index;
    const hasInsights =
        !isClarificationOrUnsupported &&
        !execResult?.is_empty &&
        execResult?.formatted_insights?.length > 0;

    return (
        <div className="max-w-[740px] mx-auto w-full px-1 space-y-2 animate-fadeIn">
            {/* Compact Header Line */}
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 dark:bg-white/[0.06] border border-sky-500/20 dark:border-white/[0.10]">
                        <SightloomAutoMark className="w-4 h-4" idSuffix={`msg-${msgId}`} />
                    </span>
                    <span className="text-[12.5px] font-semibold text-neutral-900 dark:text-[#F8FAFC] tracking-[-0.01em]">
                        Sightloom
                    </span>

                    {complex && (plan?.operation || execResult?.execution_time_ms) && (
                        <button
                            type="button"
                            onClick={() => setReasoningOpen((prev) => !prev)}
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-neutral-500 dark:text-[#8E96A4] hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-white/[0.06] transition cursor-pointer"
                        >
                            <span>
                                {msg.thinkingDurationSec ? `Thought for ${msg.thinkingDurationSec}s` : "Analyzed"}
                                {execResult?.execution_time_ms ? ` · ${Math.round(execResult.execution_time_ms)}ms` : ""}
                            </span>
                            <ChevronDown className={`w-3 h-3 transition-transform ${reasoningOpen ? "rotate-180" : ""}`} />
                        </button>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => onCopyAnswer(msgId, msg.content)}
                    className="p-1 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-white/[0.06] transition cursor-pointer"
                    title="Copy response"
                    aria-label="Copy response"
                >
                    {copiedMsgId === msgId ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                        <Copy className="w-3.5 h-3.5" />
                    )}
                </button>
            </div>

            {/* Expandable Analysis Trace (Complex Queries Only) */}
            {complex && reasoningOpen && (
                <div className="ml-8 rounded-xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.03] px-3.5 py-2.5 text-[11.5px] text-neutral-600 dark:text-[#9CA3AF] space-y-1.5 animate-fadeIn">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10.5px]">
                        {plan?.operation && <span>Op: <strong className="text-neutral-900 dark:text-white">{plan.operation}</strong></span>}
                        {execResult?.columns_used?.length > 0 && (
                            <span>Cols: <strong className="text-neutral-900 dark:text-white">{execResult.columns_used.join(", ")}</strong></span>
                        )}
                        {execResult?.row_count_analyzed != null && (
                            <span>Rows: <strong className="text-neutral-900 dark:text-white">{execResult.row_count_analyzed.toLocaleString()}</strong></span>
                        )}
                    </div>
                    {hasInsights && (
                        <ul className="space-y-0.5 pt-1 border-t border-neutral-200/70 dark:border-white/[0.06]">
                            {execResult.formatted_insights.map((ins, i) => (
                                <li key={i} className="flex items-start gap-1.5">
                                    <span className="text-sky-500">•</span>
                                    <span>{ins}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {/* Answer Body */}
            <div className="pl-8 text-[13.5px] text-neutral-800 dark:text-[#E5E7EB] leading-[1.68] break-words">
                <StreamingMarkdown
                    key={`${msgId}-${msg.animateStream ? "s" : "h"}`}
                    content={msg.content}
                    animate={Boolean(msg.animateStream)}
                    markdownComponents={markdownComponents}
                    onComplete={() => setStreamDone(true)}
                />

                {/* Transparent "What I calculated" disclosure on analytical answers */}
                {streamDone &&
                    plan?.operation &&
                    !["clarification_needed", "unsupported", "account_identity", "greeting"].includes(
                        String(plan.operation).toLowerCase()
                    ) &&
                    execResult?.row_count_analyzed > 0 && (
                        <details className="mt-2.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                            <summary className="cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition">
                                What I calculated
                            </summary>
                            <div className="mt-1.5 rounded-lg border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-white/[0.025] px-3 py-2 font-mono text-[10.5px] space-y-0.5">
                                <div>
                                    Operation: <strong className="text-neutral-800 dark:text-neutral-200">{plan.operation}</strong>
                                </div>
                                {execResult?.columns_used?.length > 0 && (
                                    <div>
                                        Columns: <strong className="text-neutral-800 dark:text-neutral-200">{execResult.columns_used.join(", ")}</strong>
                                    </div>
                                )}
                                {Array.isArray(plan?.filters) && plan.filters.length > 0 && (
                                    <div>
                                        Filters:{" "}
                                        <strong className="text-neutral-800 dark:text-neutral-200">
                                            {plan.filters
                                                .map((f) => `${f.column} ${f.operator} ${f.value}`)
                                                .join(" AND ")}
                                        </strong>
                                    </div>
                                )}
                                <div>
                                    Rows analyzed:{" "}
                                    <strong className="text-neutral-800 dark:text-neutral-200">
                                        {Number(execResult.row_count_analyzed).toLocaleString("en-US", { maximumFractionDigits: 0 })}
                                    </strong>
                                </div>
                            </div>
                        </details>
                    )}
            </div>

            {/* Minimal Footer Actions & Follow-ups */}
            {streamDone && (hasAnalytics || msgSuggestions.length > 0) && (
                <div className="pl-8 pt-1 space-y-2 animate-fadeIn">
                    {hasAnalytics && (
                        <div className="flex items-center gap-3">
                            <button
                                type="button"
                                onClick={() => onSelectAnalyticalResult(execResult, plan, msg.id)}
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                                    msg.id === activeMsgId
                                        ? "bg-sky-600 dark:bg-[#0284C7] text-white border-sky-600 dark:border-[#0284C7]"
                                        : "border-neutral-200 dark:border-white/[0.10] bg-white/80 dark:bg-white/[0.04] text-neutral-700 dark:text-[#CBD5E1] hover:border-sky-500/40 hover:text-sky-700 dark:hover:text-[#7DD3FC]"
                                }`}
                            >
                                <BarChart3 className="w-3.5 h-3.5" />
                                <span>{msg.id === activeMsgId ? "Chart active" : "View chart"}</span>
                            </button>
                            {execResult.row_count_analyzed ? (
                                <span className="text-[10.5px] font-mono text-neutral-400 dark:text-[#64748B]">
                                    {execResult.row_count_analyzed.toLocaleString()} records
                                </span>
                            ) : null}
                        </div>
                    )}

                    {msgSuggestions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {msgSuggestions.map((sq, sqIdx) => (
                                <button
                                    key={sqIdx}
                                    type="button"
                                    onClick={() => onSendMessage(sq)}
                                    disabled={sending}
                                    className="rounded-full border border-neutral-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.03] hover:bg-neutral-100 dark:hover:bg-white/[0.07] hover:border-neutral-300 dark:hover:border-white/[0.18] px-2.5 py-0.5 text-[11px] text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white transition cursor-pointer disabled:opacity-50"
                                >
                                    {sq}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

/* -------------------------------------------------------------------------- */
/* Main Messages & Composer Component                                         */
/* -------------------------------------------------------------------------- */
export default function ChatMessagesPanel({
    messages = [],
    suggestions = [],
    onSendMessage,
    sending = false,
    activePendingQuery = "",
    error = null,
    onRetry = null,
    onSelectAnalyticalResult,
    activeMsgId = null,
    user = null,
    selectedModel = "sightloom-auto",
    onSelectModel,
    isPremiumUser = false,
    aiStatus = null,
    onRefreshModels,
    datasetName = "",
    datasetColumns = [],
    datasetMetadata = null,
    onOpenUpload
}) {
    const [inputValue, setInputValue] = useState("");
    const [composerFocused, setComposerFocused] = useState(false);
    const [copiedMsgId, setCopiedMsgId] = useState(null);
    const [modelMenuOpen, setModelMenuOpen] = useState(false);
    const [quickMenuOpen, setQuickMenuOpen] = useState(false);
    const [menuView, setMenuView] = useState("models"); // "models" | "usage" | "upgrade"
    const [refreshingModels, setRefreshingModels] = useState(false);
    const [proLockNotice, setProLockNotice] = useState("");
    const [resetCountdown, setResetCountdown] = useState(() => computeUtcResetLabel());
    const [modelMenuCoords, setModelMenuCoords] = useState({ bottom: 72, left: 16, width: 292 });

    const messagesEndRef = useRef(null);
    const textareaRef = useRef(null);
    const modelMenuRef = useRef(null);
    const modelMenuPanelRef = useRef(null);
    const quickMenuRef = useRef(null);

    const activeModelInfo = useMemo(() => {
        const chosen = INCLUDED_MODELS.find((m) => m.id === selectedModel) ||
            (isPremiumUser ? PAID_MODELS.find((m) => m.id === selectedModel) : null);
        return chosen || INCLUDED_MODELS[0];
    }, [selectedModel, isPremiumUser]);

    // Real daily percentage quota derived from backend provider_router status
    const quota = useMemo(() => {
        const providerMap = aiStatus?.providers || {};
        const targetProvider = providerMap[activeModelInfo.providerKey] || providerMap.groq_primary || providerMap.groq_fallback || null;

        let used = 0;
        let baseBudget = 200;
        let exhausted = false;

        if (targetProvider) {
            used = Number(targetProvider.daily_requests || 0);
            baseBudget = Math.max(1, Number(targetProvider.daily_budget || 200));
            exhausted = Boolean(targetProvider.budget_exhausted);
        }

        const effectiveLimit = isPremiumUser ? baseBudget * 5 : baseBudget;
        const usedPct = Math.min(100, Math.max(0, Math.round((used / effectiveLimit) * 100)));
        const remainingPct = exhausted ? 0 : Math.max(0, 100 - usedPct);
        const isLimited = exhausted || remainingPct === 0;

        const tone =
            remainingPct <= 15
                ? "rose"
                : remainingPct <= 40
                ? "amber"
                : "emerald";

        return { used, limit: effectiveLimit, usedPct, remainingPct, isLimited, tone };
    }, [aiStatus, activeModelInfo.providerKey, isPremiumUser]);

    useEffect(() => {
        const interval = setInterval(() => {
            setResetCountdown(computeUtcResetLabel());
        }, 60000);
        return () => clearInterval(interval);
    }, []);

    const updateModelMenuPosition = useCallback(() => {
        const el = modelMenuRef.current;
        if (!el || typeof window === "undefined") return;
        const rect = el.getBoundingClientRect();
        const menuW = Math.min(296, Math.max(264, window.innerWidth - 16));
        const preferredLeft = rect.right - menuW;
        const left = Math.max(8, Math.min(preferredLeft, window.innerWidth - menuW - 8));
        const bottom = Math.max(8, window.innerHeight - rect.top + 8);
        setModelMenuCoords({ bottom, left, width: menuW });
    }, []);

    useEffect(() => {
        if (!modelMenuOpen && !quickMenuOpen) return;
        if (modelMenuOpen) updateModelMenuPosition();
        const handleOutside = (e) => {
            const inTrigger = modelMenuRef.current && modelMenuRef.current.contains(e.target);
            const inPanel = modelMenuPanelRef.current && modelMenuPanelRef.current.contains(e.target);
            if (!inTrigger && !inPanel) {
                setModelMenuOpen(false);
                setMenuView("models");
                setProLockNotice("");
            }
            if (quickMenuRef.current && !quickMenuRef.current.contains(e.target)) {
                setQuickMenuOpen(false);
            }
        };
        const handleEsc = (e) => {
            if (e.key === "Escape") {
                setModelMenuOpen(false);
                setQuickMenuOpen(false);
                setMenuView("models");
                setProLockNotice("");
            }
        };
        const handleReposition = () => {
            if (modelMenuOpen) updateModelMenuPosition();
        };
        window.addEventListener("mousedown", handleOutside);
        window.addEventListener("keydown", handleEsc);
        window.addEventListener("resize", handleReposition);
        window.addEventListener("scroll", handleReposition, true);
        return () => {
            window.removeEventListener("mousedown", handleOutside);
            window.removeEventListener("keydown", handleEsc);
            window.removeEventListener("resize", handleReposition);
            window.removeEventListener("scroll", handleReposition, true);
        };
    }, [modelMenuOpen, quickMenuOpen, updateModelMenuPosition]);

    const askedSet = useMemo(() => {
        const set = new Set();
        messages.forEach((m) => {
            if (m.role === "user" && m.content) {
                const norm = m.content.toLowerCase().replace(/[^a-z0-9]/g, "");
                if (norm) set.add(norm);
            }
        });
        return set;
    }, [messages]);

    const activeSuggestions = useMemo(() => {
        const list = suggestions && suggestions.length > 0 ? suggestions : DEFAULT_SUGGESTIONS;
        return list.filter((item) => {
            const norm = (item.query || "").toLowerCase().replace(/[^a-z0-9]/g, "");
            return norm && !askedSet.has(norm);
        });
    }, [suggestions, askedSet]);

    const interactiveColumns = useMemo(() => {
        if (!Array.isArray(datasetColumns)) return [];
        return datasetColumns
            .map((c) => (typeof c === "string" ? c : c.column || c.name))
            .filter(Boolean)
            .slice(0, 6);
    }, [datasetColumns]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages, sending]);

    const adjustTextareaHeight = (el) => {
        if (!el) return;
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
    };

    const handleDraftPrompt = (promptText) => {
        setInputValue(promptText);
        requestAnimationFrame(() => {
            if (textareaRef.current) {
                textareaRef.current.focus();
                adjustTextareaHeight(textareaRef.current);
            }
        });
    };

    const handleSend = (e) => {
        e?.preventDefault();
        const trimmed = inputValue.trim();
        if (!trimmed || sending || quota.isLimited) return;
        onSendMessage(trimmed);
        setInputValue("");
        if (textareaRef.current) {
            textareaRef.current.style.height = "auto";
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    const handleCopyAnswer = async (id, text) => {
        try {
            await navigator.clipboard.writeText(text || "");
            setCopiedMsgId(id);
            setTimeout(() => {
                setCopiedMsgId((prev) => (prev === id ? null : prev));
            }, 1800);
        } catch {
            // Clipboard fallback
        }
    };

    const handleRefreshModelsClick = async () => {
        setRefreshingModels(true);
        setResetCountdown(computeUtcResetLabel());
        try {
            await onRefreshModels?.();
        } finally {
            setTimeout(() => setRefreshingModels(false), 350);
        }
    };

    const isComposerGlowing = composerFocused || inputValue.trim().length > 0 || sending;
    const sessionPromptsCount = useMemo(() => messages.filter((m) => m.role === "user").length, [messages]);
    const gaugeColorClass =
        quota.tone === "rose"
            ? "text-rose-500 dark:text-rose-400"
            : quota.tone === "amber"
            ? "text-amber-500 dark:text-amber-400"
            : "text-emerald-500 dark:text-emerald-400";
    const barColorClass =
        quota.tone === "rose"
            ? "bg-rose-500"
            : quota.tone === "amber"
            ? "bg-amber-500"
            : "bg-gradient-to-r from-sky-500 to-emerald-400";

    return (
        <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 bg-[#F8FAFC] dark:bg-[#040507] relative overflow-hidden">
            {/* Moving Living Backdrop Layer (Clean obsidian ambient lighting) */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
                <div className="ask-aurora-a absolute -top-24 left-[12%] h-[320px] w-[360px] rounded-full bg-sky-400/16 dark:bg-[#38BDF8]/[0.08] blur-[95px]" />
                <div className="ask-aurora-b absolute bottom-[-60px] right-[8%] h-[340px] w-[400px] rounded-full bg-indigo-500/12 dark:bg-emerald-500/[0.06] blur-[110px]" />
            </div>

            {/* Scrollable Messages Area */}
            <div className="relative z-10 flex-1 overflow-y-auto px-4 py-4 md:px-6 space-y-5 flex flex-col min-h-0">
                {messages.length === 0 && !sending ? (
                    <div className="max-w-[740px] w-full m-auto py-4 sm:py-6 px-1">
                        <div className="text-center mb-5">
                            {/* Bespoke Animated Sightloom AI Hero Emblem */}
                            <div className="group inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/85 dark:bg-[#0E131D]/90 border border-sky-500/20 dark:border-white/[0.12] mb-3 shadow-[0_8px_30px_-8px_rgba(56,189,248,0.30)] backdrop-blur-md transition-transform duration-300 hover:scale-105 cursor-default">
                                <SightloomAutoMark className="w-7 h-7" idSuffix="hero" />
                            </div>

                            <h2 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-[-0.03em] text-neutral-900 dark:text-white leading-tight">
                                Ask Sightloom
                            </h2>
                            <p className="mt-1 text-xs sm:text-[13px] text-neutral-500 dark:text-[#94A3B8] max-w-md mx-auto leading-relaxed">
                                Verified statistics, distributions, and insights over your active data.
                            </p>

                            {datasetName ? (
                                <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-neutral-200/90 dark:border-white/[0.10] bg-white/80 dark:bg-[#0D1017]/80 backdrop-blur-md px-3 py-1 text-[11px] font-medium text-neutral-700 dark:text-[#CBD5E1] shadow-xs">
                                    <FileSpreadsheet className="w-3.5 h-3.5 text-sky-600 dark:text-[#38BDF8]" />
                                    <span className="font-semibold text-neutral-900 dark:text-white">{datasetName}</span>
                                    {datasetMetadata?.rowCount ? (
                                        <span className="text-neutral-400 dark:text-[#777F8C] font-mono text-[10px]">
                                            {datasetMetadata.rowCount.toLocaleString()} × {datasetMetadata.colCount}
                                        </span>
                                    ) : null}
                                </div>
                            ) : onOpenUpload ? (
                                <button
                                    type="button"
                                    onClick={onOpenUpload}
                                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 px-4 py-2 text-xs font-semibold text-white shadow-sm transition cursor-pointer"
                                >
                                    <Upload className="w-3.5 h-3.5" />
                                    <span>Upload Dataset</span>
                                </button>
                            ) : null}

                            {interactiveColumns.length > 0 && (
                                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5 max-w-xl mx-auto">
                                    {interactiveColumns.map((col) => (
                                        <button
                                            key={col}
                                            type="button"
                                            onClick={() =>
                                                handleDraftPrompt(`Analyze ${col} metrics and distribution`)
                                            }
                                            title={`Draft inquiry about ${col}`}
                                            className="inline-flex items-center gap-1 rounded-full border border-neutral-200/80 dark:border-white/[0.08] bg-white/75 dark:bg-white/[0.03] hover:border-sky-500/45 hover:bg-sky-50/70 dark:hover:bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-mono text-neutral-600 dark:text-[#CBD5E1] hover:text-sky-700 dark:hover:text-[#7DD3FC] transition cursor-pointer"
                                        >
                                            <Hash className="w-2.5 h-2.5 opacity-55" />
                                            <span>{col}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {activeSuggestions.slice(0, 4).map((item, idx) => (
                                <button
                                    key={idx}
                                    type="button"
                                    onClick={() => onSendMessage(item.query)}
                                    disabled={quota.isLimited}
                                    className="text-left rounded-2xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#0D1017]/82 backdrop-blur-md p-3.5 hover:border-sky-500/45 dark:hover:border-[#38BDF8]/40 hover:-translate-y-0.5 transition-all duration-200 cursor-pointer group flex items-start justify-between gap-2.5 disabled:opacity-45 disabled:cursor-not-allowed"
                                >
                                    <div className="min-w-0">
                                        <div className="text-[12.5px] font-semibold tracking-[-0.01em] text-neutral-900 dark:text-[#F8FAFC] group-hover:text-sky-600 dark:group-hover:text-[#38BDF8] transition-colors">
                                            {item.title}
                                        </div>
                                        <div className="text-[11px] text-neutral-500 dark:text-[#94A3B8] truncate mt-0.5">
                                            {item.query}
                                        </div>
                                    </div>
                                    <ArrowUpRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-sky-600 dark:group-hover:text-[#38BDF8] transition-colors shrink-0 mt-0.5" />
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    messages.map((msg, index) => {
                        if (msg.role === "user") {
                            return (
                                <div
                                    key={msg.id || index}
                                    className="flex flex-col items-end max-w-[740px] mx-auto w-full px-1"
                                >
                                    <div className="flex items-start gap-2.5 max-w-[85%]">
                                        <div className="rounded-2xl rounded-tr-sm bg-gradient-to-br from-sky-600 to-blue-600 dark:from-[#0284C7] dark:to-blue-600 px-3.5 py-2 text-[13.5px] font-medium text-white shadow-sm leading-relaxed">
                                            {msg.content}
                                        </div>
                                        <UserAvatar user={user} sizeClass="h-7 w-7 text-[11px]" className="mt-0.5" />
                                    </div>
                                </div>
                            );
                        }

                        return (
                            <AssistantResponseItem
                                key={msg.id || index}
                                msg={msg}
                                index={index}
                                askedSet={askedSet}
                                sending={sending}
                                activeMsgId={activeMsgId}
                                copiedMsgId={copiedMsgId}
                                onCopyAnswer={handleCopyAnswer}
                                onSendMessage={onSendMessage}
                                onSelectAnalyticalResult={onSelectAnalyticalResult}
                            />
                        );
                    })
                )}

                {sending && (
                    <LiveThinkingStream
                        key={activePendingQuery || messages.length}
                        queryText={activePendingQuery || messages[messages.length - 1]?.content || ""}
                        datasetName={datasetName}
                    />
                )}

                {error && (
                    <div className="max-w-[740px] mx-auto w-full rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/35 backdrop-blur-md p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-500 dark:text-rose-400" />
                            <span className="truncate">{error}</span>
                        </div>
                        {onRetry && (
                            <button
                                type="button"
                                disabled={sending || quota.isLimited}
                                onClick={onRetry}
                                className="shrink-0 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
                            >
                                Retry
                            </button>
                        )}
                    </div>
                )}

                <div ref={messagesEndRef} />
            </div>

            {/* Minimal Compact Rounded Composer Bar (Dynamic Height, Zero Overlap) */}
            <div className="relative z-20 shrink-0 min-w-0 px-3 pb-3 pt-2 sm:px-5 bg-gradient-to-t from-[#F8FAFC] via-[#F8FAFC]/95 to-transparent dark:from-[#080A0F] dark:via-[#080A0F]/95 dark:to-transparent">
                {/* Exhausted Daily Quota Banner with Live Reset Countdown */}
                {quota.isLimited && (
                    <div
                        role="status"
                        data-testid="daily-limit-banner"
                        className="w-full max-w-[740px] mx-auto mb-2 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-[11.5px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            <span className="truncate">
                                Daily limit reached (<strong>0%</strong> left) · Resets in <strong>{resetCountdown}</strong> (00:00 UTC)
                            </span>
                        </div>
                        {!isPremiumUser && (
                            <button
                                type="button"
                                onClick={() => {
                                    setModelMenuOpen(true);
                                    setMenuView("upgrade");
                                }}
                                className="shrink-0 rounded-full bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 px-2.5 py-0.5 text-[10.5px] font-semibold cursor-pointer"
                            >
                                Upgrade
                            </button>
                        )}
                    </div>
                )}

                <div className="w-full max-w-[740px] mx-auto min-w-0 relative group" data-testid="ask-composer-glow">
                    {/* Ambient Glow Halo */}
                    <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute -inset-1 rounded-[26px] blur-lg transition-opacity duration-500 animate-prism-flow bg-gradient-to-r from-sky-400 via-indigo-500 via-fuchsia-500 to-emerald-400 ${
                            isComposerGlowing
                                ? "opacity-50 dark:opacity-60"
                                : "opacity-0 group-hover:opacity-20 dark:group-hover:opacity-30"
                        }`}
                    />

                    {/* Crisp Rounded Prism Rim */}
                    <div
                        className={`relative p-[1.25px] rounded-[23px] transition-all duration-300 ${
                            isComposerGlowing
                                ? "animate-prism-flow bg-gradient-to-r from-sky-400 via-indigo-500 via-fuchsia-500 to-emerald-400 shadow-lg"
                                : "bg-neutral-200/90 dark:bg-white/[0.12] group-hover:bg-neutral-300 dark:group-hover:bg-white/[0.18]"
                        }`}
                    >
                        <form
                            onSubmit={handleSend}
                            className="relative rounded-[21.75px] bg-white dark:bg-[#11141B] px-3.5 pt-2.5 pb-2 space-y-1.5"
                        >
                            {/* Minimal Auto-Growing Input */}
                            <div className="flex items-start gap-2">
                                <textarea
                                    ref={textareaRef}
                                    value={inputValue}
                                    onFocus={() => setComposerFocused(true)}
                                    onBlur={() => setComposerFocused(false)}
                                    onChange={(e) => {
                                        setInputValue(e.target.value);
                                        adjustTextareaHeight(e.target);
                                    }}
                                    onKeyDown={handleKeyDown}
                                    placeholder={quota.isLimited ? `Daily limit reached · Resets in ${resetCountdown}` : "Ask anything about your data..."}
                                    rows={1}
                                    disabled={sending || quota.isLimited}
                                    className="flex-1 resize-none overflow-y-hidden bg-transparent px-1 py-1 text-[13.5px] leading-5 font-medium text-neutral-900 dark:text-[#F8FAFC] placeholder-neutral-400 dark:placeholder-[#7A8394] !outline-none focus:!outline-none focus-visible:!outline-none max-h-32 disabled:opacity-50"
                                />

                                {inputValue.length > 0 && !sending && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setInputValue("");
                                            if (textareaRef.current) {
                                                textareaRef.current.style.height = "auto";
                                                textareaRef.current.focus();
                                            }
                                        }}
                                        aria-label="Clear prompt"
                                        className="mt-1 p-1 rounded-full text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer shrink-0"
                                    >
                                        <X className="w-3.5 h-3.5" />
                                    </button>
                                )}
                            </div>

                            {/* Compact Bottom Controls Row */}
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                                <div className="flex items-center gap-1 min-w-0">
                                    {/* '+' Quick Actions Menu */}
                                    <div className="relative" ref={quickMenuRef}>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setQuickMenuOpen((prev) => !prev);
                                                setModelMenuOpen(false);
                                            }}
                                            aria-label="Quick prompts and actions"
                                            title="Quick actions"
                                            className="h-7 w-7 rounded-full inline-flex items-center justify-center text-neutral-500 dark:text-[#94A3B8] hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                                        >
                                            <Plus className="w-4 h-4" />
                                        </button>

                                        {quickMenuOpen && (
                                            <div className="absolute bottom-full left-0 mb-2.5 w-52 rounded-2xl border border-neutral-200 dark:border-white/[0.12] bg-white dark:bg-[#16181D] shadow-2xl p-1.5 z-50 animate-fadeIn">
                                                {QUICK_PROMPTS.map((qp) => (
                                                    <button
                                                        key={qp.label}
                                                        type="button"
                                                        onClick={() => {
                                                            setQuickMenuOpen(false);
                                                            handleDraftPrompt(qp.query);
                                                        }}
                                                        className="w-full flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-neutral-700 dark:text-[#E5E7EB] hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                                                    >
                                                        <Sparkles className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                                        <span className="truncate">{qp.label}</span>
                                                    </button>
                                                ))}
                                                {onOpenUpload && (
                                                    <>
                                                        <div className="border-t border-neutral-200/80 dark:border-white/[0.08] my-1" />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setQuickMenuOpen(false);
                                                                onOpenUpload();
                                                            }}
                                                            className="w-full flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium text-neutral-700 dark:text-[#E5E7EB] hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                                                        >
                                                            <Upload className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                                            <span>Upload dataset</span>
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* Model Selector Pill with Authentic Brand Logo + Mini Quota Gauge */}
                                    <div className="relative min-w-0" ref={modelMenuRef}>
                                        <button
                                            type="button"
                                            data-testid="composer-model-selector"
                                            aria-haspopup="menu"
                                            aria-expanded={modelMenuOpen}
                                            onClick={() => {
                                                setQuickMenuOpen(false);
                                                setModelMenuOpen((prev) => !prev);
                                                setMenuView("models");
                                                setProLockNotice("");
                                                setResetCountdown(computeUtcResetLabel());
                                            }}
                                            className="inline-flex items-center gap-1.5 rounded-full hover:bg-neutral-100 dark:hover:bg-white/[0.07] px-2.5 py-1 text-[12px] text-neutral-700 dark:text-[#E2E8F0] transition cursor-pointer !outline-none focus-visible:!outline-none max-w-full"
                                        >
                                            <ModelBrandIcon brand={activeModelInfo.brand} className="w-3.5 h-3.5 shrink-0" idSuffix="pill" />
                                            <span className="font-semibold truncate max-w-[175px]">{activeModelInfo.name}</span>
                                            {activeModelInfo.variant && (
                                                <span className="text-neutral-400 dark:text-[#8E96A4] font-normal hidden sm:inline">
                                                    {activeModelInfo.variant}
                                                </span>
                                            )}
                                            <Gauge
                                                className={`w-3.5 h-3.5 shrink-0 ml-0.5 ${gaugeColorClass}`}
                                                title={`${quota.remainingPct}% daily limit left`}
                                            />
                                            <ChevronDown
                                                className={`w-3 h-3 text-neutral-400 shrink-0 transition-transform duration-200 ${
                                                    modelMenuOpen ? "rotate-180" : ""
                                                }`}
                                            />
                                        </button>

                                        {/* Compact Obsidian Glass Model Selection Panel (Portaled above overflow/sidebars) */}
                                        {modelMenuOpen &&
                                            typeof document !== "undefined" &&
                                            createPortal(
                                                <div
                                                    ref={modelMenuPanelRef}
                                                    role="menu"
                                                    aria-label="AI Model Selection"
                                                    style={{
                                                        position: "fixed",
                                                        bottom: `${modelMenuCoords.bottom}px`,
                                                        left: `${modelMenuCoords.left}px`,
                                                        width: `${modelMenuCoords.width}px`,
                                                        zIndex: 9990
                                                    }}
                                                    className="rounded-2xl border border-neutral-200 dark:border-white/[0.14] bg-white/95 dark:bg-[#07090D]/95 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden animate-fadeIn text-neutral-900 dark:text-[#E5E7EB]"
                                                >
                                                {menuView === "models" && (
                                                    <div className="p-1.5">
                                                        <div className="flex items-center justify-between px-2 py-0.5">
                                                            <span className="text-[11px] font-medium text-neutral-500 dark:text-[#9CA3AF]">
                                                                Model
                                                            </span>
                                                            <button
                                                                type="button"
                                                                onClick={handleRefreshModelsClick}
                                                                title="Refresh models & daily quota"
                                                                aria-label="Refresh models"
                                                                className="p-0.5 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer"
                                                            >
                                                                <RefreshCw className={`w-3 h-3 ${refreshingModels ? "animate-spin" : ""}`} />
                                                            </button>
                                                        </div>

                                                        <div className="space-y-0.5 mt-0.5">
                                                            {INCLUDED_MODELS.map((model) => {
                                                                const selected = activeModelInfo.id === model.id;
                                                                return (
                                                                    <button
                                                                        key={model.id}
                                                                        type="button"
                                                                        role="menuitemradio"
                                                                        aria-checked={selected}
                                                                        onClick={() => {
                                                                            onSelectModel?.(model.id);
                                                                            setProLockNotice("");
                                                                            setModelMenuOpen(false);
                                                                        }}
                                                                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition cursor-pointer ${
                                                                            selected
                                                                                ? "bg-neutral-100 dark:bg-white/[0.08] text-neutral-950 dark:text-white"
                                                                                : "hover:bg-neutral-100/70 dark:hover:bg-white/[0.05]"
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-2 min-w-0">
                                                                            <ModelBrandIcon brand={model.brand} className="w-3.5 h-3.5 shrink-0" idSuffix={`inc-${model.id}`} />
                                                                            <div className="flex items-center gap-1.5 min-w-0">
                                                                                <span className="text-[12px] font-semibold truncate">{model.name}</span>
                                                                                <span className="text-[11px] text-neutral-400 dark:text-[#8E96A4] shrink-0">{model.variant}</span>
                                                                                {model.badge && (
                                                                                    <span
                                                                                        title={model.info}
                                                                                        className="inline-flex items-center gap-0.5 rounded-full border border-neutral-200 dark:border-white/[0.14] bg-neutral-100 dark:bg-white/[0.06] px-1.5 py-0 text-[9.5px] font-medium text-neutral-600 dark:text-[#CBD5E1] shrink-0"
                                                                                    >
                                                                                        <span>{model.badge}</span>
                                                                                        <Info className="w-2.5 h-2.5 opacity-70" />
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                        {selected ? (
                                                                            <Check className="w-3.5 h-3.5 text-neutral-900 dark:text-white shrink-0" />
                                                                        ) : (
                                                                            <ChevronRight className="w-3 h-3 text-neutral-400 shrink-0" />
                                                                        )}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>

                                                        <div className="border-t border-neutral-200/80 dark:border-white/[0.08] my-1.5" />
                                                        <div className="px-2 pb-0.5 text-[10.5px] text-neutral-500 dark:text-[#8E96A4]">
                                                            Available on paid plans
                                                        </div>

                                                        <div className="space-y-0.5">
                                                            {PAID_MODELS.map((model) => {
                                                                const locked = !isPremiumUser;
                                                                const selected = !locked && activeModelInfo.id === model.id;
                                                                return (
                                                                    <button
                                                                        key={model.id}
                                                                        type="button"
                                                                        role="menuitemradio"
                                                                        aria-checked={selected}
                                                                        aria-disabled={locked}
                                                                        onClick={() => {
                                                                            if (locked) {
                                                                                setProLockNotice(`${model.name} requires Sightloom Pro.`);
                                                                                return;
                                                                            }
                                                                            onSelectModel?.(model.id);
                                                                            setProLockNotice("");
                                                                            setModelMenuOpen(false);
                                                                        }}
                                                                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition ${
                                                                            locked
                                                                                ? "opacity-75 hover:bg-neutral-100/60 dark:hover:bg-white/[0.04] cursor-not-allowed"
                                                                                : selected
                                                                                ? "bg-neutral-100 dark:bg-white/[0.08] text-neutral-950 dark:text-white cursor-pointer"
                                                                                : "hover:bg-neutral-100/70 dark:hover:bg-white/[0.05] cursor-pointer"
                                                                        }`}
                                                                    >
                                                                        <div className="flex items-center gap-2 min-w-0">
                                                                            <ModelBrandIcon brand={model.brand} className="w-3.5 h-3.5 shrink-0" idSuffix={`paid-${model.id}`} />
                                                                            <span className="text-[12px] font-medium text-neutral-700 dark:text-[#CBD5E1] truncate">
                                                                                {model.name}
                                                                            </span>
                                                                        </div>
                                                                        {locked ? (
                                                                            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-neutral-500 dark:text-[#8E96A4] shrink-0">
                                                                                <span>Pro</span>
                                                                                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                                                                            </span>
                                                                        ) : selected ? (
                                                                            <Check className="w-3.5 h-3.5 text-neutral-900 dark:text-white shrink-0" />
                                                                        ) : null}
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>

                                                        {proLockNotice && (
                                                            <div
                                                                role="status"
                                                                className="mx-1 mt-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-[10.5px] text-amber-800 dark:text-amber-200 flex items-center gap-1.5"
                                                            >
                                                                <Lock className="w-3 h-3 text-amber-500 shrink-0" />
                                                                <span className="truncate">{proLockNotice}</span>
                                                            </div>
                                                        )}

                                                        <div className="border-t border-neutral-200/80 dark:border-white/[0.08] my-1.5" />
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setResetCountdown(computeUtcResetLabel());
                                                                setMenuView("usage");
                                                            }}
                                                            className="w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-[12px] font-medium text-neutral-700 dark:text-[#E5E7EB] hover:bg-neutral-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
                                                        >
                                                            <span className="inline-flex items-center gap-2">
                                                                <Gauge className={`w-3.5 h-3.5 ${gaugeColorClass}`} />
                                                                <span>Usage</span>
                                                            </span>
                                                            <span className="inline-flex items-center gap-1 text-[10.5px] font-mono text-neutral-500 dark:text-[#9CA3AF]">
                                                                <span>{quota.remainingPct}% left</span>
                                                                <ChevronRight className="w-3 h-3" />
                                                            </span>
                                                        </button>

                                                        <div className="border-t border-neutral-200/80 dark:border-white/[0.08] my-1.5" />
                                                        <div className="flex items-center justify-between gap-2 px-2 py-0.5">
                                                            <div className="min-w-0">
                                                                <div className="text-[12px] font-semibold text-neutral-900 dark:text-white truncate leading-tight">
                                                                    {isPremiumUser ? "Sightloom Pro" : "Sightloom Pro"}
                                                                </div>
                                                                <div className="text-[10.5px] text-neutral-500 dark:text-[#8E96A4] truncate">
                                                                    {isPremiumUser ? "5× daily limit active" : "5× limits · Pro models"}
                                                                </div>
                                                            </div>
                                                            {!isPremiumUser && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setMenuView("upgrade")}
                                                                    className="shrink-0 rounded-full border border-neutral-300 dark:border-white/[0.18] bg-neutral-100 dark:bg-white/[0.08] hover:bg-neutral-200 dark:hover:bg-white/[0.15] px-2.5 py-0.5 text-[11px] font-semibold text-neutral-900 dark:text-white transition cursor-pointer"
                                                                >
                                                                    Upgrade
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}

                                                {menuView === "usage" && (
                                                    <div className="p-2.5 space-y-2">
                                                        <div className="flex items-center justify-between px-0.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setMenuView("models")}
                                                                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                                                            >
                                                                <ArrowLeft className="w-3 h-3" />
                                                                <span>Models</span>
                                                            </button>
                                                            <span className="text-[11px] font-semibold text-neutral-900 dark:text-white">
                                                                Daily Quota
                                                            </span>
                                                        </div>

                                                        <div className="px-1 pt-0.5 space-y-1.5">
                                                            <div className="flex items-baseline justify-between">
                                                                <span className="text-base font-bold font-mono tabular-nums text-neutral-900 dark:text-white leading-none">
                                                                    {quota.remainingPct}%
                                                                    <span className="text-[10.5px] font-sans font-normal text-neutral-500 dark:text-[#8E96A4] ml-1">
                                                                        left
                                                                    </span>
                                                                </span>
                                                                <span className="font-mono text-[10.5px] text-neutral-500 dark:text-[#9CA3AF]">
                                                                    {quota.used}/{quota.limit}
                                                                </span>
                                                            </div>

                                                            <div className="h-1 w-full rounded-full bg-neutral-200 dark:bg-white/[0.10] overflow-hidden">
                                                                <div
                                                                    className={`h-full rounded-full transition-all duration-500 ${barColorClass}`}
                                                                    style={{ width: `${Math.max(quota.remainingPct > 0 ? 4 : 0, quota.remainingPct)}%` }}
                                                                />
                                                            </div>

                                                            <div className="flex items-center justify-between text-[10.5px] text-neutral-500 dark:text-[#9CA3AF]">
                                                                <span className="inline-flex items-center gap-1">
                                                                    <Clock className="w-2.5 h-2.5" />
                                                                    <span>Resets {resetCountdown}</span>
                                                                </span>
                                                                <span className="font-mono text-[10px]">00:00 UTC</span>
                                                            </div>
                                                        </div>

                                                        <div className="border-t border-neutral-200/80 dark:border-white/[0.08] pt-1.5 px-1 flex items-center justify-between text-[11px]">
                                                            <span className="text-neutral-500 dark:text-[#8E96A4]">
                                                                {isPremiumUser ? "Sightloom Pro (5×)" : "Free Tier"} · {sessionPromptsCount} sent
                                                            </span>
                                                            {!isPremiumUser && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setMenuView("upgrade")}
                                                                    className="font-semibold text-sky-600 dark:text-[#38BDF8] hover:underline cursor-pointer"
                                                                >
                                                                    Upgrade
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>
                                                )}

                                                {menuView === "upgrade" && (
                                                    <div className="p-2.5 space-y-2">
                                                        <div className="flex items-center justify-between px-0.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setMenuView("models")}
                                                                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                                                            >
                                                                <ArrowLeft className="w-3 h-3" />
                                                                <span>Back</span>
                                                            </button>
                                                            <span className="text-[11px] font-semibold text-neutral-900 dark:text-white">
                                                                Sightloom Pro
                                                            </span>
                                                        </div>

                                                        <p className="px-1 text-[11px] text-neutral-600 dark:text-[#9CA3AF] leading-relaxed">
                                                            5× daily quota plus Sightloom Pro 120B, Gemini 3.5 Pro, Claude Opus 4.5 &amp; Sonnet 4.5.
                                                        </p>
                                                        <div className="border-t border-neutral-200/80 dark:border-white/[0.08] pt-1.5 px-1 flex items-center justify-between text-[10.5px] text-neutral-500 dark:text-[#8E96A4]">
                                                            <span>Resets in {resetCountdown}</span>
                                                            <span className="font-mono">00:00 UTC</span>
                                                        </div>
                                                    </div>
                                                )}
                                                </div>,
                                                document.body
                                            )}
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={!inputValue.trim() || sending || quota.isLimited}
                                    className={`h-8 w-8 rounded-full inline-flex items-center justify-center transition-all duration-300 disabled:cursor-not-allowed cursor-pointer shrink-0 ${
                                        inputValue.trim() && !sending && !quota.isLimited
                                            ? "bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 text-white shadow-[0_0_16px_rgba(56,189,248,0.45)] hover:brightness-110"
                                            : "bg-neutral-200 dark:bg-white/[0.08] text-neutral-400 dark:text-[#64748B] opacity-70"
                                    }`}
                                    title={quota.isLimited ? `Resets in ${resetCountdown}` : "Send message (Enter)"}
                                    aria-label="Send message"
                                >
                                    <ArrowUp className="w-4 h-4" strokeWidth={2.2} />
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
}
