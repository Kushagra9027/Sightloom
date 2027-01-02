import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { isChunkLoadError } from "../../utils/lazyWithRetry";

/**
 * Optical dark-glass error boundary isolating any workspace or tab crash
 * so a single unexpected render or chart error never takes down Sightloom.
 */
export default class SectionErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, errorMessage: "", isChunkError: false };
    }

    static getDerivedStateFromError(error) {
        return {
            hasError: true,
            errorMessage: error?.message || "An unexpected rendering error occurred.",
            isChunkError: isChunkLoadError(error),
        };
    }

    componentDidCatch(error, info) {
        if (typeof console !== "undefined") {
            console.error(`[SectionErrorBoundary:${this.props.label || "section"}]`, error, info);
        }
    }

    componentDidUpdate(prevProps) {
        // Automatically reset error state when switching datasets or tabs
        if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
            this.setState({ hasError: false, errorMessage: "", isChunkError: false });
        }
    }

    handleRetry = () => {
        if (this.state.isChunkError && typeof window !== "undefined") {
            window.location.reload();
            return;
        }
        this.setState({ hasError: false, errorMessage: "", isChunkError: false });
        this.props.onRetry?.();
    };

    render() {
        if (this.state.hasError) {
            const label = this.props.label || "this section";
            return (
                <div
                    role="alert"
                    className="relative overflow-hidden rounded-[22px] border border-white/75 dark:border-white/[0.08] bg-white/72 dark:bg-[rgba(13,17,26,0.62)] backdrop-blur-[24px] p-8 text-center space-y-4 shadow-[0_18px_48px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.08)]"
                >
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/12 border border-rose-500/25 text-rose-500 dark:text-rose-400">
                        <AlertTriangle size={22} strokeWidth={1.8} />
                    </div>
                    <div className="space-y-1 max-w-md mx-auto">
                        <h3 className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--text)]">
                            Unable to render {label}
                        </h3>
                        <p className="text-[13px] text-[var(--text-muted)] leading-relaxed">
                            {this.state.errorMessage}
                        </p>
                    </div>
                    <div className="flex items-center justify-center gap-2 pt-1">
                        <button
                            type="button"
                            onClick={this.handleRetry}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[12.5px] font-medium border border-neutral-200/80 dark:border-white/[0.12] bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90 transition cursor-pointer"
                        >
                            <RotateCcw size={13} />
                            Try again
                        </button>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}
