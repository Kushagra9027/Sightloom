import React, { useMemo, useRef, useState } from "react";
import {
    Shield,
    Database,
    Moon,
    Sun,
    Monitor,
    LogOut,
    Camera,
    Trash2,
    Palette,
    Sparkles,
    Check,
    Pencil,
    Plus,
    X,
    KeyRound,
    Eye,
    EyeOff,
    Lock,
    HardDrive,
    Layers
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { usePalette } from "../../context/PaletteContext";
import { useAuth } from "../../context/AuthContext";
import UserAvatar, { resizeImageToDataUrl } from "../common/UserAvatar";
import { getOAuthAuthorizeUrl, changeUserPassword, deleteMyAccount, formatApiError } from "../../services/api";

const ROLE_OPTIONS = [
    { id: "founder", label: "Founder" },
    { id: "analyst", label: "Analyst" },
    { id: "product", label: "Product" },
    { id: "engineer", label: "Engineering & ML" }
];

const GLASS_PANEL =
    "relative overflow-hidden rounded-3xl border border-neutral-200/75 dark:border-white/[0.075] bg-white/80 dark:bg-[#04060B]/74 dark:bg-gradient-to-br dark:from-sky-500/[0.045] dark:via-transparent dark:to-indigo-500/[0.04] backdrop-blur-3xl backdrop-saturate-[150%] shadow-[0_12px_40px_rgba(15,23,42,0.05),inset_0_1px_0_rgba(255,255,255,0.85)] dark:shadow-[0_28px_72px_rgba(0,0,0,0.68),inset_0_1px_0_rgba(255,255,255,0.09)]";

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 MB";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function detectFormat(dataset) {
    const raw = (dataset?.file_type || dataset?.original_filename || dataset?.name || "").toLowerCase();
    if (raw.includes("tsv")) return "TSV";
    if (raw.includes("xlsx")) return "XLSX";
    if (raw.includes("xls")) return "XLS";
    if (raw.includes("json")) return "JSON";
    if (raw.includes("parquet")) return "PARQUET";
    return "CSV";
}

export default function WorkspaceSettingsView({
    user,
    datasets = [],
    onDisconnect
}) {
    const {
        isDark,
        themeMode,
        setThemeMode,
        chartSurface,
        setChartSurface,
        reduceEffects,
        setReduceEffects
    } = useTheme();
    const { allPalettes, paletteId, setPaletteId, activePalette, activeTokens } = usePalette();
    const { uploadAvatar, removeAvatar, updateDisplayName, saveOnboardingProfile, logout } = useAuth();

    const fileInputRef = useRef(null);
    const [avatarBusy, setAvatarBusy] = useState(false);
    const [avatarError, setAvatarError] = useState("");

    // Inline profile editor state
    const [editingProfile, setEditingProfile] = useState(false);
    const [draftName, setDraftName] = useState(user?.name || "");
    const [draftUsername, setDraftUsername] = useState(user?.profile_meta?.username || "");
    const [draftDob, setDraftDob] = useState(user?.profile_meta?.date_of_birth || "");
    const [draftRole, setDraftRole] = useState(user?.profile_meta?.role || "analyst");
    const [draftTopics, setDraftTopics] = useState(
        Array.isArray(user?.profile_meta?.topics) ? user.profile_meta.topics : []
    );
    const [newTopicText, setNewTopicText] = useState("");
    const [profileBusy, setProfileBusy] = useState(false);
    const [profileNotice, setProfileNotice] = useState(null);

    // Security / Change password state
    const [pwExpanded, setPwExpanded] = useState(false);
    const [currentPw, setCurrentPw] = useState("");
    const [newPw, setNewPw] = useState("");
    const [confirmPw, setConfirmPw] = useState("");
    const [showPw, setShowPw] = useState(false);
    const [pwBusy, setPwBusy] = useState(false);
    const [pwNotice, setPwNotice] = useState(null);

    // Permanent account deletion state
    const [deleteExpanded, setDeleteExpanded] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState("");
    const [deleteBusy, setDeleteBusy] = useState(false);
    const [deleteError, setDeleteError] = useState("");

    const handleDeleteAccount = async (e) => {
        e.preventDefault();
        if (deleteBusy || deleteConfirmText.trim() !== "DELETE") return;
        setDeleteBusy(true);
        setDeleteError("");
        try {
            await deleteMyAccount();
            if (typeof logout === "function") {
                await logout();
            } else if (typeof onDisconnect === "function") {
                onDisconnect();
            }
        } catch (err) {
            setDeleteError(formatApiError(err, "Unable to delete account right now."));
            setDeleteBusy(false);
        }
    };

    const totalStorageBytes = useMemo(
        () => datasets.reduce((sum, d) => sum + (d.size_bytes || 0), 0),
        [datasets]
    );
    const totalRows = useMemo(
        () => datasets.reduce((sum, d) => sum + (d.row_count || 0), 0),
        [datasets]
    );
    const formatCounts = useMemo(() => {
        const counts = { CSV: 0, TSV: 0, XLSX: 0, XLS: 0, JSON: 0, PARQUET: 0 };
        datasets.forEach((d) => {
            const fmt = detectFormat(d);
            counts[fmt] = (counts[fmt] || 0) + 1;
        });
        return counts;
    }, [datasets]);

    const nonZeroFormats = useMemo(
        () => Object.entries(formatCounts).filter(([, count]) => count > 0),
        [formatCounts]
    );

    const openProfileEditor = () => {
        setDraftName(user?.name || "");
        setDraftUsername(user?.profile_meta?.username || "");
        setDraftDob(user?.profile_meta?.date_of_birth || "");
        setDraftRole(user?.profile_meta?.role || "analyst");
        setDraftTopics(Array.isArray(user?.profile_meta?.topics) ? user.profile_meta.topics : []);
        setNewTopicText("");
        setProfileNotice(null);
        setEditingProfile(true);
    };

    const handleAddTopic = () => {
        const clean = newTopicText.trim().slice(0, 32);
        if (!clean) return;
        if (!draftTopics.includes(clean)) {
            setDraftTopics((prev) => [...prev, clean].slice(0, 10));
        }
        setNewTopicText("");
    };

    const handleSaveProfile = async (e) => {
        e.preventDefault();
        if (profileBusy) return;
        const cleanName = draftName.trim();
        if (!cleanName) {
            setProfileNotice({ type: "error", text: "Display name cannot be empty." });
            return;
        }
        setProfileBusy(true);
        setProfileNotice(null);
        try {
            if (cleanName !== (user?.name || "").trim()) {
                await updateDisplayName(cleanName);
            }
            await saveOnboardingProfile({
                username: draftUsername,
                date_of_birth: draftDob,
                role: draftRole,
                topics: draftTopics
            });
            setEditingProfile(false);
            setProfileNotice({ type: "success", text: "Workspace profile saved." });
        } catch (err) {
            setProfileNotice({
                type: "error",
                text: formatApiError(err, "Unable to save profile changes.")
            });
        } finally {
            setProfileBusy(false);
        }
    };

    const handleAvatarChange = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        setAvatarError("");
        setAvatarBusy(true);
        try {
            const dataUrl = await resizeImageToDataUrl(file, 256);
            await uploadAvatar(dataUrl);
        } catch (err) {
            setAvatarError(formatApiError(err, "Failed to update photo."));
        } finally {
            setAvatarBusy(false);
        }
    };

    const handleRemoveAvatar = async () => {
        setAvatarError("");
        setAvatarBusy(true);
        try {
            await removeAvatar();
        } catch (err) {
            setAvatarError(formatApiError(err, "Failed to remove photo."));
        } finally {
            setAvatarBusy(false);
        }
    };

    const handleSyncGooglePhoto = async () => {
        setAvatarError("");
        setAvatarBusy(true);
        try {
            const res = await getOAuthAuthorizeUrl("google");
            if (res?.data?.authorization_url) {
                window.location.href = res.data.authorization_url;
                return;
            }
            setAvatarError("Google OAuth URL was not returned.");
            setAvatarBusy(false);
        } catch (err) {
            setAvatarError(formatApiError(err, "Unable to connect to Google."));
            setAvatarBusy(false);
        }
    };

    const handleChangePassword = async (e) => {
        e.preventDefault();
        if (pwBusy) return;
        setPwNotice(null);
        if (newPw.length < 8) {
            setPwNotice({ type: "error", text: "New password must be at least 8 characters." });
            return;
        }
        if (newPw !== confirmPw) {
            setPwNotice({ type: "error", text: "New passwords do not match." });
            return;
        }
        setPwBusy(true);
        try {
            const res = await changeUserPassword(currentPw, newPw);
            setCurrentPw("");
            setNewPw("");
            setConfirmPw("");
            setPwExpanded(false);
            setPwNotice({
                type: "success",
                text: res?.data?.message || "Password updated cleanly."
            });
        } catch (err) {
            setPwNotice({
                type: "error",
                text: formatApiError(err, "Unable to update password.")
            });
        } finally {
            setPwBusy(false);
        }
    };

    const themeOptions = [
        { id: "dark", label: "Dark", Icon: Moon },
        { id: "light", label: "Light", Icon: Sun },
        { id: "system", label: "System", Icon: Monitor }
    ];

    const roleLabel =
        ROLE_OPTIONS.find((r) => r.id === user?.profile_meta?.role)?.label ||
        user?.profile_meta?.role ||
        "Workspace Member";

    const previewSwatches = (activeTokens?.categorical || ["#0EA5E9", "#6366F1", "#38BDF8", "#818CF8", "#22D3EE"]).slice(0, 6);
    const primarySwatch = previewSwatches[0] || "#38BDF8";
    const secondarySwatch = previewSwatches[1] || "#818CF8";
    const tertiarySwatch = previewSwatches[2] || "#22D3EE";

    return (
        <div className="relative space-y-6 max-w-6xl animate-landing-enter pb-10">
            {/* Ambient Obsidian-Aurora Mist */}
            <div
                aria-hidden="true"
                className="pointer-events-none fixed -top-28 right-12 h-80 w-[440px] rounded-full bg-sky-500/[0.06] blur-[130px]"
            />
            <div
                aria-hidden="true"
                className="pointer-events-none fixed bottom-0 left-1/4 h-72 w-96 rounded-full bg-indigo-500/[0.055] blur-[130px]"
            />

            {/* Clean Editorial Header */}
            <div className="relative pb-4">
                <h1 className="text-2xl sm:text-[32px] font-extrabold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                    Workspace Settings
                </h1>
                <p className="mt-1.5 text-xs sm:text-sm text-neutral-500 dark:text-[#9CA3AF] font-sans max-w-2xl">
                    Personalize your workspace identity, obsidian visualization palette, storage quotas, and account security.
                </p>
                <div
                    aria-hidden="true"
                    className="mt-5 h-px w-full bg-gradient-to-r from-neutral-300/70 via-neutral-200/35 to-transparent dark:from-white/[0.09] dark:via-white/[0.03] dark:to-transparent"
                />
            </div>

            {/* ---------------------------------------------------------------- */}
            {/* 1. PROFILE SPOTLIGHT HERO (Clean hairline-separated layout)      */}
            {/* ---------------------------------------------------------------- */}
            <section className={`${GLASS_PANEL} p-6 sm:p-7 space-y-6`}>
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-white/80 dark:via-sky-300/30 to-transparent"
                />
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-24 -right-12 h-52 w-80 rounded-full bg-sky-500/[0.09] blur-[95px]"
                />

                {/* Top Identity Row */}
                <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-5">
                    <div className="flex items-start sm:items-center gap-4 min-w-0">
                        <div className="relative group shrink-0">
                            <UserAvatar
                                user={user}
                                sizeClass="h-16 w-16 sm:h-[72px] sm:w-[72px] text-xl ring-2 ring-sky-500/25 shadow-[0_8px_28px_rgba(14,165,233,0.2)]"
                            />
                            <button
                                type="button"
                                disabled={avatarBusy}
                                onClick={() => fileInputRef.current?.click()}
                                aria-label="Change profile photo"
                                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-white/80 dark:border-white/20 bg-neutral-900 dark:bg-[#0B1220] text-white shadow-md hover:bg-sky-600 transition cursor-pointer disabled:opacity-50"
                            >
                                <Camera className="w-3.5 h-3.5" />
                            </button>
                        </div>

                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                                <h2 className="text-lg sm:text-xl font-bold text-neutral-900 dark:text-[#F7F8FA] font-display">
                                    {user?.name || "Workspace Member"}
                                </h2>
                                {user?.profile_meta?.username && (
                                    <span className="rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-mono font-semibold text-sky-600 dark:text-sky-300 whitespace-nowrap">
                                        @{user.profile_meta.username}
                                    </span>
                                )}
                            </div>
                            <p className="text-xs text-neutral-500 dark:text-[#9CA3AF] font-mono truncate mt-0.5">
                                {user?.email || "user@sightloom.ai"}
                            </p>
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-500/25 bg-blue-500/10 px-2.5 py-0.5 font-semibold text-blue-600 dark:text-sky-400 whitespace-nowrap">
                                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400 shrink-0" />
                                    <span>Personal Workspace &middot; Free Public Beta</span>
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                    <Shield className="w-3 h-3 shrink-0" />
                                    <span>Private Encryption</span>
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handleAvatarChange}
                            className="sr-only"
                            aria-label="Upload profile avatar"
                        />
                        {!editingProfile && (
                            <button
                                type="button"
                                onClick={openProfileEditor}
                                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 dark:border-white/[0.12] bg-white dark:bg-white/[0.06] hover:border-sky-500/45 hover:bg-sky-500/12 px-4 py-2 text-xs font-semibold text-neutral-800 dark:text-white transition cursor-pointer"
                            >
                                <Pencil className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                                <span>Edit Profile</span>
                            </button>
                        )}
                        {!user?.avatar_url && (
                            <button
                                type="button"
                                disabled={avatarBusy}
                                onClick={handleSyncGooglePhoto}
                                className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 transition cursor-pointer disabled:opacity-50"
                            >
                                <span>Sync Google Photo</span>
                            </button>
                        )}
                        {user?.has_custom_avatar && (
                            <button
                                type="button"
                                disabled={avatarBusy}
                                onClick={handleRemoveAvatar}
                                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 dark:border-white/[0.1] px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer disabled:opacity-50"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove Photo</span>
                            </button>
                        )}
                    </div>
                </div>

                {avatarError && (
                    <div role="alert" className="relative z-10 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {avatarError}
                    </div>
                )}

                {profileNotice && (
                    <div
                        role="status"
                        className={`relative z-10 rounded-2xl border px-4 py-2.5 text-xs font-medium flex items-center justify-between ${
                            profileNotice.type === "success"
                                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                        }`}
                    >
                        <span>{profileNotice.text}</span>
                        <button
                            type="button"
                            onClick={() => setProfileNotice(null)}
                            aria-label="Dismiss notice"
                            className="opacity-70 hover:opacity-100 cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" />
                        </button>
                    </div>
                )}

                {/* Seamless Divider + Clean Editorial Metadata Strip OR Inline Editor */}
                <div className="relative z-10 pt-5 border-t border-neutral-200/70 dark:border-white/[0.06]">
                    {editingProfile ? (
                        <form onSubmit={handleSaveProfile} className="space-y-5 animate-fadeIn">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                <div>
                                    <label className="block text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-1.5">
                                        Full Name
                                    </label>
                                    <input
                                        type="text"
                                        value={draftName}
                                        onChange={(e) => setDraftName(e.target.value)}
                                        maxLength={120}
                                        className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3.5 py-2 text-xs text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-1.5">
                                        Handle (@username)
                                    </label>
                                    <input
                                        type="text"
                                        value={draftUsername}
                                        onChange={(e) => setDraftUsername(e.target.value.replace(/^@+/, ""))}
                                        placeholder="alex_rivera"
                                        maxLength={40}
                                        className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-mono text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-1.5">
                                        Date of Birth
                                    </label>
                                    <input
                                        type="date"
                                        value={draftDob}
                                        onChange={(e) => setDraftDob(e.target.value)}
                                        style={{ colorScheme: isDark ? "dark" : "light" }}
                                        className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-mono text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                    />
                                </div>
                            </div>

                            <div>
                                <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-2">
                                    Workspace Focus Role
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                    {ROLE_OPTIONS.map((opt) => {
                                        const selected = draftRole === opt.id;
                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => setDraftRole(opt.id)}
                                                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                                                    selected
                                                        ? "border-sky-500/60 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                                        : "border-neutral-200 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.03] text-neutral-600 dark:text-[#9CA3AF] hover:border-neutral-300 dark:hover:border-white/20"
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <div>
                                <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-2">
                                    Focus Topics
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                                    {draftTopics.map((topic) => (
                                        <span
                                            key={topic}
                                            className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-[11px] font-medium text-sky-700 dark:text-sky-200"
                                        >
                                            <span>{topic}</span>
                                            <button
                                                type="button"
                                                onClick={() => setDraftTopics((prev) => prev.filter((t) => t !== topic))}
                                                aria-label={`Remove ${topic}`}
                                                className="hover:text-rose-400 cursor-pointer"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                                <div className="flex items-center gap-2 max-w-sm">
                                    <input
                                        type="text"
                                        value={newTopicText}
                                        onChange={(e) => setNewTopicText(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                                e.preventDefault();
                                                handleAddTopic();
                                            }
                                        }}
                                        placeholder="Add topic (e.g. Pricing)..."
                                        maxLength={32}
                                        className="flex-1 rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3 py-1.5 text-xs text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                    />
                                    <button
                                        type="button"
                                        onClick={handleAddTopic}
                                        className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-neutral-700 dark:text-white hover:bg-sky-500/15 transition cursor-pointer"
                                    >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>Add</span>
                                    </button>
                                </div>
                            </div>

                            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-neutral-200/60 dark:border-white/[0.06]">
                                <button
                                    type="button"
                                    onClick={() => setEditingProfile(false)}
                                    className="rounded-full border border-neutral-200 dark:border-white/[0.1] px-4 py-2 text-xs font-semibold text-neutral-600 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white transition cursor-pointer"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={profileBusy}
                                    className="obsidian-cta-btn relative overflow-hidden inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 px-5 py-2 text-xs font-semibold text-white shadow-[0_8px_24px_-6px_rgba(37,99,235,0.55)] border border-white/20 hover:brightness-110 transition cursor-pointer disabled:opacity-50"
                                >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>{profileBusy ? "Saving..." : "Save Profile"}</span>
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
                            <div>
                                <div className="text-[10.5px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C]">
                                    Handle &amp; Role
                                </div>
                                <div className="mt-1.5 font-semibold text-neutral-900 dark:text-[#F7F8FA] font-mono truncate">
                                    {user?.profile_meta?.username ? `@${user.profile_meta.username}` : "Unset handle"}
                                </div>
                                <div className="text-[11px] text-neutral-500 dark:text-[#9CA3AF] mt-0.5 capitalize">
                                    {roleLabel}
                                </div>
                            </div>

                            <div>
                                <div className="text-[10.5px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C]">
                                    Date of Birth
                                </div>
                                <div className="mt-1.5 font-semibold text-neutral-900 dark:text-[#F7F8FA] font-mono">
                                    {user?.profile_meta?.date_of_birth || "Not specified"}
                                </div>
                            </div>

                            <div className="sm:col-span-2">
                                <div className="text-[10.5px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] mb-2">
                                    Focus Topics
                                </div>
                                {Array.isArray(user?.profile_meta?.topics) && user.profile_meta.topics.length > 0 ? (
                                    <div className="flex flex-wrap gap-1.5">
                                        {user.profile_meta.topics.map((topic) => (
                                            <span
                                                key={topic}
                                                className="rounded-full border border-blue-500/20 bg-blue-500/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-blue-700 dark:text-sky-300"
                                            >
                                                {topic}
                                            </span>
                                        ))}
                                    </div>
                                ) : (
                                    <div className="text-[11px] text-neutral-500 dark:text-[#9CA3AF]">
                                        No focus topics calibrated yet — click Edit Profile to customize.
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* ---------------------------------------------------------------- */}
            {/* 2. BALANCED 12-COL STUDIO: APPEARANCE (LEFT) + STORAGE/SEC (RIGHT) */}
            {/* ---------------------------------------------------------------- */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT COLUMN (7 cols): Appearance & Live Visualization Studio */}
                <section className={`lg:col-span-7 ${GLASS_PANEL} p-6 sm:p-7 space-y-6`}>
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/80 dark:via-sky-300/30 to-transparent"
                    />
                    <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                                <Palette className="w-5 h-5" />
                            </div>
                            <div>
                                <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                    Interface &amp; Visualization
                                </h2>
                                <p className="text-xs text-neutral-500 dark:text-[#9CA3AF] font-sans">
                                    Theme surface, active chart palette, and motion preferences.
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Theme Mode & Chart Surface */}
                    <div className="relative z-10 grid grid-cols-1 xl:grid-cols-2 gap-4">
                        <div>
                            <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] mb-2">
                                Theme Mode
                            </div>
                            <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-neutral-100/80 dark:bg-white/[0.03] border border-neutral-200/70 dark:border-white/[0.07]">
                                {themeOptions.map((opt) => {
                                    const Icon = opt.Icon;
                                    const active = themeMode === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setThemeMode(opt.id)}
                                            className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                                                active
                                                    ? "bg-white dark:bg-sky-500/20 text-neutral-950 dark:text-sky-300 border border-transparent dark:border-sky-400/30 shadow-xs"
                                                    : "text-neutral-600 dark:text-[#9CA3AF] hover:text-neutral-950 dark:hover:text-white"
                                            }`}
                                        >
                                            <Icon className="w-3.5 h-3.5 shrink-0" />
                                            <span>{opt.label}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] mb-2">
                                Chart Card Surface
                            </div>
                            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-neutral-100/80 dark:bg-white/[0.03] border border-neutral-200/70 dark:border-white/[0.07]">
                                {[
                                    { id: "auto", label: "Match Theme" },
                                    { id: "always-dark", label: "Always Dark" }
                                ].map((opt) => {
                                    const active = chartSurface === opt.id;
                                    return (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setChartSurface(opt.id)}
                                            className={`py-2 px-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                                                active
                                                    ? "bg-white dark:bg-sky-500/20 text-neutral-950 dark:text-sky-300 border border-transparent dark:border-sky-400/30 shadow-xs"
                                                    : "text-neutral-600 dark:text-[#9CA3AF] hover:text-neutral-950 dark:hover:text-white"
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    </div>

                    {/* Live Miniature Palette Preview */}
                    <div className="relative z-10 rounded-2xl border border-neutral-200/70 dark:border-white/[0.07] bg-neutral-50/70 dark:bg-[#020306]/70 p-4">
                        <div className="flex items-center justify-between gap-2 mb-3">
                            <span className="text-[10.5px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF]">
                                Live Preview · <strong className="text-neutral-900 dark:text-white">{activePalette?.name || "Sightloom"}</strong>
                            </span>
                            <div className="flex items-center gap-1.5">
                                {previewSwatches.slice(0, 5).map((hex, i) => (
                                    <span
                                        key={`preview-dot-${i}`}
                                        className="h-2.5 w-2.5 rounded-full shadow-xs"
                                        style={{ backgroundColor: hex }}
                                    />
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-12 gap-3 items-end">
                            <div className="col-span-5 flex items-end gap-1.5 h-12">
                                {[0.42, 0.72, 0.56, 0.94, 0.78, 0.64].map((h, i) => (
                                    <div
                                        key={`mini-bar-${i}`}
                                        style={{
                                            height: `${h * 100}%`,
                                            backgroundColor: previewSwatches[i % previewSwatches.length]
                                        }}
                                        className="flex-1 rounded-t-md opacity-90 transition-all duration-300"
                                    />
                                ))}
                            </div>
                            <div className="col-span-7 h-12">
                                <svg viewBox="0 0 220 48" className="w-full h-full overflow-visible">
                                    <path
                                        d="M 4 38 C 40 34, 68 20, 108 24 C 145 27, 174 10, 216 6"
                                        fill="none"
                                        stroke={primarySwatch}
                                        strokeWidth="2.4"
                                        strokeLinecap="round"
                                    />
                                    <path
                                        d="M 4 42 C 42 40, 74 32, 114 33 C 152 34, 180 22, 216 18"
                                        fill="none"
                                        stroke={secondarySwatch}
                                        strokeWidth="1.8"
                                        strokeDasharray="4 4"
                                        strokeLinecap="round"
                                        opacity="0.8"
                                    />
                                    <circle cx="216" cy="6" r="3.5" fill={tertiarySwatch} />
                                </svg>
                            </div>
                        </div>
                    </div>

                    {/* Chart Palette Gallery */}
                    <div className="relative z-10">
                        <div className="flex items-center justify-between mb-2.5">
                            <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C]">
                                Chart Palette Presets
                            </span>
                            <span className="text-[11px] font-mono text-neutral-400 dark:text-[#777F8C]">
                                {allPalettes.length} presets
                            </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {allPalettes.map((pal) => {
                                const active = paletteId === pal.id;
                                const swatches = (pal.dark?.categorical || pal.light?.categorical || []).slice(0, 5);
                                return (
                                    <button
                                        key={pal.id}
                                        type="button"
                                        onClick={() => setPaletteId(pal.id)}
                                        className={`group relative overflow-hidden flex flex-col gap-2 px-3.5 py-2.5 rounded-2xl border text-left transition cursor-pointer ${
                                            active
                                                ? "border-sky-500/60 bg-sky-500/[0.10] text-neutral-950 dark:text-white shadow-[0_8px_24px_-8px_rgba(14,165,233,0.45)]"
                                                : "border-neutral-200/80 dark:border-white/[0.07] bg-neutral-50/75 dark:bg-white/[0.025] text-neutral-700 dark:text-neutral-300 hover:border-sky-500/40 dark:hover:border-sky-400/35 hover:bg-white dark:hover:bg-white/[0.05]"
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 w-full">
                                            <span className="text-xs font-semibold truncate">{pal.name}</span>
                                            {active && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />}
                                        </div>
                                        <div className="flex items-center gap-1 w-full">
                                            {swatches.map((hex, i) => (
                                                <span
                                                    key={`${pal.id}-sw-${i}`}
                                                    className="h-1.5 flex-1 rounded-full transition-transform group-hover:scale-y-125"
                                                    style={{ backgroundColor: hex }}
                                                />
                                            ))}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    {/* Reduced Motion Toggle */}
                    <div className="relative z-10 pt-4 border-t border-neutral-200/70 dark:border-white/[0.06] flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-600 dark:text-sky-400">
                                <Sparkles className="w-4 h-4" />
                            </div>
                            <div>
                                <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                    Reduce Motion &amp; Glow Effects
                                </div>
                                <div className="text-[11px] text-neutral-500 dark:text-[#9CA3AF]">
                                    Minimize animations across charts, transitions, and cards.
                                </div>
                            </div>
                        </div>

                        <button
                            type="button"
                            role="switch"
                            aria-checked={reduceEffects}
                            onClick={() => setReduceEffects(!reduceEffects)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                reduceEffects
                                    ? "bg-sky-600 dark:bg-[#0284C7]"
                                    : "bg-neutral-300 dark:bg-white/15"
                            }`}
                        >
                            <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                    reduceEffects ? "translate-x-6" : "translate-x-1"
                                }`}
                            />
                        </button>
                    </div>
                </section>

                {/* RIGHT COLUMN (5 cols): Storage + Security */}
                <div className="lg:col-span-5 space-y-6">
                    {/* Storage & Quotas */}
                    <section className={`${GLASS_PANEL} p-6 sm:p-7 space-y-5`}>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/80 dark:via-sky-300/30 to-transparent"
                        />
                        <div className="relative z-10 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-600 dark:text-sky-400 border border-blue-500/20">
                                    <Database className="w-5 h-5" />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                        Storage &amp; Quotas
                                    </h2>
                                    <p className="text-xs text-neutral-500 dark:text-[#9CA3AF] font-sans">
                                        Indexed workspace capacity
                                    </p>
                                </div>
                            </div>

                            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-1 text-[10.5px] font-mono font-semibold text-sky-600 dark:text-sky-300 whitespace-nowrap">
                                <HardDrive className="w-3 h-3" />
                                <span>100 MB / file</span>
                            </span>
                        </div>

                        <div className="relative z-10 grid grid-cols-3 gap-3 pt-1">
                            <div>
                                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C]">
                                    Datasets
                                </div>
                                <div className="mt-1 text-lg font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                                    {datasets.length}
                                </div>
                            </div>
                            <div>
                                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C]">
                                    Rows
                                </div>
                                <div className="mt-1 text-lg font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                                    {totalRows.toLocaleString()}
                                </div>
                            </div>
                            <div>
                                <div className="text-[10px] font-mono uppercase tracking-wider text-neutral-400 dark:text-[#777F8C]">
                                    Used
                                </div>
                                <div className="mt-1 text-lg font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                                    {formatBytes(totalStorageBytes)}
                                </div>
                            </div>
                        </div>

                        <div className="relative z-10 space-y-2.5 pt-2 border-t border-neutral-200/70 dark:border-white/[0.06]">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-[#9CA3AF]">
                                <span className="inline-flex items-center gap-1.5">
                                    <Layers className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                                    <span>Formats</span>
                                </span>
                                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10.5px]">
                                    {nonZeroFormats.length > 0 ? (
                                        nonZeroFormats.map(([fmt, count]) => (
                                            <span
                                                key={fmt}
                                                className="rounded-md border border-neutral-200 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.04] px-2 py-0.5 font-semibold text-neutral-700 dark:text-[#CBD5E1]"
                                            >
                                                {fmt} · {count}
                                            </span>
                                        ))
                                    ) : (
                                        <span>CSV · TSV · XLSX · JSON · PARQUET</span>
                                    )}
                                </div>
                            </div>
                            <div className="w-full bg-neutral-100 dark:bg-white/[0.05] rounded-full h-2 overflow-hidden border border-neutral-200/50 dark:border-white/[0.08] flex">
                                {nonZeroFormats.length > 0 ? (
                                    nonZeroFormats.map(([fmt, count], idx) => (
                                        <div
                                            key={`bar-${fmt}`}
                                            style={{
                                                width: `${Math.max(8, (count / Math.max(1, datasets.length)) * 100)}%`,
                                                backgroundColor: previewSwatches[idx % previewSwatches.length]
                                            }}
                                            title={`${fmt}: ${count}`}
                                            className="h-full transition-all duration-300"
                                        />
                                    ))
                                ) : (
                                    <div className="bg-sky-500/40 h-full w-2" />
                                )}
                            </div>
                        </div>
                    </section>

                    {/* Security & Session */}
                    <section className={`${GLASS_PANEL} p-6 sm:p-7 space-y-5`}>
                        <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/80 dark:via-sky-300/30 to-transparent"
                        />
                        <div className="relative z-10 flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                                    <Lock className="w-5 h-5" />
                                </div>
                                <div>
                                    <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                                        Security &amp; Session
                                    </h2>
                                    <p className="text-xs text-neutral-500 dark:text-[#9CA3AF] font-sans">
                                        Password &amp; active session
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    setPwExpanded((p) => !p);
                                    setPwNotice(null);
                                }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 dark:border-white/[0.12] bg-white/80 dark:bg-white/[0.05] hover:border-sky-500/40 hover:bg-sky-500/10 px-3.5 py-1.5 text-xs font-semibold text-neutral-800 dark:text-white transition cursor-pointer whitespace-nowrap"
                            >
                                <KeyRound className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400" />
                                <span>{pwExpanded ? "Hide" : "Change Password"}</span>
                            </button>
                        </div>

                        {pwNotice && (
                            <div
                                role="status"
                                className={`relative z-10 rounded-2xl border px-4 py-2.5 text-xs font-medium ${
                                    pwNotice.type === "success"
                                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                }`}
                            >
                                {pwNotice.text}
                            </div>
                        )}

                        {pwExpanded && (
                            <form
                                onSubmit={handleChangePassword}
                                className="relative z-10 rounded-2xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/70 dark:bg-white/[0.025] p-4 space-y-3 animate-fadeIn"
                            >
                                <div>
                                    <label className="block text-[10.5px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-1">
                                        Current Password
                                    </label>
                                    <input
                                        type={showPw ? "text" : "password"}
                                        value={currentPw}
                                        onChange={(e) => setCurrentPw(e.target.value)}
                                        required
                                        className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3 py-2 text-xs text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                    />
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                        <label className="block text-[10.5px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-1">
                                            New Password
                                        </label>
                                        <input
                                            type={showPw ? "text" : "password"}
                                            value={newPw}
                                            onChange={(e) => setNewPw(e.target.value)}
                                            required
                                            minLength={8}
                                            placeholder="Min 8 chars"
                                            className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3 py-2 text-xs text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-[10.5px] font-mono uppercase tracking-wider text-neutral-500 dark:text-[#9CA3AF] mb-1">
                                            Confirm
                                        </label>
                                        <input
                                            type={showPw ? "text" : "password"}
                                            value={confirmPw}
                                            onChange={(e) => setConfirmPw(e.target.value)}
                                            required
                                            minLength={8}
                                            className="w-full rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0E14] px-3 py-2 text-xs text-neutral-900 dark:text-white !outline-none focus:border-sky-500/60"
                                        />
                                    </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 pt-1">
                                    <button
                                        type="button"
                                        onClick={() => setShowPw((s) => !s)}
                                        className="inline-flex items-center gap-1.5 text-xs text-neutral-500 dark:text-[#9CA3AF] hover:text-neutral-900 dark:hover:text-white cursor-pointer"
                                    >
                                        {showPw ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                        <span>{showPw ? "Hide" : "Show"}</span>
                                    </button>

                                    <button
                                        type="submit"
                                        disabled={pwBusy}
                                        className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:brightness-110 transition cursor-pointer disabled:opacity-50"
                                    >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>{pwBusy ? "Updating..." : "Update"}</span>
                                    </button>
                                </div>
                            </form>
                        )}

                        <div className="relative z-10 pt-4 border-t border-neutral-200/70 dark:border-white/[0.06] flex items-center justify-between gap-4">
                            <div>
                                <div className="text-xs font-bold text-neutral-900 dark:text-[#F7F8FA]">
                                    Browser Session
                                </div>
                                <div className="text-[11px] text-neutral-500 dark:text-[#9CA3AF]">
                                    Sign out of this device &middot; Support &amp; data requests:{" "}
                                    <a href="mailto:support@sightloom.ai" className="text-sky-600 dark:text-sky-400 underline">
                                        support@sightloom.ai
                                    </a>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={onDisconnect}
                                className="inline-flex items-center gap-2 rounded-full border border-neutral-200 dark:border-white/[0.12] bg-neutral-50/80 dark:bg-white/[0.04] px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/25 transition cursor-pointer shrink-0"
                            >
                                <LogOut className="w-3.5 h-3.5" />
                                <span>Sign Out</span>
                            </button>
                        </div>

                        {/* Permanent Account Deletion */}
                        <div className="relative z-10 pt-4 border-t border-rose-500/20 space-y-3">
                            <div className="flex items-center justify-between gap-4">
                                <div>
                                    <div className="text-xs font-bold text-rose-600 dark:text-rose-400">
                                        Delete Account
                                    </div>
                                    <div className="text-[11px] text-neutral-500 dark:text-[#9CA3AF]">
                                        Permanently erase your account, datasets, chats, and trained models.
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setDeleteExpanded((v) => !v);
                                        setDeleteError("");
                                        setDeleteConfirmText("");
                                    }}
                                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 transition cursor-pointer shrink-0"
                                >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>{deleteExpanded ? "Cancel" : "Delete Account"}</span>
                                </button>
                            </div>

                            {deleteExpanded && (
                                <form
                                    onSubmit={handleDeleteAccount}
                                    className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] p-4 space-y-3 animate-fadeIn"
                                >
                                    <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                                        This action cannot be undone. Type{" "}
                                        <span className="font-mono font-bold">DELETE</span> to permanently remove your profile and all associated files.
                                    </p>
                                    {deleteError && (
                                        <div role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                                            {deleteError}
                                        </div>
                                    )}
                                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                                        <input
                                            type="text"
                                            value={deleteConfirmText}
                                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                                            placeholder="Type DELETE to confirm"
                                            aria-label="Type DELETE to confirm account deletion"
                                            className="flex-1 rounded-xl border border-rose-500/30 bg-white dark:bg-[#0B0E14] px-3 py-2 text-xs font-mono text-neutral-900 dark:text-white !outline-none focus:border-rose-500"
                                        />
                                        <button
                                            type="submit"
                                            disabled={deleteBusy || deleteConfirmText.trim() !== "DELETE"}
                                            className="inline-flex items-center justify-center gap-1.5 rounded-full bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                            <span>{deleteBusy ? "Deleting..." : "Confirm Delete"}</span>
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>
                    </section>
                </div>
            </div>
        </div>
    );
}
