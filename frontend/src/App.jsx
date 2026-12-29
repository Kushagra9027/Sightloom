import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { PaletteProvider } from "./context/PaletteContext";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/auth/ProtectedRoute";
import SightloomLogo from "./components/common/SightloomLogo";

// Route-level code splitting for fast initial bundle
const LoginPage = lazy(() => import("./pages/LoginPage"));
const SignupPage = lazy(() => import("./pages/SignupPage"));
const ForgotPasswordPage = lazy(() => import("./pages/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const OAuthCallbackPage = lazy(() => import("./pages/OAuthCallbackPage"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const LandingPage = lazy(() => import("./pages/LandingPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
const DevComponentsPage = lazy(() => import("./pages/DevComponentsPage"));
const DevDesignPage = lazy(() => import("./pages/DevDesignPage"));

function PageFallback() {
    return (
        <div className="min-h-screen w-full flex flex-col items-center justify-center bg-white dark:bg-[#0B0C0E] transition-colors duration-200">
            <div className="animate-pulse flex flex-col items-center gap-4">
                <SightloomLogo size="large" />
                <p className="text-xs text-neutral-400 dark:text-neutral-500 font-mono tracking-wider uppercase">
                    Loading Sightloom...
                </p>
            </div>
        </div>
    );
}

function OAuthRedirectInterceptor({ children }) {
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const code = searchParams.get("code");
    const state = searchParams.get("state");

    // If OAuth code and state return to root / or login instead of /oauth/callback
    if (code && state && !location.pathname.startsWith("/oauth/callback")) {
        return <Navigate to={`/oauth/callback${location.search}`} replace />;
    }
    return children;
}

export default function App() {
    return (
        <ThemeProvider>
            <PaletteProvider>
                <AuthProvider>
                    <BrowserRouter>
                        <OAuthRedirectInterceptor>
                            <Suspense fallback={<PageFallback />}>
                                <Routes>
                                    {/* Authentication Routes */}
                                    <Route path="/login" element={<LoginPage />} />
                                    <Route path="/signup" element={<SignupPage />} />
                                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                                    <Route path="/oauth/callback/:provider" element={<OAuthCallbackPage />} />
                                    <Route path="/oauth/callback" element={<OAuthCallbackPage />} />

                                    {/* Public Landing Page */}
                                    <Route path="/" element={<LandingPage />} />
                                    <Route path="/landing" element={<LandingPage />} />

                                    {/* Protected Application Workspace Routes */}
                                    <Route
                                        path="/dashboard"
                                        element={
                                            <ProtectedRoute>
                                                <Dashboard />
                                            </ProtectedRoute>
                                        }
                                    />
                                    <Route
                                        path="/app/*"
                                        element={
                                            <ProtectedRoute>
                                                <Dashboard />
                                            </ProtectedRoute>
                                        }
                                    />
                                    {import.meta.env.DEV && (
                                        <>
                                            <Route path="/dev/components" element={<DevComponentsPage />} />
                                            <Route path="/dev/design" element={<DevDesignPage />} />
                                        </>
                                    )}

                                    {/* Branded 404 Page */}
                                    <Route path="*" element={<NotFoundPage />} />
                                </Routes>
                            </Suspense>
                        </OAuthRedirectInterceptor>
                    </BrowserRouter>
                </AuthProvider>
            </PaletteProvider>
        </ThemeProvider>
    );
}
