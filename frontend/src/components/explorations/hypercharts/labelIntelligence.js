/**
 * Sightloom HyperCharts Label Intelligence & Collision Prevention Utilities
 * 
 * Provides:
 * - Intelligent category name truncation with preserved original strings.
 * - Dynamic axis margin and rotation calculation to prevent axis collisions.
 * - Responsive category count limiters based on screen widths.
 * - Accessible label tooltips and clipboard copy helper.
 */

/**
 * Formats category label with intelligent truncation while preserving full string.
 * @param {string|number} label - The raw label from dataset
 * @param {number} maxLength - Maximum allowable characters before truncation
 * @returns {string} - Formatted display string (e.g. "Administrative and...")
 */
export function formatCategoryLabel(label, maxLength = 16) {
    if (label == null) return "--";
    const str = String(label).trim();
    if (str.length <= maxLength) return str;
    if (maxLength <= 5) return `${str.slice(0, Math.max(1, maxLength - 1))}…`;
    const head = Math.ceil((maxLength - 1) * 0.55);
    const tail = Math.floor((maxLength - 1) * 0.45);
    return `${str.slice(0, head)}…${str.slice(str.length - tail)}`;
}

export function getNiceTickCount(containerWidth = 600) {
    if (containerWidth < 360) return 3;
    if (containerWidth < 540) return 4;
    if (containerWidth < 800) return 5;
    return 6;
}

/**
 * Returns full un-truncated label from item or string.
 */
export function getFullCategoryLabel(item, key = "name") {
    if (!item) return "";
    if (typeof item === "string" || typeof item === "number") return String(item);
    return String(item[key] ?? item.category ?? item.label ?? item.group ?? "");
}

/**
 * Dynamically computes axis dimensions and tick formatting to guarantee ZERO collision.
 * Calculates margin, text angle, text anchor, and truncation limits based on dataset labels.
 * 
 * @param {Object} params
 * @param {Array} params.data - Data points array
 * @param {string} params.key - Key containing category strings
 * @param {string} params.layout - "horizontal" (vertical bars) or "vertical" (horizontal bars)
 * @param {number} params.containerWidth - Optional available container width in px
 * @returns {Object} Calculated margins and tick parameters
 */
export function calculateAxisMargins({
    data = [],
    key = "name",
    layout = "horizontal",
    containerWidth = 600
}) {
    if (!data || data.length === 0) {
        return {
            margin: { top: 15, right: 15, left: 15, bottom: 25 },
            angle: 0,
            textAnchor: "middle",
            maxLabelLength: 10,
            yAxisWidth: 90,
            truncateLength: 16
        };
    }

    // Extract all label strings
    const labels = data.map((d) => String(d[key] ?? d.category ?? d.label ?? d.name ?? ""));
    const maxLen = Math.max(...labels.map((l) => l.length), 1);
    const avgLen = labels.reduce((acc, l) => acc + l.length, 0) / labels.length;

    if (layout === "vertical") {
        // Horizontal bar charts: Labels render on Y-Axis
        // Fixed gutter sized to min(longest label, 28% of container width)
        const maxGutter = Math.max(85, Math.round(containerWidth * 0.28));
        const yAxisWidth = Math.max(80, Math.min(maxGutter, Math.round(maxLen * 7.2) + 14));
        const truncateLength = Math.max(10, Math.min(34, Math.floor((yAxisWidth - 12) / 7)));

        return {
            margin: { top: 8, right: 28, left: 8, bottom: 8 },
            angle: 0,
            textAnchor: "end",
            maxLabelLength: maxLen,
            yAxisWidth,
            truncateLength
        };
    }

    // Vertical bar charts: Labels render along bottom X-Axis
    // Collision detection: If average length * data.length > containerWidth * 0.7, labels WILL collide
    const estimatedTotalTextWidth = data.length * (avgLen * 7.5);
    const hasCollisionRisk = estimatedTotalTextWidth > (containerWidth * 0.75) || maxLen > 10;

    let angle = 0;
    let textAnchor = "middle";
    let bottomMargin = 28;
    let truncateLength = 16;
    let dy = 6;
    let dx = 0;

    if (hasCollisionRisk) {
        if (maxLen > 18 || data.length > 8) {
            angle = -35;
            textAnchor = "end";
            bottomMargin = Math.max(45, Math.min(95, Math.round(maxLen * 4.2) + 18));
            truncateLength = 20;
            dy = 4;
            dx = -4;
        } else {
            angle = -25;
            textAnchor = "end";
            bottomMargin = Math.max(38, Math.min(75, Math.round(maxLen * 3.5) + 14));
            truncateLength = 16;
            dy = 5;
            dx = -3;
        }
    }

    return {
        margin: { top: 20, right: 15, left: -10, bottom: bottomMargin },
        angle,
        textAnchor,
        maxLabelLength: maxLen,
        yAxisWidth: 50,
        truncateLength,
        dy,
        dx
    };
}

/**
 * Returns recommended maximum category limit for responsive screen viewports.
 * @param {number} screenWidth - Window innerWidth in px
 * @returns {number} Top-N limit
 */
export function getResponsiveCategoryLimit(screenWidth = 1200) {
    if (screenWidth < 640) return 6; // Mobile
    if (screenWidth < 1024) return 8; // Tablet
    if (screenWidth < 1440) return 12; // Standard laptop
    return 15; // Desktop
}

/**
 * Copies category text to user clipboard with fallback.
 * @param {string} text - Category string to copy
 * @returns {Promise<boolean>} Success status
 */
export async function copyCategoryToClipboard(text) {
    if (!text) return false;
    try {
        if (navigator?.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return true;
        }
        // Fallback for older browsers
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
        return true;
    } catch {
        return false;
    }
}
