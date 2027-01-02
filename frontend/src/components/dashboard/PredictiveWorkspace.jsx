import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import GlassSelect from "../common/GlassSelect";
import { usePalette } from "../../context/PaletteContext";
import {
    ResponsiveContainer,
    BarChart,
    Bar,
    XAxis,
    YAxis,
    Tooltip,
    Cell,
    CartesianGrid,
} from "recharts";
import {
    Sparkles,
    BrainCircuit,
    TrendingUp,
    ShieldCheck,
    AlertCircle,
    Play,
    CheckCircle2,
    Loader2,
    Layers,
    Activity,
    ArrowRight,
    RefreshCw,
    Clock,
    Target,
    SlidersHorizontal,
    Database,
    Check,
    Lock,
    Award,
    BarChart3,
} from "lucide-react";
import {
    getPredictionFeasibility,
    createPredictionJob,
    getPredictionJob,
    getPredictionJobResults,
    getPredictionModels,
    runPredictionInference,
    formatApiError,
} from "../../services/api";

const GLASS_CARD =
    "relative overflow-hidden rounded-2xl border border-white/75 dark:border-white/[0.085] bg-white/80 dark:bg-[#080A0E]/76 backdrop-blur-2xl shadow-[0_8px_30px_rgba(0,0,0,0.04),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.07)]";

// Module-level cache so switching back to a dataset is instant (0ms)
const _FEASIBILITY_CACHE = new Map();
const _MODELS_CACHE = new Map();

const OBJECTIVE_META = {
    regression: {
        label: "Continuous Regression",
        shortLabel: "Regression",
        hint: "Numeric target values",
        icon: TrendingUp,
        accentText: "text-neutral-950 dark:text-white",
        accentBorder: "border-neutral-900/25 bg-neutral-900/[0.04] dark:border-white/[0.24] dark:bg-white/[0.07]",
    },
    classification: {
        label: "Classification",
        shortLabel: "Classification",
        hint: "Categorical / class labels",
        icon: ShieldCheck,
        accentText: "text-neutral-950 dark:text-white",
        accentBorder: "border-neutral-900/25 bg-neutral-900/[0.04] dark:border-white/[0.24] dark:bg-white/[0.07]",
    },
    time_series: {
        label: "Time-Series Forecasting",
        shortLabel: "Time Series",
        hint: "Future values over time",
        icon: Clock,
        accentText: "text-neutral-950 dark:text-white",
        accentBorder: "border-neutral-900/25 bg-neutral-900/[0.04] dark:border-white/[0.24] dark:bg-white/[0.07]",
    },
};

const THINKING_CYCLE = [
    { Icon: Clock, label: "Queued for training" },
    { Icon: Database, label: "Inspecting dataset" },
    { Icon: SlidersHorizontal, label: "Preparing features" },
    { Icon: Activity, label: "Fitting candidate models" },
    { Icon: BarChart3, label: "Evaluating scores" },
    { Icon: Sparkles, label: "Finalizing winner" },
];

function getStageMeta(rawStage) {
    const s = String(rawStage || "queued").toLowerCase();
    if (s.includes("load") || s.includes("validat") || s.includes("feas")) {
        return { Icon: Database, label: "Inspecting dataset schema" };
    }
    if (s.includes("prep") || s.includes("split") || s.includes("encod")) {
        return { Icon: SlidersHorizontal, label: "Preparing features & folds" };
    }
    if (s.includes("train") || s.includes("fit") || s.includes("run")) {
        return { Icon: Activity, label: "Evaluating candidate models" };
    }
    if (s.includes("eval") || s.includes("select") || s.includes("score")) {
        return { Icon: BarChart3, label: "Comparing validation scores" };
    }
    if (s.includes("save") || s.includes("persis") || s.includes("final")) {
        return { Icon: CheckCircle2, label: "Saving verified model" };
    }
    return { Icon: Clock, label: "Queued for training" };
}

export default function PredictiveWorkspace({
    datasetId,
    datasetName,
    profile,
    datasets = [],
    onSelectDataset,
}) {
    const { activeTokens } = usePalette();
    const spectrumPalette = useMemo(
        () =>
            activeTokens?.categorical?.length >= 4
                ? activeTokens.categorical
                : ["#38bdf8", "#818cf8", "#a78bfa", "#34d399", "#fbbf24", "#f472b6"],
        [activeTokens]
    );
    const [cycleIdx, setCycleIdx] = useState(0);
    const [feasibility, setFeasibility] = useState(null);
    const [loadingFeasibility, setLoadingFeasibility] = useState(false);
    const [feasibilityError, setFeasibilityError] = useState("");

    const [selectedTarget, setSelectedTarget] = useState("");
    const [selectedObjective, setSelectedObjective] = useState("regression");
    const [selectedFeatures, setSelectedFeatures] = useState([]);
    const [timeColumn, setTimeColumn] = useState("");

    const [activeJob, setActiveJob] = useState(null);
    const [activeJobResults, setActiveJobResults] = useState(null);
    const [isTraining, setIsTraining] = useState(false);
    const [trainingError, setTrainingError] = useState("");

    const [inferenceInputs, setInferenceInputs] = useState({});
    const [inferenceResult, setInferenceResult] = useState(null);
    const [isInferencing, setIsInferencing] = useState(false);
    const [inferenceError, setInferenceError] = useState("");

    const [models, setModels] = useState([]);
    const [loadingModels, setLoadingModels] = useState(false);
    const [modelsError, setModelsError] = useState("");

    const pollTimerRef = useRef(null);
    const activeReqRef = useRef(0);

    useEffect(() => {
        if (!isTraining) {
            setCycleIdx(0);
            return;
        }
        const id = setInterval(() => {
            setCycleIdx((prev) => (prev + 1) % THINKING_CYCLE.length);
        }, 1200);
        return () => clearInterval(id);
    }, [isTraining]);

    const clearPollTimer = useCallback(() => {
        if (pollTimerRef.current) {
            clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
        }
    }, []);

    useEffect(() => () => clearPollTimer(), [clearPollTimer]);

    useEffect(() => {
        clearPollTimer();
        setSelectedTarget("");
        setSelectedFeatures([]);
        setTimeColumn("");
        setActiveJob(null);
        setActiveJobResults(null);
        setInferenceResult(null);
        setInferenceInputs({});
        setTrainingError("");
        setInferenceError("");
        setFeasibilityError("");
    }, [datasetId, clearPollTimer]);

    // Always prefer the exact column names returned by `feasibility` (which loads
    // the dataset identically to `create_prediction_job`), so headerless files like
    // `adult.csv` (`col_1..col_N` vs raw first row `'39'`) never mismatch.
    const columnsList = useMemo(() => {
        if (feasibility?.eligible_features?.length || feasibility?.candidate_targets?.length) {
            const set = new Set([
                ...(feasibility.candidate_targets || []).map((t) => t.column_name),
                ...(feasibility.eligible_features || []),
            ]);
            return Array.from(set);
        }
        if (profile?.columns?.length) {
            return profile.columns.map((c) => c.column);
        }
        return [];
    }, [profile, feasibility]);

    const candidateMap = useMemo(() => {
        const map = new Map();
        (feasibility?.candidate_targets || []).forEach((c) => {
            if (c?.column_name) map.set(c.column_name, c);
        });
        return map;
    }, [feasibility]);

    const selectedCandidate = useMemo(() => candidateMap.get(selectedTarget) || null, [candidateMap, selectedTarget]);

    const temporalCols = useMemo(() => {
        const list = (profile?.columns || [])
            .filter((c) => {
                const st = String(c.semantic_type || "").toLowerCase();
                const dt = String(c.data_type || "").toLowerCase();
                return st === "datetime" || st === "temporal" || st === "date" || dt.includes("date") || dt.includes("time");
            })
            .map((c) => c.column);
        if (feasibility?.temporal_diagnostics?.time_column && !list.includes(feasibility.temporal_diagnostics.time_column)) {
            list.unshift(feasibility.temporal_diagnostics.time_column);
        }
        return list;
    }, [profile, feasibility]);

    // Determine which objectives are genuinely unlocked vs locked for the selected target
    const objectiveAvailability = useMemo(() => {
        const trackMap = {
            regression: feasibility?.regression_feasibility,
            classification: feasibility?.classification_feasibility,
            time_series: feasibility?.time_series_feasibility,
        };
        const supportedByTarget = selectedCandidate?.supported_objectives || null;
        const semType = String(selectedCandidate?.semantic_type || "").toLowerCase();

        const evaluate = (objKey) => {
            const track = trackMap[objKey];
            if (track && track.is_suitable === false) {
                return {
                    allowed: false,
                    reason: track.rejection_reasons?.[0] || "Not suitable for this dataset",
                    track,
                };
            }
            if (selectedTarget && supportedByTarget && supportedByTarget.length > 0) {
                if (!supportedByTarget.includes(objKey)) {
                    const reason =
                        objKey === "regression"
                            ? `Categorical column (${semType || "text"}) — use Classification`
                            : objKey === "classification"
                              ? `Continuous numeric column — use Regression`
                              : temporalCols.length === 0
                                ? "Requires a date/time column"
                                : "Not supported for this target";
                    return { allowed: false, reason, track };
                }
            } else if (selectedTarget && objKey === "time_series" && temporalCols.length === 0) {
                return { allowed: false, reason: "Requires a date/time column", track };
            }
            return { allowed: true, reason: "", track };
        };

        return {
            regression: evaluate("regression"),
            classification: evaluate("classification"),
            time_series: evaluate("time_series"),
        };
    }, [feasibility, selectedCandidate, selectedTarget, temporalCols.length]);

    // If current objective becomes locked for the newly selected target, auto-switch to an allowed one
    useEffect(() => {
        if (objectiveAvailability[selectedObjective]?.allowed) return;
        const preferred = selectedCandidate?.recommended_objective;
        if (preferred && objectiveAvailability[preferred]?.allowed) {
            setSelectedObjective(preferred);
            return;
        }
        const firstAllowed = ["regression", "classification", "time_series"].find(
            (k) => objectiveAvailability[k]?.allowed
        );
        if (firstAllowed) {
            setSelectedObjective(firstAllowed);
        }
    }, [objectiveAvailability, selectedObjective, selectedCandidate]);

    const fetchModels = useCallback(async (force = false) => {
        if (!datasetId) return;
        const key = String(datasetId);
        if (!force && _MODELS_CACHE.has(key)) {
            setModels(_MODELS_CACHE.get(key));
            return;
        }
        setLoadingModels(true);
        setModelsError("");
        try {
            const res = await getPredictionModels(datasetId);
            const list = Array.isArray(res.data) ? res.data : res.data?.models || [];
            _MODELS_CACHE.set(key, list);
            setModels(list);
        } catch (err) {
            const detail = err.response?.data?.detail;
            setModelsError(
                typeof detail === "string"
                    ? detail
                    : "Unable to load persisted models for this dataset."
            );
            setModels([]);
        } finally {
            setLoadingModels(false);
        }
    }, [datasetId]);

    const applyFeasibilityData = useCallback((data) => {
        setFeasibility(data);
        const candidates = data?.candidate_targets || data?.recommended_targets || [];
        if (candidates.length > 0) {
            const validCols = new Set([
                ...candidates.map((t) => t.column_name || t.column),
                ...(data?.eligible_features || []),
            ]);
            setSelectedTarget((prev) => {
                if (prev && validCols.has(prev)) return prev;
                return candidates[0].column_name || candidates[0].column;
            });
            const firstObj = candidates[0].recommended_objective || candidates[0].suggested_objective || "regression";
            setSelectedObjective((prev) => prev || firstObj);
        }
        if (data?.temporal_diagnostics?.time_column) {
            setTimeColumn((prev) => prev || data.temporal_diagnostics.time_column);
        }
    }, []);

    const fetchFeasibility = useCallback(async (force = false) => {
        if (!datasetId) return;
        const key = String(datasetId);
        const reqId = ++activeReqRef.current;

        if (!force && _FEASIBILITY_CACHE.has(key)) {
            setFeasibilityError("");
            setLoadingFeasibility(false);
            applyFeasibilityData(_FEASIBILITY_CACHE.get(key));
            return;
        }

        setLoadingFeasibility(true);
        setFeasibilityError("");
        try {
            const res = await getPredictionFeasibility(datasetId);
            if (reqId !== activeReqRef.current) return; // Discard stale response from previous dataset
            _FEASIBILITY_CACHE.set(key, res.data);
            applyFeasibilityData(res.data);
        } catch (err) {
            if (reqId !== activeReqRef.current) return;
            setFeasibilityError(
                formatApiError(err, "Failed to evaluate prediction feasibility for this dataset.")
            );
        } finally {
            if (reqId === activeReqRef.current) {
                setLoadingFeasibility(false);
            }
        }
    }, [datasetId, applyFeasibilityData]);

    useEffect(() => {
        if (!datasetId) return;
        fetchFeasibility();
        fetchModels();
    }, [datasetId, fetchFeasibility, fetchModels]);

    useEffect(() => {
        if (!selectedTarget || columnsList.length === 0) return;
        setTrainingError("");
        const eligible = feasibility?.eligible_features?.length
            ? feasibility.eligible_features.filter((c) => c !== selectedTarget)
            : columnsList.filter((c) => c !== selectedTarget);
        setSelectedFeatures(eligible);
    }, [selectedTarget, columnsList, feasibility]);

    const handleToggleFeature = (col) => {
        setSelectedFeatures((prev) =>
            prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
        );
    };

    const pollJobStatus = useCallback(
        (jobId) => {
            clearPollTimer();
            pollTimerRef.current = setInterval(async () => {
                try {
                    const res = await getPredictionJob(datasetId, jobId);
                    const job = res.data;
                    setActiveJob(job);

                    if (job.status === "COMPLETED") {
                        clearPollTimer();
                        setIsTraining(false);
                        const resultsRes = await getPredictionJobResults(datasetId, jobId);
                        setActiveJobResults(resultsRes.data);
                        fetchModels(true);
                    } else if (job.status === "FAILED" || job.status === "CANCELLED") {
                        clearPollTimer();
                        setIsTraining(false);
                        setTrainingError(job.error_message || "Model training pipeline failed.");
                    }
                } catch (err) {
                    clearPollTimer();
                    setIsTraining(false);
                    setTrainingError(formatApiError(err, "Lost connection while polling training status."));
                }
            }, 1500);
        },
        [datasetId, clearPollTimer, fetchModels]
    );

    const handleStartTraining = async (e) => {
        e.preventDefault();
        if (!datasetId) {
            setTrainingError("Please select a dataset first.");
            return;
        }
        if (!selectedTarget) {
            setTrainingError("Please select a target variable to predict.");
            return;
        }
        if (!objectiveAvailability[selectedObjective]?.allowed) {
            setTrainingError(
                objectiveAvailability[selectedObjective]?.reason ||
                    "Selected modeling objective is locked for this target column."
            );
            return;
        }
        if (selectedObjective !== "time_series" && selectedFeatures.length === 0) {
            setTrainingError("Please select at least one predictor feature.");
            return;
        }
        if (selectedObjective === "time_series" && !timeColumn) {
            setTrainingError("Please select a date/time column for time-series forecasting.");
            return;
        }

        setTrainingError("");
        setInferenceError("");
        setIsTraining(true);
        setActiveJob(null);
        setActiveJobResults(null);
        setInferenceResult(null);

        try {
            const payload = {
                objective: selectedObjective,
                target_column: selectedTarget,
                features: selectedObjective === "time_series" ? [] : selectedFeatures,
                time_column: selectedObjective === "time_series" ? timeColumn || null : null,
            };
            const res = await createPredictionJob(datasetId, payload);
            setActiveJob(res.data);
            pollJobStatus(res.data.id);
        } catch (err) {
            const detail = err.response?.data?.detail;
            setTrainingError(
                typeof detail === "string"
                    ? detail
                    : Array.isArray(detail)
                      ? detail.map((d) => d.msg).join(", ")
                      : "Failed to start model training job."
            );
            setIsTraining(false);
        }
    };

    const handleRunInference = async (e) => {
        e.preventDefault();
        if (!activeJob?.id) return;

        setIsInferencing(true);
        setInferenceError("");
        setInferenceResult(null);

        try {
            const parsedRow = {};
            Object.entries(inferenceInputs).forEach(([k, v]) => {
                if (v === "" || v == null) return;
                const num = Number(v);
                parsedRow[k] = Number.isNaN(num) ? v : num;
            });
            const payload = selectedObjective === "time_series" ? [] : [parsedRow];
            const res = await runPredictionInference(datasetId, activeJob.id, payload);
            setInferenceResult(res.data);
        } catch (err) {
            const detail = err.response?.data?.detail;
            setInferenceError(
                typeof detail === "string"
                    ? detail
                    : "Inference execution failed. Check input values and try again."
            );
        } finally {
            setIsInferencing(false);
        }
    };

    const isReadyToTrain =
        Boolean(selectedTarget) &&
        Boolean(objectiveAvailability[selectedObjective]?.allowed) &&
        (selectedObjective === "time_series" ? Boolean(timeColumn) : selectedFeatures.length > 0) &&
        !isTraining;

    return (
        <div className="space-y-6 pb-10">
            {/* Hero Header with Ambient Glow & Smart Objective Locking */}
            <div className={`${GLASS_CARD} p-5 sm:p-6`}>
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-gradient-to-br from-sky-500/20 via-indigo-500/15 to-violet-500/10 blur-3xl"
                />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                        <BrainCircuit
                            className={`w-8 h-8 shrink-0 mt-0.5 text-sky-500 dark:text-[#38BDF8] drop-shadow-[0_0_14px_rgba(56,189,248,0.4)] transition-all duration-300 hover:scale-110 hover:rotate-3 cursor-default ${
                                isTraining ? "animate-pulse" : ""
                            }`}
                            strokeWidth={1.9}
                        />
                        <div>
                            <div className="flex items-center gap-2.5 flex-wrap">
                                <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.025em] text-neutral-950 dark:text-white">
                                    Predictive Studio
                                </h1>
                                <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 dark:bg-white/[0.07] border border-neutral-200 dark:border-white/[0.12] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-600 dark:text-neutral-300">
                                    AutoML
                                </span>
                            </div>
                            <p className="mt-1 text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 tracking-[-0.005em]">
                                Smart target-locked modeling with live cross-validation charts and calibrated intervals.
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                        {datasets.length > 0 && onSelectDataset && (
                            <div className="min-w-[210px]">
                                <GlassSelect
                                    value={datasetId || ""}
                                    onChange={(e) => onSelectDataset(e.target.value)}
                                    aria-label="Select dataset"
                                    className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] backdrop-blur-md px-3 py-2 text-xs font-medium text-neutral-900 dark:text-white outline-none cursor-pointer"
                                >
                                    {datasets.map((d) => (
                                        <option key={d.id} value={String(d.id)}>
                                            {d.original_filename || d.name}
                                        </option>
                                    ))}
                                </GlassSelect>
                            </div>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                fetchFeasibility(true);
                                fetchModels(true);
                            }}
                            disabled={loadingFeasibility || !datasetId}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] hover:bg-neutral-100 dark:hover:bg-white/[0.08] px-3.5 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 transition cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${loadingFeasibility ? "animate-spin" : ""}`} />
                            <span>Refresh</span>
                        </button>
                    </div>
                </div>

                {/* Single Source of Truth: Minimal Glass Objectives with Live Text Glow */}
                {datasetId && (
                    <div className="relative z-10 mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {["regression", "classification", "time_series"].map((key) => {
                            const meta = OBJECTIVE_META[key];
                            const Icon = meta.icon;
                            const avail = objectiveAvailability[key];
                            const active = selectedObjective === key && avail.allowed;
                            const locked = !avail.allowed;
                            const track = avail.track;

                            return (
                                <button
                                    key={key}
                                    type="button"
                                    disabled={locked}
                                    title={locked ? avail.reason : meta.label}
                                    onClick={() => {
                                        if (!locked) {
                                            setSelectedObjective(key);
                                            setTrainingError("");
                                        }
                                    }}
                                    className={`relative overflow-hidden text-left px-3.5 py-3 rounded-2xl border backdrop-blur-md backdrop-saturate-[1.8] transition-all duration-200 ${
                                        active
                                            ? "border-neutral-400/50 dark:border-white/[0.28] bg-white/25 dark:bg-white/[0.02] shadow-[inset_0_1px_0_rgba(255,255,255,0.85),inset_0_-1px_0_rgba(255,255,255,0.2),0_10px_28px_rgba(0,0,0,0.08)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.42),inset_0_-1px_0_rgba(255,255,255,0.1),0_14px_34px_rgba(0,0,0,0.48)] cursor-pointer"
                                            : locked
                                              ? "border-neutral-300/40 dark:border-white/[0.14] bg-white/10 dark:bg-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] cursor-not-allowed"
                                              : "border-neutral-300/50 dark:border-white/[0.2] bg-white/15 dark:bg-white/[0.01] shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_10px_26px_rgba(0,0,0,0.32)] hover:dark:border-white/[0.3] hover:dark:bg-white/[0.025] cursor-pointer"
                                    }`}
                                >
                                    {/* Crisp clear-glass top specular edge */}
                                    <span
                                        aria-hidden="true"
                                        className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/75 to-transparent"
                                    />
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 flex-1 min-w-0">
                                            <Icon
                                                className={`w-4 h-4 shrink-0 ${
                                                    locked
                                                        ? "text-rose-500/70 dark:text-rose-400/70"
                                                        : "text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.75)]"
                                                }`}
                                            />
                                            <span
                                                className={`text-[13.5px] font-semibold tracking-[-0.01em] truncate ${
                                                    locked
                                                        ? "text-rose-500/75 dark:text-rose-400/75"
                                                        : "live-emerald-text"
                                                }`}
                                            >
                                                {meta.shortLabel}
                                            </span>
                                        </div>

                                        {loadingFeasibility ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin text-neutral-400 shrink-0" />
                                        ) : locked ? (
                                            <Lock
                                                className="w-3.5 h-3.5 text-rose-500/60 dark:text-rose-400/60 shrink-0"
                                                aria-label="Unavailable"
                                            />
                                        ) : (
                                            <span
                                                aria-label="Available"
                                                className="relative flex h-2 w-2 shrink-0"
                                            >
                                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-85" />
                                                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                                            </span>
                                        )}
                                    </div>

                                    <p className="mt-1.5 text-[11.5px] leading-snug text-neutral-500 dark:text-neutral-400 line-clamp-2">
                                        {locked
                                            ? avail.reason
                                            : track?.sample_size
                                              ? `${Number(track.sample_size).toLocaleString()} rows · ${track.eligible_features_count ?? 0} features`
                                              : meta.hint}
                                    </p>
                                </button>
                            );
                        })}
                    </div>
                )}

                {feasibilityError && (
                    <div
                        role="alert"
                        className="relative z-10 mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                    >
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{feasibilityError}</span>
                    </div>
                )}
            </div>

            {!datasetId ? (
                <div className={`${GLASS_CARD} p-12 text-center`}>
                    <Database className="w-8 h-8 mx-auto text-neutral-400 mb-3" />
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                        No dataset selected
                    </h3>
                    <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                        Upload or select a dataset to start training predictive models.
                    </p>
                </div>
            ) : (
                <>
                    {/* Model Training Configuration */}
                    <form onSubmit={handleStartTraining} className={`${GLASS_CARD} p-5 sm:p-6 space-y-5`}>
                        <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-center gap-2.5">
                                <SlidersHorizontal className="w-4 h-4 text-neutral-500 dark:text-neutral-400" />
                                <div>
                                    <h2 className="text-sm sm:text-base font-bold tracking-[-0.015em] text-neutral-950 dark:text-white">
                                        Model Configuration
                                    </h2>
                                    <p className="text-xs text-neutral-500 dark:text-neutral-400">
                                        Active dataset: <span className="font-semibold text-neutral-700 dark:text-neutral-200">{datasetName || `#${datasetId}`}</span>
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="max-w-md">
                            <div className="flex items-center justify-between mb-2">
                                <label className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                                    <Target className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400" />
                                    <span>Target Variable</span>
                                </label>
                                {selectedCandidate?.semantic_type && (
                                    <span className="rounded-full bg-white/[0.06] border border-neutral-200 dark:border-white/[0.1] px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
                                        {selectedCandidate.semantic_type}
                                    </span>
                                )}
                            </div>
                            <GlassSelect
                                value={selectedTarget}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setSelectedTarget(val);
                                    const cand = candidateMap.get(val);
                                    if (cand?.recommended_objective) {
                                        setSelectedObjective(cand.recommended_objective);
                                    }
                                }}
                                className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] backdrop-blur-md px-3.5 py-2.5 text-xs font-medium text-neutral-900 dark:text-white outline-none cursor-pointer"
                            >
                                <option value="">Select target column...</option>
                                {columnsList.map((col) => (
                                    <option key={col} value={col}>
                                        {col}
                                    </option>
                                ))}
                            </GlassSelect>
                        </div>

                        {selectedObjective === "time_series" ? (
                            <div className="max-w-md">
                                <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200 mb-2">
                                    Time Column
                                </label>
                                <GlassSelect
                                    value={timeColumn}
                                    onChange={(e) => setTimeColumn(e.target.value)}
                                    className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] backdrop-blur-md px-3.5 py-2.5 text-xs font-medium text-neutral-900 dark:text-white outline-none cursor-pointer"
                                >
                                    <option value="">Select date/time column...</option>
                                    {(temporalCols.length > 0 ? temporalCols : columnsList).map((col) => (
                                        <option key={col} value={col}>
                                            {col}
                                        </option>
                                    ))}
                                </GlassSelect>
                            </div>
                        ) : (
                            <div>
                                <div className="flex items-center justify-between mb-2.5">
                                    <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                                        Predictor Features{" "}
                                        <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                                            ({selectedFeatures.length} / {columnsList.filter((c) => c !== selectedTarget).length})
                                        </span>
                                    </span>
                                    <div className="flex items-center gap-2 text-[11px] font-semibold">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedFeatures(columnsList.filter((c) => c !== selectedTarget))}
                                            className="text-neutral-700 dark:text-neutral-200 hover:underline cursor-pointer"
                                        >
                                            Select All
                                        </button>
                                        <span className="text-neutral-300 dark:text-white/20">|</span>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedFeatures([])}
                                            className="text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                                        >
                                            Clear
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 p-3 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-neutral-50/70 dark:bg-black/55 backdrop-blur-xl shadow-inner max-h-56 overflow-y-auto">
                                    {columnsList
                                        .filter((c) => c !== selectedTarget)
                                        .map((col) => {
                                            const checked = selectedFeatures.includes(col);
                                            return (
                                                <button
                                                    key={col}
                                                    type="button"
                                                    onClick={() => handleToggleFeature(col)}
                                                    className={`flex items-center gap-2 px-3 py-2 rounded-xl border backdrop-blur-md text-left text-xs transition-all duration-150 cursor-pointer ${
                                                        checked
                                                            ? "border-neutral-900/20 dark:border-white/[0.14] bg-white/90 dark:bg-black/45 dark:hover:bg-white/[0.06] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] text-neutral-950 dark:text-white font-medium"
                                                            : "border-neutral-200/60 dark:border-white/[0.05] bg-white/40 dark:bg-black/25 text-neutral-500 dark:text-neutral-400 hover:border-neutral-300 dark:hover:border-white/[0.12] hover:dark:bg-black/40"
                                                    }`}
                                                >
                                                    <span
                                                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                                                            checked
                                                                ? "bg-sky-500 border-sky-500 text-white"
                                                                : "border-neutral-300 dark:border-white/20 bg-transparent"
                                                        }`}
                                                    >
                                                        {checked && <Check className="w-3 h-3" strokeWidth={3} />}
                                                    </span>
                                                    <span className="truncate">{col}</span>
                                                </button>
                                            );
                                        })}
                                </div>
                            </div>
                        )}

                        {/* Target Leakage Warning (derived columns like total = qty * unit_price) */}
                        {selectedObjective !== "time_series" && (() => {
                            const match = (feasibility?.derived_columns || []).find(
                                (d) =>
                                    d.column === selectedTarget &&
                                    Array.isArray(d.source_columns) &&
                                    d.source_columns.some((sc) => selectedFeatures.includes(sc))
                            );
                            if (!match) return null;
                            const activeSources = match.source_columns.filter((sc) =>
                                selectedFeatures.includes(sc)
                            );
                            return (
                                <div
                                    role="status"
                                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300"
                                >
                                    <div className="flex items-start gap-2 min-w-0">
                                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                        <span>
                                            Possible leakage: <strong>{selectedTarget}</strong> appears derived from{" "}
                                            <code className="font-mono">{match.formula}</code> ({activeSources.join(", ")} selected).
                                        </span>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setSelectedFeatures((prev) =>
                                                prev.filter((c) => !match.source_columns.includes(c))
                                            )
                                        }
                                        className="shrink-0 rounded-lg border border-amber-500/35 px-2.5 py-1 text-[11px] font-semibold hover:bg-amber-500/15 transition cursor-pointer"
                                    >
                                        Exclude
                                    </button>
                                </div>
                            );
                        })()}

                        {trainingError && (
                            <div
                                role="alert"
                                className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                            >
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>{trainingError}</span>
                            </div>
                        )}

                        <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
                            <button
                                type="submit"
                                disabled={!isReadyToTrain}
                                className="inline-flex items-center gap-2 rounded-xl bg-sky-500 hover:bg-sky-400 active:scale-[0.985] text-white px-5 py-2.5 text-xs sm:text-sm font-semibold shadow-[0_4px_12px_-6px_rgba(14,165,233,0.3)] transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:shadow-none"
                            >
                                {isTraining ? (
                                    <>
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                        <span>Training Models...</span>
                                    </>
                                ) : (
                                    <>
                                        <Play className="w-4 h-4 fill-current" />
                                        <span>Train {OBJECTIVE_META[selectedObjective].shortLabel} Models</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </form>

                    {/* Minimal Boxless Dynamic Icon Status */}
                    {isTraining && activeJob && (() => {
                        const pct = Math.min(100, Math.max(0, Number(activeJob.progress_pct ?? 0)));
                        const stage = pct > 5 ? getStageMeta(activeJob.progress_stage || activeJob.status) : THINKING_CYCLE[cycleIdx];
                        const StageIcon = stage.Icon;
                        return (
                            <div className="px-2 py-2 flex items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <StageIcon
                                        key={stage.label}
                                        className="w-5 h-5 shrink-0 text-sky-500 dark:text-[#38BDF8] animate-pulse page-disperse-in"
                                        strokeWidth={2}
                                    />
                                    <span
                                        key={`lbl-${stage.label}`}
                                        className="text-sm font-medium text-neutral-700 dark:text-neutral-200 truncate page-disperse-in"
                                    >
                                        {stage.label}
                                        <span className="inline-block ml-1 animate-pulse text-neutral-400">...</span>
                                    </span>
                                </div>
                                <span className="text-xs font-mono tabular-nums text-neutral-500 dark:text-neutral-400 shrink-0">
                                    {pct}%
                                </span>
                            </div>
                        );
                    })()}

                    {/* Winning Model Results + Live Model Comparison Chart */}
                    {activeJobResults && (() => {
                        const winnerName = activeJobResults.selected_model_name || activeJobResults.winning_model_name || "Trained Model";
                        const candidates = activeJobResults.validation_summary?.candidate_evaluations || activeJobResults.candidate_evaluations || [];
                        const primaryMetricName = activeJobResults.primary_metric_name || activeJobResults.validation_summary?.primary_metric_name || "metric";
                        const winnerCandidate = candidates.find((c) => c.model_name === winnerName) || candidates[0];
                        const winnerScore =
                            winnerCandidate?.aggregate_metrics?.[primaryMetricName] ??
                            winnerCandidate?.primary_metric_value ??
                            activeJobResults.primary_metric_value ??
                            activeJobResults.baseline_primary_metric_value;

                        const lowerIsBetter = ["rmse", "mae", "mape", "mse", "logloss", "log_loss"].includes(
                            String(primaryMetricName).toLowerCase()
                        );
                        const chartData = candidates
                            .map((c) => ({
                                name: c.is_baseline ? `${c.model_name} (Baseline)` : c.model_name,
                                rawName: c.model_name,
                                score: Number(
                                    (c.aggregate_metrics?.[primaryMetricName] ?? c.primary_metric_value ?? 0).toFixed(4)
                                ),
                                isWinner: c.model_name === winnerName,
                                isBaseline: Boolean(c.is_baseline),
                            }))
                            .filter((d) => Number.isFinite(d.score))
                            .sort((a, b) => (lowerIsBetter ? a.score - b.score : b.score - a.score));

                        const featureImportances = Array.isArray(activeJobResults.feature_importances)
                            ? activeJobResults.feature_importances.slice(0, 8)
                            : [];
                        const maxImp = featureImportances.reduce(
                            (acc, item) => Math.max(acc, Math.abs(Number(item.importance_score || 0))),
                            0
                        ) || 1;

                        return (
                            <div className={`${GLASS_CARD} p-5 sm:p-6 space-y-6`}>
                                <div className="flex items-center justify-between gap-3 pb-4 border-b border-neutral-200/70 dark:border-white/[0.08] flex-wrap">
                                    <div className="flex items-center gap-3">
                                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 dark:text-emerald-300">
                                            <Award className="w-5 h-5" />
                                        </div>
                                        <div>
                                            <h3 className="text-base font-bold tracking-[-0.015em] text-neutral-950 dark:text-white">
                                                {winnerName}
                                            </h3>
                                            <p className="text-xs text-neutral-600 dark:text-neutral-400">
                                                Best cross-validated{" "}
                                                <strong className="uppercase text-neutral-900 dark:text-white">
                                                    {primaryMetricName}
                                                </strong>{" "}
                                                ·{" "}
                                                <span className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-300">
                                                    {typeof winnerScore === "number" ? winnerScore.toFixed(4) : "—"}
                                                </span>
                                            </p>
                                        </div>
                                    </div>
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                        <span>Champion Model</span>
                                    </span>
                                </div>

                                {/* Live Model Score Visual Chart */}
                                {chartData.length > 0 && (
                                    <div className="rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-black/25 p-4">
                                        <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400 mb-3">
                                            Live Model Score Comparison ({primaryMetricName})
                                        </div>
                                        <div className="h-56 w-full">
                                            <ResponsiveContainer width="100%" height="100%">
                                                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 4 }}>
                                                    <defs>
                                                        {chartData.map((entry, i) => {
                                                            const col = spectrumPalette[i % spectrumPalette.length];
                                                            return (
                                                                <linearGradient
                                                                    key={`grad-${i}`}
                                                                    id={`pred-spectrum-${i}`}
                                                                    x1="0"
                                                                    y1="0"
                                                                    x2="0"
                                                                    y2="1"
                                                                >
                                                                    <stop offset="0%" stopColor={col} stopOpacity={entry.isWinner ? 1 : 0.85} />
                                                                    <stop offset="100%" stopColor={col} stopOpacity={entry.isWinner ? 0.35 : 0.16} />
                                                                </linearGradient>
                                                            );
                                                        })}
                                                    </defs>
                                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" vertical={false} />
                                                    <XAxis
                                                        dataKey="name"
                                                        tick={{ fill: "#94a3b8", fontSize: 11 }}
                                                        axisLine={false}
                                                        tickLine={false}
                                                    />
                                                    <YAxis
                                                        tick={{ fill: "#94a3b8", fontSize: 11 }}
                                                        axisLine={false}
                                                        tickLine={false}
                                                    />
                                                    <Tooltip
                                                        cursor={{ fill: "rgba(255,255,255,0.04)" }}
                                                        contentStyle={{
                                                            backgroundColor: "rgba(11,14,20,0.92)",
                                                            border: "1px solid rgba(255,255,255,0.12)",
                                                            borderRadius: "12px",
                                                            fontSize: "12px",
                                                            color: "#f8fafc",
                                                            backdropFilter: "blur(12px)",
                                                        }}
                                                    />
                                                    <Bar
                                                        dataKey="score"
                                                        radius={[10, 10, 0, 0]}
                                                        maxBarSize={54}
                                                        isAnimationActive
                                                        animationDuration={750}
                                                        animationEasing="ease-out"
                                                    >
                                                        {chartData.map((entry, i) => (
                                                            <Cell
                                                                key={`cell-${i}`}
                                                                fill={`url(#pred-spectrum-${i})`}
                                                                stroke={spectrumPalette[i % spectrumPalette.length]}
                                                                strokeOpacity={entry.isWinner ? 0.9 : 0.35}
                                                                strokeWidth={entry.isWinner ? 1.5 : 1}
                                                            />
                                                        ))}
                                                    </Bar>
                                                </BarChart>
                                            </ResponsiveContainer>
                                        </div>
                                    </div>
                                )}

                                {/* Feature Importance (top drivers, normalised to 100%) */}
                                {featureImportances.length > 0 && (() => {
                                    const rawTotal = featureImportances.reduce(
                                        (acc, item) => acc + Math.abs(Number(item.importance_score || 0)),
                                        0
                                    ) || 1;
                                    const rawMethod = String(featureImportances[0]?.method || "importance").replace(/_/g, " ");
                                    const methodLabel = rawMethod.charAt(0).toUpperCase() + rawMethod.slice(1);
                                    return (
                                        <div className="rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-black/25 p-4 space-y-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-neutral-500 dark:text-neutral-400">
                                                    Top Feature Drivers
                                                </div>
                                                <span className="text-[10px] font-mono text-neutral-400 dark:text-neutral-500">
                                                    Share of 100% &middot; {methodLabel}
                                                </span>
                                            </div>
                                            <div className="space-y-2">
                                                {featureImportances.map((fi) => {
                                                    const rawVal = Math.abs(Number(fi.importance_score || 0));
                                                    const pctVal = rawTotal > 95 && rawTotal < 105 ? rawVal : (rawVal / rawTotal) * 100;
                                                    const widthPct = Math.max(4, Math.min(100, (rawVal / maxImp) * 100));
                                                    return (
                                                        <div key={fi.feature_name} className="space-y-1">
                                                            <div className="flex items-center justify-between text-[11px]">
                                                                <span className="font-medium text-neutral-800 dark:text-neutral-200 truncate">
                                                                    {fi.feature_name}
                                                                </span>
                                                                <span className="font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                                                                    {pctVal.toFixed(1)}%
                                                                </span>
                                                            </div>
                                                            <div className="h-1.5 w-full rounded-full bg-neutral-200/70 dark:bg-white/[0.08] overflow-hidden">
                                                                <div
                                                                    className="h-full rounded-full bg-sky-500/80 dark:bg-[#38BDF8]"
                                                                    style={{ width: `${widthPct}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                })()}

                                {/* Sample Prediction + Interval Range Visual */}
                                <div className="pt-4 border-t border-neutral-200/70 dark:border-white/[0.08]">
                                    <h4 className="text-sm font-bold text-neutral-950 dark:text-white mb-1">
                                        Run Live Prediction
                                    </h4>
                                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
                                        Test real values to forecast <span className="font-semibold text-neutral-800 dark:text-neutral-200">{selectedTarget}</span>.
                                    </p>

                                    <form onSubmit={handleRunInference} className="space-y-4">
                                        {selectedObjective !== "time_series" && (
                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                                {selectedFeatures.slice(0, 8).map((feat) => {
                                                    const colMeta = (profile?.columns || []).find((c) => c.column === feat);
                                                    const sem = String(colMeta?.semantic_type || "").toLowerCase();
                                                    const dtype = String(colMeta?.data_type || "").toLowerCase();
                                                    const isNum = sem === "numeric" || dtype.includes("int") || dtype.includes("float");
                                                    const isDate = sem === "datetime" || sem === "temporal" || sem === "date" || dtype.includes("date");
                                                    const catChoices =
                                                        !isNum && !isDate && Array.isArray(colMeta?.top_values) && colMeta.top_values.length > 0 && colMeta.top_values.length <= 25
                                                            ? colMeta.top_values.map((tv) => String(tv.value))
                                                            : null;
                                                    return (
                                                        <div key={feat}>
                                                            <label className="block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300 truncate mb-1">
                                                                {feat}
                                                            </label>
                                                            {catChoices ? (
                                                                <GlassSelect
                                                                    value={inferenceInputs[feat] || ""}
                                                                    onChange={(e) =>
                                                                        setInferenceInputs({ ...inferenceInputs, [feat]: e.target.value })
                                                                    }
                                                                    className="w-full rounded-lg border border-neutral-200 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none"
                                                                >
                                                                    <option value="">Select...</option>
                                                                    {catChoices.map((ch) => (
                                                                        <option key={ch} value={ch}>
                                                                            {ch}
                                                                        </option>
                                                                    ))}
                                                                </GlassSelect>
                                                            ) : (
                                                                <input
                                                                    type={isDate ? "date" : isNum ? "number" : "text"}
                                                                    step={isNum ? "any" : undefined}
                                                                    value={inferenceInputs[feat] || ""}
                                                                    onChange={(e) =>
                                                                        setInferenceInputs({ ...inferenceInputs, [feat]: e.target.value })
                                                                    }
                                                                    placeholder={isNum ? "e.g. 0" : isDate ? "YYYY-MM-DD" : "Value..."}
                                                                    className="w-full rounded-lg border border-neutral-200 dark:border-white/[0.1] bg-white/70 dark:bg-white/[0.04] px-3 py-2 text-xs text-neutral-900 dark:text-white outline-none focus:border-sky-500/60"
                                                                />
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {inferenceError && (
                                            <div
                                                role="alert"
                                                className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                                            >
                                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                                <span>{inferenceError}</span>
                                            </div>
                                        )}

                                        <button
                                            type="submit"
                                            disabled={isInferencing}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-4 py-2 text-xs font-semibold hover:opacity-90 transition cursor-pointer disabled:opacity-50"
                                        >
                                            {isInferencing ? (
                                                <>
                                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                                    <span>Predicting...</span>
                                                </>
                                            ) : (
                                                <>
                                                    <span>Generate Prediction</span>
                                                    <ArrowRight className="w-3.5 h-3.5" />
                                                </>
                                            )}
                                        </button>

                                        {inferenceResult && (() => {
                                            const firstPred = Array.isArray(inferenceResult.predictions)
                                                ? inferenceResult.predictions[0]
                                                : inferenceResult.predicted_value;
                                            const pi = inferenceResult.prediction_intervals;
                                            const lo95 = pi?.confidence_95_lower?.[0] ?? inferenceResult.uncertainty_lower;
                                            const hi95 = pi?.confidence_95_upper?.[0] ?? inferenceResult.uncertainty_upper;
                                            const lo80 = pi?.confidence_80_lower?.[0];
                                            const hi80 = pi?.confidence_80_upper?.[0];
                                            const hasRange = typeof firstPred === "number" && lo95 != null && hi95 != null && hi95 > lo95;
                                            const span = hasRange ? hi95 - lo95 : 1;
                                            const predPct = hasRange ? Math.min(100, Math.max(0, ((firstPred - lo95) / span) * 100)) : 50;
                                            const lo80Pct = hasRange && lo80 != null ? Math.max(0, ((lo80 - lo95) / span) * 100) : 20;
                                            const hi80Pct = hasRange && hi80 != null ? Math.min(100, ((hi80 - lo95) / span) * 100) : 80;

                                            return (
                                                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] space-y-3">
                                                    <div className="flex items-baseline justify-between gap-2 flex-wrap">
                                                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                                            Predicted {selectedTarget}
                                                        </span>
                                                        <span className="text-xl font-bold font-mono tabular-nums text-neutral-950 dark:text-white">
                                                            {typeof firstPred === "number" ? firstPred.toFixed(4) : String(firstPred ?? "—")}
                                                        </span>
                                                    </div>

                                                    {hasRange && (
                                                        <div className="space-y-1.5">
                                                            <div className="relative h-2.5 w-full rounded-full bg-emerald-500/15">
                                                                <div
                                                                    className="absolute top-0 bottom-0 rounded-full bg-emerald-500/40"
                                                                    style={{ left: `${lo80Pct}%`, width: `${Math.max(2, hi80Pct - lo80Pct)}%` }}
                                                                />
                                                                <div
                                                                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 h-4 w-4 rounded-full bg-emerald-400 border-2 border-[#0B0E14] shadow-[0_0_12px_rgba(16,185,129,0.7)]"
                                                                    style={{ left: `${predPct}%` }}
                                                                />
                                                            </div>
                                                            <div className="flex items-center justify-between text-[10.5px] font-mono tabular-nums text-neutral-500 dark:text-emerald-200/70">
                                                                <span>{Number(lo95).toFixed(2)} (95% low)</span>
                                                                <span>{Number(hi95).toFixed(2)} (95% high)</span>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}
                                    </form>
                                </div>
                            </div>
                        );
                    })()}

                    {/* Persisted Model Registry */}
                    <div className={`${GLASS_CARD} p-5 sm:p-6`}>
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2">
                                <Layers className="w-4 h-4 text-sky-500 dark:text-sky-400" />
                                <h3 className="text-sm sm:text-base font-bold tracking-[-0.015em] text-neutral-950 dark:text-white">
                                    Model Registry ({models.length})
                                </h3>
                            </div>
                            {loadingModels && <Loader2 className="w-4 h-4 animate-spin text-neutral-400" />}
                        </div>

                        {modelsError ? (
                            <div
                                role="alert"
                                className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
                            >
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>{modelsError}</span>
                            </div>
                        ) : models.length === 0 ? (
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 py-4 text-center">
                                No trained models saved for this dataset yet. Train your first model above.
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                                {models.map((m) => (
                                    <div
                                        key={m.id}
                                        className="p-4 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-white/[0.03] hover:bg-neutral-100/70 dark:hover:bg-white/[0.055] transition"
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-1.5">
                                            <span className="font-semibold text-xs text-neutral-950 dark:text-white truncate">
                                                {m.model_name}
                                            </span>
                                            <span className="text-[10px] font-mono bg-sky-500/10 border border-sky-500/25 text-sky-600 dark:text-sky-300 px-2 py-0.5 rounded-full font-semibold uppercase shrink-0">
                                                {m.model_family}
                                            </span>
                                        </div>
                                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                                            Target: <strong className="text-neutral-950 dark:text-white">{m.target_column}</strong>
                                            {m.primary_metric_name && (
                                                <>
                                                    {" · "}
                                                    <span className="uppercase">{m.primary_metric_name}</span>:{" "}
                                                    <strong className="font-mono tabular-nums text-neutral-950 dark:text-white">
                                                        {typeof m.primary_metric_value === "number"
                                                            ? m.primary_metric_value.toFixed(4)
                                                            : "—"}
                                                    </strong>
                                                </>
                                            )}
                                        </p>
                                        <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] font-mono text-neutral-400 dark:text-neutral-500">
                                            <span>
                                                {m.created_at
                                                    ? new Date(m.created_at).toLocaleString(undefined, {
                                                          month: "short",
                                                          day: "numeric",
                                                          hour: "2-digit",
                                                          minute: "2-digit",
                                                      })
                                                    : ""}
                                            </span>
                                            {m.artifact_checksum && (
                                                <span className="truncate">SHA-256: {m.artifact_checksum.slice(0, 12)}</span>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
