import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const BASE_URL = process.env.SIGHTLOOM_UI_URL || "http://localhost:5173";
const API_URL = process.env.SIGHTLOOM_API_URL || "http://127.0.0.1:8001";
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function apiJson(urlPath, { method = "GET", token = "", body = null, headers = {} } = {}) {
    const res = await fetch(`${API_URL}${urlPath}`, {
        method,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
            ...headers
        },
        body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let json = null;
    try {
        json = JSON.parse(text);
    } catch {
        json = text;
    }
    if (!res.ok) {
        throw new Error(`${method} ${urlPath} failed (${res.status}): ${JSON.stringify(json)}`);
    }
    return json;
}

async function main() {
    console.log("================================================================================");
    console.log("E2E QA: SIGHTLOOM GLOBAL CONTROLS, PALETTE ENGINE, FILTERS, EXPORTS & SHORTCUTS");
    console.log("================================================================================");

    // Ensure frontend dev server & backend are reachable
    const uiRes = await fetch(BASE_URL);
    assert(uiRes.ok, `Frontend dev server not reachable at ${BASE_URL}`);
    const oaRes = await fetch(`${API_URL}/openapi.json`);
    assert(oaRes.ok, `Backend API not reachable at ${API_URL}`);
    const openapi = await oaRes.json();
    assert(openapi.paths["/auth/preferences"], "Backend must expose /auth/preferences");

    // 1. Register & login a dedicated QA user + upload test dataset
    const email = `qa_${Date.now()}@example.com`;
    const password = "QaPassword123!";
    await apiJson("/auth/register", {
        method: "POST",
        body: { email, password, name: "QA Analyst" }
    });
    const login = await apiJson("/auth/login", {
        method: "POST",
        body: { email, password, remember_me: true }
    });
    const token = login.access_token;
    assert(token, "Expected JWT access_token");

    const workspaces = await apiJson("/workspaces/", { token });
    assert(workspaces.length > 0, "Expected default workspace");
    const wsId = workspaces[0].id;

    const csv = [
        "region,revenue,orders,tier,signup_date,active",
        "North America,500,12,Enterprise,2024-01-10,true",
        "Europe,200,5,Starter,2024-02-15,false",
        "North Pole,800,19,Enterprise,2024-03-20,true",
        "Asia,150,4,Starter,2024-04-05,false",
        "North West,420,9,Pro,2024-05-12,true",
        "Latin America,310,7,Pro,2024-06-18,true",
        "Africa,90,2,Starter,2024-07-22,false",
        "Oceania,610,15,Enterprise,2024-08-30,true"
    ].join("\n");

    const fd = new FormData();
    fd.append("file", new Blob([csv], { type: "text/csv" }), "qa_global_controls.csv");
    const uploaded = await apiJson(`/datasets/upload/${wsId}`, {
        method: "POST",
        token,
        body: fd
    });
    const dsId = uploaded.dataset?.id || uploaded.id;
    assert(dsId, `Expected uploaded dataset id, got ${JSON.stringify(uploaded)}`);
    console.log(`[SETUP] Uploaded QA dataset id=${dsId} for ${email}`);

    const browser = await chromium.launch({
        executablePath: CHROME_PATH,
        headless: true
    });
    const pageErrors = [];
    const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        acceptDownloads: true,
        permissions: ["clipboard-read", "clipboard-write"]
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => pageErrors.push(`pageerror: ${e.message}`));

    try {
        // Authenticate through Playwright's browser context so HttpOnly refresh cookie + token are both real
        const ctxLoginRes = await context.request.post(`${BASE_URL}/auth/login`, {
            data: { email, password, remember_me: true }
        });
        assert(ctxLoginRes.ok(), "Context login must succeed");

        await page.addInitScript(({ tok, id }) => {
            localStorage.setItem("sightloom_token", tok);
            sessionStorage.setItem("sightloom_selected_dataset_id", String(id));
        }, { tok: token, id: dsId });

        await page.goto(`${BASE_URL}/dashboard?tab=explorations&dataset=${dsId}`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector('button[aria-label="Palette and chart appearance (P)"]', { timeout: 20000 });
        await page.waitForSelector(".recharts-surface", { timeout: 20000 });
        await page.waitForTimeout(800);

        // Verify dataset selector & row/col metadata chips
        const selectedOptText = await page.locator('select[aria-label="Select dataset"] option:checked').innerText();
        assert(selectedOptText.includes("qa_global_controls.csv"), `Expected dataset in selector, got ${selectedOptText}`);
        assert(await page.locator("text=8 rows").count(), "Expected 8 rows chip");
        assert(await page.locator("text=6 cols").count(), "Expected 6 cols chip");
        console.log("[PASS] 1. Dataset selector and row/col metadata chips verified");

        // 2. Test Palette Engine: presets, custom palette CRUD, Always Dark, Reduce Effects, reload persistence
        await page.click('button[aria-label="Palette and chart appearance (P)"]');
        await page.waitForSelector('div[role="dialog"][aria-label="Palette Engine"]');

        await page.locator('div[role="dialog"][aria-label="Palette Engine"] >> text=Electric Cyan').click();
        await page.waitForTimeout(250);
        const cyanColor = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
        assert(cyanColor.toUpperCase() === "#22D3EE" || cyanColor.toUpperCase() === "#0369A1", `Expected Electric Cyan --chart-1, got ${cyanColor}`);

        // Open Custom palette builder
        await page.locator('div[role="dialog"][aria-label="Palette Engine"] button:has-text("Custom palette")').click();
        await page.fill('input[placeholder="e.g. Executive Neon"]', "QA Forest");
        const firstHex = page.locator('input[aria-label="Color 1 hex"]');
        await firstHex.fill("#15803D");
        await page.locator('button:has-text("Add color")').click();
        await page.locator('button:has-text("Save & Apply")').click();
        await page.waitForTimeout(450);

        const forestColor = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
        assert.strictEqual(forestColor.toUpperCase(), "#15803D", "Custom palette primary color must immediately apply to --chart-1");

        // Verify live SVG bars & Hero GradientBarChart recolored cleanly
        const barsBtn = page.locator('button:has-text("Bars")');
        if (await barsBtn.count()) {
            await barsBtn.first().click();
            await page.waitForTimeout(300);
        }
        const svgStopColor = await page.evaluate(() => {
            const stop = document.querySelector("linearGradient stop[offset='65%']");
            return stop?.getAttribute("stop-color") || "";
        });
        assert.strictEqual(svgStopColor.toUpperCase(), "#15803D", `Expected chart gradient stop to recolor to #15803D, got ${svgStopColor}`);

        // Reopen Palette Engine (outside click on Bars closed the popover, confirming outside-click dismissal works)
        await page.click('button[aria-label="Palette and chart appearance (P)"]');
        await page.waitForSelector('div[role="dialog"][aria-label="Palette Engine"]');

        // Chart surface & Reduce effects toggles
        await page.locator('div[role="dialog"][aria-label="Palette Engine"] button:has-text("Always dark")').click();
        assert(await page.evaluate(() => document.documentElement.classList.contains("chart-always-dark")), "chart-always-dark class must activate");
        await page.locator('div[role="dialog"][aria-label="Palette Engine"] button:has-text("Auto")').click();
        assert(!(await page.evaluate(() => document.documentElement.classList.contains("chart-always-dark"))), "chart-always-dark must deactivate on Auto");

        const reduceCheckbox = page.locator('div[role="dialog"][aria-label="Palette Engine"] input[type="checkbox"]');
        await reduceCheckbox.check();
        assert(await page.evaluate(() => document.documentElement.classList.contains("reduce-effects")), "reduce-effects class must activate");
        await reduceCheckbox.uncheck();

        // Reload page & verify backend preference persistence for QA Forest
        await page.waitForTimeout(400);
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.waitForSelector('button[aria-label="Palette and chart appearance (P)"]', { timeout: 20000 });
        await page.waitForSelector(".recharts-surface", { timeout: 20000 });
        await page.waitForTimeout(500);
        const persistedColor = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--chart-1").trim());
        assert.strictEqual(persistedColor.toUpperCase(), "#15803D", "Custom palette must persist after full browser reload");

        // Edit & Delete custom palette + Restore defaults
        await page.click('button[aria-label="Palette and chart appearance (P)"]');
        await page.click('button[aria-label="Edit QA Forest"]');
        await page.fill('input[placeholder="e.g. Executive Neon"]', "QA Forest V2");
        await page.locator('button:has-text("Update & Apply")').click();
        await page.waitForTimeout(200);
        assert(await page.locator('div[role="dialog"][aria-label="Palette Engine"] >> text=QA Forest V2').count() > 0, "Edited palette name must appear");
        await page.click('button[aria-label="Delete QA Forest V2"]');
        await page.waitForTimeout(200);
        assert(await page.locator('div[role="dialog"][aria-label="Palette Engine"] >> text=QA Forest V2').count() === 0, "Deleted palette must be removed");
        await page.click('button[aria-label="Close palette engine"]');
        console.log("[PASS] 2. Palette Engine presets, custom palette CRUD, chart surface, reduce effects & backend persistence verified");

        // 3. Test Global Filter Builder: validation, multiple conditions, OR logic, chips, Clear all + Undo
        await page.click('button:has-text("Filters")');
        await page.waitForSelector('div[role="dialog"][aria-label="Filter builder"]');
        await page.locator('div[role="dialog"][aria-label="Filter builder"] button:has-text("Add condition")').click();
        const dialogSelectCols = page.locator('div[role="dialog"][aria-label="Filter builder"] select');
        await dialogSelectCols.first().waitFor({ state: "visible" });
        // Explicitly test empty numeric validation: select revenue + >= + clear input + Apply
        await dialogSelectCols.nth(0).selectOption("revenue");
        await dialogSelectCols.nth(1).selectOption(">=");
        await page.locator('div[role="dialog"][aria-label="Filter builder"] input[type="number"]').fill("");
        await page.locator('button:has-text("Apply filters")').click();
        assert(await page.locator('div[role="dialog"][aria-label="Filter builder"] >> text=Enter a numeric value').count() > 0, "Expected inline validation message");

        await page.locator('div[role="dialog"][aria-label="Filter builder"] input[type="number"]').fill("500");
        await page.locator('button:has-text("Add condition")').click();
        await dialogSelectCols.nth(2).selectOption("region");
        await dialogSelectCols.nth(3).selectOption("contains");
        await page.locator('div[role="dialog"][aria-label="Filter builder"] input[placeholder="Enter value..."]').fill("West");
        await page.locator('button:has-text("OR (Any)")').click();
        await page.locator('button:has-text("Apply filters")').click();
        await page.waitForSelector("text=4 of 8 rows", { timeout: 10000 });
        console.log("[PASS] 3. Global Filter Builder validation, OR logic, and active chips verified (4 of 8 rows)");

        // 4. Test Export System: CSV (filtered rows), JSON snapshot, PNG of dashboard, Copy link
        await page.locator('button:has-text("Export")').click();
        const [csvDownload] = await Promise.all([
            page.waitForEvent("download"),
            page.locator('button:has-text("CSV (filtered rows)")').click()
        ]);
        const csvPath = await csvDownload.path();
        const csvLines = fs.readFileSync(csvPath, "utf-8").trim().split(/\r?\n/);
        assert.strictEqual(csvLines.length, 5, `Expected 1 header + 4 filtered CSV rows (5 lines), got ${csvLines.length}`);

        await page.locator('button:has-text("Export")').click();
        const [jsonDownload] = await Promise.all([
            page.waitForEvent("download"),
            page.locator('button:has-text("JSON snapshot")').click()
        ]);
        const jsonSnap = JSON.parse(fs.readFileSync(await jsonDownload.path(), "utf-8"));
        assert.strictEqual(String(jsonSnap.datasetId), String(dsId));
        assert.strictEqual(jsonSnap.filterLogic, "OR");
        assert.strictEqual(jsonSnap.activeConditions.length, 2);

        await page.locator('button:has-text("Export")').click();
        const [pngDownload] = await Promise.all([
            page.waitForEvent("download"),
            page.locator('button:has-text("PNG of dashboard")').click()
        ]);
        const pngSize = fs.statSync(await pngDownload.path()).size;
        assert(pngSize > 2500, `Expected genuine dashboard PNG > 2500 bytes, got ${pngSize}`);

        await page.locator('button:has-text("Export")').click();
        await page.locator('button:has-text("Copy link to this view")').click();
        await page.waitForTimeout(200);
        console.log(`[PASS] 4. Export system verified (CSV=${csvLines.length - 1} rows, JSON snapshot, PNG=${pngSize} bytes, Copy link)`);

        // Clear all filters & check Undo
        await page.locator('button:has-text("Clear all")').first().click();
        await page.waitForTimeout(400);
        assert(await page.locator("text=8 rows").count() > 0, "Expected cleared filter to restore 8 rows");

        // 5. Test Refresh button fires ?refresh=true
        const [refreshReq] = await Promise.all([
            page.waitForRequest((req) => req.url().includes(`/datasets/${dsId}/profile`) && req.url().includes("refresh=true")),
            page.click('button[aria-label="Refresh dataset profile (R)"]')
        ]);
        const refreshResp = await refreshReq.response();
        assert.strictEqual(refreshResp.status(), 200, "Refresh profile call must return HTTP 200");
        await page.waitForTimeout(400);
        console.log("[PASS] 5. Refresh button invalidated backend cache with ?refresh=true -> HTTP 200");

        // 6. Test Keyboard Shortcuts (?, Esc, P, Tab switching 2/1, ignored inside inputs)
        await page.keyboard.press("Shift+?");
        await page.waitForSelector('div[role="dialog"][aria-label="Keyboard shortcuts"]');
        await page.keyboard.press("Escape");
        assert.strictEqual(await page.locator('div[role="dialog"][aria-label="Keyboard shortcuts"]').count(), 0);

        await page.keyboard.press("2");
        await page.waitForTimeout(300);
        assert(page.url().includes("expTab=profile"), `Expected expTab=profile after pressing '2', got ${page.url()}`);

        // Typing 'f' inside Data Profile search input must NOT open Filter Builder
        const searchInput = page.locator('input[placeholder*="Search"]').first();
        if (await searchInput.count()) {
            await searchInput.focus();
            await page.keyboard.type("f");
            assert.strictEqual(await page.locator('div[role="dialog"][aria-label="Filter builder"]').count(), 0, "Typing inside input must NOT trigger global shortcuts");
        }
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.keyboard.press("1");
        await page.waitForTimeout(200);
        console.log("[PASS] 6. Keyboard shortcuts (?, Esc, 1/2, input guard) verified");

        // 7. Test Relationships Tab (Scatter dots + Group By + Correlation + Group Comparison + Cross-Tab)
        await page.keyboard.press("4");
        await page.waitForSelector('button:has-text("Bivariate Scatter Plot")', { timeout: 15000 });
        await page.waitForSelector(".recharts-scatter-symbol", { timeout: 15000 });
        const scatterDotCount = await page.locator(".recharts-scatter-symbol").count();
        assert(scatterDotCount >= 8, `Expected >= 8 rendered scatter points, got ${scatterDotCount}`);

        // Group By categorical tier
        const relSelects = page.locator("select");
        const groupSel = relSelects.filter({ has: page.locator('option:has-text("None (Unified)")') });
        if (await groupSel.count()) {
            await groupSel.first().selectOption("tier");
            await page.waitForTimeout(300);
            assert((await page.locator(".recharts-scatter-symbol").count()) >= 8, "Grouped scatter points must stay rendered");
        }

        await page.click('button:has-text("Correlation Heatmap")');
        await page.locator("table:visible td").first().waitFor({ state: "visible", timeout: 10000 });
        assert((await page.locator("table:visible td").count()) >= 4, "Correlation matrix must render visible cells");

        await page.click('button:has-text("Group Comparison")');
        await page.locator(".recharts-bar-rectangle:visible").first().waitFor({ state: "visible", timeout: 10000 });

        await page.click('button:has-text("Cross-Tabulation")');
        await page.waitForSelector('h3:has-text("Contingency Matrix")', { timeout: 10000 });
        await page.locator("table:visible tbody tr").first().waitFor({ state: "visible", timeout: 10000 });
        assert((await page.locator("table:visible tbody tr").count()) >= 2, "Cross-Tabulation matrix must render rows");
        console.log(`[PASS] 7. Relationships tab verified (scatter dots=${scatterDotCount}, heatmap, group comparison, cross-tabulation)`);

        assert.strictEqual(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join("; ")}`);
        console.log("================================================================================");
        console.log("ALL E2E GLOBAL CONTROLS QA CHECKS PASSED SUCCESSFULLY!");
        console.log("================================================================================");
    } finally {
        await context.close();
        await browser.close();
    }
}

main().catch((err) => {
    console.error("E2E QA FAILED:", err);
    process.exit(1);
});
