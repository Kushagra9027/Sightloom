import React, { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Mail, Lock, ArrowRight, AlertCircle, Loader2 } from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import SightloomLogo from "../components/common/SightloomLogo";
import SocialAuthButtons from "../components/auth/SocialAuthButtons";
import AuthInput from "../components/auth/AuthInput";
import { useAuth } from "../context/AuthContext";

export default function LoginPage() {
    const navigate = useNavigate();
    const location = useLocation();
    const { login } = useAuth();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [rememberMe, setRememberMe] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    // Identify if user should be redirected back to upload or another URL
    const searchParams = new URLSearchParams(location.search);
    const redirectParam = searchParams.get("redirect");
    const fromPath = location.state?.from?.pathname || (redirectParam === "upload" ? "/dashboard?openUpload=true" : "/dashboard");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMessage("");

        if (!email.trim() || !password) {
            setErrorMessage("Please enter both your email address and password.");
            return;
        }

        try {
            setIsLoading(true);
            await login({
                email: email.trim(),
                password,
                rememberMe
            });
            navigate(fromPath, { replace: true });
        } catch (err) {
            setErrorMessage(err.message || "Invalid credentials. Please verify your email and password.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="flex flex-col">
                {/* Brand Logo */}
                <header className="mb-6 sm:mb-8 auth-stagger-1">
                    <SightloomLogo />
                </header>

                {/* Main Heading & Subtitle */}
                <section aria-labelledby="login-heading" className="mb-5 sm:mb-6 auth-stagger-1">
                    <h1
                        id="login-heading"
                        className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white"
                    >
                        Welcome back
                    </h1>
                    <p className="mt-1.5 text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-400">
                        Sign in to your data intelligence workspace.
                    </p>
                </section>

                {/* Social Auth Buttons */}
                <div className="auth-stagger-2">
                    <SocialAuthButtons disabled={isLoading} />
                </div>

                {/* Subtle Divider */}
                <div className="my-4 sm:my-5 flex items-center gap-3 auth-stagger-2">
                    <div className="flex-1 border-t border-neutral-300/80 dark:border-white/[0.10]" />
                    <span className="text-[10px] sm:text-xs font-semibold tracking-wider uppercase text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                        Or continue with email
                    </span>
                    <div className="flex-1 border-t border-neutral-300/80 dark:border-white/[0.10]" />
                </div>

                {/* Error Banner */}
                {errorMessage && (
                    <div
                        role="alert"
                        className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 animate-fade-in"
                    >
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                {/* Login Form */}
                <form onSubmit={handleSubmit} className="space-y-3.5 sm:space-y-4 auth-stagger-3">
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

                    <AuthInput
                        id="password"
                        label="Password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        icon={Lock}
                        required
                        autoComplete="current-password"
                        disabled={isLoading}
                    />

                    {/* Remember Me & Forgot Password Row */}
                    <div className="flex items-center justify-between pt-0.5 select-none">
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={rememberMe}
                                onChange={(e) => setRememberMe(e.target.checked)}
                                className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white focus:ring-0 cursor-pointer accent-neutral-950 dark:accent-white"
                            />
                            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                                Remember me
                            </span>
                        </label>

                        <Link
                            to="/forgot-password"
                            className="text-xs font-semibold text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white transition-colors"
                        >
                            Forgot password?
                        </Link>
                    </div>

                    {/* Primary Sign In Button */}
                    <div className="pt-1.5 sm:pt-2">
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="w-full min-h-[44px] sm:min-h-[46px] rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-2.5 sm:py-3 px-4 text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Signing in...</span>
                                </>
                            ) : (
                                <>
                                    <span>Sign in</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </div>
                </form>

                {/* Footer Switch to Sign Up */}
                <div className="mt-5 sm:mt-6 text-center text-xs text-neutral-600 dark:text-neutral-400 font-medium auth-stagger-4">
                    <span>New to Sightloom? </span>
                    <Link
                        to="/signup"
                        className="font-bold text-neutral-950 dark:text-white hover:underline transition-colors"
                    >
                        Create an account
                    </Link>
                </div>
            </div>
        </AuthLayout>
    );
}
