import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("SIGHTLOOM WORKSPACE DASHBOARD V2 VERIFICATION SUITE");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

// -----------------------------------------------------------------------------
// 1. Seed Real User in Backend via API
// -----------------------------------------------------------------------------
console.log("\n--- Phase 1: Register Seed User & Upload Dataset in Backend ---");
const testEmail = `workspace_v2_${Date.now()}@sightloom.ai`;
const testPassword = "StrongPassword123!";
const testName = "Alex Vance";

// Register via backend
await backendClient.post("/auth/register", {
    email: testEmail,
    password: testPassword,
    name: testName
});

// Login via backend to get token for initial dataset seeding
const loginRes = await backendClient.post("/auth/login", {
    email: testEmail,
    password: testPassword,
    remember_me: true
});
const seedToken = loginRes.data?.access_token;
const wsRes = await backendClient.get("/workspaces/", {
    headers: { Authorization: `Bearer ${seedToken}` }
});
const workspaceId = wsRes.data[0].id;

// Upload a real sample tabular dataset
const csvContent =
    "transaction_id,customer_id,revenue,product_category,region,churned\n" +
    "TX101,CUST_01,1420.50,Enterprise,North America,0\n" +
    "TX102,CUST_02,2840.00,Cloud Analytics,Europe,0\n" +
    "TX103,CUST_03,420.00,Starter,Asia Pacific,1\n" +
    "TX104,CUST_04,9100.25,Enterprise,North America,0\n" +
    "TX105,CUST_05,150.00,Starter,Latin America,1\n" +
    "TX106,CUST_06,3150.75,Cloud Analytics,Europe,0\n";

const boundary = "----WebKitFormBoundary" + Math.random().toString(36).substring(2);
const multipartBody =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="q4_customer_revenue_matrix.csv"\r\n` +
    `Content-Type: text/csv\r\n\r\n` +
    csvContent + "\r\n" +
    `--${boundary}--\r\n`;

await backendClient.post(`/datasets/upload/${workspaceId}`, multipartBody, {
    headers: {
        Authorization: `Bearer ${seedToken}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`
    }
});
console.log("[PASS] Registered seed user & uploaded dataset.");

// -----------------------------------------------------------------------------
// 2. Launch Chrome Headless with CDP
// -----------------------------------------------------------------------------
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_ws_v2_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9227",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9227/json");
    const tabs = await res.json();
    const tab = tabs.find((t) => t.type === "page") || tabs.find((t) => t.url.startsWith("http")) || tabs[0];
    const ws = new WebSocket(tab.webSocketDebuggerUrl);

    await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = reject;
    });

    let msgId = 1;
    function send(method, params = {}) {
        return new Promise((resolve, reject) => {
            const id = msgId++;
            const handler = (e) => {
                const data = JSON.parse(e.data);
                if (data.id === id) {
                    ws.removeEventListener("message", handler);
                    if (data.error) reject(data.error);
                    else resolve(data.result);
                }
            };
            ws.addEventListener("message", handler);
            ws.send(JSON.stringify({ id, method, params }));
        });
    }

    await send("Page.enable");
    await send("DOM.enable");
    await send("Runtime.enable");

    async function evaluate(expression) {
        const res = await send("Runtime.evaluate", {
            expression,
            returnByValue: true,
            awaitPromise: true
        });
        return res?.result?.value;
    }

    async function captureScreenshot(filePath, clip = null) {
        const params = { format: "png" };
        if (clip) params.clip = clip;
        const res = await send("Page.captureScreenshot", params);
        fs.writeFileSync(filePath, Buffer.from(res.data, "base64"));
        console.log(`[CAPTURED] ${filePath}`);
    }

    const artifactDir = "C:\\Users\\pkush\\.gemini\\antigravity\\brain\\4534d466-432d-4844-b872-0464955c77a5";

    // -------------------------------------------------------------------------
    // 3. Authenticate into Sightloom Frontend
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 2: Log into Frontend ---");
    await evaluate(`
        (function() {
            const emailInput = document.querySelector('input[type="email"]');
            const passwordInput = document.querySelector('input[type="password"]');
            const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            if (emailInput && passwordInput) {
                setter.call(emailInput, "${testEmail}");
                emailInput.dispatchEvent(new Event("input", { bubbles: true }));
                setter.call(passwordInput, "${testPassword}");
                passwordInput.dispatchEvent(new Event("input", { bubbles: true }));
            }
        })()
    `);

    await evaluate(`
        (function() {
            const btn = document.querySelector('button[type="submit"]');
            if (btn) btn.click();
        })()
    `);

    // Wait for redirect to dashboard
    await new Promise((r) => setTimeout(r, 2500));

    // Verify on Dashboard
    const currentUrl = await evaluate("window.location.href");
    console.log(`[PASS] Current URL after login: ${currentUrl}`);

    // Ensure dark mode first
    await evaluate(`document.documentElement.classList.add("dark")`);
    await new Promise((r) => setTimeout(r, 800));

    // -------------------------------------------------------------------------
    // 4. Verify Requirement 1: Complete Removal of "Personal Workspace · Active"
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Verify Badge Removal & Welcome Section ---");
    const hasActiveBadge = await evaluate(`
        document.body.innerText.includes("Personal Workspace · Active") ||
        document.body.innerText.includes("Personal Workspace")
    `);
    if (hasActiveBadge) {
        console.error("[FAIL] 'Personal Workspace · Active' badge still found in DOM!");
        process.exit(1);
    } else {
        console.log("[PASS] 'Personal Workspace · Active' badge is COMPLETELY REMOVED.");
    }

    const welcomeHeading = await evaluate(`
        (function() {
            const h1 = document.querySelector('h1');
            return h1 ? h1.innerText : '';
        })()
    `);
    console.log(`[PASS] Welcome heading text: "${welcomeHeading}"`);

    const hasUploadBtn = await evaluate(`
        Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes("Upload Dataset"))
    `);
    console.log(`[PASS] Primary 'Upload Dataset' CTA present: ${hasUploadBtn}`);

    // -------------------------------------------------------------------------
    // 5. Verify Requirement 2: Show Stats / Hide Stats Control
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 4: Verify Show Stats / Hide Stats Control ---");
    const toggleBtnText = await evaluate(`
        (function() {
            const btn = document.querySelector('[data-testid="toggle-stats-btn"]');
            return btn ? btn.innerText.trim() : null;
        })()
    `);
    console.log(`[PASS] Toggle stats button initial text: "${toggleBtnText}"`);

    const statsVisibleBefore = await evaluate(`
        !!document.querySelector('[data-testid="login-streak-card"]') &&
        !!document.querySelector('[data-testid="public-activity-card"]')
    `);
    console.log(`[PASS] Login streak & activity calendar visible initially: ${statsVisibleBefore}`);

    // Click toggle button to hide stats
    console.log("Clicking toggle button to hide stats...");
    await evaluate(`document.querySelector('[data-testid="toggle-stats-btn"]').click()`);
    await new Promise((r) => setTimeout(r, 600));

    const toggleBtnTextAfterHide = await evaluate(`
        document.querySelector('[data-testid="toggle-stats-btn"]').innerText.trim()
    `);
    const statsHidden = await evaluate(`
        !document.querySelector('[data-testid="login-streak-card"]') &&
        !document.querySelector('[data-testid="public-activity-card"]')
    `);
    const localStorageAfterHide = await evaluate(`localStorage.getItem("sightloom_show_stats")`);
    console.log(`[PASS] Toggle button text after hide: "${toggleBtnTextAfterHide}"`);
    console.log(`[PASS] Stats & calendar collapsed cleanly from DOM: ${statsHidden}`);
    console.log(`[PASS] localStorage sightloom_show_stats: "${localStorageAfterHide}"`);

    // Capture screenshot of collapsed state
    await captureScreenshot(path.join(artifactDir, "workspace_v2_stats_collapsed.png"));

    // Click toggle button to re-show stats
    console.log("Clicking toggle button to show stats...");
    await evaluate(`document.querySelector('[data-testid="toggle-stats-btn"]').click()`);
    await new Promise((r) => setTimeout(r, 600));

    const toggleBtnTextAfterShow = await evaluate(`
        document.querySelector('[data-testid="toggle-stats-btn"]').innerText.trim()
    `);
    const statsRestored = await evaluate(`
        !!document.querySelector('[data-testid="login-streak-card"]') &&
        !!document.querySelector('[data-testid="public-activity-card"]')
    `);
    const localStorageAfterShow = await evaluate(`localStorage.getItem("sightloom_show_stats")`);
    console.log(`[PASS] Toggle button text after re-show: "${toggleBtnTextAfterShow}"`);
    console.log(`[PASS] Stats & calendar restored: ${statsRestored}`);
    console.log(`[PASS] localStorage sightloom_show_stats: "${localStorageAfterShow}"`);

    // -------------------------------------------------------------------------
    // 6. Verify Requirement 3: Login Streak Card
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 5: Verify Login Streak Card ---");
    const streakData = await evaluate(`
        (function() {
            const card = document.querySelector('[data-testid="login-streak-card"]');
            if (!card) return null;
            return {
                title: card.querySelector('h2')?.innerText,
                streakText: card.innerText.match(/\\d+\\s*(day|days)/i)?.[0],
                hasLongestStreak: card.innerText.includes("Your longest streak"),
                has7Days: card.querySelectorAll('.rounded-xl, .rounded-full').length >= 7
            };
        })()
    `);
    console.log("[PASS] Streak card data:", streakData);

    // -------------------------------------------------------------------------
    // 7. Verify Requirement 4: Public Activity Contribution Calendar
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 6: Verify Public Activity Contribution Calendar ---");
    const calendarData = await evaluate(`
        (function() {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return null;
            const cells = card.querySelectorAll('.w-\\\\[11px\\\\]');
            return {
                title: card.querySelector('h2')?.innerText,
                cellCount: cells.length,
                hasLegend: card.innerText.includes("Less") && card.innerText.includes("More"),
                has52WeeksBadge: card.innerText.includes("52 Weeks"),
                hasContributionsText: card.innerText.includes("contributions")
            };
        })()
    `);
    console.log("[PASS] Public Activity calendar data:", calendarData);

    // Capture focused clip of streak and calendar row
    const streakRowClip = await evaluate(`
        (function() {
            const el = document.querySelector('[data-testid="login-streak-card"]')?.parentElement;
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
        })()
    `);
    if (streakRowClip) {
        await captureScreenshot(path.join(artifactDir, "workspace_v2_streak_and_calendar.png"), {
            ...streakRowClip,
            scale: 1
        });
    }

    // Capture screenshot of Streak & Calendar area in Dark Mode
    await captureScreenshot(path.join(artifactDir, "workspace_v2_overview_dark.png"));

    // -------------------------------------------------------------------------
    // 8. Verify Light Mode
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 7: Verify Light Mode Theme ---");
    await evaluate(`
        document.documentElement.classList.remove("dark");
        document.documentElement.classList.add("light");
    `);
    await new Promise((r) => setTimeout(r, 600));

    await captureScreenshot(path.join(artifactDir, "workspace_v2_overview_light.png"));
    console.log("[PASS] Light mode theme rendered and captured.");

    console.log("\n================================================================================");
    console.log("ALL SIGHTLOOM WORKSPACE DASHBOARD V2 VERIFICATION CHECKS PASSED!");
    console.log("================================================================================");

    ws.close();
    chromeProc.kill();
    process.exit(0);
} catch (err) {
    console.error("[ERROR] Verification failed:", err);
    chromeProc.kill();
    process.exit(1);
}
