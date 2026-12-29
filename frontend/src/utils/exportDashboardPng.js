/**
 * Client-side dashboard PNG exporter.
 * Composites visible KPI cards, chart SVGs (with resolved CSS custom properties),
 * and WebGL/2D Canvas charts onto a theme-aware high-DPI PNG image.
 */

const CSS_VAR_REGEX = /var\((--[a-zA-Z0-9_-]+)(?:,\s*([^)]+))?\)/g;

function getCssVarMap() {
    const style = getComputedStyle(document.documentElement);
    const cache = new Map();
    return (name, fallback = "#888888") => {
        if (cache.has(name)) return cache.get(name);
        const val = style.getPropertyValue(name)?.trim() || fallback;
        cache.set(name, val);
        return val;
    };
}

function resolveCssVarsInString(str, resolveVar) {
    if (!str || !str.includes("var(")) return str;
    return str.replace(CSS_VAR_REGEX, (_, name, fb) => resolveVar(name, (fb || "#888888").trim()));
}

function cloneAndResolveSvg(svgEl, resolveVar) {
    const rect = svgEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || Number(svgEl.getAttribute("width")) || 400));
    const h = Math.max(1, Math.round(rect.height || Number(svgEl.getAttribute("height")) || 240));
    const clone = svgEl.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(w));
    clone.setAttribute("height", String(h));
    if (!clone.getAttribute("viewBox")) {
        clone.setAttribute("viewBox", `0 0 ${w} ${h}`);
    }

    const origNodes = [svgEl, ...svgEl.querySelectorAll("*")];
    const cloneNodes = [clone, ...clone.querySelectorAll("*")];
    const visualProps = [
        "fill",
        "stroke",
        "stop-color",
        "color",
        "font-family",
        "font-size",
        "font-weight",
        "opacity",
        "fill-opacity",
        "stroke-opacity"
    ];

    for (let i = 0; i < cloneNodes.length; i += 1) {
        const src = origNodes[i];
        const dst = cloneNodes[i];
        if (!src || !dst) continue;

        for (const attr of Array.from(dst.attributes || [])) {
            if (attr.value && attr.value.includes("var(")) {
                dst.setAttribute(attr.name, resolveCssVarsInString(attr.value, resolveVar));
            }
        }
        const styleAttr = dst.getAttribute("style");
        if (styleAttr && styleAttr.includes("var(")) {
            dst.setAttribute("style", resolveCssVarsInString(styleAttr, resolveVar));
        }

        const cs = getComputedStyle(src);
        const tag = dst.tagName?.toLowerCase() || "";
        if (["text", "tspan", "path", "rect", "circle", "line", "polygon", "polyline"].includes(tag)) {
            for (const prop of visualProps) {
                const computedVal = cs.getPropertyValue(prop);
                if (computedVal && !dst.style[prop]) {
                    dst.style[prop] = computedVal;
                }
            }
        }
    }

    const serialized = resolveCssVarsInString(new XMLSerializer().serializeToString(clone), resolveVar);
    return { svgString: serialized, width: w, height: h };
}

function loadSvgImage(svgString) {
    return new Promise((resolve, reject) => {
        const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };
        img.onerror = (err) => {
            URL.revokeObjectURL(url);
            reject(err);
        };
        img.src = url;
    });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function collectVisibleCards(containerEl) {
    const candidates = Array.from(
        containerEl.querySelectorAll('.hyper-card, [data-export-card="true"], [data-kpi-card="true"]')
    ).filter((el) => {
        const rect = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return rect.width > 40 && rect.height > 40 && cs.display !== "none" && cs.visibility !== "hidden";
    });

    // Fallback: collect direct surface cards containing headings/charts/KPIs
    if (candidates.length === 0) {
        const svgs = Array.from(containerEl.querySelectorAll(".recharts-surface, canvas, svg"))
            .map((el) => el.closest('[class*="border"][class*="rounded"]') || el.parentElement)
            .filter(Boolean);
        for (const c of svgs) {
            if (!candidates.includes(c)) candidates.push(c);
        }
    }

    // Remove nested duplicates
    return candidates.filter(
        (el) => !candidates.some((other) => other !== el && other.contains(el))
    );
}

export async function exportDashboardPng({
    containerEl,
    datasetName = "Dataset",
    activeTab = "overview",
    filterSummary = "",
    paletteName = ""
}) {
    if (!containerEl) {
        throw new Error("Dashboard container is not mounted");
    }

    const resolveVar = getCssVarMap();
    const bg = resolveVar("--bg", "#0b0d12");
    const surface = resolveVar("--surface", "#131722");
    const border = resolveVar("--border", "rgba(255,255,255,0.12)");
    const text = resolveVar("--text", "#f8fafc");
    const textMuted = resolveVar("--text-muted", "#94a3b8");
    const accent = resolveVar("--accent", "#7c5cff");
    const fontSans = resolveVar("--font-sans", "Inter, system-ui, sans-serif");
    const fontMono = resolveVar("--font-mono", "ui-monospace, monospace");

    const cards = collectVisibleCards(containerEl);
    if (cards.length === 0) {
        throw new Error("No visible cards or charts to capture in this view");
    }

    const containerRect = containerEl.getBoundingClientRect();
    const cardBoxes = cards.map((el) => {
        const r = el.getBoundingClientRect();
        return {
            el,
            x: r.left - containerRect.left,
            y: r.top - containerRect.top,
            w: r.width,
            h: r.height
        };
    });

    const minX = Math.min(...cardBoxes.map((b) => b.x));
    const minY = Math.min(...cardBoxes.map((b) => b.y));
    const maxX = Math.max(...cardBoxes.map((b) => b.x + b.w));
    const maxY = Math.max(...cardBoxes.map((b) => b.y + b.h));

    const pad = 28;
    const headerH = 56;
    const width = Math.max(820, Math.ceil(maxX - minX + pad * 2));
    const height = Math.max(400, Math.ceil(maxY - minY + headerH + pad * 2));
    const dpr = Math.min(2, window.devicePixelRatio || 1.5);

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not acquire 2D canvas context");

    ctx.scale(dpr, dpr);

    // Paint theme canvas background
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Paint export header bar
    ctx.fillStyle = accent;
    ctx.fillRect(pad, pad, 4, 28);
    ctx.fillStyle = text;
    ctx.font = `600 16px ${fontSans}`;
    ctx.fillText(`Sightloom · ${datasetName} (${activeTab})`, pad + 14, pad + 14);
    ctx.fillStyle = textMuted;
    ctx.font = `400 11px ${fontMono}`;
    const metaLine = [
        paletteName ? `Palette: ${paletteName}` : "",
        filterSummary || "All rows",
        `Exported ${new Date().toLocaleString()}`
    ]
        .filter(Boolean)
        .join("  |  ");
    ctx.fillText(metaLine.slice(0, 120), pad + 14, pad + 32);

    // Render each visible card cleanly
    for (const box of cardBoxes) {
        const cx = pad + (box.x - minX);
        const cy = pad + headerH + (box.y - minY);

        drawRoundedRect(ctx, cx, cy, box.w, box.h, 14);
        ctx.fillStyle = surface;
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = border;
        ctx.stroke();

        // Draw card headings / KPI numbers
        const headingEl = box.el.querySelector("h1, h2, h3, h4");
        if (headingEl) {
            const hr = headingEl.getBoundingClientRect();
            const hx = cx + (hr.left - box.el.getBoundingClientRect().left);
            const hy = cy + (hr.top - box.el.getBoundingClientRect().top) + 14;
            ctx.fillStyle = text;
            ctx.font = `600 13px ${fontSans}`;
            ctx.fillText((headingEl.textContent || "").trim().slice(0, 65), hx, hy);
        }

        // Draw KPI numeric text / sublabels when card has no large chart
        const svgs = Array.from(box.el.querySelectorAll("svg")).filter((s) => {
            const sr = s.getBoundingClientRect();
            return sr.width >= 48 && sr.height >= 48 && !s.closest("button");
        });
        const canvases = Array.from(box.el.querySelectorAll("canvas")).filter((c) => {
            const cr = c.getBoundingClientRect();
            return cr.width >= 48 && cr.height >= 48;
        });

        if (svgs.length === 0 && canvases.length === 0) {
            // Render visible text nodes inside KPI / summary cards
            const parentRect = box.el.getBoundingClientRect();
            const textEls = Array.from(box.el.querySelectorAll("div, span, p")).filter((node) => {
                if (node === headingEl || node.children.length > 0) return false;
                const txt = (node.textContent || "").trim();
                return txt.length > 0 && txt.length < 120;
            });
            for (const node of textEls) {
                const nr = node.getBoundingClientRect();
                const cs = getComputedStyle(node);
                const nx = cx + (nr.left - parentRect.left);
                const ny = cy + (nr.top - parentRect.top) + Math.min(26, parseFloat(cs.fontSize || "12") * 0.9);
                ctx.fillStyle = cs.color || text;
                const fSize = cs.fontSize || "12px";
                const fWeight = cs.fontWeight || "400";
                const fam = cs.fontFamily || fontSans;
                ctx.font = `${fWeight} ${fSize} ${fam}`;
                ctx.fillText((node.textContent || "").trim(), nx, ny, Math.max(40, nr.width + 12));
            }
        }

        const cardRect = box.el.getBoundingClientRect();
        for (const svgEl of svgs) {
            try {
                const sr = svgEl.getBoundingClientRect();
                const { svgString, width: sw, height: sh } = cloneAndResolveSvg(svgEl, resolveVar);
                const img = await loadSvgImage(svgString);
                ctx.drawImage(img, cx + (sr.left - cardRect.left), cy + (sr.top - cardRect.top), sw, sh);
            } catch {
                // Skip non-serializable SVG icon without aborting full dashboard PNG
            }
        }

        for (const chartCanvas of canvases) {
            try {
                const cr = chartCanvas.getBoundingClientRect();
                ctx.drawImage(
                    chartCanvas,
                    cx + (cr.left - cardRect.left),
                    cy + (cr.top - cardRect.top),
                    cr.width,
                    cr.height
                );
            } catch {
                // Skip tainted canvas
            }
        }
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) {
        throw new Error("Failed to encode PNG image");
    }
    return { blob, width, height, cardCount: cards.length };
}
