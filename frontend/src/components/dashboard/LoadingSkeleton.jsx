import React from "react";

export function StatSkeleton() {
    return (
        <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-5 animate-pulse">
            <div className="h-3 w-24 bg-neutral-200 dark:bg-slate-800 rounded"></div>
            <div className="mt-3 h-8 w-32 bg-neutral-200 dark:bg-slate-800 rounded"></div>
            <div className="mt-2 h-3 w-40 bg-neutral-100 dark:bg-slate-800/60 rounded"></div>
        </div>
    );
}

export function ExecutiveSummarySkeleton() {
    return (
        <div className="rounded-2xl border border-neutral-200 dark:border-indigo-950/60 bg-white dark:bg-slate-900/80 p-6 md:p-8 animate-pulse mb-8 shadow-sm">
            <div className="flex items-center justify-between pb-5 border-b border-neutral-200 dark:border-slate-800/80">
                <div className="flex items-center gap-3">
                    <div className="h-6 w-36 bg-neutral-200 dark:bg-indigo-900/40 rounded-full"></div>
                    <div className="h-6 w-28 bg-neutral-100 dark:bg-slate-800 rounded-full"></div>
                </div>
                <div className="h-4 w-24 bg-neutral-200 dark:bg-slate-800 rounded"></div>
            </div>
            <div className="mt-6 space-y-3">
                <div className="h-7 w-3/4 bg-neutral-200 dark:bg-slate-800 rounded"></div>
                <div className="h-4 w-full bg-neutral-100 dark:bg-slate-800/60 rounded"></div>
                <div className="h-4 w-5/6 bg-neutral-100 dark:bg-slate-800/60 rounded"></div>
            </div>
            <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="h-28 bg-neutral-50 dark:bg-slate-900 rounded-xl border border-neutral-200 dark:border-slate-800/80"></div>
                <div className="h-28 bg-neutral-50 dark:bg-slate-900 rounded-xl border border-neutral-200 dark:border-slate-800/80"></div>
                <div className="h-28 bg-neutral-50 dark:bg-slate-900 rounded-xl border border-neutral-200 dark:border-slate-800/80"></div>
            </div>
        </div>
    );
}

export function CardSkeleton() {
    return (
        <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 animate-pulse shadow-sm">
            <div className="flex items-center justify-between mb-4">
                <div className="h-5 w-48 bg-neutral-200 dark:bg-slate-800 rounded"></div>
                <div className="h-5 w-20 bg-neutral-100 dark:bg-slate-800/60 rounded-full"></div>
            </div>
            <div className="space-y-2 mb-4">
                <div className="h-3 w-full bg-neutral-100 dark:bg-slate-800/70 rounded"></div>
                <div className="h-3 w-4/5 bg-neutral-100 dark:bg-slate-800/70 rounded"></div>
            </div>
            <div className="h-10 bg-neutral-100 dark:bg-slate-800/40 rounded-lg"></div>
        </div>
    );
}

export default function LoadingSkeleton() {
    return (
        <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatSkeleton />
                <StatSkeleton />
                <StatSkeleton />
                <StatSkeleton />
            </div>

            <ExecutiveSummarySkeleton />

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <CardSkeleton />
                <CardSkeleton />
                <CardSkeleton />
            </div>
        </div>
    );
}
