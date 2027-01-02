import React, { useEffect, useState, useRef } from "react";
import { UploadCloud, FileText, CheckCircle2, AlertCircle, Loader2, X } from "lucide-react";
import API, { formatApiError } from "../services/api";

const FORMAT_SPEC = "CSV · TSV · XLSX · JSON · PARQUET";
const CAPACITY_SPEC = "MAX 100 MB";
const BINARY_GLYPHS = "01·";

function useSubtleBinaryDecode(target, triggerKey) {
    const [text, setText] = useState(target);
    useEffect(() => {
        if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
            setText(target);
            return;
        }
        let frame = 0;
        const total = target.length;
        const id = setInterval(() => {
            frame += 1.3;
            const resolved = Math.floor(frame);
            if (resolved >= total) {
                setText(target);
                clearInterval(id);
                return;
            }
            let out = "";
            for (let i = 0; i < total; i += 1) {
                const ch = target[i];
                if (ch === " " || ch === "·") out += ch;
                else if (i < resolved) out += ch;
                else out += BINARY_GLYPHS[(i + Math.floor(frame)) % BINARY_GLYPHS.length];
            }
            setText(out);
        }, 28);
        return () => clearInterval(id);
    }, [target, triggerKey]);
    return text;
}

export default function DatasetUpload({ onUploaded }) {
    const [workspaceId, setWorkspaceId] = useState("");
    const [file, setFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [isDragging, setIsDragging] = useState(false);
    const [decodeTick, setDecodeTick] = useState(0);
    const fileInputRef = useRef(null);

    const decodedFormats = useSubtleBinaryDecode(FORMAT_SPEC, decodeTick);
    const decodedCapacity = useSubtleBinaryDecode(CAPACITY_SPEC, decodeTick);

    useEffect(() => {
        let mounted = true;
        API.get("/workspaces/")
            .then((res) => {
                if (!mounted) return;
                const list = res.data || [];
                if (list.length > 0) {
                    setWorkspaceId(String(list[0].id));
                }
            })
            .catch(() => {
                if (!mounted) return;
                setError("Unable to resolve workspace session. Please ensure you are signed in.");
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

        if (selectedFile.size > 100 * 1024 * 1024) {
            setError("File size exceeds 100 MB limit.");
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
            {/* Drag & Drop File Zone (Open Obsidian Glass, No Boxy Badges or Neon Ring Glow) */}
            <div>
                {!file ? (
                    <label
                        htmlFor="dataset-file-input"
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        onMouseEnter={() => setDecodeTick((t) => t + 1)}
                        className={`group relative overflow-hidden flex flex-col items-center justify-center rounded-3xl border px-6 py-9 text-center cursor-pointer transition-all duration-300 select-none ${
                            isDragging
                                ? "border-sky-400/55 bg-sky-500/[0.06] dark:bg-sky-500/[0.07]"
                                : "border-neutral-300/60 hover:border-neutral-400/80 dark:border-white/[0.06] dark:hover:border-white/[0.13] bg-white/55 dark:bg-white/[0.018] dark:bg-gradient-to-b dark:from-white/[0.03] dark:to-transparent hover:bg-white/75 dark:hover:bg-white/[0.03] backdrop-blur-xl"
                        }`}
                    >
                        {/* Dynamic Subtle Flowing Obsidian Mix + Refresh Sheen */}
                        <div
                            aria-hidden="true"
                            className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${
                                isDragging ? "opacity-100" : "opacity-65 group-hover:opacity-100"
                            }`}
                        >
                            <div className="obsidian-mesh-a absolute -top-16 left-[18%] h-40 w-52 rounded-full bg-sky-500/[0.06] dark:bg-sky-500/[0.08] blur-[65px]" />
                            <div className="obsidian-mesh-b absolute -bottom-16 right-[16%] h-40 w-52 rounded-full bg-indigo-500/[0.05] dark:bg-violet-500/[0.07] blur-[70px]" />
                        </div>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/[0.07] to-transparent -translate-x-full group-hover:translate-x-[420%] transition-transform duration-1000 ease-out"
                        />
                        <input
                            ref={fileInputRef}
                            id="dataset-file-input"
                            type="file"
                            accept=".csv,.tsv,.xlsx,.xls,.json,.parquet"
                            onChange={handleFileChange}
                            className="sr-only"
                        />

                        {/* Clean Floating Cloud Icon (Zero Neon/Rainbow Glow) */}
                        <div className="relative z-10 mb-3.5 flex h-11 w-11 items-center justify-center rounded-2xl border border-neutral-200/75 dark:border-white/[0.08] bg-white/80 dark:bg-white/[0.03] text-neutral-700 dark:text-[#E2E8F0] group-hover:scale-105 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-all duration-300">
                            <UploadCloud className="obsidian-upload-arrow w-5 h-5" />
                        </div>

                        <p className="relative z-10 text-xs sm:text-[13.5px] font-semibold text-neutral-900 dark:text-[#F7F8FA]">
                            Click to browse <span className="font-normal text-neutral-500 dark:text-[#9CA3AF]">or drag &amp; drop your dataset</span>
                        </p>

                        {/* Subtle Binary-Style Monospace Readout (No Boxy Pills) */}
                        <div className="relative z-10 mt-3.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 font-mono text-[10.5px] tracking-[0.06em]">
                            <span className="text-neutral-400 dark:text-[#64748B] select-none">01·</span>
                            <span className="text-neutral-600 dark:text-[#9CA3AF]">{decodedFormats}</span>
                            <span className="text-neutral-300 dark:text-white/15">|</span>
                            <span className="font-semibold text-sky-600 dark:text-sky-400/90">{decodedCapacity}</span>
                        </div>
                    </label>
                ) : (
                    /* Selected File Obsidian Glass Preview Card */
                    <div className="flex items-center justify-between gap-3 p-4 rounded-2xl border border-neutral-200 dark:border-white/[0.10] bg-neutral-50/90 dark:bg-[#080B10]/90 backdrop-blur-xl shadow-inner">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-600 dark:text-sky-400">
                                <FileText className="w-4.5 h-4.5" />
                            </div>
                            <div className="min-w-0">
                                <div className="text-xs font-semibold text-neutral-900 dark:text-white truncate">
                                    {file.name}
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-neutral-500 dark:text-[#9CA3AF] font-mono">
                                    <span>{formatFileSize(file.size)}</span>
                                    <span>·</span>
                                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">Ready to profile</span>
                                </div>
                            </div>
                        </div>

                        {!uploading && (
                            <button
                                type="button"
                                onClick={handleRemoveFile}
                                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-white hover:bg-neutral-200/60 dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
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
                    disabled={uploading || !file || !workspaceId}
                    className={`group relative overflow-hidden w-full min-h-[46px] rounded-full py-2.5 px-5 text-xs sm:text-sm font-semibold transition-all duration-200 flex items-center justify-center gap-2 ${
                        !file || !workspaceId
                            ? "border border-neutral-200/80 dark:border-white/[0.11] bg-neutral-100/90 dark:bg-[#0B0F17]/85 dark:bg-gradient-to-r dark:from-white/[0.03] dark:via-white/[0.06] dark:to-white/[0.03] text-neutral-500 dark:text-[#CBD5E1]/65 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] cursor-not-allowed"
                            : uploading
                            ? "bg-gradient-to-r from-blue-600/80 via-sky-500/80 to-blue-600/80 text-white border border-white/20 cursor-wait"
                            : "obsidian-cta-btn bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 hover:brightness-110 active:scale-[0.985] text-white border border-white/20 shadow-[0_10px_30px_-6px_rgba(37,99,235,0.55),inset_0_1px_0_rgba(255,255,255,0.28)] cursor-pointer"
                    }`}
                >
                    {file && !uploading && (
                        <>
                            <span aria-hidden="true" className="obsidian-cta-ring" />
                            <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent -translate-x-full group-hover:translate-x-[360%] transition-transform duration-700 ease-out"
                            />
                        </>
                    )}
                    {uploading ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Processing &amp; profiling dataset...</span>
                        </>
                    ) : (
                        <>
                            <UploadCloud className={`w-4 h-4 ${file ? "obsidian-upload-arrow text-white" : "text-sky-500/60 dark:text-sky-400/60"}`} />
                            <span>Upload Dataset</span>
                        </>
                    )}
                </button>
            </div>
        </form>
    );
}
