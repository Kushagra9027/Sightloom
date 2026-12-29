import React, { useEffect, useMemo, useState } from "react";

const _gravatarCache = new Map();

async function computeSha256Hex(input) {
    if (typeof window === "undefined" || !window.crypto?.subtle) return "";
    const normalized = input.trim().toLowerCase();
    if (_gravatarCache.has(normalized)) return _gravatarCache.get(normalized);
    try {
        const bytes = new TextEncoder().encode(normalized);
        const digest = await window.crypto.subtle.digest("SHA-256", bytes);
        const hex = Array.from(new Uint8Array(digest))
            .map((b) => b.toString(16).padStart(2, "0"))
            .join("");
        _gravatarCache.set(normalized, hex);
        return hex;
    } catch {
        return "";
    }
}

/**
 * Resizes and center-crops an uploaded image file to a square data URL (<= 256x256)
 * so custom profile avatars stay fast, crisp, and lightweight in storage.
 */
export function resizeImageToDataUrl(file, maxSize = 256) {
    return new Promise((resolve, reject) => {
        if (!file || !file.type?.startsWith("image/")) {
            reject(new Error("Please choose a PNG, JPEG, WebP, or GIF image."));
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            reject(new Error("Image must be smaller than 10 MB."));
            return;
        }

        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Failed to read the selected image."));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
            img.onload = () => {
                try {
                    const side = Math.min(img.naturalWidth || maxSize, img.naturalHeight || maxSize);
                    const sx = Math.max(0, Math.floor(((img.naturalWidth || side) - side) / 2));
                    const sy = Math.max(0, Math.floor(((img.naturalHeight || side) - side) / 2));
                    const target = Math.min(maxSize, side);

                    const canvas = document.createElement("canvas");
                    canvas.width = target;
                    canvas.height = target;
                    const ctx = canvas.getContext("2d");
                    if (!ctx) {
                        reject(new Error("Canvas rendering is unavailable."));
                        return;
                    }
                    ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
                    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
                    resolve(dataUrl);
                } catch (err) {
                    reject(err instanceof Error ? err : new Error("Image processing failed."));
                }
            };
            img.src = String(reader.result || "");
        };
        reader.readAsDataURL(file);
    });
}

function AvatarImageChain({ directAvatar, email, initial, altText, sizeClass, className }) {
    const [gravatarUrl, setGravatarUrl] = useState("");
    const [step, setStep] = useState(0);

    useEffect(() => {
        let active = true;
        if (directAvatar || !email) {
            return () => {
                active = false;
            };
        }
        computeSha256Hex(email).then((hex) => {
            if (active && hex) {
                setGravatarUrl(`https://www.gravatar.com/avatar/${hex}?s=128&d=404`);
            }
        });
        return () => {
            active = false;
        };
    }, [directAvatar, email]);

    const candidates = useMemo(() => {
        const list = [];
        if (directAvatar) list.push(directAvatar);
        if (gravatarUrl) list.push(gravatarUrl);
        return list;
    }, [directAvatar, gravatarUrl]);

    const activeSrc = candidates[step] || "";

    return (
        <div
            className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold select-none ring-2 ring-neutral-200/80 dark:ring-white/15 ${sizeClass} ${className}`}
        >
            {activeSrc ? (
                <img
                    src={activeSrc}
                    alt={altText}
                    onError={() => setStep((prev) => prev + 1)}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                />
            ) : (
                <span>{initial}</span>
            )}
        </div>
    );
}

/**
 * Circular User Avatar with automatic fallback chain:
 * 1. Custom uploaded photo or Google/GitHub OAuth account photo (`user.avatar_url`)
 * 2. Gravatar mail photo (`d=404`)
 * 3. Crisp styled initial badge
 */
export default function UserAvatar({
    user,
    sizeClass = "h-8 w-8 text-xs",
    className = ""
}) {
    const directAvatar = user?.avatar_url || "";
    const email = user?.email || "";
    const initial = (user?.name || email || "U").trim()[0]?.toUpperCase() || "U";
    const altText = user?.name || email || "User avatar";

    return (
        <AvatarImageChain
            key={`${directAvatar}|${email}`}
            directAvatar={directAvatar}
            email={email}
            initial={initial}
            altText={altText}
            sizeClass={sizeClass}
            className={className}
        />
    );
}
