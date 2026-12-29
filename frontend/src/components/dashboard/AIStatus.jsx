import React from "react";

export default function AIStatus({ status, isCached, modelUsed, executionTimeMs }) {
    if (status === "success") {
        return (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-950/60 border border-indigo-800/50 text-indigo-300 text-xs font-medium">
                <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>{modelUsed || "Gemini 3.5 Flash"}</span>
                <span className="text-indigo-400/60">•</span>
                <span className="text-slate-400">
                    {isCached ? "Verified Cache" : `${executionTimeMs ? Math.round(executionTimeMs) : 0}ms`}
                </span>
            </div>
        );
    }

    if (status === "rate_limited") {
        return (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-amber-950/60 border border-amber-800/50 text-amber-300 text-xs font-medium">
                <span className="flex h-2 w-2 rounded-full bg-amber-400"></span>
                <span>AI Rate Limit Reached</span>
            </div>
        );
    }

    // Fallback or unavailable
    return (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800/80 border border-slate-700 text-slate-300 text-xs font-medium">
            <span className="flex h-2 w-2 rounded-full bg-slate-500"></span>
            <span>AI Unavailable (Deterministic Mode)</span>
        </div>
    );
}
