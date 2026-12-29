import React from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { PaletteProvider } from "./context/PaletteContext";
import { AuthProvider } from "./context/AuthContext";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import OAuthCallbackPage from "./pages/OAuthCallbackPage";
import Dashboard from "./pages/Dashboard";
import LandingPage from "./pages/LandingPage";
import DevComponentsPage from "./pages/DevComponentsPage";
import DevDesignPage from "./pages/DevDesignPage";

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

                            {/* Core Application Workspace Routes */}
                            <Route path="/dashboard" element={<Dashboard />} />
                            <Route path="/app" element={<Dashboard />} />
                            <Route path="/dev/components" element={<DevComponentsPage />} />
                            <Route path="/dev/design" element={<DevDesignPage />} />

                            {/* Fallback to Root */}
                            <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                    </OAuthRedirectInterceptor>
                </BrowserRouter>
                </AuthProvider>
            </PaletteProvider>
        </ThemeProvider>
    );
}
