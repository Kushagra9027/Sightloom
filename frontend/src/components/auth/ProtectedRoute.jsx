import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import SightloomLogo from "../common/SightloomLogo";

export default function ProtectedRoute({ children }) {
    const { isAuthenticated, isLoading } = useAuth();
    const location = useLocation();

    if (isLoading) {
        return (
            <div className="min-h-screen w-full flex flex-col items-center justify-center bg-white dark:bg-[#0B0C0E] transition-colors duration-200">
                <div className="animate-pulse flex flex-col items-center gap-4">
                    <SightloomLogo size="large" />
                    <p className="text-xs text-neutral-400 dark:text-neutral-500 font-mono tracking-wider uppercase">
                        Authenticating workspace session...
                    </p>
                </div>
            </div>
        );
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    return children;
}

