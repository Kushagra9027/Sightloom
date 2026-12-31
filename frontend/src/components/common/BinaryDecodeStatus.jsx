import React, { useEffect, useState } from "react";

const GLYPHS = "01·:";

function useBinaryDecode(target, speed = 34) {
    const [state, setState] = useState({ resolved: target, tail: "" });
    useEffect(() => {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
            setState({ resolved: target, tail: "" });
            return;
        }
        let frame = 0;
        const total = target.length;
        const id = setInterval(() => {
            frame += 0.72;
            const cut = Math.floor(frame);
            if (cut >= total) {
                setState({ resolved: target, tail: "" });
                clearInterval(id);
                return;
            }
            const resolved = target.slice(0, cut);
            let tail = "";
            for (let i = cut; i < total; i++) {
                const ch = target[i];
                tail += ch === " " ? " " : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            }
            setState({ resolved, tail });
        }, speed);
        return () => clearInterval(id);
    }, [target, speed]);
    return state;
}

const DEFAULT_MESSAGES = [
    "Scanning dataset schema and types",
    "Detecting patterns and anomalies",
    "Ranking high-impact findings",
    "Composing executive insights"
];

export default function BinaryDecodeStatus({
    messages = DEFAULT_MESSAGES,
    eyebrow = "Sightloom Intelligence",
    className = "py-24"
}) {
    const [stepIdx, setStepIdx] = useState(0);
    const [dotCount, setDotCount] = useState(1);

    useEffect(() => {
        const textInterval = setInterval(() => {
            setStepIdx((prev) => (prev + 1) % messages.length);
        }, 2100);
        const dotInterval = setInterval(() => {
            setDotCount((prev) => (prev % 3) + 1);
        }, 440);
        return () => {
            clearInterval(textInterval);
            clearInterval(dotInterval);
        };
    }, [messages.length]);

    const activeIdx = stepIdx % messages.length;
    const { resolved, tail } = useBinaryDecode(messages[activeIdx]);

    return (
        <div
            role="status"
            aria-live="polite"
            className={`w-full flex flex-col items-center justify-center gap-4 select-none ${className}`}
        >
            {eyebrow && (
                <span className="font-mono text-[10px] font-medium uppercase tracking-[0.24em] text-neutral-400 dark:text-neutral-500">
                    {eyebrow}
                </span>
            )}

            <p className="font-mono text-[15px] font-medium tracking-[0.02em] flex items-center justify-center min-h-[24px] text-center px-4">
                <span className="text-neutral-900 dark:text-neutral-100">{resolved}</span>
                {tail && (
                    <span className="text-[var(--accent)] opacity-45">{tail}</span>
                )}
                <span className="inline-flex items-center gap-[4px] ml-1.5" aria-hidden="true">
                    {[0, 1, 2].map((d) => (
                        <span
                            key={d}
                            className={`h-[3.5px] w-[3.5px] rounded-full transition-opacity duration-300 ${
                                dotCount > d
                                    ? "bg-neutral-900 dark:bg-neutral-100 opacity-100"
                                    : "bg-neutral-400 dark:bg-neutral-600 opacity-20"
                            }`}
                        />
                    ))}
                </span>
            </p>

            <div className="flex items-center gap-3.5 pt-0.5">
                <span className="font-mono text-[10.5px] tabular-nums tracking-[0.10em] text-neutral-400 dark:text-neutral-500">
                    {String(activeIdx + 1).padStart(2, "0")} / {String(messages.length).padStart(2, "0")}
                </span>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                    {messages.map((_, i) => {
                        const isActive = i === activeIdx;
                        const isDone = i < activeIdx;
                        return (
                            <span
                                key={i}
                                className={`h-[3px] rounded-full transition-all duration-300 ${
                                    isActive
                                        ? "w-6 bg-[var(--accent)]"
                                        : isDone
                                            ? "w-2 bg-neutral-500 dark:bg-neutral-400"
                                            : "w-1.5 bg-neutral-300 dark:bg-neutral-700"
                                }`}
                            />
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
