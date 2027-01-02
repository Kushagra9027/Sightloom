import React, { Suspense, useEffect, useState, useCallback, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import API, {
    getDatasets,
    getDatasetProfile,
    getDatasetAdvancedEda,
    getDatasetInsights,
    getDatasetAiInsights,
    getPredictionJobs,
    getUserActivitySummary,
    loadSampleDataset,
    formatApiError
} from "../services/api";
import { useAuth } from "../context/AuthContext";
import SectionErrorBoundary from "../components/common/SectionErrorBoundary";
import lazyWithRetry from "../utils/lazyWithRetry";

import Sidebar from "../components/dashboard/Sidebar";
import DashboardHeader from "../components/dashboard/DashboardHeader";
import Modal from "../components/common/Modal";

// Lazy-loaded heavy workspace tabs to keep initial dashboard bundle fast and modular
const WorkspaceOverview = lazyWithRetry(() => import("../components/dashboard/WorkspaceOverview"));
const MyDatasetsView = lazyWithRetry(() => import("../components/dashboard/MyDatasetsView"));
const RecentActivityView = lazyWithRetry(() => import("../components/dashboard/RecentActivityView"));
const WorkspaceSettingsView = lazyWithRetry(() => import("../components/dashboard/WorkspaceSettingsView"));
const DatasetUpload = lazyWithRetry(() => import("../components/DatasetUpload"));
const AskDatavynWorkspace = lazyWithRetry(() => import("../components/chat/AskDatavynWorkspace"));
const PredictiveWorkspace = lazyWithRetry(() => import("../components/dashboard/PredictiveWorkspace"));
const ExplorationsWorkspace = lazyWithRetry(() => import("../components/explorations/ExplorationsWorkspace"));
const FirstTimeOnboarding = lazyWithRetry(() => import("../components/onboarding/FirstTimeOnboarding"));

function WorkspaceFallback({ label = "Loading workspace..." }) {
    return (
        <div className="min-h-[360px] rounded-3xl border border-neutral-200/70 dark:border-white/[0.06] bg-white/60 dark:bg-[#080A0E]/70 backdrop-blur-xl flex flex-col items-center justify-center gap-3 p-8 text-xs text-neutral-500 dark:text-[#9CA3AF]">
            <div className="w-6 h-6 rounded-full border-2 border-neutral-300 dark:border-white/15 border-t-sky-500 animate-spin" />
            <span className="font-mono tracking-wide">{label}</span>
        </div>
    );
}

// Preserves compatibility references: DatasetOverview, ExecutiveSummary, InsightsSection, RecommendationSection, AnalyticsCharts, AnomalyDiagnostics

export default function Dashboard() {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, token, isAuthenticated, logout, saveOnboardingProfile } = useAuth();
    const [onboardingHolding, setOnboardingHolding] = useState(false);

    const isFirstTimeUser = Boolean(
        isAuthenticated &&
            user &&
            user.onboarding_completed !== true &&
            (typeof window === "undefined" || localStorage.getItem(`sightloom_onboarding_${user.id}`) !== "1")
    );
    const showOnboarding = Boolean(isAuthenticated && user && (isFirstTimeUser || onboardingHolding));

    const handleCompleteOnboarding = useCallback(
        async (profileData) => {
            setOnboardingHolding(true);
            try {
                if (typeof window !== "undefined" && user?.id) {
                    localStorage.setItem(`sightloom_onboarding_${user.id}`, "1");
                }
                await saveOnboardingProfile(profileData);
            } catch {
                // Keep workspace accessible even on offline/transient save error
            }
            setTimeout(() => {
                setOnboardingHolding(false);
            }, 380);
        },
        [saveOnboardingProfile, user?.id]
    );

    // -------------------------------------------------------------------------
    // Dashboard Navigation & Core State
    // -------------------------------------------------------------------------
    const [activeTab, setActiveTab] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get("tab") || "overview";
    });
    const [pendingAskQuestion, setPendingAskQuestion] = useState("");
    const [datasets, setDatasets] = useState([]);
    const [selectedId, setSelectedId] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        const urlDs = params.get("dataset");
        if (urlDs) return urlDs;
        const stored = sessionStorage.getItem("sightloom_selected_dataset_id");
        return stored || "";
    });
    const [uploadModalOpen, setUploadModalOpen] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

    // Real Prediction Jobs Tracking
    const [predictionJobs, setPredictionJobs] = useState([]);
    // Real Activity & Login Streak Summary
    const [activitySummary, setActivitySummary] = useState(null);

    // Data States for Selected Dataset
    const [profile, setProfile] = useState(null);
    const [advancedEda, setAdvancedEda] = useState(null);
    const [insightsData, setInsightsData] = useState(null);
    const [aiData, setAiData] = useState(null);
    const detailsAbortRef = React.useRef(null);

    // Loading & Error States
    const [loadingStats, setLoadingStats] = useState(false);
    const [loadingAi, setLoadingAi] = useState(false);
    const [profileProgress, setProfileProgress] = useState(null);
    const [loadingSample, setLoadingSample] = useState(false);
    const [error, setError] = useState("");

    // Active Dataset Object
    const activeDataset = useMemo(() => {
        return datasets.find((d) => String(d.id) === String(selectedId)) || null;
    }, [datasets, selectedId]);

    const [isExitingToAuth, setIsExitingToAuth] = useState(false);

    // Smooth transition from landing/dashboard to authentication screens
    const handleNavigateToAuth = useCallback((targetUrl = "/login") => {
        const prefersReducedMotion = typeof window !== "undefined" &&
            window.matchMedia &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        if (prefersReducedMotion) {
            navigate(targetUrl);
            return;
        }

        setIsExitingToAuth(true);
        setTimeout(() => {
            navigate(targetUrl, { state: { fromLanding: true } });
        }, 220);
    }, [navigate]);

    // Handle Upload Gating for Unauthenticated Users
    const handleOpenUpload = useCallback(() => {
        if (!isAuthenticated) {
            handleNavigateToAuth("/login?redirect=upload");
            return;
        }
        setUploadModalOpen(true);
    }, [isAuthenticated, handleNavigateToAuth]);

    // Redirect to OAuth callback if provider returned to root / with code & state
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get("code") && params.get("state")) {
            navigate(`/oauth/callback?${params.toString()}`, { replace: true });
        }
    }, [location.search, navigate]);

    // Auto-open upload modal if returned from login with ?openUpload=true
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get("openUpload") === "true") {
            if (isAuthenticated) {
                setUploadModalOpen(true);
                // Clean up only openUpload parameter from address bar (preserve palette, dataset, tab)
                params.delete("openUpload");
                const qs = params.toString();
                window.history.replaceState({}, document.title, qs ? `${location.pathname}?${qs}` : location.pathname);
            }
        }
    }, [location, isAuthenticated]);

    // -------------------------------------------------------------------------
    // Initial Datasets & Activity Summary Fetch
    // -------------------------------------------------------------------------
    const loadActivitySummary = useCallback(async () => {
        if (!isAuthenticated) return;
        try {
            const res = await getUserActivitySummary();
            if (res?.data) {
                setActivitySummary(res.data);
            }
        } catch (err) {
            console.warn("Failed to load user activity summary:", err);
        }
    }, [isAuthenticated]);

    const loadDatasets = useCallback(async () => {
        setError("");
        try {
            const res = await getDatasets();
            const list = res.data || [];
            setDatasets(list);

            // Fetch prediction jobs for real statistics if any datasets exist
            if (list.length > 0) {
                try {
                    const jobsRes = await getPredictionJobs(list[0].id);
                    if (Array.isArray(jobsRes.data)) {
                        setPredictionJobs(jobsRes.data);
                    }
                } catch {
                    // Prediction jobs endpoint gracefully handles empty or new datasets
                }
            }
        } catch (err) {
            console.error("Failed to load datasets:", err);
            // If 401 and not authenticated, we keep datasets empty
            if (err.response?.status !== 401) {
                setError(formatApiError(err, "Unable to retrieve datasets. Check your connection."));
            }
        }
    }, []);

    useEffect(() => {
        loadDatasets();
        loadActivitySummary();
    }, [token, isAuthenticated, loadDatasets, loadActivitySummary]);

    // -------------------------------------------------------------------------
    // Load Dataset Details (Loaded only when a dataset is opened or selected)
    // -------------------------------------------------------------------------
    const fetchDatasetDetails = useCallback(async (datasetId, refresh = false) => {
        if (detailsAbortRef.current) {
            detailsAbortRef.current.abort();
        }
        if (!datasetId) {
            setProfile(null);
            setAdvancedEda(null);
            setInsightsData(null);
            setAiData(null);
            return { ok: false };
        }

        const controller = new AbortController();
        detailsAbortRef.current = controller;

        setError("");
        if (!refresh) {
            setProfile(null);
            setAdvancedEda(null);
            setInsightsData(null);
            setAiData(null);
        }
        setLoadingStats(true);
        setLoadingAi(true);

        const reqParams = refresh ? { refresh: true } : undefined;
        let coreOk = true;
        let coreErr = null;
        setProfileProgress(null);

        // Core Statistical Pipeline (Profile with large-file background polling -> Advanced EDA -> Deterministic Insights)
        try {
            let profileRes = await getDatasetProfile(datasetId, { signal: controller.signal, params: reqParams });
            let pollCount = 0;
            while (
                !controller.signal.aborted &&
                (profileRes.data?.status === "running" || profileRes.data?.status === "pending") &&
                !profileRes.data?.overview &&
                pollCount < 90
            ) {
                setProfileProgress({
                    progress: Number(profileRes.data?.progress ?? 15),
                    stage: profileRes.data?.stage || "Profiling dataset..."
                });
                await new Promise((resolve) => setTimeout(resolve, 850));
                if (controller.signal.aborted) return { ok: false, aborted: true };
                profileRes = await getDatasetProfile(datasetId, { signal: controller.signal });
                pollCount += 1;
            }
            if (controller.signal.aborted) return { ok: false, aborted: true };
            if (profileRes.data?.status === "failed") {
                throw new Error(profileRes.data?.error || "Background dataset profiling failed.");
            }
            setProfile(profileRes.data);
            setProfileProgress(null);

            const [edaRes, insightsRes] = await Promise.all([
                getDatasetAdvancedEda(datasetId, { signal: controller.signal, params: reqParams }),
                getDatasetInsights(datasetId, { signal: controller.signal })
            ]);
            if (controller.signal.aborted) return { ok: false, aborted: true };

            setAdvancedEda(edaRes.data);
            setInsightsData(insightsRes.data);
        } catch (err) {
            setProfileProgress(null);
            if (err?.name === "AbortError" || err?.code === "ERR_CANCELED" || controller.signal.aborted) {
                return { ok: false, aborted: true };
            }
            console.error("Error loading statistical intelligence:", err);
            coreOk = false;
            coreErr = err;
            if (!refresh) {
                setError(formatApiError(err, "Failed to load statistical profile. Please try again."));
            }
        } finally {
            if (!controller.signal.aborted) setLoadingStats(false);
        }

        // Parallel AI Business Insights Pipeline
        try {
            const aiRes = await getDatasetAiInsights(datasetId, { signal: controller.signal });
            if (!controller.signal.aborted) setAiData(aiRes.data);
        } catch (err) {
            if (err?.name === "AbortError" || err?.code === "ERR_CANCELED" || controller.signal.aborted) {
                return { ok: coreOk, error: coreErr };
            }
            console.warn("AI intelligence temporarily unavailable or offline:", err);
            if (!refresh) {
                setAiData({
                    status: "unavailable",
                    executive_summary: null,
                    actionable_recommendations: [],
                    column_explanations: {},
                    dataset_name: "",
                    model_used: "fallback"
                });
            }
        } finally {
            if (!controller.signal.aborted) setLoadingAi(false);
        }

        return { ok: coreOk, error: coreErr };
    }, []);

    useEffect(() => {
        if (selectedId) {
            fetchDatasetDetails(selectedId);
        }
    }, [selectedId, fetchDatasetDetails]);

    // Explicit user action to open a dataset -> routes to Explorations
    const handleSelectDataset = useCallback((id) => {
        const cleanId = id ? String(id) : "";
        setSelectedId(cleanId);
        if (cleanId) {
            sessionStorage.setItem("sightloom_selected_dataset_id", cleanId);
        } else {
            sessionStorage.removeItem("sightloom_selected_dataset_id");
        }
        const params = new URLSearchParams(window.location.search);
        if (cleanId) {
            params.set("dataset", cleanId);
        } else {
            params.delete("dataset");
        }
        window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
    }, []);

    const handleTabChange = useCallback((tab) => {
        setActiveTab(tab);
        const params = new URLSearchParams(window.location.search);
        params.set("tab", tab);
        if (selectedId) {
            params.set("dataset", selectedId);
        }
        window.history.replaceState({}, "", `${window.location.pathname}?${params.toString()}`);
    }, [selectedId]);

    const handleOpenDataset = useCallback((id) => {
        handleSelectDataset(id);
        handleTabChange("explorations");
    }, [handleSelectDataset, handleTabChange]);

    // Quick action: Explore Data
    const handleExploreDataAction = useCallback(() => {
        if (!selectedId && datasets.length > 0) {
            handleSelectDataset(String(datasets[0].id));
        }
        handleTabChange("explorations");
    }, [selectedId, datasets, handleSelectDataset, handleTabChange]);

    // Disconnect / Sign out session -> returns to Public Landing Page per Section 5
    const handleDisconnect = async () => {
        await logout();
        setDatasets([]);
        setSelectedId("");
        sessionStorage.removeItem("sightloom_selected_dataset_id");
        setProfile(null);
        setAdvancedEda(null);
        setInsightsData(null);
        setAiData(null);
        navigate("/");
    };

    const handleUploadSuccess = async (newDataset) => {
        setUploadModalOpen(false);
        await loadDatasets();
        await loadActivitySummary();
        if (newDataset?.id) {
            const newId = String(newDataset.id);
            handleSelectDataset(newId);
            handleTabChange("explorations");
        }
    };

    const handleLoadSampleDataset = useCallback(async () => {
        if (!isAuthenticated) {
            handleNavigateToAuth("/login");
            return;
        }
        setLoadingSample(true);
        setError("");
        try {
            const wsRes = await API.get("/workspaces/");
            const wsList = Array.isArray(wsRes.data) ? wsRes.data : [];
            if (wsList.length === 0) {
                throw new Error("No workspace available for sample dataset.");
            }
            const sampleRes = await loadSampleDataset(wsList[0].id);
            await handleUploadSuccess(sampleRes.data);
        } catch (err) {
            setError(formatApiError(err, "Unable to load the sample dataset right now."));
        } finally {
            setLoadingSample(false);
        }
    }, [isAuthenticated, handleNavigateToAuth, handleUploadSuccess]);

    const isAskTab = activeTab === "ask-sightloom" || activeTab === "ask-datavyn";

    // Full-screen obsidian onboarding experience strictly on first visit (nothing visible underneath)
    if (showOnboarding) {
        return (
            <Suspense fallback={<WorkspaceFallback label="Preparing onboarding..." />}>
                <FirstTimeOnboarding user={user} onComplete={handleCompleteOnboarding} />
            </Suspense>
        );
    }

    return (
        <div className={`relative flex h-full h-screen h-[100dvh] w-full overflow-hidden bg-transparent text-neutral-900 dark:text-[#F7F8FA] font-sans antialiased selection:bg-blue-500/30 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] animate-landing-enter ${isExitingToAuth
            ? "opacity-0 scale-[0.985] -translate-y-2 pointer-events-none"
            : "opacity-100"
            }`}>
            {/* Dynamic Obsidian Atmosphere Wash (flows gently behind translucent surfaces) */}
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
                <div className="obsidian-mesh-a absolute -top-28 left-[16%] h-[420px] w-[540px] rounded-full bg-sky-500/[0.06] dark:bg-sky-500/[0.075] blur-[120px]" />
                <div className="obsidian-mesh-b absolute top-[32%] right-[-4%] h-[380px] w-[480px] rounded-full bg-indigo-500/[0.05] dark:bg-violet-500/[0.065] blur-[130px]" />
                <div className="obsidian-mesh-a absolute bottom-[-10%] left-[38%] h-[340px] w-[460px] rounded-full bg-emerald-500/[0.04] dark:bg-emerald-500/[0.045] blur-[125px]" />
            </div>

            {/* Subtle Dotted Canvas Mesh (Explorations view only) */}
            {activeTab === "explorations" && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
                    style={{
                        backgroundImage:
                            "radial-gradient(rgba(148, 163, 184, 0.10) 1px, transparent 1px)",
                        backgroundSize: "24px 24px",
                        maskImage: "radial-gradient(ellipse 85% 75% at 55% 30%, black 35%, transparent 100%)"
                    }}
                />
            )}
            {/* Sidebar (Full Viewport Height, Sticky, Self-Contained) */}
            <Sidebar
                activeTab={activeTab}
                onTabChange={handleTabChange}
                datasetCount={datasets.length}
                datasets={datasets}
                selectedDatasetId={selectedId}
                onSelectDataset={handleSelectDataset}
                onOpenUpload={handleOpenUpload}
                insightsCount={insightsData?.insights_count || 0}
                mobileOpen={mobileMenuOpen}
                onCloseMobile={() => setMobileMenuOpen(false)}
                isCollapsed={sidebarCollapsed}
                onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            />

            {/* Main Content Area (Independent scroll container) */}
            <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
                {/* Header (Pinned at top) */}
                <DashboardHeader
                    activeTab={activeTab}
                    onTabChange={handleTabChange}
                    datasets={datasets}
                    predictionJobs={predictionJobs}
                    onSelectDataset={handleOpenDataset}
                    onRefresh={() => selectedId && fetchDatasetDetails(selectedId)}
                    loading={loadingStats || loadingAi}
                    datasetName={activeDataset?.original_filename || activeDataset?.name}
                    user={user}
                    isAuthenticated={isAuthenticated}
                    onSignOut={handleDisconnect}
                    onSignIn={() => handleNavigateToAuth("/login")}
                    onOpenMobileMenu={() => setMobileMenuOpen(true)}
                />

                {/* Body Content (Independently scrollable viewport, or edge-to-edge studio for Ask Sightloom) */}
                <main
                    style={{ scrollPaddingTop: isAskTab ? "0px" : "var(--chrome-h, 112px)" }}
                    className={
                        isAskTab
                            ? "flex-1 min-h-0 flex flex-col overflow-hidden p-0 overscroll-contain"
                            : `flex-1 overflow-y-auto no-scrollbar min-h-0 px-4 sm:px-6 md:px-8 pb-6 sm:pb-8 overscroll-contain ${
                                  activeTab === "explorations" || activeTab === "explorer" ? "pt-0" : "pt-4 sm:pt-6 md:pt-8"
                              }`
                    }
                >
                    {isAskTab ? (
                        <div key="ask-sightloom" className="page-disperse-in flex-1 min-h-0 flex flex-col">
                        <SectionErrorBoundary label="Ask Sightloom" resetKey={`ask-${selectedId}`}>
                            <Suspense fallback={<WorkspaceFallback label="Loading Ask Sightloom..." />}>
                                <AskDatavynWorkspace
                                    embedded
                                    user={user}
                                    datasets={datasets}
                                    selectedDatasetId={selectedId || (datasets.length > 0 ? String(datasets[0].id) : "")}
                                    onSelectDataset={handleSelectDataset}
                                    onBackToDashboard={() => setActiveTab("overview")}
                                    onNavigateExplorations={() => handleTabChange("explorations")}
                                    onOpenUpload={handleOpenUpload}
                                    initialProfile={profile}
                                    initialQuestion={pendingAskQuestion}
                                    onConsumeInitialQuestion={() => setPendingAskQuestion("")}
                                />
                            </Suspense>
                        </SectionErrorBoundary>
                        </div>
                    ) : (
                    <div key={activeTab} className="page-disperse-in max-w-7xl w-full mx-auto space-y-6">
                        {/* Error Alert */}
                        {error && (
                            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-4 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <svg className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
                                    </svg>
                                    <span>{error}</span>
                                </div>
                                <button
                                    onClick={() => selectedId && fetchDatasetDetails(selectedId)}
                                    className="underline font-semibold hover:text-black dark:hover:text-white cursor-pointer ml-3"
                                >
                                    Retry
                                </button>
                            </div>
                        )}

                        {/* Unauthenticated Guest Banner */}
                        {!isAuthenticated && (
                            <div className="rounded-2xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/70 dark:bg-blue-950/20 p-4 flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <span className="flex h-2 w-2 rounded-full bg-blue-500 animate-ping" />
                                    <p className="text-xs text-neutral-700 dark:text-blue-200 font-medium">
                                        You are exploring in demo mode. Sign in to upload custom datasets and persist models.
                                    </p>
                                </div>
                                <button
                                    onClick={() => handleNavigateToAuth("/login")}
                                    className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 shadow-sm cursor-pointer"
                                >
                                    Sign In
                                </button>
                            </div>
                        )}

                        <Suspense fallback={<WorkspaceFallback />}>
                        {/* ------------------------------------------------------------- */}
                        {/* TAB 1: WORKSPACE OVERVIEW (Kaggle x Sightloom x Antigravity)  */}
                        {/* ------------------------------------------------------------- */}
                        {activeTab === "overview" && (
                            <SectionErrorBoundary label="Workspace Overview" resetKey={activeTab}>
                                <WorkspaceOverview
                                    userName={user?.name}
                                    datasets={datasets}
                                    predictionJobs={predictionJobs}
                                    activitySummary={activitySummary}
                                    onOpenUpload={handleOpenUpload}
                                    onLoadSample={handleLoadSampleDataset}
                                    loadingSample={loadingSample}
                                    onOpenDataset={handleOpenDataset}
                                    onExploreData={handleExploreDataAction}
                                    onNavigateAskSightloom={() => setActiveTab("ask-sightloom")}
                                    onNavigatePredictions={() => setActiveTab("predictions")}
                                    onViewAllDatasets={() => setActiveTab("my-datasets")}
                                    onViewAllActivity={() => setActiveTab("activity")}
                                />
                            </SectionErrorBoundary>
                        )}

                        {/* ------------------------------------------------------------- */}
                        {/* TAB 2: MY DATASETS VIEW                                       */}
                        {/* ------------------------------------------------------------- */}
                        {(activeTab === "my-datasets" || activeTab === "datasets") && (
                            <SectionErrorBoundary label="My Datasets" resetKey={activeTab}>
                                <MyDatasetsView
                                    datasets={datasets}
                                    onOpenUpload={handleOpenUpload}
                                    onOpenDataset={handleOpenDataset}
                                    onExploreDataset={handleOpenDataset}
                                    onAskSightloom={() => setActiveTab("ask-sightloom")}
                                    onPredictDataset={() => setActiveTab("predictions")}
                                />
                            </SectionErrorBoundary>
                        )}

                        {/* ------------------------------------------------------------- */}
                        {/* TAB 3: EXPLORATIONS (Dataset Analytical Workspace)           */}
                        {/* ------------------------------------------------------------- */}
                        {(activeTab === "explorations" || activeTab === "explorer") && (
                            <SectionErrorBoundary label="Explorations" resetKey={`${activeTab}-${selectedId}`}>
                                <ExplorationsWorkspace
                                    datasets={datasets}
                                    selectedId={selectedId}
                                    onSelectDataset={handleSelectDataset}
                                    profile={profile}
                                    advancedEda={advancedEda}
                                    insightsData={insightsData}
                                    loading={loadingStats}
                                    profileProgress={profileProgress}
                                    onRefresh={(refresh = true) => selectedId && fetchDatasetDetails(selectedId, refresh)}
                                    onOpenUpload={handleOpenUpload}
                                    onAskFollowUp={(q) => {
                                        setPendingAskQuestion(q || "");
                                        handleTabChange("ask-sightloom");
                                    }}
                                />
                            </SectionErrorBoundary>
                        )}

                        {/* ------------------------------------------------------------- */}
                        {/* TAB 4: PREDICTIVE STUDIO                                      */}
                        {/* ------------------------------------------------------------- */}
                        {activeTab === "predictions" && (
                            <SectionErrorBoundary label="Predictive Studio" resetKey={`${activeTab}-${selectedId}`}>
                                <PredictiveWorkspace
                                    datasetId={selectedId || (datasets.length > 0 ? String(datasets[0].id) : "")}
                                    datasetName={activeDataset?.original_filename || activeDataset?.name || (datasets[0]?.original_filename || datasets[0]?.name)}
                                    profile={profile}
                                    datasets={datasets}
                                    onSelectDataset={handleSelectDataset}
                                />
                            </SectionErrorBoundary>
                        )}

                        {/* ------------------------------------------------------------- */}
                        {/* TAB 5: RECENT ACTIVITY                                        */}
                        {/* ------------------------------------------------------------- */}
                        {activeTab === "activity" && (
                            <SectionErrorBoundary label="Recent Activity" resetKey={activeTab}>
                                <RecentActivityView
                                    datasets={datasets}
                                    predictionJobs={predictionJobs}
                                    onOpenDataset={handleOpenDataset}
                                />
                            </SectionErrorBoundary>
                        )}

                        {/* ------------------------------------------------------------- */}
                        {/* TAB 6: SETTINGS                                               */}
                        {/* ------------------------------------------------------------- */}
                        {activeTab === "settings" && (
                            <SectionErrorBoundary label="Workspace Settings" resetKey={activeTab}>
                                <WorkspaceSettingsView
                                    user={user}
                                    datasets={datasets}
                                    onDisconnect={handleDisconnect}
                                />
                            </SectionErrorBoundary>
                        )}
                        </Suspense>
                    </div>
                    )}
                </main>
            </div>

            {/* Upload Modal */}
            <Modal
                isOpen={uploadModalOpen}
                onClose={() => setUploadModalOpen(false)}
                title="Upload Dataset"
                description="Upload CSV, TSV, XLSX, XLS, JSON, or Parquet datasets up to 100 MB. Parsed non-destructively."
                maxWidth="max-w-xl"
            >
                <Suspense fallback={<WorkspaceFallback label="Loading uploader..." />}>
                    <DatasetUpload onUploaded={handleUploadSuccess} />
                </Suspense>
            </Modal>
        </div>
    );
}
