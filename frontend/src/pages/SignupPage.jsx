import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { User, Mail, Lock, ArrowRight, AlertCircle, Loader2 } from "lucide-react";
import AuthLayout from "../components/auth/AuthLayout";
import SightloomLogo from "../components/common/SightloomLogo";
import SocialAuthButtons from "../components/auth/SocialAuthButtons";
import AuthInput from "../components/auth/AuthInput";
import { useAuth } from "../context/AuthContext";

export default function SignupPage() {
    const navigate = useNavigate();
    const { register } = useAuth();

    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [agreeTerms, setAgreeTerms] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    // Calculate password strength
    const getPasswordStrength = (pwd) => {
        if (!pwd) return { score: 0, label: "", color: "" };
        let score = 0;
        if (pwd.length >= 8) score++;
        if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
        if (/\d/.test(pwd)) score++;
        if (/[^A-Za-z0-9]/.test(pwd)) score++;

        switch (score) {
            case 1:
                return { score: 25, label: "Weak", color: "bg-rose-500" };
            case 2:
                return { score: 50, label: "Fair", color: "bg-amber-500" };
            case 3:
                return { score: 75, label: "Good", color: "bg-blue-500" };
            case 4:
                return { score: 100, label: "Strong", color: "bg-emerald-500" };
            default:
                return { score: 10, label: "Too short", color: "bg-rose-500" };
        }
    };

    const strength = getPasswordStrength(password);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setErrorMessage("");

        if (!name.trim()) {
            setErrorMessage("Please enter your full name.");
            return;
        }

        if (!email.trim()) {
            setErrorMessage("Please enter a valid email address.");
            return;
        }

        if (password.length < 8) {
            setErrorMessage("Password must be at least 8 characters long.");
            return;
        }

        if (password !== confirmPassword) {
            setErrorMessage("Passwords do not match. Please re-enter.");
            return;
        }

        if (!agreeTerms) {
            setErrorMessage("Please accept the Terms of Service to proceed.");
            return;
        }

        try {
            setIsLoading(true);
            await register({
                name: name.trim(),
                email: email.trim(),
                password
            });
            navigate("/dashboard", { replace: true });
        } catch (err) {
            setErrorMessage(err.message || "Failed to create account. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthLayout>
            <div className="flex flex-col">
                {/* Brand Logo */}
                <header className="mb-4 sm:mb-5 auth-stagger-1">
                    <SightloomLogo />
                </header>

                {/* Main Heading & Subtitle */}
                <section aria-labelledby="signup-heading" className="mb-3.5 sm:mb-4 auth-stagger-1">
                    <h1
                        id="signup-heading"
                        className="text-2xl sm:text-3xl font-bold tracking-tight text-neutral-950 dark:text-white"
                    >
                        Create your account
                    </h1>
                    <p className="mt-1 text-xs sm:text-sm font-medium text-neutral-600 dark:text-neutral-400">
                        Start making smarter decisions with Sightloom.
                    </p>
                </section>

                {/* Social Auth Buttons */}
                <div className="auth-stagger-2">
                    <SocialAuthButtons disabled={isLoading} />
                </div>

                {/* Subtle Divider */}
                <div className="my-3.5 sm:my-4 flex items-center gap-3 auth-stagger-2">
                    <div className="flex-1 border-t border-neutral-300/80 dark:border-white/[0.10]" />
                    <span className="text-[10px] sm:text-xs font-semibold tracking-wider uppercase text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                        Or register with email
                    </span>
                    <div className="flex-1 border-t border-neutral-300/80 dark:border-white/[0.10]" />
                </div>

                {/* Error Banner */}
                {errorMessage && (
                    <div
                        role="alert"
                        className="mb-3.5 flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-2.5 text-xs text-rose-700 dark:text-rose-300"
                    >
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                    </div>
                )}

                {/* Registration Form */}
                <form onSubmit={handleSubmit} className="space-y-2.5 sm:space-y-3 auth-stagger-3">
                    <AuthInput
                        id="name"
                        label="Full name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Morgan"
                        icon={User}
                        required
                        compact
                        autoComplete="name"
                        disabled={isLoading}
                    />

                    <AuthInput
                        id="email"
                        label="Email address"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        icon={Mail}
                        required
                        compact
                        autoComplete="email"
                        disabled={isLoading}
                    />

                    <div>
                        <AuthInput
                            id="password"
                            label="Password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Create a strong password"
                            icon={Lock}
                            required
                            compact
                            autoComplete="new-password"
                            disabled={isLoading}
                        />

                        {/* Password Strength Indicator */}
                        {password && (
                            <div className="mt-1.5 space-y-1">
                                <div className="flex items-center justify-between text-[11px]">
                                    <span className="text-neutral-600 dark:text-neutral-400 font-medium">Strength:</span>
                                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                                        {strength.label}
                                    </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                                    <div
                                        className={`h-full transition-all duration-300 rounded-full ${strength.color}`}
                                        style={{ width: `${strength.score}%` }}
                                    />
                                </div>
                            </div>
                        )}
                    </div>

                    <AuthInput
                        id="confirmPassword"
                        label="Confirm password"
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Confirm your password"
                        icon={Lock}
                        required
                        compact
                        autoComplete="new-password"
                        disabled={isLoading}
                    />

                    {/* Terms Checkbox */}
                    <div className="pt-0.5 select-none">
                        <label className="flex items-center gap-2.5 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={agreeTerms}
                                onChange={(e) => setAgreeTerms(e.target.checked)}
                                className="w-4 h-4 rounded border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white focus:ring-0 cursor-pointer accent-neutral-950 dark:accent-white"
                            />
                            <span className="text-xs text-neutral-700 dark:text-neutral-300 leading-snug font-medium">
                                I agree to the{" "}
                                <Link
                                    to="/terms"
                                    className="text-neutral-950 dark:text-white font-semibold underline hover:text-sky-600 dark:hover:text-sky-400"
                                >
                                    Terms of Service
                                </Link>{" "}
                                and{" "}
                                <Link
                                    to="/privacy"
                                    className="text-neutral-950 dark:text-white font-semibold underline hover:text-sky-600 dark:hover:text-sky-400"
                                >
                                    Privacy Policy
                                </Link>
                                .
                            </span>
                        </label>
                    </div>

                    {/* Primary Submit Button */}
                    <div className="pt-1">
                        <button
                            type="submit"
                            disabled={isLoading}
                            className="w-full min-h-[42px] sm:min-h-[44px] rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-2.5 px-4 text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                            {isLoading ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Creating account...</span>
                                </>
                            ) : (
                                <>
                                    <span>Create account</span>
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </button>
                    </div>
                </form>

                {/* Footer Switch to Sign In */}
                <div className="mt-4 sm:mt-5 text-center text-xs text-neutral-600 dark:text-neutral-400 font-medium auth-stagger-4">
                    <span>Already have an account? </span>
                    <Link
                        to="/login"
                        className="font-bold text-neutral-950 dark:text-white hover:underline transition-colors"
                    >
                        Sign in
                    </Link>
                </div>
            </div>
        </AuthLayout>
    );
}
