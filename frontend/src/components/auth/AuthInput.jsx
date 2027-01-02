import React, { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export default function AuthInput({
    id,
    label,
    type = "text",
    value,
    onChange,
    placeholder,
    required = false,
    autoComplete,
    icon: Icon,
    error,
    helperText,
    disabled = false,
    compact = false,
    className = ""
}) {
    const [showPassword, setShowPassword] = useState(false);
    const isPassword = type === "password";
    const inputType = isPassword ? (showPassword ? "text" : "password") : type;

    return (
        <div className={`w-full ${className}`}>
            {label && (
                <label
                    htmlFor={id}
                    className={`block text-xs font-semibold text-neutral-800 dark:text-neutral-300 select-none ${
                        compact ? "mb-1" : "mb-2"
                    }`}
                >
                    {label}
                    {required && <span className="text-rose-500 ml-1">*</span>}
                </label>
            )}

            <div className="relative flex items-center">
                {/* Left Icon Slot */}
                {Icon && (
                    <div className="pointer-events-none absolute left-3.5 flex items-center justify-center text-neutral-500 dark:text-neutral-500">
                        <Icon className="w-4 h-4" />
                    </div>
                )}

                <input
                    id={id}
                    name={id}
                    type={inputType}
                    value={value}
                    onChange={onChange}
                    placeholder={placeholder}
                    required={required}
                    autoComplete={autoComplete}
                    disabled={disabled}
                    className={`w-full rounded-xl border bg-white dark:bg-[#121319] text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 dark:placeholder:text-neutral-500 transition-all duration-200 outline-none shadow-sm ${
                        compact ? "py-2" : "py-2.5"
                    } ${
                        Icon ? "pl-10" : "pl-3.5"
                    } ${isPassword ? "pr-10" : "pr-3.5"} ${
                        error
                            ? "border-rose-500 focus:border-rose-500 dark:border-rose-500"
                            : "border-neutral-300 hover:border-neutral-400 focus:border-neutral-950 focus:ring-1 focus:ring-neutral-950/10 dark:border-neutral-800 dark:hover:border-neutral-700 dark:focus:border-neutral-400 dark:focus:ring-0"
                    } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
                />

                {/* Show / Hide Password Toggle */}
                {isPassword && (
                    <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        tabIndex={-1}
                        className="absolute right-3 text-neutral-500 hover:text-neutral-800 dark:text-neutral-500 dark:hover:text-neutral-300 p-1 cursor-pointer transition-colors"
                    >
                        {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                        ) : (
                            <Eye className="w-4 h-4" />
                        )}
                    </button>
                )}
            </div>

            {/* Error Message */}
            {error && (
                <p className="mt-1.5 text-xs text-rose-500 dark:text-rose-400 font-medium">
                    {error}
                </p>
            )}

            {/* Helper Text (when no error) */}
            {!error && helperText && (
                <p className="mt-1.5 text-xs text-neutral-600 dark:text-neutral-400 font-medium">
                    {helperText}
                </p>
            )}
        </div>
    );
}

