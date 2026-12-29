import React, { useMemo, useRef, useState } from "react";
import {
    User,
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
    Check
} from "lucide-react";
import { useTheme } from "../../context/ThemeContext";
import { usePalette } from "../../context/PaletteContext";
import { useAuth } from "../../context/AuthContext";
import UserAvatar, { resizeImageToDataUrl } from "../common/UserAvatar";
import { getOAuthAuthorizeUrl } from "../../services/api";

function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 MB";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export default function WorkspaceSettingsView({
    user,
    datasets = [],
    onDisconnect
}) {
    const {
        themeMode,
        setThemeMode,
        chartSurface,
        setChartSurface,
        reduceEffects,
        setReduceEffects
    } = useTheme();
    const { allPalettes, paletteId, setPaletteId } = usePalette();
    const { uploadAvatar, removeAvatar } = useAuth();

    const fileInputRef = useRef(null);
    const [avatarBusy, setAvatarBusy] = useState(false);
    const [avatarError, setAvatarError] = useState("");

    const totalStorageBytes = useMemo(
        () => datasets.reduce((sum, d) => sum + (d.size_bytes || 0), 0),
        [datasets]
    );
    const totalRows = useMemo(
        () => datasets.reduce((sum, d) => sum + (d.row_count || 0), 0),
        [datasets]
    );
    const formatCounts = useMemo(() => {
        const counts = { CSV: 0, XLSX: 0, XLS: 0 };
        datasets.forEach((d) => {
            const raw = (d.file_type || d.original_filename || "").toLowerCase();
            if (raw.includes("xlsx")) counts.XLSX += 1;
            else if (raw.includes("xls")) counts.XLS += 1;
            else counts.CSV += 1;
        });
        return counts;
    }, [datasets]);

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
            setAvatarError(err?.response?.data?.detail || err?.message || "Failed to update photo.");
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
            setAvatarError(err?.response?.data?.detail || err?.message || "Failed to remove photo.");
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
            setAvatarError(err?.response?.data?.detail || err?.message || "Unable to connect to Google.");
            setAvatarBusy(false);
        }
    };

    const themeOptions = [
        { id: "dark", label: "Dark", Icon: Moon },
        { id: "light", label: "Light", Icon: Sun },
        { id: "system", label: "System", Icon: Monitor }
    ];

    return (
        <div className="space-y-6 max-w-4xl animate-landing-enter">
            {/* Header */}
            <div className="pb-3 border-b border-neutral-200/80 dark:border-white/[0.08]">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                    Workspace Settings
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-neutral-500 dark:text-[#A7ADB8] font-sans">
                    Manage your account photo, appearance, visualization palette, and workspace storage.
                </p>
            </div>

            {/* Profile & Account Details */}
            <div className="rounded-2xl border border-neutral-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0D0F13] p-6 shadow-xs">
                <div className="flex items-center gap-3 mb-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-[#38BDF8] border border-sky-500/20">
                        <User className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            Account Profile
                        </h2>
                        <p className="text-xs text-neutral-500 dark:text-[#A7ADB8] font-sans">
                            Your personal credentials and authenticated workspace identity.
                        </p>
                    </div>
                </div>

                {/* Profile Photo Controls */}
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/60 dark:bg-[#11141A]">
                    <div className="flex items-center gap-3.5">
                        <UserAvatar user={user} sizeClass="h-14 w-14 text-lg" />
                        <div>
                            <div className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA]">
                                Profile Photo
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handleAvatarChange}
                            className="sr-only"
                            aria-label="Upload profile avatar"
                        />
                        <button
                            type="button"
                            disabled={avatarBusy}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-white/[0.1] bg-white dark:bg-[#0D0F13] px-3.5 py-2 text-xs font-semibold text-neutral-800 dark:text-white hover:bg-neutral-100 dark:hover:bg-white/[0.08] transition cursor-pointer disabled:opacity-50"
                        >
                            <Camera className="w-3.5 h-3.5" />
                            <span>{avatarBusy ? "Saving..." : user?.has_custom_avatar ? "Change Photo" : "Upload Photo"}</span>
                        </button>
                        {!user?.avatar_url && (
                            <button
                                type="button"
                                disabled={avatarBusy}
                                onClick={handleSyncGooglePhoto}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-700 dark:text-[#38BDF8] hover:bg-sky-500/20 transition cursor-pointer disabled:opacity-50"
                            >
                                <span>Sync Google Photo</span>
                            </button>
                        )}
                        {user?.has_custom_avatar && (
                            <button
                                type="button"
                                disabled={avatarBusy}
                                onClick={handleRemoveAvatar}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 dark:border-white/[0.1] px-3.5 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition cursor-pointer disabled:opacity-50"
                            >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Remove</span>
                            </button>
                        )}
                    </div>
                </div>

                {avatarError && (
                    <div role="alert" className="mb-4 text-xs font-medium text-rose-600 dark:text-rose-400">
                        {avatarError}
                    </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-sans">
                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold text-neutral-400 dark:text-[#777F8C] uppercase tracking-wider font-mono">
                            Full Name
                        </div>
                        <div className="mt-1 font-bold text-neutral-900 dark:text-[#F7F8FA] text-sm font-display">
                            {user?.name || "Workspace Member"}
                        </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold text-neutral-400 dark:text-[#777F8C] uppercase tracking-wider font-mono">
                            Email Address
                        </div>
                        <div className="mt-1 font-semibold text-neutral-900 dark:text-[#F7F8FA] text-sm truncate font-mono">
                            {user?.email || "user@sightloom.ai"}
                        </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold text-neutral-400 dark:text-[#777F8C] uppercase tracking-wider font-mono">
                            Workspace Tier
                        </div>
                        <div className="mt-1 inline-flex items-center gap-1.5 font-semibold text-sky-600 dark:text-[#38BDF8]">
                            <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                            Personal Workspace · Pro
                        </div>
                    </div>

                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold text-neutral-400 dark:text-[#777F8C] uppercase tracking-wider font-mono">
                            Data Sovereignty
                        </div>
                        <div className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                            <Shield className="w-3.5 h-3.5" />
                            <span>Private Local Encryption</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Interface, Charts & Accessibility */}
            <div className="rounded-2xl border border-neutral-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0D0F13] p-6 shadow-xs space-y-6">
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-[#38BDF8] border border-sky-500/20">
                        <Palette className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            Interface & Visualization
                        </h2>
                        <p className="text-xs text-neutral-500 dark:text-[#A7ADB8] font-sans">
                            Customize theme mode, chart surface contrast, color palette, and motion preferences.
                        </p>
                    </div>
                </div>

                {/* Theme Mode & Chart Surface Row */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-xs font-bold text-neutral-900 dark:text-white mb-2.5">
                            Theme Mode
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-neutral-200/70 dark:bg-[#08090B] border border-neutral-200/70 dark:border-white/[0.06]">
                            {themeOptions.map((opt) => {
                                const Icon = opt.Icon;
                                const active = themeMode === opt.id;
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => setThemeMode(opt.id)}
                                        className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                            active
                                                ? "bg-white dark:bg-white/[0.12] text-neutral-950 dark:text-white shadow-xs"
                                                : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                                        }`}
                                    >
                                        <Icon className="w-3.5 h-3.5" />
                                        <span>{opt.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="p-4 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-xs font-bold text-neutral-900 dark:text-white mb-2.5">
                            Chart Card Surface
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-neutral-200/70 dark:bg-[#08090B] border border-neutral-200/70 dark:border-white/[0.06]">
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
                                        className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                                            active
                                                ? "bg-white dark:bg-white/[0.12] text-neutral-950 dark:text-white shadow-xs"
                                                : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white"
                                        }`}
                                    >
                                        {opt.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Default Chart Palette Picker */}
                <div>
                    <div className="text-xs font-bold text-neutral-900 dark:text-white mb-2.5">
                        Default Chart Palette
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {allPalettes.slice(0, 6).map((pal) => {
                            const active = paletteId === pal.id;
                            const swatches = (pal.dark?.categorical || pal.light?.categorical || []).slice(0, 4);
                            return (
                                <button
                                    key={pal.id}
                                    type="button"
                                    onClick={() => setPaletteId(pal.id)}
                                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                                        active
                                            ? "border-sky-500/50 bg-sky-50/70 dark:bg-white/[0.08] text-neutral-950 dark:text-white"
                                            : "border-neutral-200/80 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A] text-neutral-700 dark:text-neutral-300 hover:border-neutral-300 dark:hover:border-white/20"
                                    }`}
                                >
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="truncate">{pal.name}</span>
                                        {active && <Check className="w-3.5 h-3.5 text-sky-600 dark:text-[#38BDF8] shrink-0" />}
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {swatches.map((hex, i) => (
                                            <span
                                                key={`${pal.id}-sw-${i}`}
                                                className="h-2.5 w-2.5 rounded-full"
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
                <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                    <div className="flex items-center gap-3">
                        <Sparkles className="w-4 h-4 text-sky-600 dark:text-[#38BDF8] shrink-0" />
                        <div>
                            <div className="text-xs font-bold text-neutral-900 dark:text-white">
                                Reduce Motion & Glow Effects
                            </div>
                            <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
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
            </div>

            {/* Storage Quota & Capacity */}
            <div className="rounded-2xl border border-neutral-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0D0F13] p-6 shadow-xs">
                <div className="flex items-center gap-3 mb-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                        <Database className="w-5 h-5" />
                    </div>
                    <div>
                        <h2 className="text-sm sm:text-base font-bold text-neutral-900 dark:text-[#F7F8FA] font-display heading-depth">
                            Storage & Quotas
                        </h2>
                        <p className="text-xs text-neutral-500 dark:text-[#A7ADB8] font-sans">
                            Tabular datasets stored across your workspace environments.
                        </p>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono">
                            Total Datasets
                        </div>
                        <div className="mt-1 text-base font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                            {datasets.length} files
                        </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono">
                            Rows Indexed
                        </div>
                        <div className="mt-1 text-base font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                            {totalRows.toLocaleString()}
                        </div>
                    </div>
                    <div className="p-3.5 rounded-xl border border-neutral-200/70 dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#11141A]">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400 dark:text-[#777F8C] font-mono">
                            Storage Used
                        </div>
                        <div className="mt-1 text-base font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                            {formatBytes(totalStorageBytes)}
                        </div>
                    </div>
                </div>

                <div className="space-y-2.5 font-sans">
                    <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-[#A7ADB8]">
                        <span>Format Breakdown</span>
                        <span className="font-mono font-semibold text-neutral-700 dark:text-neutral-200">
                            CSV {formatCounts.CSV} · XLSX {formatCounts.XLSX} · XLS {formatCounts.XLS}
                        </span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-[#11141A] rounded-full h-2 overflow-hidden border border-neutral-200/50 dark:border-white/[0.08]">
                        <div
                            className="bg-sky-600 dark:bg-[#38BDF8] h-2 rounded-full transition-all duration-300"
                            style={{ width: `${Math.min(100, Math.max(8, datasets.length * 5))}%` }}
                        />
                    </div>
                </div>
            </div>

            {/* Session Card */}
            <div className="rounded-2xl border border-neutral-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0D0F13] px-6 py-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h3 className="text-sm font-bold text-neutral-900 dark:text-[#F7F8FA] font-display">
                        Account Session
                    </h3>
                    <p className="text-xs text-neutral-500 dark:text-[#A7ADB8] mt-0.5 font-sans">
                        Sign out of this browser session and return to the landing page.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={onDisconnect}
                    className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 dark:border-white/[0.12] bg-neutral-50/80 dark:bg-white/[0.04] px-4 py-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/30 hover:bg-rose-50 dark:hover:bg-rose-950/25 transition cursor-pointer self-start sm:self-auto"
                >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                </button>
            </div>
        </div>
    );
}
