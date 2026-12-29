import React from "react";

export default function PageHeader({
    title,
    badge,
    description,
    actions,
    className = ""
}) {
    return (
        <div className={`flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 mb-6 sm:mb-8 border-b border-neutral-200 dark:border-slate-800 ${className}`}>
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-950 dark:text-white">
                        {title}
                    </h1>
                    {badge && (
                        <span className="rounded-lg bg-indigo-500/10 px-2.5 py-0.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                            {badge}
                        </span>
                    )}
                </div>
                {description && (
                    <p className="mt-1 text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed font-normal">
                        {description}
                    </p>
                )}
            </div>

            {actions && (
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {actions}
                </div>
            )}
        </div>
    );
}

