import React, { useState, useEffect } from "react";
import OAuthSetupModal from "./OAuthSetupModal";
import { getOAuthProviders, getOAuthAuthorizeUrl } from "../../services/api";

export default function SocialAuthButtons({ disabled = false }) {
    const [providers, setProviders] = useState({
        google: { configured: true },
        github: { configured: true }
    });
    const [modalOpen, setModalOpen] = useState(false);
    const [selectedProvider, setSelectedProvider] = useState("Google");
    const [loadingProvider, setLoadingProvider] = useState(null);
    const [errorMessage, setErrorMessage] = useState("");

    useEffect(() => {
        let mounted = true;
        let retryTimer = null;

        // Automatically poll provider status on mount with retry backoff to survive backend reboots
        const checkProviders = async (retries = 4) => {
            try {
                const res = await getOAuthProviders();
                if (mounted && res?.data) {
                    setProviders(res.data);
                    return;
                }
            } catch {
                if (mounted && retries > 0) {
                    retryTimer = setTimeout(() => checkProviders(retries - 1), 1200);
                }
            }
        };

        checkProviders();
        return () => {
            mounted = false;
            if (retryTimer) clearTimeout(retryTimer);
        };
    }, []);

    const handleOAuthClick = async (providerName) => {
        const key = providerName.toLowerCase();
        setErrorMessage("");

        // If explicitly checked and confirmed unconfigured by backend
        if (providers[key] && providers[key].configured === false) {
            setSelectedProvider(providerName);
            setModalOpen(true);
            return;
        }

        try {
            setLoadingProvider(key);
            
            // Retry loop (2 attempts with short pause) if backend is mid-restart
            let res = null;
            for (let attempt = 0; attempt < 2; attempt++) {
                try {
                    res = await getOAuthAuthorizeUrl(key);
                    if (res?.data?.authorization_url) break;
                } catch (e) {
                    if (attempt === 0 && (!e.response || [502, 503, 504].includes(e.response.status))) {
                        await new Promise((r) => setTimeout(r, 600));
                        continue;
                    }
                    throw e;
                }
            }

            if (res?.data?.authorization_url) {
                window.location.href = res.data.authorization_url;
                return;
            }
        } catch (err) {
            const detail = err.response?.data?.detail || "";
            if (typeof detail === "string" && detail.toLowerCase().includes("not configured")) {
                setProviders((prev) => ({
                    ...prev,
                    [key]: { ...prev[key], configured: false }
                }));
                setSelectedProvider(providerName);
                setModalOpen(true);
            } else if (err.response?.status === 404) {
                setErrorMessage(`Unable to reach ${providerName} login. The server on port 8000 did not recognize the endpoint (another application may be occupying port 8000).`);
            } else if (err.code === "ERR_NETWORK" || !err.response) {
                setErrorMessage(`Unable to reach ${providerName} login. Please ensure the backend server is running on port 8000.`);
            } else {
                setErrorMessage(detail || `Unable to reach ${providerName} login. Please ensure the backend server is running on port 8000.`);
            }
        } finally {
            setLoadingProvider(null);
        }
    };

    return (
        <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                {/* Google Button */}
                <button
                    type="button"
                    onClick={() => handleOAuthClick("Google")}
                    disabled={disabled || loadingProvider === "google"}
                    aria-label="Continue with Google"
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300/90 hover:border-neutral-400 dark:border-white/[0.12] dark:hover:border-white/[0.22] bg-white/80 dark:bg-white/[0.05] hover:bg-white dark:hover:bg-white/[0.09] backdrop-blur-md active:scale-[0.99] px-2.5 py-2.5 text-[11.5px] font-semibold text-neutral-800 dark:text-white transition duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-sm select-none whitespace-nowrap"
                >
                    {/* Official Google 'G' multicolored SVG */}
                    <svg className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24">
                        <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                    </svg>
                    <span className="truncate">{loadingProvider === "google" ? "Connecting..." : "Continue with Google"}</span>
                </button>

                {/* GitHub Button */}
                <button
                    type="button"
                    onClick={() => handleOAuthClick("GitHub")}
                    disabled={disabled || loadingProvider === "github"}
                    aria-label="Continue with GitHub"
                    className="min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-neutral-300/90 hover:border-neutral-400 dark:border-white/[0.12] dark:hover:border-white/[0.22] bg-white/80 dark:bg-white/[0.05] hover:bg-white dark:hover:bg-white/[0.09] backdrop-blur-md active:scale-[0.99] px-2.5 py-2.5 text-[11.5px] font-semibold text-neutral-800 dark:text-white transition duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-sm select-none whitespace-nowrap"
                >
                    {/* GitHub Octocat Mark SVG */}
                    <svg className="w-4 h-4 fill-current flex-shrink-0" viewBox="0 0 24 24">
                        <path
                            fillRule="evenodd"
                            clipRule="evenodd"
                            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                        />
                    </svg>
                    <span className="truncate">{loadingProvider === "github" ? "Connecting..." : "Continue with GitHub"}</span>
                </button>
            </div>

            {errorMessage && (
                <div className="mt-2.5 flex items-center gap-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs">
                    <span>{errorMessage}</span>
                </div>
            )}

            <OAuthSetupModal
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                provider={selectedProvider}
            />
        </>
    );
}

