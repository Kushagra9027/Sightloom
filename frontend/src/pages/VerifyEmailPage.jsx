import React, { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import SightloomLogo from "../components/common/SightloomLogo";
import API, { formatApiError } from "../services/api";

export default function VerifyEmailPage() {
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token") || "";
    const [state, setState] = useState(token ? "verifying" : "error");
    const [message, setMessage] = useState(
        token ? "Verifying your email address..." : "Missing verification token."
    );

    useEffect(() => {
        if (!token) return;
        let cancelled = false;
        API.post(`/auth/verify-email?token=${encodeURIComponent(token)}`)
            .then((res) => {
                if (cancelled) return;
                setState("success");
                setMessage(
                    `Email ${res.data?.email || ""} verified! You can now upload datasets and run AI analyses.`
                );
            })
            .catch((err) => {
                if (cancelled) return;
                setState("error");
                setMessage(formatApiError(err, "This verification link is invalid or expired."));
            });
        return () => {
            cancelled = true;
        };
    }, [token]);

    return (
        <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-[#05070B] px-4 text-neutral-900 dark:text-neutral-100">
            <div className="max-w-md w-full rounded-3xl border border-neutral-200 dark:border-white/[0.08] bg-white/90 dark:bg-[#0A0D14]/90 backdrop-blur-2xl p-8 text-center space-y-5 shadow-xl">
                <div className="flex justify-center">
                    <SightloomLogo size="default" />
                </div>

                {state === "verifying" && (
                    <div className="flex flex-col items-center gap-3">
                        <Loader2 className="w-8 h-8 animate-spin text-sky-500" />
                        <p className="text-sm text-neutral-600 dark:text-neutral-300">{message}</p>
                    </div>
                )}

                {state === "success" && (
                    <div className="space-y-4">
                        <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
                        <h1 className="text-xl font-bold">Email Verified</h1>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                            {message}
                        </p>
                        <Link
                            to="/dashboard"
                            className="inline-flex items-center justify-center rounded-full bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-5 py-2 text-xs font-semibold hover:opacity-90 transition"
                        >
                            Open Workspace
                        </Link>
                    </div>
                )}

                {state === "error" && (
                    <div className="space-y-4">
                        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto" />
                        <h1 className="text-xl font-bold">Verification Failed</h1>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                            {message}
                        </p>
                        <div className="flex items-center justify-center gap-3">
                            <Link
                                to="/login"
                                className="inline-flex items-center justify-center rounded-full bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-4 py-2 text-xs font-semibold"
                            >
                                Sign In
                            </Link>
                            <a
                                href="mailto:support@sightloom.ai"
                                className="text-xs font-medium text-sky-600 dark:text-sky-400 underline"
                            >
                                Contact Support
                            </a>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
