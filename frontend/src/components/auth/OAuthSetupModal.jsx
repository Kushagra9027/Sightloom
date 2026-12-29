import React from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import Modal from "../common/Modal";

export default function OAuthSetupModal({ isOpen, onClose, provider = "Google" }) {
    const isGoogle = provider.toLowerCase() === "google";
    const providerName = isGoogle ? "Google OAuth" : "GitHub OAuth";
    const envVars = isGoogle
        ? ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "http://localhost:5173/oauth/callback/google"]
        : ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET", "http://localhost:5173/oauth/callback/github"];

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-violet-500/10 dark:bg-violet-500/20 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                        <KeyRound className="w-4 h-4" />
                    </div>
                    <span>{providerName} Configuration</span>
                </div>
            }
            description="Single sign-on setup required"
            maxWidth="max-w-md"
        >
            <div className="space-y-4 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                <p>
                    One-click sign-in with <strong>{provider}</strong> requires API client credentials.
                    Sightloom enforces real provider authentication and does not simulate fake OAuth callbacks.
                </p>

                <div className="rounded-xl border border-neutral-300/80 dark:border-neutral-800 bg-neutral-100/90 dark:bg-black/50 p-3 font-mono text-[11px] text-neutral-800 dark:text-neutral-300 space-y-1.5">
                    <div className="text-neutral-600 dark:text-neutral-400 font-sans text-[10px] uppercase font-semibold">
                        Configure in backend/.env:
                    </div>
                    <div className="text-violet-700 dark:text-violet-400 font-semibold break-all">{envVars[0]}=your_client_id</div>
                    <div className="text-violet-700 dark:text-violet-400 font-semibold break-all">{envVars[1]}=your_client_secret</div>
                    <div className="pt-1 text-neutral-600 dark:text-neutral-400 font-sans text-[10px] uppercase font-semibold">
                        Authorized Callback URI:
                    </div>
                    <div className="text-neutral-800 dark:text-neutral-300 break-all font-medium">{envVars[2]}</div>
                </div>

                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 pt-0.5 font-semibold text-xs">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Email & password authentication is fully operational.</span>
                </div>

                <div className="pt-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-full rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-4 py-2.5 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 transition shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer"
                    >
                        Continue with Email
                    </button>
                </div>
            </div>
        </Modal>
    );
}
