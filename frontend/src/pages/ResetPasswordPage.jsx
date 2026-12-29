import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Lock, ArrowRight, CheckCircle2, AlertCircle, Loader2, Link2Off } from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import SightloomLogo from "../components/common/SightloomLogo";
import AuthInput from "../components/auth/AuthInput";
import { useAuth } from "../context/AuthContext";

export default function ResetPasswordPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { resetPassword } = useAuth();

    const queryParams = new URLSearchParams(location.search);
    const token = (queryParams.get("token") || "").trim();

    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMessage("");

        if (!token) {
            setErrorMessage("This password reset link is missing or invalid.");
            return;
        }

        if (newPassword.length < 8) {
            setErrorMessage("New password must be at least 8 characters long.");
            return;
        }

        if (newPassword !== confirmPassword) {
            setErrorMessage("Passwords do not match. Please re-enter.");
            return;
        }

        try {
            setIsLoading(true);
            await resetPassword(token, newPassword);
            setIsSuccess(true);
            setTimeout(() => {
                navigate("/login", { replace: true });
            }, 2500);
        } catch (err) {
            setErrorMessage(err.message || "Failed to update password. Your reset link may be invalid or expired.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="flex flex-col">
                <header className="mb-10 auth-stagger-1">
                    <SightloomLogo />
                </header>

                <section aria-labelledby="reset-heading" className="mb-8 auth-stagger-1">
                    <h1
                        id="reset-heading"
                        className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white"
                    >
                        Create new password
                    </h1>
                    <p className="mt-2 text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-400">
                        Choose a strong password to secure your data workspace.
                    </p>
                </section>

                {errorMessage && (
                    <div
                        role="alert"
                        className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300"
                    >
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                {isSuccess ? (
                    <div className="space-y-6 auth-stagger-2">
                        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/20 p-5 space-y-3">
                            <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400 font-semibold text-sm">
                                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                                <span>Password updated successfully</span>
                            </div>
                            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                                Your account password has been safely updated. Redirecting to sign in...
                            </p>
                        </div>

                        <Link
                            to="/login"
                            className="w-full rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-3 px-4 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 flex items-center justify-center gap-2 transition shadow-md shadow-neutral-950/15 dark:shadow-none"
                        >
                            <span>Sign in now</span>
                            <ArrowRight className="w-4 h-4" />
                        </Link>
                    </div>
                ) : !token ? (
                    <div className="space-y-6 auth-stagger-2">
                        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/60 dark:bg-amber-950/20 p-5 space-y-3">
                            <div className="flex items-center gap-2.5 text-amber-800 dark:text-amber-300 font-semibold text-sm">
                                <Link2Off className="w-5 h-5 flex-shrink-0" />
                                <span>Invalid or expired reset link</span>
                            </div>
                            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                                Please open the password reset link directly from your email, or request a new link.
                            </p>
                        </div>

                        <Link
                            to="/forgot-password"
                            className="w-full rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-3 px-4 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 flex items-center justify-center gap-2 transition shadow-md shadow-neutral-950/15 dark:shadow-none"
                        >
                            <span>Request a new reset link</span>
                            <ArrowRight className="w-4 h-4" />
                        </Link>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4 auth-stagger-2">
                        <AuthInput
                            id="newPassword"
                            label="New password"
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="At least 8 characters"
                            icon={Lock}
                            required
                            autoComplete="new-password"
                            disabled={isLoading}
                        />

                        <AuthInput
                            id="confirmPassword"
                            label="Confirm new password"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter your new password"
                            icon={Lock}
                            required
                            autoComplete="new-password"
                            disabled={isLoading}
                        />

                        <div className="pt-2">
                            <button
                                type="submit"
                                disabled={isLoading}
                                className="w-full min-h-[44px] sm:min-h-[48px] rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-3 px-4 text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {isLoading ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Updating password...</span>
                                    </>
                                ) : (
                                    <>
                                        <span>Update password</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                )}

                <div className="mt-8 text-center text-xs text-neutral-600 dark:text-neutral-400 font-medium auth-stagger-3">
                    <Link
                        to="/login"
                        className="font-bold text-neutral-950 dark:text-white hover:underline transition-colors"
                    >
                        Back to sign in
                    </Link>
                </div>
            </div>
        </AuthLayout>
    );
}
