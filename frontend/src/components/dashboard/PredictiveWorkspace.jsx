import React, { useEffect, useState, useCallback, useMemo } from "react";
import GlassSelect from "../common/GlassSelect";
import {
    Binary,
    TrendingUp,
    ShieldCheck,
    AlertCircle,
    Play,
    CheckCircle2,
    Loader2,
    Layers,
    Cpu,
    ArrowRight,
    RefreshCw
} from "lucide-react";
import {
    getPredictionFeasibility,
    createPredictionJob,
    getPredictionJob,
    getPredictionJobResults,
    getPredictionModels,
    runPredictionInference
} from "../../services/api";

export default function PredictiveWorkspace({
    datasetId,
    datasetName,
    profile
}) {
    // -------------------------------------------------------------------------
    // Feasibility State
    // -------------------------------------------------------------------------
    const [feasibility, setFeasibility] = useState(null);
    const [loadingFeasibility, setLoadingFeasibility] = useState(false);
    const [feasibilityError, setFeasibilityError] = useState("");

    // -------------------------------------------------------------------------
    // Job Configuration State
    // -------------------------------------------------------------------------
    const [selectedTarget, setSelectedTarget] = useState("");
    const [selectedObjective, setSelectedObjective] = useState("regression");
    const [selectedFeatures, setSelectedFeatures] = useState([]);
    const [timeColumn, setTimeColumn] = useState("");

    // -------------------------------------------------------------------------
    // Active Job Execution State
    // -------------------------------------------------------------------------
    const [activeJob, setActiveJob] = useState(null);
    const [activeJobResults, setActiveJobResults] = useState(null);
    const [isTraining, setIsTraining] = useState(false);
    const [trainingError, setTrainingError] = useState("");

    // -------------------------------------------------------------------------
    // Inference State
    // -------------------------------------------------------------------------
    const [inferenceInputs, setInferenceInputs] = useState({});
    const [inferenceResult, setInferenceResult] = useState(null);
    const [isInferencing, setIsInferencing] = useState(false);
    const [inferenceError, setInferenceError] = useState("");

    // -------------------------------------------------------------------------
    // Model History State
    // -------------------------------------------------------------------------
    const [models, setModels] = useState([]);
    const [loadingModels, setLoadingModels] = useState(false);

    // Fetch Feasibility
    const fetchFeasibility = useCallback(async () => {
        if (!datasetId) return;
        setLoadingFeasibility(true);
        setFeasibilityError("");
        try {
            const res = await getPredictionFeasibility(datasetId);
            setFeasibility(res.data);

            // Auto-select first recommended target
            const recommended = res.data?.recommended_targets || [];
            if (recommended.length > 0 && !selectedTarget) {
                const first = recommended[0];
                setSelectedTarget(first.column);
                setSelectedObjective(first.suggested_objective || "regression");
            }
        } catch (err) {
            setFeasibilityError(err.response?.data?.detail || "Failed to evaluate prediction feasibility.");
        } finally {
            setLoadingFeasibility(false);
        }
    }, [datasetId, selectedTarget]);

    // Fetch Models History
    const fetchModels = useCallback(async () => {
        if (!datasetId) return;
        setLoadingModels(true);
        try {
            const res = await getPredictionModels(datasetId);
            setModels(res.data?.models || []);
        } catch (err) {
            console.warn("Unable to load models history:", err);
        } finally {
            setLoadingModels(false);
        }
    }, [datasetId]);

    useEffect(() => {
        fetchFeasibility();
        fetchModels();
    }, [fetchFeasibility, fetchModels]);

    // All usable columns from profile
    const columnsList = useMemo(() => {
        return profile?.columns?.map((c) => c.column) || [];
    }, [profile]);

    // Initialize features when target changes
    useEffect(() => {
        if (columnsList.length > 0 && selectedTarget) {
            setSelectedFeatures(columnsList.filter((c) => c !== selectedTarget));
        }
    }, [columnsList, selectedTarget]);

    // Toggle feature inclusion
    const handleToggleFeature = (col) => {
        setSelectedFeatures((prev) =>
            prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
        );
    };

    // Dispatch Training Job
    const handleStartTraining = async (e) => {
        e.preventDefault();
        if (!selectedTarget) {
            setTrainingError("Please select a target variable to predict.");
            return;
        }

        if (selectedFeatures.length === 0) {
            setTrainingError("Please select at least one predictor feature.");
            return;
        }

        setTrainingError("");
        setIsTraining(true);
        setActiveJob(null);
        setActiveJobResults(null);
        setInferenceResult(null);

        try {
            const payload = {
                objective: selectedObjective,
                target_column: selectedTarget,
                features: selectedFeatures,
                time_column: selectedObjective === "time_series" ? timeColumn || null : null
            };

            const res = await createPredictionJob(datasetId, payload);
            const createdJob = res.data;
            setActiveJob(createdJob);

            // Start polling job status
            pollJobStatus(createdJob.id);
        } catch (err) {
            setTrainingError(err.response?.data?.detail || "Failed to start model training job.");
            setIsTraining(false);
        }
    };

    // Poll Job Status until complete or failed
    const pollJobStatus = async (jobId) => {
        const interval = setInterval(async () => {
            try {
                const res = await getPredictionJob(datasetId, jobId);
                const job = res.data;
                setActiveJob(job);

                if (job.status === "COMPLETED") {
                    clearInterval(interval);
                    setIsTraining(false);
                    // Fetch results
                    const resultsRes = await getPredictionJobResults(datasetId, jobId);
                    setActiveJobResults(resultsRes.data);
                    fetchModels();
                } else if (job.status === "FAILED" || job.status === "CANCELLED") {
                    clearInterval(interval);
                    setIsTraining(false);
                    setTrainingError(job.error_message || "Model selection pipeline failed.");
                }
            } catch (err) {
                console.error("Polling job status error:", err);
            }
        }, 1500);
    };

    // Execute Sample Inference
    const handleRunInference = async (e) => {
        e.preventDefault();
        if (!activeJob?.id) return;

        setIsInferencing(true);
        setInferenceError("");
        setInferenceResult(null);

        try {
            // Backend PredictionInferenceRequest expects `inputs` as a list of row dicts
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
            setInferenceError(err.response?.data?.detail || "Inference execution failed.");
        } finally {
            setIsInferencing(false);
        }
    };

    return (
        <div className="space-y-8 animate-fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-neutral-200 dark:border-slate-800">
                <div>
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-950 dark:text-white flex items-center gap-2.5">
                        <Binary className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                        <span>Predictive Intelligence Workspace</span>
                    </h2>
                    <p className="mt-1 text-xs sm:text-sm text-neutral-600 dark:text-slate-400 font-normal">
                        Universal machine learning model selection, cross-validation, and calibrated uncertainty estimation.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            fetchFeasibility();
                            fetchModels();
                        }}
                        disabled={loadingFeasibility}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-700 bg-white dark:bg-[#121319] px-3.5 py-2 text-xs font-semibold text-neutral-800 dark:text-neutral-200 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition shadow-sm cursor-pointer disabled:opacity-50"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 text-neutral-500 ${loadingFeasibility ? "animate-spin text-violet-500" : ""}`} />
                        <span>Refresh Feasibility</span>
                    </button>
                </div>
            </div>

            {/* 1. Feasibility Assessment Card */}
            {feasibility && (
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2.5">
                            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                            <h3 className="text-base font-bold text-neutral-950 dark:text-white">
                                Feasibility Evaluation & Recommendations
                            </h3>
                        </div>
                        <span className="rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 px-3 py-0.5 text-xs font-semibold">
                            Eligible for Modeling
                        </span>
                    </div>

                    <p className="text-xs text-neutral-700 dark:text-slate-300 leading-relaxed mb-5 font-normal">
                        Sightloom evaluated column statistical types, non-null cardinality, sample size, and class distributions to determine eligible prediction targets.
                    </p>

                    {/* Target Recommendations Tiles */}
                    {feasibility.recommended_targets?.length > 0 && (
                        <div>
                            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-slate-400 block mb-2.5">
                                Recommended Prediction Targets:
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                {feasibility.recommended_targets.map((tgt, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => {
                                            setSelectedTarget(tgt.column);
                                            setSelectedObjective(tgt.suggested_objective || "regression");
                                        }}
                                        className={`p-3.5 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between ${
                                            selectedTarget === tgt.column
                                                ? "border-violet-600 bg-violet-50/70 dark:border-violet-500 dark:bg-violet-950/30 shadow-sm"
                                                : "border-neutral-200 dark:border-slate-800 bg-neutral-50 dark:bg-slate-950/40 hover:border-neutral-300 dark:hover:border-slate-700"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between mb-1">
                                            <span className="font-bold text-xs text-neutral-950 dark:text-white truncate">
                                                {tgt.column}
                                            </span>
                                            <span className="rounded bg-neutral-200 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-neutral-700 dark:text-slate-300 uppercase font-semibold">
                                                {tgt.suggested_objective}
                                            </span>
                                        </div>
                                        <span className="text-[11px] text-neutral-500 dark:text-slate-400 font-medium">
                                            Score: {(tgt.suitability_score * 100).toFixed(0)}% suitability
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* 2. Model Training Configuration Form */}
            <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm">
                <h3 className="text-base font-bold text-neutral-950 dark:text-white mb-1">
                    Model Training Configuration
                </h3>
                <p className="text-xs text-neutral-600 dark:text-slate-400 mb-6 font-normal">
                    Specify the target outcome to forecast and customize feature columns.
                </p>

                <form onSubmit={handleStartTraining} className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        {/* Target Selection */}
                        <div>
                            <label className="block text-xs font-semibold text-neutral-800 dark:text-neutral-300 mb-1.5">
                                Target Variable (What to predict)
                            </label>
                            <GlassSelect
                                value={selectedTarget}
                                onChange={(e) => setSelectedTarget(e.target.value)}
                                disabled={isTraining}
                                className="w-full rounded-xl border border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 bg-white dark:bg-[#0B0C0E] px-3.5 py-2.5 text-xs font-semibold text-neutral-900 dark:text-white outline-none focus:border-neutral-950 dark:focus:border-neutral-400 transition cursor-pointer"
                            >
                                <option value="">Select target column...</option>
                                {columnsList.map((col) => (
                                    <option key={col} value={col}>
                                        {col}
                                    </option>
                                ))}
                            </GlassSelect>
                        </div>

                        {/* Objective Selection */}
                        <div>
                            <label className="block text-xs font-semibold text-neutral-800 dark:text-neutral-300 mb-1.5">
                                Modeling Objective
                            </label>
                            <GlassSelect
                                value={selectedObjective}
                                onChange={(e) => setSelectedObjective(e.target.value)}
                                disabled={isTraining}
                                className="w-full rounded-xl border border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 bg-white dark:bg-[#0B0C0E] px-3.5 py-2.5 text-xs font-semibold text-neutral-900 dark:text-white outline-none focus:border-neutral-950 dark:focus:border-neutral-400 transition cursor-pointer"
                            >
                                <option value="regression">Continuous Regression (forecast values)</option>
                                <option value="classification">Categorical Classification (predict labels)</option>
                                <option value="time_series">Temporal Forecasting (time series)</option>
                            </GlassSelect>
                        </div>
                    </div>

                    {/* Time Column (if Time Series) */}
                    {selectedObjective === "time_series" && (
                        <div>
                            <label className="block text-xs font-semibold text-neutral-800 dark:text-neutral-300 mb-1.5">
                                Time / Date Column
                            </label>
                            <GlassSelect
                                value={timeColumn}
                                onChange={(e) => setTimeColumn(e.target.value)}
                                disabled={isTraining}
                                className="w-full rounded-xl border border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 bg-white dark:bg-[#0B0C0E] px-3.5 py-2.5 text-xs font-semibold text-neutral-900 dark:text-white outline-none focus:border-neutral-950 dark:focus:border-neutral-400 transition cursor-pointer"
                            >
                                <option value="">Select date/time column...</option>
                                {columnsList.map((col) => (
                                    <option key={col} value={col}>
                                        {col}
                                    </option>
                                ))}
                            </GlassSelect>
                        </div>
                    )}

                    {/* Features Checklist */}
                    <div>
                        <div className="flex items-center justify-between mb-2">
                            <label className="block text-xs font-semibold text-neutral-800 dark:text-neutral-300">
                                Predictor Features ({selectedFeatures.length} of {columnsList.filter((c) => c !== selectedTarget).length} selected)
                            </label>
                            <div className="flex gap-2 text-xs">
                                <button
                                    type="button"
                                    onClick={() => setSelectedFeatures(columnsList.filter((c) => c !== selectedTarget))}
                                    className="text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white font-medium cursor-pointer"
                                >
                                    Select All
                                </button>
                                <span className="text-neutral-400">|</span>
                                <button
                                    type="button"
                                    onClick={() => setSelectedFeatures([])}
                                    className="text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-white font-medium cursor-pointer"
                                >
                                    Clear
                                </button>
                            </div>
                        </div>

                        <div className="max-h-48 overflow-y-auto rounded-xl border border-neutral-200 dark:border-neutral-800 p-3 bg-neutral-50/60 dark:bg-slate-950/40 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                            {columnsList
                                .filter((c) => c !== selectedTarget)
                                .map((col) => (
                                    <label
                                        key={col}
                                        className="flex items-center gap-2 text-xs text-neutral-700 dark:text-slate-300 cursor-pointer truncate p-1 rounded hover:bg-neutral-100 dark:hover:bg-slate-900"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={selectedFeatures.includes(col)}
                                            onChange={() => handleToggleFeature(col)}
                                            disabled={isTraining}
                                            className="w-3.5 h-3.5 rounded border-neutral-300 text-neutral-900 accent-neutral-950 dark:accent-white cursor-pointer"
                                        />
                                        <span className="truncate font-mono">{col}</span>
                                    </label>
                                ))}
                        </div>
                    </div>

                    {/* Error Banner */}
                    {trainingError && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-700 dark:text-rose-300">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{trainingError}</span>
                        </div>
                    )}

                    {/* Submit Action */}
                    <div className="pt-2">
                        <button
                            type="submit"
                            disabled={isTraining || !selectedTarget || selectedFeatures.length === 0}
                            className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-5 py-3 text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.99] transition shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {isTraining ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span>Training Model Candidate Ensemble...</span>
                                </>
                            ) : (
                                <>
                                    <Play className="w-4 h-4 fill-current" />
                                    <span>Train Predictive Models</span>
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>

            {/* 3. Active Job Execution & Live Progress Card */}
            {activeJob && (
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                        <div className="flex items-center gap-2.5">
                            <Cpu className="w-5 h-5 text-violet-600 dark:text-violet-400" />
                            <h3 className="text-base font-bold text-neutral-950 dark:text-white">
                                Model Selection Job: {activeJob.id.slice(0, 8)}...
                            </h3>
                        </div>
                        <span className={`rounded-full px-3 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                            activeJob.status === "COMPLETED"
                                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20"
                                : activeJob.status === "FAILED"
                                ? "bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/20"
                                : "bg-violet-500/10 text-violet-700 dark:text-violet-400 border border-violet-500/20 animate-pulse"
                        }`}>
                            {activeJob.status}
                        </span>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1.5 mb-4">
                        <div className="flex items-center justify-between text-xs font-medium">
                            <span className="text-neutral-600 dark:text-slate-400 capitalize">
                                Stage: <strong>{activeJob.progress_stage?.replace(/_/g, " ")}</strong>
                            </span>
                            <span className="font-mono font-bold text-neutral-950 dark:text-white">
                                {activeJob.progress_pct}%
                            </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                            <div
                                className="h-full bg-neutral-950 dark:bg-white rounded-full transition-all duration-500 ease-out"
                                style={{ width: `${Math.max(5, activeJob.progress_pct)}%` }}
                            />
                        </div>
                    </div>

                    {activeJob.execution_duration_seconds != null && (
                        <p className="text-xs text-neutral-500 dark:text-slate-400">
                            Execution time: <strong>{activeJob.execution_duration_seconds.toFixed(2)}s</strong>
                        </p>
                    )}
                </div>
            )}

            {/* 4. Winning Model Results & Evaluation */}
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

                return (
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm space-y-6">
                    <div className="flex items-center justify-between pb-4 border-b border-neutral-200 dark:border-slate-800">
                        <div className="flex items-center gap-2.5">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                            <div>
                                <h3 className="text-base font-bold text-neutral-950 dark:text-white">
                                    Winning Model Selected: {winnerName}
                                </h3>
                                <p className="text-xs text-neutral-600 dark:text-slate-400">
                                    Primary Evaluation Metric: <strong className="uppercase">{primaryMetricName}</strong> = {typeof winnerScore === "number" ? winnerScore.toFixed(4) : "—"}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Candidate Comparison Table */}
                    {candidates.length > 0 && (
                        <div>
                            <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-500 dark:text-slate-400 mb-3">
                                Candidate Model Leaderboard:
                            </h4>
                            <div className="overflow-x-auto rounded-xl border border-neutral-200 dark:border-slate-800">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-neutral-100 dark:bg-slate-950 border-b border-neutral-200 dark:border-slate-800 text-neutral-700 dark:text-slate-400 font-semibold uppercase">
                                        <tr>
                                            <th className="p-3">Rank</th>
                                            <th className="p-3">Model Estimator</th>
                                            <th className="p-3">Family</th>
                                            <th className="p-3">Score ({primaryMetricName})</th>
                                            <th className="p-3">Validation Details</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-neutral-200 dark:divide-slate-800 font-mono">
                                        {candidates.map((cand, idx) => {
                                            const scoreVal = cand.aggregate_metrics?.[primaryMetricName] ?? cand.primary_metric_value;
                                            const isWinner = cand.model_name === winnerName || idx === 0;
                                            return (
                                            <tr
                                                key={idx}
                                                className={`transition ${
                                                    isWinner
                                                        ? "bg-emerald-50/50 dark:bg-emerald-950/20 font-bold"
                                                        : "hover:bg-neutral-50 dark:hover:bg-slate-800/40"
                                                }`}
                                            >
                                                <td className="p-3">#{idx + 1}</td>
                                                <td className="p-3 font-sans font-semibold text-neutral-950 dark:text-white">
                                                    {cand.model_name} {isWinner && "🏆"}
                                                </td>
                                                <td className="p-3 text-neutral-600 dark:text-slate-400">{cand.model_family}</td>
                                                <td className="p-3 font-bold text-neutral-950 dark:text-white">
                                                    {typeof scoreVal === "number" ? scoreVal.toFixed(4) : "—"}
                                                </td>
                                                <td className="p-3 text-[11px] text-neutral-500 dark:text-slate-400">
                                                    {cand.outperforms_baseline ? "Beats baseline" : (cand.is_baseline ? "Baseline" : "Cross-validated")}
                                                </td>
                                            </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {/* 5. Interactive Sample Inference Form */}
                    <div className="pt-4 border-t border-neutral-200 dark:border-slate-800">
                        <h4 className="text-sm font-bold text-neutral-950 dark:text-white mb-1">
                            Run Sample Inference
                        </h4>
                        <p className="text-xs text-neutral-600 dark:text-slate-400 mb-4">
                            Provide inputs to forecast {selectedTarget} with calibrated uncertainty intervals.
                        </p>

                        <form onSubmit={handleRunInference} className="space-y-4">
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                                {selectedFeatures.slice(0, 8).map((feat) => (
                                    <div key={feat}>
                                        <label className="block text-[11px] font-semibold text-neutral-700 dark:text-slate-300 truncate mb-1">
                                            {feat}
                                        </label>
                                        <input
                                            type="text"
                                            value={inferenceInputs[feat] || ""}
                                            onChange={(e) => setInferenceInputs({ ...inferenceInputs, [feat]: e.target.value })}
                                            placeholder="Value..."
                                            className="w-full rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-[#0B0C0E] px-3 py-1.5 text-xs text-neutral-900 dark:text-white outline-none"
                                        />
                                    </div>
                                ))}
                            </div>

                            <button
                                type="submit"
                                disabled={isInferencing}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 px-4 py-2 text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 transition shadow-sm cursor-pointer disabled:opacity-50"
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

                            {/* Inference Result Display */}
                            {inferenceResult && (() => {
                                const firstPred = Array.isArray(inferenceResult.predictions)
                                    ? inferenceResult.predictions[0]
                                    : inferenceResult.predicted_value;
                                const pi = inferenceResult.prediction_intervals;
                                const lo95 = pi?.confidence_95_lower?.[0] ?? inferenceResult.uncertainty_lower;
                                const hi95 = pi?.confidence_95_upper?.[0] ?? inferenceResult.uncertainty_upper;
                                const lo80 = pi?.confidence_80_lower?.[0];
                                const hi80 = pi?.confidence_80_upper?.[0];
                                return (
                                <div className="mt-3 p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 text-xs">
                                    <div className="font-bold text-emerald-800 dark:text-emerald-300 text-sm mb-1">
                                        Predicted {selectedTarget}: {typeof firstPred === "number" ? firstPred.toFixed(4) : String(firstPred ?? "—")}
                                    </div>
                                    {lo80 != null && hi80 != null && (
                                        <p className="text-neutral-700 dark:text-emerald-200/80 font-mono text-[11px]">
                                            80% Interval: [{Number(lo80).toFixed(3)}, {Number(hi80).toFixed(3)}]
                                        </p>
                                    )}
                                    {lo95 != null && hi95 != null && (
                                        <p className="text-neutral-700 dark:text-emerald-200/80 font-mono text-[11px]">
                                            95% Interval: [{Number(lo95).toFixed(3)}, {Number(hi95).toFixed(3)}]
                                        </p>
                                    )}
                                </div>
                                );
                            })()}
                        </form>
                    </div>
                </div>
                );
            })()}

            {/* 6. Persisted Model History */}
            {models.length > 0 && (
                <div className="rounded-2xl border border-neutral-200 dark:border-slate-800/80 bg-white dark:bg-slate-900/60 p-6 shadow-sm">
                    <h3 className="text-base font-bold text-neutral-950 dark:text-white mb-1 flex items-center gap-2">
                        <Layers className="w-4 h-4 text-neutral-600 dark:text-slate-400" />
                        <span>Persisted Models Registry ({models.length})</span>
                    </h3>
                    <p className="text-xs text-neutral-600 dark:text-slate-400 mb-4 font-normal">
                        Serialized models with cryptographically verified SHA-256 artifacts stored in tenant isolation.
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {models.map((m) => (
                            <div
                                key={m.id}
                                className="p-4 rounded-xl border border-neutral-200 dark:border-slate-800 bg-neutral-50/60 dark:bg-slate-950/50 flex flex-col justify-between"
                            >
                                <div>
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="font-bold text-xs text-neutral-950 dark:text-white">
                                            {m.model_name}
                                        </span>
                                        <span className="text-[10px] font-mono bg-neutral-200 dark:bg-slate-800 text-neutral-700 dark:text-slate-300 px-2 py-0.5 rounded font-semibold uppercase">
                                            {m.model_family}
                                        </span>
                                    </div>
                                    <p className="text-xs text-neutral-600 dark:text-slate-400">
                                        Primary Metric ({m.primary_metric_name}): <strong className="text-neutral-950 dark:text-white">{m.primary_metric_value?.toFixed(4)}</strong>
                                    </p>
                                    <p className="text-[10px] font-mono text-neutral-400 dark:text-slate-500 truncate mt-1">
                                        SHA-256: {m.artifact_checksum?.slice(0, 16)}...
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

