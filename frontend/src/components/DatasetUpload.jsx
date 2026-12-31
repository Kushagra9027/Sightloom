import React, { useEffect, useState, useRef } from "react";
import GlassSelect from "./common/GlassSelect";
import { UploadCloud, FileText, CheckCircle2, AlertCircle, Loader2, X } from "lucide-react";
import API, { formatApiError } from "../services/api";

export default function DatasetUpload({ onUploaded }) {
    const [workspaces, setWorkspaces] = useState([]);
    const [workspaceId, setWorkspaceId] = useState("");
    const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);
    const [file, setFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const fileInputRef = useRef(null);

    useEffect(() => {
        let mounted = true;
        setLoadingWorkspaces(true);
        API.get("/workspaces/")
            .then((res) => {
                if (!mounted) return;
                const list = res.data || [];
                setWorkspaces(list);
                if (list.length > 0) {
                    setWorkspaceId(String(list[0].id));
                }
            })
            .catch(() => {
                if (!mounted) return;
                setError("Unable to load destination workspaces. Please ensure you are signed in.");
            })
            .finally(() => {
                if (mounted) setLoadingWorkspaces(false);
            });

        return () => {
            mounted = false;
        };
    }, []);

    const validateAndSetFile = (selectedFile) => {
        setError("");
        setMessage("");

        if (!selectedFile) {
            setFile(null);
            return;
        }

        const allowedExtensions = [".csv", ".tsv", ".xlsx", ".xls", ".json", ".parquet"];
        const extension = selectedFile.name
            .slice(selectedFile.name.lastIndexOf("."))
            .toLowerCase();

        if (!allowedExtensions.includes(extension)) {
            setError("Only CSV, TSV, XLSX, XLS, JSON, and Parquet files are supported.");
            return;
        }

        if (selectedFile.size > 25 * 1024 * 1024) {
            setError("File size exceeds 25 MB limit.");
            return;
        }

        setFile(selectedFile);
    };

    const handleFileChange = (e) => {
        const selected = e.target.files?.[0] || null;
        validateAndSetFile(selected);
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        const droppedFile = e.dataTransfer.files?.[0];
        if (droppedFile) {
            validateAndSetFile(droppedFile);
        }
    };

    const handleRemoveFile = (e) => {
        e?.stopPropagation();
        setFile(null);
        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    };

    const handleUpload = async (e) => {
        e.preventDefault();
        setError("");
        setMessage("");

        if (!workspaceId) {
            setError("Please select a target workspace.");
            return;
        }

        if (!file) {
            setError("Please select or drop a dataset file.");
            return;
        }

        const formData = new FormData();
        formData.append("file", file);

        setUploading(true);
        setUploadProgress(0);

        try {
            const res = await API.post(`/datasets/upload/${workspaceId}`, formData, {
                headers: {
                    "Content-Type": "multipart/form-data"
                },
                onUploadProgress: (progressEvent) => {
                    if (progressEvent.total) {
                        const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total);
                        setUploadProgress(Math.min(99, pct));
                    }
                }
            });
            setUploadProgress(100);
            setMessage("Dataset uploaded and profiled successfully!");
            setFile(null);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }

            if (onUploaded) {
                await onUploaded(res.data);
            }
        } catch (err) {
            setError(
                formatApiError(
                    err,
                    "Dataset upload failed. Please verify the file structure and try again."
                )
            );
        } finally {
            setUploading(false);
        }
    };

    const formatFileSize = (bytes) => {
        if (!bytes) return "0 B";
        const k = 1024;
        const sizes = ["B", "KB", "MB", "GB"];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
    };

    return (
        <form onSubmit={handleUpload} className="space-y-4">
            {/* Workspace Selection */}
            <div>
                <label
                    htmlFor="workspace-select"
                    className="block text-xs font-semibold text-neutral-800 dark:text-neutral-300 mb-1.5"
                >
                    Destination Workspace
                </label>
                <GlassSelect
                    id="workspace-select"
                    value={workspaceId}
                    onChange={(e) => setWorkspaceId(e.target.value)}
                    disabled={uploading || loadingWorkspaces || workspaces.length === 0}
                    className="w-full rounded-xl border border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-700 bg-white dark:bg-[#0B0C0E] px-3.5 py-2.5 text-xs text-neutral-900 dark:text-white outline-none focus:border-neutral-950 dark:focus:border-neutral-400 transition cursor-pointer disabled:opacity-50"
                >
                    {loadingWorkspaces ? (
                        <option value="">Loading workspaces...</option>
                    ) : workspaces.length === 0 ? (
                        <option value="">No workspaces available</option>
                    ) : (
                        workspaces.map((workspace) => (
                            <option key={workspace.id} value={workspace.id}>
                                {workspace.name}
                            </option>
                        ))
                    )}
                </GlassSelect>
            </div>

            {/* Drag & Drop File Zone as Accessible Label */}
            <div>
                <span className="block text-xs font-semibold text-neutral-800 dark:text-neutral-300 mb-1.5">
                    Dataset File
                </span>

                {!file ? (
                    <label
                        htmlFor="dataset-file-input"
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        className={`group relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-6 text-center cursor-pointer transition-all select-none ${
                            isDragging
                                ? "border-violet-500 bg-violet-50/50 dark:bg-violet-950/20"
                                : "border-neutral-300 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-700 bg-neutral-50/80 dark:bg-neutral-900/40 hover:bg-neutral-100/80 dark:hover:bg-neutral-900/70"
                        }`}
                    >
                        <input
                            ref={fileInputRef}
                            id="dataset-file-input"
                            type="file"
                            accept=".csv,.tsv,.xlsx,.xls,.json,.parquet"
                            onChange={handleFileChange}
                            className="sr-only"
                        />

                        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white dark:bg-[#121319] border border-neutral-200 dark:border-neutral-800 shadow-sm text-neutral-600 dark:text-neutral-400 group-hover:scale-105 transition-transform mb-3">
                            <UploadCloud className="w-5 h-5 text-neutral-700 dark:text-neutral-300" />
                        </div>

                        <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                            Click to browse <span className="font-normal text-neutral-500 dark:text-neutral-400">or drag and drop file</span>
                        </p>

                        <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">
                            Supported: CSV, XLSX, XLS · Max size 25 MB
                        </p>
                    </label>
                ) : (
                    /* Selected File Preview Box */
                    <div className="flex items-center justify-between p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900/60">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300">
                                <FileText className="w-4 h-4" />
                            </div>
                            <div className="truncate">
                                <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                    {file.name}
                                </div>
                                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                                    {formatFileSize(file.size)}
                                </div>
                            </div>
                        </div>

                        {!uploading && (
                            <button
                                type="button"
                                onClick={handleRemoveFile}
                                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white transition-colors cursor-pointer"
                                aria-label="Remove selected file"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* Error Message */}
            {error && (
                <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 animate-fade-in"
                >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                </div>
            )}

            {/* Success Message */}
            {message && (
                <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-3 text-xs text-emerald-700 dark:text-emerald-300 animate-fade-in"
                >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{message}</span>
                </div>
            )}

            {/* Upload Progress Bar */}
            {uploading && (
                <div className="space-y-1.5 animate-fade-in">
                    <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500 dark:text-neutral-400">
                        <span>{uploadProgress < 99 ? "Uploading file..." : "Profiling dataset..."}</span>
                        <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
                        <div
                            className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                            style={{ width: `${uploadProgress}%` }}
                        />
                    </div>
                </div>
            )}

            {/* Primary Action Button */}
            <div className="pt-2">
                <button
                    type="submit"
                    disabled={uploading || !file || workspaces.length === 0}
                    className="w-full min-h-[44px] rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 py-2.5 px-4 text-xs sm:text-sm font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-100 active:scale-[0.99] transition-all duration-150 flex items-center justify-center gap-2 shadow-md shadow-neutral-950/15 dark:shadow-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {uploading ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Processing & profiling dataset...</span>
                        </>
                    ) : (
                        <span>Upload Dataset</span>
                    )}
                </button>
            </div>
        </form>
    );
}
