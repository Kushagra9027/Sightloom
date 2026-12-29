import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import SightloomLogo from "../components/common/SightloomLogo";

export default function NotFoundPage() {
    return (
        <main className="min-h-screen w-full flex flex-col items-center justify-center px-6 bg-white dark:bg-[#0B0C0E] text-neutral-950 dark:text-white transition-colors duration-200">
            <div className="max-w-md w-full text-center space-y-6">
                <div className="flex justify-center">
                    <SightloomLogo size="large" />
                </div>
                <div className="space-y-2">
                    <p className="text-xs font-mono uppercase tracking-[0.2em] text-neutral-500 dark:text-neutral-400">
                        Error 404
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                        Page not found
                    </h1>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400">
                        The page you are looking for does not exist or may have been moved.
                    </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-2">
                    <Link
                        to="/"
                        className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-5 py-2.5 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 transition"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back to home</span>
                    </Link>
                    <Link
                        to="/app"
                        className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 dark:border-neutral-800 px-5 py-2.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-900 transition"
                    >
                        Open workspace
                    </Link>
                </div>
            </div>
        </main>
    );
}
