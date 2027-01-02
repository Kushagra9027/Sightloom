import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ShieldAlert, Lock, Mail } from "lucide-react";
import SightloomLogo from "../components/common/SightloomLogo";
import AuthThemeToggle from "../components/auth/AuthThemeToggle";

export default function PrivacyPage() {
    return (
        <div className="min-h-screen bg-neutral-50 dark:bg-[#05070B] text-neutral-900 dark:text-neutral-100 transition-colors">
            <header className="border-b border-neutral-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#07090F]/85 backdrop-blur-xl sticky top-0 z-20">
                <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <Link
                            to="/"
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white transition"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Back</span>
                        </Link>
                        <SightloomLogo size="small" />
                    </div>
                    <AuthThemeToggle />
                </div>
            </header>

            <main className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
                    <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                        <span className="font-semibold">Draft Notice (Owner Legal Review Required): </span>
                        This Privacy Policy is a pre-launch public-beta draft subject to final verification of live deployment provider configurations by the service owner.
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Privacy · Draft Policy</span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Privacy Policy</h1>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                        Effective Date: Free Public Beta Launch · Support &amp; Data Requests: support@sightloom.ai
                    </p>
                </div>

                <div className="space-y-6 rounded-3xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#0A0D14]/85 backdrop-blur-2xl p-6 sm:p-8 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">1. Data We Collect</h2>
                        <ul className="list-disc pl-5 space-y-1">
                            <li><strong>Account details:</strong> Name, email address, optional username/role preferences, and authentication provider identifiers (Google or GitHub OAuth, or hashed password).</li>
                            <li><strong>Uploaded datasets &amp; analytics outputs:</strong> Tabular files you upload, column profiles, filters, Ask Sightloom conversation logs, and trained ML artifacts stored isolated to your account.</li>
                            <li><strong>Operational security logs:</strong> IP-based rate-limit counters, request correlation IDs, and AI usage counts for abuse prevention and cost controls.</li>
                        </ul>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">2. AI Providers &amp; What Is Sent</h2>
                        <p>
                            When AI-assisted features are enabled (such as Ask Sightloom Beta explanations, query planning fallback, or AI Insights narrative summaries), Sightloom routes scoped metadata and prompts to configured third-party inference providers:
                        </p>
                        <ul className="list-disc pl-5 space-y-1">
                            <li><strong>Providers configured:</strong> <strong>Google Gemini API</strong>, <strong>Groq</strong>, and <strong>OpenRouter</strong>.</li>
                            <li><strong>Payload sent:</strong> Dataset column names, inferred data types, computed statistical findings/aggregates (totals, means, correlations, grouped values), and your natural-language chat question.</li>
                            <li><strong>What is NOT sent in bulk:</strong> Full raw CSV/Excel files are processed inside the Sightloom backend and are not uploaded in bulk to AI providers.</li>
                            <li><strong>Provider training policies:</strong> AI providers are only private/zero-retention when configured with paid API keys and non-training privacy settings (such as disabling model-training providers in OpenRouter and avoiding unpaid Google Gemini tiers where prompts may be reviewed or used to improve products). Avoid uploading confidential personal or regulated information.</li>
                        </ul>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">3. Cookies &amp; Authentication</h2>
                        <p>
                            Sightloom uses essential HTTP-only authentication cookies (`sightloom_refresh_token`) and short-lived bearer tokens strictly to keep your workspace session signed in securely. We do not use third-party advertising trackers.
                        </p>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">4. Tenant Isolation &amp; Account Deletion</h2>
                        <p>
                            Every dataset, chat thread, and prediction model is strictly scoped to your authenticated user and workspace. You may delete individual datasets, models, or your entire account (permanently purging database records and stored files) directly from Workspace Settings &rarr; Security &amp; Session &rarr; Delete Account, or by emailing{" "}
                            <a href="mailto:support@sightloom.ai" className="font-semibold text-neutral-900 dark:text-white underline">
                                support@sightloom.ai
                            </a>.
                        </p>
                    </section>

                    <section className="pt-4 border-t border-neutral-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-xs">
                        <span className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                            <Mail className="w-3.5 h-3.5" />
                            <span>Data requests &amp; privacy: <a href="mailto:support@sightloom.ai" className="font-semibold text-neutral-900 dark:text-white underline">support@sightloom.ai</a></span>
                        </span>
                        <div className="flex items-center gap-4">
                            <Link to="/terms" className="font-semibold text-sky-600 dark:text-sky-400 hover:underline">
                                Terms of Service
                            </Link>
                            <Link to="/signup" className="font-semibold text-neutral-900 dark:text-white hover:underline">
                                Return to Sign Up
                            </Link>
                        </div>
                    </section>
                </div>
            </main>
        </div>
    );
}
