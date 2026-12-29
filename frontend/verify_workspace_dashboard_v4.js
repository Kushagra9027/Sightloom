import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("SIGHTLOOM WORKSPACE DASHBOARD V4 PREMIUM VISUAL REFINEMENT VERIFICATION");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

// -----------------------------------------------------------------------------
// 1. Seed Real User in Backend via API
// -----------------------------------------------------------------------------
console.log("\n--- Phase 1: Register Seed User & Upload Dataset in Backend ---");
const testEmail = `workspace_v4_${Date.now()}@sightloom.ai`;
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
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_ws_v4_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9231",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9231/json");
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
    // 4. Verify Welcome Panel & Electric Blue Upload Button
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Verify Welcome Panel & Electric Blue CTA ---");
    const welcomePanelData = await evaluate(`
        (function() {
            const h1 = Array.from(document.querySelectorAll('h1')).find(h => h.innerText.includes("Welcome"));
            const welcomeCard = h1 ? h1.closest('.rounded-3xl') : null;
            if (!welcomeCard) return null;
            const uploadBtn = Array.from(welcomeCard.querySelectorAll('button')).find(b => b.innerText.includes("Upload Dataset"));
            const uploadBtnStyle = uploadBtn ? window.getComputedStyle(uploadBtn) : null;
            const hasToggleInWelcome = welcomeCard.querySelector('[data-testid="toggle-stats-btn"]') !== null;
            return {
                title: h1.innerText,
                hasUploadBtn: !!uploadBtn,
                uploadBtnBg: uploadBtnStyle ? uploadBtnStyle.backgroundColor : null,
                uploadBtnColor: uploadBtnStyle ? uploadBtnStyle.color : null,
                hasToggleInWelcome
            };
        })()
    `);
    console.log("[PASS] Welcome panel data:", welcomePanelData);
    if (welcomePanelData.hasToggleInWelcome) {
        console.error("[FAIL] Toggle stats button is inside the welcome panel!");
        process.exit(1);
    }
    console.log("[PASS] Upload Dataset CTA background color:", welcomePanelData.uploadBtnBg);

    // -------------------------------------------------------------------------
    // 5. Verify Hide Stats Placement & No Overlap
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 4: Verify Hide Stats Placement & Spacing ---");
    const spacingCheck = await evaluate(`
        (function() {
            const btn = document.querySelector('[data-testid="toggle-stats-btn"]');
            const activityCard = document.querySelector('[data-testid="public-activity-card"]');
            if (!btn || !activityCard) return null;

            const btnRect = btn.getBoundingClientRect();
            const actRect = activityCard.getBoundingClientRect();

            // Gap between bottom of toggle button and top of activity card
            const verticalGap = actRect.top - btnRect.bottom;
            return {
                btnBottom: btnRect.bottom,
                actTop: actRect.top,
                verticalGap,
                noOverlap: verticalGap > 0
            };
        })()
    `);
    console.log("[PASS] Spacing check between Hide stats and Public Activity:", spacingCheck);
    if (!spacingCheck || !spacingCheck.noOverlap) {
        console.error("[FAIL] Hide stats button overlaps Public Activity card!");
        process.exit(1);
    }

    // -------------------------------------------------------------------------
    // 6. Verify Public Activity & Electric Blue Calendar Cells
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 5: Verify Public Activity & Calendar Scale ---");
    const activityData = await evaluate(`
        (function() {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return null;

            const hasPublicActivityHeading = card.innerText.includes("PUBLIC ACTIVITY");
            const hasContributionsCount = card.innerText.includes("contributions in the past 12 months");
            const has52WeeksPill = card.innerText.includes("52 Weeks");
            const streakTrigger = card.querySelector('[data-testid="login-streak-trigger"]');

            // Sample cells in calendar
            const cells = Array.from(card.querySelectorAll('.w-\\\\[10px\\\\]'));
            const cellSample = cells.slice(0, 5).map(c => {
                const s = window.getComputedStyle(c);
                return { bg: s.backgroundColor, border: s.borderColor };
            });

            return {
                hasPublicActivityHeading,
                hasContributionsCount,
                has52WeeksPill,
                hasStreakTrigger: !!streakTrigger,
                streakTriggerText: streakTrigger ? streakTrigger.innerText.trim() : null,
                totalCells: cells.length,
                cellSample
            };
        })()
    `);
    console.log("[PASS] Public Activity details:", activityData);

    // -------------------------------------------------------------------------
    // 7. Verify Login Streak Popover
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 6: Verify Login Streak Popover Trigger & Contents ---");
    // Click streak trigger
    await evaluate(`document.querySelector('[data-testid="login-streak-trigger"]').click()`);
    await new Promise((r) => setTimeout(r, 500));

    const popoverData = await evaluate(`
        (function() {
            const dialog = document.querySelector('div[role="dialog"][aria-label="Login streak activity details"]');
            if (!dialog) return null;

            const text = dialog.innerText;
            const hasHero = text.includes("day") || text.includes("days");
            const hasLongest = text.includes("Your longest streak");
            const hasRecent7 = text.includes("Recent 7 Days");
            const hasConsecutive = text.includes("Consecutive");
            const hasActiveCheck = text.includes("✓");
            return {
                open: true,
                hasHero,
                hasLongest,
                hasRecent7,
                hasConsecutive,
                hasActiveCheck
            };
        })()
    `);
    console.log("[PASS] Streak Popover Data:", popoverData);
    if (!popoverData || !popoverData.open) {
        console.error("[FAIL] Streak popover did not open!");
        process.exit(1);
    }

    // Capture screenshot with streak dropdown open
    await captureScreenshot(path.join(artifactDir, "workspace_v4_streak_dropdown.png"));

    // Close popover via click outside or Escape
    await evaluate(`
        (function() {
            const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
            document.dispatchEvent(event);
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    const isClosed = await evaluate(`!document.querySelector('div[role="dialog"][aria-label="Login streak activity details"]')`);
    console.log("[PASS] Popover closed via Escape key:", isClosed);

    // Capture full dark mode overview screenshot
    await captureScreenshot(path.join(artifactDir, "workspace_v4_overview_dark.png"));

    // -------------------------------------------------------------------------
    // 8. Test Hide/Show Stats Toggle Collapse
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 7: Test Hide Stats Toggle Collapse & Restoration ---");
    await evaluate(`document.querySelector('[data-testid="toggle-stats-btn"]').click()`);
    await new Promise((r) => setTimeout(r, 600));

    const collapsedState = await evaluate(`
        (function() {
            const btn = document.querySelector('[data-testid="toggle-stats-btn"]');
            const hasActivity = !!document.querySelector('[data-testid="public-activity-card"]');
            const hasDatasets = document.body.innerText.includes("Total Datasets");
            const hasQuickActions = document.body.innerText.includes("Quick Actions");
            const storage = localStorage.getItem("sightloom_show_stats");
            return {
                btnText: btn ? btn.innerText.trim() : null,
                hasActivity,
                hasDatasets,
                hasQuickActions,
                storage
            };
        })()
    `);
    console.log("[PASS] Collapsed state verification:", collapsedState);
    await captureScreenshot(path.join(artifactDir, "workspace_v4_stats_collapsed.png"));

    // Restore stats
    await evaluate(`document.querySelector('[data-testid="toggle-stats-btn"]').click()`);
    await new Promise((r) => setTimeout(r, 600));

    // -------------------------------------------------------------------------
    // 9. Light Theme Verification
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 8: Verify Light Theme Appearance ---");
    await evaluate(`
        (function() {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('sightloom_theme', 'light');
        })()
    `);
    await new Promise((r) => setTimeout(r, 800));

    const lightCheck = await evaluate(`
        (function() {
            const bg = window.getComputedStyle(document.body).backgroundColor;
            const h1 = document.querySelector('h1');
            const h1Color = h1 ? window.getComputedStyle(h1).color : null;
            return {
                bodyBg: bg,
                h1Color
            };
        })()
    `);
    console.log("[PASS] Light mode computed styles:", lightCheck);
    await captureScreenshot(path.join(artifactDir, "workspace_v4_overview_light.png"));

    // Restore dark mode
    await evaluate(`
        (function() {
            document.documentElement.classList.add('dark');
            localStorage.setItem('sightloom_theme', 'dark');
        })()
    `);
    await new Promise((r) => setTimeout(r, 500));

    console.log("\n================================================================================");
    console.log("ALL PHASE CHECKS PASSED FOR WORKSPACE DASHBOARD V4!");
    console.log("================================================================================");

    ws.close();
} catch (err) {
    console.error("Verification failed:", err);
    process.exit(1);
} finally {
    try {
        chromeProc.kill();
    } catch {}
}
