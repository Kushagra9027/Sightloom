import axios from "axios";

// Base API URL configuration
// In browser environments with Vite dev server (e.g. port 5173/5174), empty baseURL uses Vite's proxy,
// ensuring requests to /auth, /datasets, /ai are routed through the local dev server.
// This completely avoids IPv6 (::1) vs IPv4 (127.0.0.1) resolution issues on Windows,
// eliminates cross-origin restrictions, and guarantees seamless cookie handling.
export const getApiBaseUrl = () => {
    if (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) {
        return import.meta.env.VITE_API_URL;
    }
    if (typeof window !== "undefined") {
        if (window.location.port && window.location.port !== "8000") {
            return "";
        }
        // In production builds served on port 80/443, route through the reverse proxy (/api)
        if (typeof import.meta !== "undefined" && import.meta.env?.PROD) {
            return "/api";
        }
    }
    return "http://127.0.0.1:8000";
};

const API_BASE_URL = getApiBaseUrl();

const API = axios.create({
    baseURL: API_BASE_URL,
    timeout: 45000,
    withCredentials: true // Crucial for HttpOnly refresh token cookie delivery
});

// Helper to retrieve currently stored token (with backward compatibility)
export const getStoredToken = () => {
    return (
        sessionStorage.getItem("sightloom_token") ||
        localStorage.getItem("sightloom_token") ||
        sessionStorage.getItem("datavyn_token") ||
        localStorage.getItem("datavyn_token") ||
        ""
    );
};

// Helper to set stored token (always clears the other storage so a stale token can never shadow the fresh one)
export const setStoredToken = (token, persist = false) => {
    if (persist) {
        localStorage.setItem("sightloom_token", token);
        sessionStorage.removeItem("sightloom_token");
    } else {
        sessionStorage.setItem("sightloom_token", token);
        localStorage.removeItem("sightloom_token");
    }
    localStorage.removeItem("datavyn_token");
    sessionStorage.removeItem("datavyn_token");
};

// Helper to clear stored tokens
export const clearStoredTokens = () => {
    sessionStorage.removeItem("sightloom_token");
    localStorage.removeItem("sightloom_token");
    sessionStorage.removeItem("datavyn_token");
    localStorage.removeItem("datavyn_token");
};

// Attach JWT automatically to outgoing requests
API.interceptors.request.use((config) => {
    if (config._freshToken) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${config._freshToken}`;
        return config;
    }
    const token = getStoredToken();
    if (token) {
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

// Response interceptor with single-flight 401 silent token refresh + multi-tab sync
let refreshPromise = null;
const authChannel =
    typeof window !== "undefined" && typeof window.BroadcastChannel !== "undefined"
        ? new window.BroadcastChannel("sightloom_auth")
        : null;

if (authChannel) {
    authChannel.onmessage = (event) => {
        const msg = event?.data;
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "TOKEN_REFRESHED" && msg.token) {
            setStoredToken(msg.token, Boolean(msg.persist));
        } else if (msg.type === "LOGOUT") {
            clearStoredTokens();
        }
    };
}

const broadcastAuth = (payload) => {
    try {
        authChannel?.postMessage(payload);
    } catch {
        // Ignore BroadcastChannel errors in restricted contexts
    }
};

const runSingleFlightRefresh = () => {
    if (!refreshPromise) {
        const refreshUrl = API_BASE_URL ? `${API_BASE_URL}/auth/refresh` : "/auth/refresh";
        const attemptRefresh = async () => {
            try {
                return await axios.post(refreshUrl, {}, { withCredentials: true });
            } catch (err) {
                const status = err?.response?.status;
                if (!err?.response || [502, 503, 504].includes(status)) {
                    await new Promise((r) => setTimeout(r, 550));
                    return await axios.post(refreshUrl, {}, { withCredentials: true });
                }
                throw err;
            }
        };

        refreshPromise = attemptRefresh()
            .then((refreshRes) => {
                const newToken = refreshRes.data?.access_token;
                if (!newToken) throw new Error("No access token returned by refresh");
                const persist = Boolean(
                    localStorage.getItem("sightloom_token") || localStorage.getItem("datavyn_token")
                );
                setStoredToken(newToken, persist);
                broadcastAuth({ type: "TOKEN_REFRESHED", token: newToken, persist });
                return newToken;
            })
            .catch((err) => {
                const status = err?.response?.status;
                // Only clear tokens on explicit auth rejection (401/403), preserving session during backend restarts
                if (status === 401 || status === 403) {
                    clearStoredTokens();
                    broadcastAuth({ type: "LOGOUT" });
                }
                throw err;
            })
            .finally(() => {
                refreshPromise = null;
            });
    }
    return refreshPromise;
};

API.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        if (!originalRequest) {
            return Promise.reject(error);
        }

        // Auto-retry idempotent requests only (GET/HEAD/OPTIONS) on transient network/gateway errors.
        // Never retry POST/PUT/PATCH/DELETE and never fall back to http://127.0.0.1:8000 in production.
        const method = String(originalRequest.method || "get").toLowerCase();
        const isIdempotent = method === "get" || method === "head" || method === "options";
        const isTransientError =
            error.code === "ERR_NETWORK" ||
            error.code === "ECONNREFUSED" ||
            !error.response ||
            [502, 503, 504].includes(error.response?.status);

        const retryCount = originalRequest._retryCount || 0;
        if (isIdempotent && isTransientError && retryCount < 2) {
            originalRequest._retryCount = retryCount + 1;
            const delayMs = 400 * Math.pow(2, retryCount);
            await new Promise((r) => setTimeout(r, delayMs));
            return API(originalRequest);
        }

        // Skip refresh attempts for auth routes or already retried requests
        const isAuthRoute =
            originalRequest.url?.includes("/auth/login") ||
            originalRequest.url?.includes("/auth/refresh") ||
            originalRequest.url?.includes("/auth/register");

        if (error.response?.status === 401 && !originalRequest._retry && !isAuthRoute) {
            originalRequest._retry = true;
            try {
                const newToken = await runSingleFlightRefresh();
                originalRequest._freshToken = newToken;
                originalRequest.headers = originalRequest.headers || {};
                originalRequest.headers.Authorization = `Bearer ${newToken}`;
                return API(originalRequest);
            } catch (refreshErr) {
                return Promise.reject(refreshErr);
            }
        }

        return Promise.reject(error);
    }
);

// -----------------------------------------------------------------------------
// Authentication Endpoints
// -----------------------------------------------------------------------------
export const loginUser = (credentials) => API.post("/auth/login", credentials);
export const registerUser = (userData) => API.post("/auth/register", userData);
export const refreshSession = () => API.post("/auth/refresh");
export const logoutUser = () => API.post("/auth/logout");
export const forgotPassword = (email) => API.post("/auth/forgot-password", { email });
export const resetPassword = (token, newPassword) =>
    API.post("/auth/reset-password", { token, new_password: newPassword });
export const getOAuthProviders = () => API.get("/auth/oauth/providers");
export const getOAuthAuthorizeUrl = (provider) => API.get(`/auth/oauth/${provider}/authorize`);
export const exchangeOAuthCode = (provider, data) => API.post(`/auth/oauth/${provider}/callback`, data);
export const getUserActivitySummary = (tz) => {
    const userTz = tz || (typeof Intl !== "undefined" && Intl.DateTimeFormat ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC");
    return API.get(`/auth/activity/summary?tz=${encodeURIComponent(userTz)}`);
};

// -----------------------------------------------------------------------------
// Datasets & Core Analytics
// -----------------------------------------------------------------------------
export const getDatasets = () => API.get("/datasets/");
export const getDatasetProfile = (datasetId, config = {}) => API.get(`/datasets/${datasetId}/profile`, config);
export const getDatasetAdvancedEda = (datasetId, config = {}) => API.get(`/datasets/${datasetId}/advanced-eda`, config);

// -----------------------------------------------------------------------------
// Phase D1 & D2 Statistical Insights and Gemini AI Intelligence
// -----------------------------------------------------------------------------
export const getDatasetInsights = (datasetId, config = {}) => API.get(`/datasets/${datasetId}/insights`, config);
export const getDatasetAiInsights = (datasetId, config = {}) => API.get(`/datasets/${datasetId}/ai-insights`, config);
export const getDatasetAiSummary = (datasetId) => API.get(`/datasets/${datasetId}/ai-summary`);
export const getDatasetAiExplanations = (datasetId) => API.get(`/datasets/${datasetId}/ai-explanations`);
export const getDatasetAiRecommendations = (datasetId) => API.get(`/datasets/${datasetId}/ai-recommendations`);

// -----------------------------------------------------------------------------
// Universal AI Analytics Intelligence Engine
// -----------------------------------------------------------------------------
export const getDatasetUniversalIntelligence = (datasetId, config = {}) =>
    API.get(`/datasets/${datasetId}/intelligence`, config);
export const getDatasetIntelligenceOverview = (datasetId, config = {}) =>
    API.get(`/datasets/${datasetId}/intelligence/overview`, config);
export const getDatasetIntelligenceFindings = (datasetId, config = {}) =>
    API.get(`/datasets/${datasetId}/intelligence/findings`, config);
export const getDatasetIntelligenceRecommendations = (datasetId, config = {}) =>
    API.get(`/datasets/${datasetId}/intelligence/recommendations`, config);
export const getDatasetIntelligenceInvestigations = (datasetId, config = {}) =>
    API.get(`/datasets/${datasetId}/intelligence/investigations`, config);
export const getDatasetIntelligenceDashboard = (datasetId, config = {}) =>
    API.get(`/datasets/${datasetId}/intelligence/dashboard`, config);
export const regenerateDatasetIntelligence = (datasetId, config = {}) =>
    API.post(`/datasets/${datasetId}/intelligence/regenerate`, null, config);

// -----------------------------------------------------------------------------
// Phase D4 Ask Sightloom Conversational Analytics
// -----------------------------------------------------------------------------
export const getChatConversations = (datasetId) => API.get(`/datasets/${datasetId}/chat/conversations`);
export const createChatConversation = (datasetId, title = "New Conversation") =>
    API.post(`/datasets/${datasetId}/chat/conversations`, { title });
export const getChatConversation = (datasetId, conversationId) =>
    API.get(`/datasets/${datasetId}/chat/conversations/${conversationId}`);
export const sendChatMessage = (datasetId, conversationId, content) =>
    API.post(`/datasets/${datasetId}/chat/conversations/${conversationId}/messages`, { content });
export const renameChatConversation = (datasetId, conversationId, title) =>
    API.patch(`/datasets/${datasetId}/chat/conversations/${conversationId}`, { title });
export const deleteChatConversation = (datasetId, conversationId) =>
    API.delete(`/datasets/${datasetId}/chat/conversations/${conversationId}`);
export const getAiProvidersStatus = () => API.get("/ai/providers/status");

// -----------------------------------------------------------------------------
// Phase D5 Predictive Intelligence (Feasibility, Training Jobs, Inference & Models)
// -----------------------------------------------------------------------------
export const getPredictionFeasibility = (datasetId) =>
    API.get(`/datasets/${datasetId}/predictions/feasibility`);
export const createPredictionJob = (datasetId, data) =>
    API.post(`/datasets/${datasetId}/predictions/jobs`, data);
export const getPredictionJobs = (datasetId) =>
    API.get(`/datasets/${datasetId}/predictions/jobs`);
export const getPredictionJob = (datasetId, jobId) =>
    API.get(`/datasets/${datasetId}/predictions/jobs/${jobId}`);
export const getPredictionJobResults = (datasetId, jobId) =>
    API.get(`/datasets/${datasetId}/predictions/jobs/${jobId}/results`);
export const getPredictionModels = (datasetId) =>
    API.get(`/datasets/${datasetId}/predictions/models`);
export const runPredictionInference = (datasetId, jobId, inputs) =>
    API.post(`/datasets/${datasetId}/predictions/jobs/${jobId}/predict`, { inputs });

// -----------------------------------------------------------------------------
// Phase E: Universal Dataset Explorations Engine & Filtering with Client-side LRU Cache
// -----------------------------------------------------------------------------
const _EXPLORATION_CLIENT_CACHE = new Map();
const CLIENT_CACHE_TTL_MS = 60 * 1000;

export const invalidateClientQueryCache = (datasetId = null) => {
    if (datasetId == null) {
        _EXPLORATION_CLIENT_CACHE.clear();
    } else {
        const prefix = `ds_${datasetId}_`;
        for (const k of _EXPLORATION_CLIENT_CACHE.keys()) {
            if (k.startsWith(prefix)) {
                _EXPLORATION_CLIENT_CACHE.delete(k);
            }
        }
    }
};

export const queryDatasetExploration = async (datasetId, payload) => {
    const key = `ds_${datasetId}_${JSON.stringify(payload || {})}`;
    const now = Date.now();

    if (_EXPLORATION_CLIENT_CACHE.has(key)) {
        const cached = _EXPLORATION_CLIENT_CACHE.get(key);
        if (now - cached.timestamp < CLIENT_CACHE_TTL_MS) {
            return Promise.resolve(cached.response);
        }
        _EXPLORATION_CLIENT_CACHE.delete(key);
    }

    const res = await API.post(`/datasets/${datasetId}/explore/query`, payload);
    if (_EXPLORATION_CLIENT_CACHE.size >= 120) {
        const oldestKey = _EXPLORATION_CLIENT_CACHE.keys().next().value;
        _EXPLORATION_CLIENT_CACHE.delete(oldestKey);
    }
    _EXPLORATION_CLIENT_CACHE.set(key, { timestamp: now, response: res });
    return res;
};

export const getDatasetFilters = (datasetId) =>
    API.get(`/datasets/${datasetId}/filters`);
export const getDatasetOverrides = (datasetId) =>
    API.get(`/datasets/${datasetId}/overrides`);
export const updateDatasetOverrides = (datasetId, patch) => {
    invalidateClientQueryCache(datasetId);
    return API.patch(`/datasets/${datasetId}/overrides`, patch);
};
export const getDatasetUnderstanding = (datasetId) =>
    API.get(`/datasets/${datasetId}/understanding`);
export const analyzeFilteredDataset = (datasetId, filters) =>
    API.post(`/datasets/${datasetId}/analyze`, { filters });
export const exportFilteredDataset = (datasetId, filterSpec = {}) => {
    const payload = Array.isArray(filterSpec)
        ? { filters: {}, conditions: filterSpec, filter_logic: "AND" }
        : {
              filters: filterSpec.filters || {},
              filter_logic: filterSpec.filterLogic || "AND",
              conditions: filterSpec.conditions || []
          };
    return API.post(`/datasets/${datasetId}/export`, payload, { responseType: "blob" });
};

export const getUserPreferences = () => API.get("/auth/preferences");
export const updateUserPreferences = (payload) => API.put("/auth/preferences", payload);
export const updateUserProfile = (name) => API.put("/auth/profile", { name });
export const changeUserPassword = (current_password, new_password) =>
    API.post("/auth/change-password", { current_password, new_password });
export const deleteMyAccount = () => API.delete("/auth/me");
export const getBillingPlan = () => API.get("/billing/plan");
export const getBillingUsage = () => API.get("/billing/usage");
export const getAllPredictionJobs = (workspaceId = null) =>
    API.get("/predictions/jobs", { params: workspaceId ? { workspace_id: workspaceId } : {} });
export const updateUserAvatar = (avatarDataUrl) => API.put("/auth/avatar", { avatar_data_url: avatarDataUrl });
export const deleteUserAvatar = () => API.delete("/auth/avatar");
export const formatApiError = (err, fallback = "Something went wrong. Please try again.") => {
    const detail = err?.response?.data?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail) && detail.length > 0) {
        const first = detail[0];
        if (typeof first === "string") return first;
        if (first?.msg) return String(first.msg);
    }
    if (detail && typeof detail === "object") {
        if (typeof detail.message === "string" && detail.message.trim()) return detail.message;
        const code = String(detail.code || "");
        if (code === "PLAN_LIMIT_DATASETS") {
            const planName = detail.plan ? `${String(detail.plan).charAt(0).toUpperCase()}${String(detail.plan).slice(1)}` : "Current";
            return `${planName} plan limit reached (${detail.used ?? "?"}/${detail.limit ?? "?"} datasets). Delete an old dataset or upgrade your plan to upload more.`;
        }
        if (code === "EXPORT_FORMAT_NOT_INCLUDED") {
            return `${String(detail.format || "This").toUpperCase()} export isn't included on your current plan. Upgrade to unlock it.`;
        }
        if (code.startsWith("PLAN_LIMIT_")) {
            const resource = code.replace("PLAN_LIMIT_", "").toLowerCase().replace(/_/g, " ");
            return `Plan limit reached (${detail.used ?? "?"}/${detail.limit ?? "?"} ${resource}). Upgrade your plan to continue.`;
        }
        if (typeof detail.error === "string" && detail.error.trim()) return detail.error;
    }
    if (typeof err?.response?.data?.message === "string" && err.response.data.message.trim()) {
        return err.response.data.message;
    }
    if (typeof err?.message === "string" && err.message.trim() && !/status code/i.test(err.message)) {
        return err.message;
    }
    return fallback;
};

export const uploadDataset = (workspaceId, formData, onUploadProgress) =>
    API.post(`/datasets/upload/${workspaceId}`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
        onUploadProgress
    });

export const loadSampleDataset = (workspaceId) =>
    API.post(`/datasets/sample/${workspaceId}`);

export default API;
