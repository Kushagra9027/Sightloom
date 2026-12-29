import React from "react";

export default function Card({
    children,
    className = "",
    padding = "p-5 sm:p-6",
    interactive = false,
    onClick,
    ...props
}) {
    return (
        <div
            onClick={onClick}
            className={`rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 shadow-sm transition-all duration-150 ${
                interactive
                    ? "cursor-pointer hover:border-neutral-300 dark:hover:border-slate-700 hover:shadow-md active:scale-[0.99]"
                    : ""
            } ${padding} ${className}`}
            {...props}
        >
            {children}
        </div>
    );
}

