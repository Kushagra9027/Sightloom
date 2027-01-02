import React, { useEffect, useState, useRef } from "react";
import { useParams, useSearchParams, useNavigate, Link } from "react-router-dom";
import { AlertCircle, ArrowLeft } from "lucide-react";
import SightloomLogo from "../components/common/SightloomLogo";
import { useAuth } from "../context/AuthContext";

const PROCESSING_STEPS = [
    "Verifying your identity",
    "Establishing encrypted session",
    "Syncing workspace preferences",
    "Preparing data intelligence engine"
];

const SUCCESS_STEPS = [
    "Session verified — welcome back",
    "Launching your workspace"
];

const GLYPHS = "01·:";

function useBinaryDecode(target, speed = 38) {
    const [text, setText] = useState(target);
    useEffect(() => {
        if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
            setText(target);
            return;
        }
        let frame = 0;
        const total = target.length;
        const id = setInterval(() => {
            frame += 0.65;
            const resolved = Math.floor(frame);
            if (resolved >= total) {
                setText(target);
                clearInterval(id);
                return;
            }
            let out = "";
            for (let i = 0; i < total; i++) {
                const ch = target[i];
                if (ch === " ") out += " ";
                else if (i < resolved) out += ch;
                else out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
            }
            setText(out);
        }, speed);
        return () => clearInterval(id);
    }, [target, speed]);
    return text;
}

export default function OAuthCallbackPage() {
    const { provider } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const { handleOAuthCallback } = useAuth();

    const [status, setStatus] = useState("processing"); // "processing" | "success" | "error"
    const [errorMessage, setErrorMessage] = useState("");
    const [stepIdx, setStepIdx] = useState(0);
    const [dotCount, setDotCount] = useState(1);
    const [pointer, setPointer] = useState({ x: 0, y: 0 });
    const executionRef = useRef(false);

    // Cycle live status copy & three dots smoothly
    useEffect(() => {
        if (status === "error") return;
        const maxSteps = status === "success" ? SUCCESS_STEPS.length : PROCESSING_STEPS.length;
        const textInterval = setInterval(() => {
            setStepIdx((prev) => (prev + 1) % maxSteps);
        }, status === "success" ? 1100 : 1850);
        const dotInterval = setInterval(() => {
            setDotCount((prev) => (prev % 3) + 1);
        }, 460);
        return () => {
            clearInterval(textInterval);
            clearInterval(dotInterval);
        };
    }, [status]);

    // Prefer cryptographically signed provider embedded in OAuth state token
    // (handles cases where provider callback URL points to /oauth/callback, /, or /oauth/callback/google)
    let stateProvider = "";
    const stateToken = searchParams.get("state");
    if (stateToken) {
        try {
            const parts = stateToken.split(".");
            if (parts.length >= 2) {
                const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
                const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
                const payload = JSON.parse(atob(padded));
                const rawProv = String(payload?.provider || "").toLowerCase().trim();
                if (rawProv === "google" || rawProv === "github") {
                    stateProvider = rawProv;
                }
            }
        } catch {
            // Ignore malformed client-side decode; backend performs cryptographic verification
        }
    }

    const urlProvider = (provider || "").toLowerCase().trim();
    const providerKey = stateProvider || (urlProvider === "google" || urlProvider === "github" ? urlProvider : "github");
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
            let lastErr = null;
            for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                    await handleOAuthCallback(providerKey, {
                        code,
                        state,
                        error,
                        error_description: errorDescription
                    });
                    setStepIdx(0);
                    setStatus("success");
                    // Crisp beat so the user sees the verified transition before landing on the workspace
                    setTimeout(() => {
                        navigate("/dashboard", { replace: true });
                    }, 950);
                    return;
                } catch (err) {
                    lastErr = err;
                    if (err?.isTransient && attempt < 2) {
                        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
                        continue;
                    }
                    break;
                }
            }
            setStatus("error");
            setErrorMessage(lastErr?.message || `Failed to complete ${providerDisplayName} authentication.`);
        }

        completeAuth();
    }, [providerKey, providerDisplayName, searchParams, handleOAuthCallback, navigate]);

    const activeList = status === "success" ? SUCCESS_STEPS : PROCESSING_STEPS;
    const activeLine = activeList[stepIdx % activeList.length];
    const decodedLine = useBinaryDecode(activeLine);

    const handleMouseMove = (e) => {
        const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 10;
        const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 8;
        setPointer({ x: nx, y: ny });
    };

    return (
        <div
            onMouseMove={handleMouseMove}
            className="h-full min-h-screen w-full flex flex-col items-center justify-center p-6 bg-[#f4f6fb] dark:bg-[#07090D] text-neutral-900 dark:text-white transition-colors duration-200 select-none"
        >
            <div
                style={{
                    transform: `translate3d(${pointer.x * 0.6}px, ${pointer.y * 0.6}px, 0)`,
                    transition: "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)"
                }}
                className="mb-8 opacity-90"
            >
                <SightloomLogo />
            </div>

            {status !== "error" ? (
                <div
                    style={{
                        transform: `translate3d(${pointer.x}px, ${pointer.y}px, 0)`,
                        transition: "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)"
                    }}
                    className="flex flex-col items-center gap-3.5"
                >
                    <p className="font-mono text-[13.5px] font-medium tracking-[0.03em] text-neutral-700 dark:text-neutral-200 flex items-center gap-1 min-h-[22px]">
                        <span>{decodedLine}</span>
                        <span className="inline-flex items-center gap-[3px] ml-1" aria-hidden="true">
                            {[0, 1, 2].map((d) => (
                                <span
                                    key={d}
                                    className={`h-[3px] w-[3px] rounded-full transition-opacity duration-300 ${
                                        dotCount > d
                                            ? "bg-neutral-800 dark:bg-neutral-200 opacity-100"
                                            : "bg-neutral-400 dark:bg-neutral-600 opacity-25"
                                    }`}
                                />
                            ))}
                        </span>
                    </p>

                    {/* Minimal step counter + calm progress pips */}
                    <div className="flex items-center gap-3">
                        <span className="font-mono text-[10.5px] tabular-nums tracking-[0.08em] text-neutral-400 dark:text-neutral-500">
                            {String((stepIdx % activeList.length) + 1).padStart(2, "0")} / {String(activeList.length).padStart(2, "0")}
                        </span>
                        <div className="flex items-center gap-1.5" aria-hidden="true">
                            {activeList.map((_, i) => {
                                const isActive = i === stepIdx % activeList.length;
                                const isDone = i < stepIdx % activeList.length;
                                return (
                                    <span
                                        key={i}
                                        className={`h-[3px] rounded-full transition-all duration-300 ${
                                            isActive
                                                ? "w-5 bg-neutral-800 dark:bg-neutral-100"
                                                : isDone
                                                    ? "w-1.5 bg-neutral-500 dark:bg-neutral-400"
                                                    : "w-1.5 bg-neutral-300 dark:bg-neutral-700"
                                        }`}
                                    />
                                );
                            })}
                        </div>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col items-center text-center max-w-md rounded-3xl border border-neutral-200/80 dark:border-white/[0.09] bg-white/85 dark:bg-[#0B0E14]/85 backdrop-blur-2xl p-6 sm:p-7 shadow-[0_20px_56px_rgba(15,23,42,0.08)] dark:shadow-[0_24px_64px_rgba(0,0,0,0.6)] space-y-4">
                    <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-500/25 bg-rose-500/10 text-rose-500 dark:text-rose-400">
                        <AlertCircle className="w-5 h-5" />
                    </div>
                    <p className="text-[13.5px] font-medium text-rose-600 dark:text-rose-300 leading-relaxed select-text">
                        {errorMessage}
                    </p>
                    <Link
                        to="/login"
                        className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 dark:border-white/[0.12] bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 px-5 py-2 text-[13px] font-semibold hover:opacity-90 transition-opacity"
                    >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Return to Sign In</span>
                    </Link>
                </div>
            )}
        </div>
    );
}

