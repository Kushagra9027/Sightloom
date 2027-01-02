import React from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ShieldAlert, FileText, Mail } from "lucide-react";
import SightloomLogo from "../components/common/SightloomLogo";
import AuthThemeToggle from "../components/auth/AuthThemeToggle";

export default function TermsPage() {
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
                        This Terms of Service document is a pre-launch public-beta draft pending final review and approval by the service owner.
                    </div>
                </div>

                <div className="space-y-3">
                    <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-sky-600 dark:text-sky-400">
                        <FileText className="w-3.5 h-3.5" />
                        <span>Legal · Draft Terms</span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Terms of Service</h1>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                        Effective Date: Free Public Beta Launch · Contact: support@sightloom.ai
                    </p>
                </div>

                <div className="space-y-6 rounded-3xl border border-neutral-200/80 dark:border-white/[0.08] bg-white/85 dark:bg-[#0A0D14]/85 backdrop-blur-2xl p-6 sm:p-8 text-sm leading-relaxed text-neutral-700 dark:text-neutral-300">
                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">1. Free Public Beta Service</h2>
                        <p>
                            Sightloom provides automated dataset profiling, exploratory analytics, natural-language querying (Ask Sightloom — Beta), and predictive modeling tools on an &ldquo;as-is&rdquo; and &ldquo;as-available&rdquo; basis during our free public beta. Paid plans are not currently offered.
                        </p>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">2. Accounts, Email Verification &amp; Security</h2>
                        <p>
                            You must provide a valid email address and complete email verification before uploading datasets or running AI-assisted analyses. You are responsible for safeguarding your account credentials and complying with platform rate limits and storage quotas.
                        </p>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">3. Your Data &amp; Acceptable Use</h2>
                        <p>
                            You retain ownership of all CSV, Excel, and JSON datasets you upload. You agree not to upload unlawful content, malware, sensitive regulated records (such as unredacted payment card numbers or protected health records), or attempt unauthorized access to other workspaces or service infrastructure.
                        </p>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">4. Analytical &amp; AI Outputs</h2>
                        <p>
                            Statistical aggregates are computed programmatically, while Ask Sightloom explanations and routing may involve third-party AI models listed in our{" "}
                            <Link to="/privacy" className="text-sky-600 dark:text-sky-400 underline font-medium">
                                Privacy Policy
                            </Link>
                            . Always verify critical business figures against source data before making financial, operational, or legal decisions.
                        </p>
                    </section>

                    <section className="space-y-2">
                        <h2 className="text-base font-bold text-neutral-950 dark:text-white">5. Account Termination &amp; Data Deletion</h2>
                        <p>
                            You may permanently delete your account, datasets, chat history, and trained model artifacts at any time from Workspace Settings. We reserve the right to suspend accounts that abuse rate limits or compromise platform integrity.
                        </p>
                    </section>

                    <section className="pt-4 border-t border-neutral-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-4 text-xs">
                        <span className="inline-flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
                            <Mail className="w-3.5 h-3.5" />
                            <span>Support &amp; legal inquiries: <a href="mailto:support@sightloom.ai" className="font-semibold text-neutral-900 dark:text-white underline">support@sightloom.ai</a></span>
                        </span>
                        <div className="flex items-center gap-4">
                            <Link to="/privacy" className="font-semibold text-sky-600 dark:text-sky-400 hover:underline">
                                Privacy Policy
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
