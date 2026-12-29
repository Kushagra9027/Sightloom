import React, { useEffect, useState, useRef } from "react";
import { useParams, useSearchParams, useNavigate, Link } from "react-router-dom";
import { Loader2, AlertCircle, CheckCircle2, ArrowLeft } from "lucide-react";
import SightloomLogo from "../components/common/SightloomLogo";
import { useAuth } from "../context/AuthContext";

export default function OAuthCallbackPage() {
    const { provider } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { handleOAuthCallback } = useAuth();

    const [status, setStatus] = useState("processing"); // "processing" | "success" | "error"
    const [errorMessage, setErrorMessage] = useState("");
    const executionRef = useRef(false);

    // Resolve provider from route parameter or decode directly from signed state token
    let resolvedProvider = (provider || "").toLowerCase();
    if (!resolvedProvider) {
        const stateToken = searchParams.get("state");
        if (stateToken) {
            try {
                const parts = stateToken.split(".");
                if (parts.length >= 2) {
                    const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
                    if (payload?.provider) {
                        resolvedProvider = payload.provider.toLowerCase();
                    }
                }
            } catch {
                // Ignore decoding error and fallback
            }
        }
    }

    const providerKey = resolvedProvider || "github";
    const providerDisplayName = providerKey === "google" ? "Google" : providerKey === "github" ? "GitHub" : "OAuth Provider";

    useEffect(() => {
        // Prevent double execution in React StrictMode
        if (executionRef.current) return;
        executionRef.current = true;

        const code = searchParams.get("code");
        const state = searchParams.get("state");
        const error = searchParams.get("error");
        const errorDescription = searchParams.get("error_description");

        // Handle provider cancellation or denial
        if (error) {
            setStatus("error");
            if (error === "access_denied") {
                setErrorMessage(`You cancelled the sign-in with ${providerDisplayName}. No changes were made.`);
            } else {
                setErrorMessage(errorDescription || `Authentication error from ${providerDisplayName}: ${error}`);
            }
            return;
        }

        if (!code || !state) {
            setStatus("error");
            setErrorMessage(`Missing authorization code or state token from ${providerDisplayName}. Please try signing in again.`);
            return;
        }

        async function completeAuth() {
            try {
                await handleOAuthCallback(providerKey, {
                    code,
                    state,
                    error,
                    error_description: errorDescription
                });
                setStatus("success");
                // Short pause to display success state before transition
                setTimeout(() => {
                    navigate("/dashboard", { replace: true });
                }, 1000);
            } catch (err) {
                setStatus("error");
                setErrorMessage(err.message || `Failed to complete ${providerDisplayName} authentication.`);
            }
        }

        completeAuth();
    }, [providerKey, providerDisplayName, searchParams, handleOAuthCallback, navigate]);

    return (
        <div className="h-full min-h-screen w-full flex flex-col items-center justify-center p-6 bg-white dark:bg-[#0B0C0E] text-neutral-900 dark:text-white transition-colors duration-200 overflow-y-auto">
            <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#121319] p-8 shadow-2xl flex flex-col items-center text-center">
                {/* Brand Logo */}
                <div className="mb-8">
                    <SightloomLogo />
                </div>

                {/* State: Processing */}
                {status === "processing" && (
                    <div className="flex flex-col items-center py-4">
                        <div className="w-12 h-12 rounded-2xl bg-violet-500/10 dark:bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center mb-5">
                            <Loader2 className="w-6 h-6 animate-spin" />
                        </div>
                        <h2 className="text-lg font-bold text-neutral-900 dark:text-white tracking-tight">
                            Signing in with {providerDisplayName}...
                        </h2>
                        <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400 max-w-xs leading-relaxed">
                            Validating your credentials and securing your workspace session. Please do not close this window.
                        </p>
                    </div>
                )}

                {/* State: Success */}
                {status === "success" && (
                    <div className="flex flex-col items-center py-4 animate-fade-in">
                        <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-5">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <h2 className="text-lg font-bold text-neutral-900 dark:text-white tracking-tight">
                            Authentication Successful
                        </h2>
                        <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400 max-w-xs leading-relaxed">
                            Welcome to Sightloom. Redirecting you to your data intelligence workspace...
                        </p>
                    </div>
                )}

                {/* State: Error */}
                {status === "error" && (
                    <div className="flex flex-col items-center py-4 animate-fade-in w-full">
                        <div className="w-12 h-12 rounded-2xl bg-rose-500/10 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-5">
                            <AlertCircle className="w-6 h-6" />
                        </div>
                        <h2 className="text-lg font-bold text-neutral-900 dark:text-white tracking-tight">
                            Sign-in Could Not Be Completed
                        </h2>
                        <div className="mt-3 w-full rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-700 dark:text-rose-300 text-left">
                            {errorMessage}
                        </div>
                        <div className="mt-6 flex flex-col gap-2.5 w-full">
                            <Link
                                to="/login"
                                className="flex items-center justify-center gap-2 w-full rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 px-4 py-2.5 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 transition cursor-pointer"
                            >
                                <ArrowLeft className="w-4 h-4" />
                                <span>Return to Sign In</span>
                            </Link>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}

