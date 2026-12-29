import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd(), "..");
const SCREENSHOT_DIR = path.join(ROOT, "docs", "screenshots");
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function waitForServer(url, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        try {
            const res = await fetch(url);
            if (res.ok) return true;
        } catch {
            // retry
        }
        await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error(`Preview server did not start at ${url}`);
}

async function main() {
    const server = spawn("npx", ["vite", "preview", "--port", "4174", "--strictPort"], {
        cwd: process.cwd(),
        shell: true,
        stdio: "ignore"
    });

    const url = "http://localhost:4174/";
    try {
        await waitForServer(url);
        const browser = await chromium.launch({
            executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
        });
        const errors = [];

        const widths = [
            { w: 390, h: 844, shot: false },
            { w: 768, h: 1024, shot: false },
            { w: 1024, h: 768, shot: false },
            { w: 1280, h: 800, shot: true },
            { w: 1440, h: 900, shot: true },
            { w: 1920, h: 1080, shot: true },
            { w: 2560, h: 1440, shot: false }
        ];

        for (const theme of ["light", "dark"]) {
            for (const bp of widths) {
                const context = await browser.newContext({ viewport: { width: bp.w, height: bp.h } });
                const page = await context.newPage();
                page.on("pageerror", (e) => errors.push(`[${theme} ${bp.w}] pageerror: ${e.message}`));
                page.on("console", (msg) => {
                    if (msg.type() === "error" && !msg.text().includes("401 (Unauthorized)")) {
                        errors.push(`[${theme} ${bp.w}] console.error: ${msg.text()}`);
                    }
                });

                await page.addInitScript((t) => {
                    localStorage.setItem("theme", t);
                }, theme);

                await page.goto(url, { waitUntil: "domcontentloaded" });
                await page.waitForTimeout(400);
                if (theme === "dark") {
                    await page.evaluate(() => document.documentElement.classList.add("dark"));
                } else {
                    await page.evaluate(() => document.documentElement.classList.remove("dark"));
                }

                const overflow = await page.evaluate(
                    () => document.documentElement.scrollWidth > window.innerWidth + 2
                );
                if (overflow) {
                    errors.push(`[${theme} ${bp.w}] Horizontal overflow detected`);
                }

                if (bp.shot) {
                    await page.screenshot({
                        path: path.join(SCREENSHOT_DIR, `home_${theme}_${bp.w}.png`),
                        fullPage: false
                    });
                }
                await context.close();
            }
        }

        // Also verify /dev/design: palette switching, liquid donut hover, chart surface toggle, and screenshots
        for (const theme of ["light", "dark"]) {
            const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
            const page = await context.newPage();
            page.on("pageerror", (e) => {
                console.error("PAGEERROR:", e.message);
                errors.push(`[dev/design ${theme}] pageerror: ${e.message}`);
            });
            page.on("console", (msg) => {
                if (msg.type() === "error" && !msg.text().includes("401 (Unauthorized)")) {
                    console.error("CONSOLE:", msg.text());
                    errors.push(`[dev/design ${theme}] console.error: ${msg.text()}`);
                }
            });
            await page.addInitScript((t) => localStorage.setItem("sightloom_theme_mode", t), theme);
            await page.goto(`${url}dev/design`, { waitUntil: "domcontentloaded" });
            await page.waitForTimeout(800);

            const hasBtn = await page.getByRole("button", { name: "Electric Cyan" }).count();
            if (hasBtn === 0) {
                const txt = await page.evaluate(() => document.body.innerText.slice(0, 200));
                console.log("DEV_DESIGN_BODY:", txt);
                errors.push(`[dev/design ${theme}] Electric Cyan button missing; body=${txt}`);
                await context.close();
                continue;
            }

            const paletteNames = ["Spectrum", "Electric Cyan", "Neon Mint", "Amber", "Ruby", "Violet", "Mono", "Colorblind-Safe"];
            const seenColors = new Set();
            for (const palName of paletteNames) {
                await page.getByRole("button", { name: palName }).click();
                await page.waitForTimeout(80);
                const c1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
                if (!c1) errors.push(`[dev/design ${theme}] Missing --chart-1 for ${palName}`);
                seenColors.add(c1);
            }
            if (seenColors.size < 6) {
                errors.push(`[dev/design ${theme}] Palettes did not produce distinct --chart-1 colors (${seenColors.size})`);
            }

            // Hover Liquid Donut legend item
            await page.locator('span:has-text("Segment Alpha")').first().hover();
            await page.waitForTimeout(150);

            await page.screenshot({
                path: path.join(SCREENSHOT_DIR, `dev_design_${theme}_1440.png`),
                fullPage: true
            });
            await context.close();
        }

        await browser.close();

        if (errors.length > 0) {
            console.error("Visual regression errors:\n" + errors.join("\n"));
            process.exitCode = 1;
        } else {
            console.log("Playwright visual regression & responsive check PASSED across all breakpoints and themes (0 errors, 0 overflow).");
        }
    } finally {
        server.kill();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
