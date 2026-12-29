import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Mail, ArrowRight, ArrowLeft, CheckCircle2, AlertCircle, Loader2 } from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import SightloomLogo from "../components/common/SightloomLogo";
import AuthInput from "../components/auth/AuthInput";
import { useAuth } from "../context/AuthContext";

export default function ForgotPasswordPage() {
    const { forgotPassword } = useAuth();
    const [email, setEmail] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMessage("");

        if (!email.trim()) {
            setErrorMessage("Please provide your account email address.");
            return;
        }

        try {
            setIsLoading(true);
            await forgotPassword(email.trim());
            setIsSubmitted(true);
        } catch (err) {
            setErrorMessage(err.message || "Failed to process password reset request.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="flex flex-col">
                {/* Brand Logo */}
                <header className="mb-10 auth-stagger-1">
                    <SightloomLogo />
                </header>

                {/* Main Heading & Subtitle */}
                <section aria-labelledby="forgot-heading" className="mb-8 auth-stagger-1">
                    <h1
                        id="forgot-heading"
                        className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white"
                    >
                        Reset your password
                    </h1>
                    <p className="mt-2 text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-400">
                        Enter your email address and we&apos;ll send you instructions to reset your password.
                    </p>
                </section>

                {/* Error Banner */}
                {errorMessage && (
                    <div
                        role="alert"
                        className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300"
                    >
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                {/* Success Confirmation Card */}
                {isSubmitted ? (
                    <div className="space-y-6 auth-stagger-2">
                        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 space-y-3">
                            <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
                                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                                <span>Reset instructions dispatched</span>
                            </div>
                            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                                If an account exists for <strong>{email}</strong>, we have sent a password reset token.
                                Check your inbox and follow the link to continue.
                            </p>
                        </div>

                        <div className="pt-2 flex flex-col gap-3">
                            <Link
                                to={`/reset-password?email=${encodeURIComponent(email)}`}
                                className="w-full rounded-xl border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#121319] hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-900 dark:text-white py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-2 transition"
                            >
                                Have a reset token? Enter it here
                            </Link>

                            <Link
                                to="/login"
                                className="w-full rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-3 px-4 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 flex items-center justify-center gap-2 transition shadow-md shadow-neutral-950/15 dark:shadow-none"
                            >
                                <ArrowLeft className="w-4 h-4" />
                                <span>Back to sign in</span>
                            </Link>
                        </div>
                    </div>
                ) : (
                    /* Request Form */
                    <form onSubmit={handleSubmit} className="space-y-5 auth-stagger-2">
                        <AuthInput
                            id="email"
                            label="Email address"
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@example.com"
                            icon={Mail}
                            required
                            autoComplete="email"
                            disabled={isLoading}
                        />

                        <button
                            type="submit"
                            disabled={isLoading}
                            className="w-full min-h-[44px] sm:min-h-[48px] rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-3 px-4 text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Sending reset link...</span>
                                </>
                            ) : (
                                <>
                                    <span>Send reset link</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>

                        <div className="pt-2 text-center">
                            <Link
                                to="/login"
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white transition-colors"
                            >
                                <ArrowLeft className="w-3.5 h-3.5" />
                                <span>Remembered your password? Back to sign in</span>
                            </Link>
                        </div>
                    </form>
                )}
            </div>
        </AuthLayout>
    );
}

