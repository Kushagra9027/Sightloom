import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
    loginUser as apiLogin,
    registerUser as apiRegister,
    refreshSession as apiRefresh,
    logoutUser as apiLogout,
    forgotPassword as apiForgotPassword,
    resetPassword as apiResetPassword,
    exchangeOAuthCode as apiOAuthCallback,
    updateUserAvatar as apiUpdateUserAvatar,
    deleteUserAvatar as apiDeleteUserAvatar,
    getStoredToken,
    setStoredToken,
    clearStoredTokens
} from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(() => getStoredToken());
    const [isLoading, setIsLoading] = useState(true);
    const [authError, setAuthError] = useState(null);

    // Initial session restoration on application mount
    useEffect(() => {
        let isMounted = true;

        async function restoreSession() {
            try {
                // Try silent session restoration via HttpOnly refresh cookie
                const res = await apiRefresh();
                if (isMounted && res.data) {
                    const newToken = res.data.access_token;
                    const userData = res.data.user;
                    setStoredToken(newToken, Boolean(localStorage.getItem("sightloom_token") || localStorage.getItem("datavyn_token")));
                    setToken(newToken);
                    setUser(userData);
                }
            } catch {
                // If refresh fails, check if we had a stored token or fallback gracefully
                if (isMounted) {
                    clearStoredTokens();
                    setToken("");
                    setUser(null);
                }
            } finally {
                if (isMounted) {
                    setIsLoading(false);
                }
            }
        }

        restoreSession();

        return () => {
            isMounted = false;
        };
    }, []);

    // Login action
    const login = useCallback(async ({ email, password, rememberMe = false }) => {
        setAuthError(null);
        try {
            const res = await apiLogin({
                email,
                password,
                remember_me: rememberMe
            });
            const { access_token, user: userData } = res.data;
            setStoredToken(access_token, rememberMe);
            setToken(access_token);
            setUser(userData);
            return userData;
        } catch (err) {
            const detail =
                err.response?.data?.detail ||
                err.message ||
                "Failed to authenticate. Please check your credentials.";
            setAuthError(detail);
            throw new Error(detail);
        }
    }, []);

    // Register action
    const register = useCallback(async ({ name, email, password }) => {
        setAuthError(null);
        try {
            await apiRegister({ name, email, password });
            // Automatically sign in the user upon successful registration
            const loginRes = await apiLogin({ email, password, remember_me: false });
            const { access_token, user: userData } = loginRes.data;
            setStoredToken(access_token, false);
            setToken(access_token);
            setUser(userData);
            return userData;
        } catch (err) {
            const detail =
                err.response?.data?.detail ||
                err.message ||
                "Registration failed. Please try again.";
            setAuthError(detail);
            throw new Error(detail);
        }
    }, []);

    // Logout action
    const logout = useCallback(async () => {
        try {
            await apiLogout();
        } catch {
            // Best effort logout
        } finally {
            clearStoredTokens();
            setToken("");
            setUser(null);
            setAuthError(null);
        }
    }, []);

    // Forgot password action
    const forgotPassword = useCallback(async (email) => {
        setAuthError(null);
        try {
            const res = await apiForgotPassword(email);
            return res.data;
        } catch (err) {
            const detail =
                err.response?.data?.detail ||
                err.message ||
                "Unable to dispatch password reset request.";
            setAuthError(detail);
            throw new Error(detail);
        }
    }, []);

    // Reset password action
    const resetPassword = useCallback(async (resetToken, newPassword) => {
        setAuthError(null);
        try {
            const res = await apiResetPassword(resetToken, newPassword);
            return res.data;
        } catch (err) {
            const detail =
                err.response?.data?.detail ||
                err.message ||
                "Unable to reset password. The link may have expired.";
            setAuthError(detail);
            throw new Error(detail);
        }
    }, []);

    // OAuth callback exchange action
    const handleOAuthCallback = useCallback(async (provider, { code, state, error, error_description }) => {
        setAuthError(null);
        try {
            const res = await apiOAuthCallback(provider, { code, state, error, error_description });
            const { access_token, user: userData } = res.data;
            setStoredToken(access_token, true);
            setToken(access_token);
            setUser(userData);
            return userData;
        } catch (err) {
            const detail =
                err.response?.data?.detail ||
                err.message ||
                `Failed to complete ${provider} authentication.`;
            setAuthError(detail);
            throw new Error(detail);
        }
    }, []);

    const uploadAvatar = useCallback(async (avatarDataUrl) => {
        const res = await apiUpdateUserAvatar(avatarDataUrl);
        if (res.data) {
            setUser(res.data);
        }
        return res.data;
    }, []);

    const removeAvatar = useCallback(async () => {
        const res = await apiDeleteUserAvatar();
        if (res.data) {
            setUser(res.data);
        }
        return res.data;
    }, []);

    const value = {
        user,
        token,
        isAuthenticated: Boolean(token && user),
        isLoading,
        authError,
        clearAuthError: () => setAuthError(null),
        login,
        register,
        logout,
        forgotPassword,
        resetPassword,
        handleOAuthCallback,
        uploadAvatar,
        removeAvatar
    };

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}

