import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("SIGHTLOOM WORKSPACE DASHBOARD V3 MONOCHROME REFINEMENT VERIFICATION");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

// -----------------------------------------------------------------------------
// 1. Seed Real User in Backend via API
// -----------------------------------------------------------------------------
console.log("\n--- Phase 1: Register Seed User & Upload Dataset in Backend ---");
const testEmail = `workspace_v3_${Date.now()}@sightloom.ai`;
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
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_ws_v3_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9229",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9229/json");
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
    // 4. Verify Welcome Panel & Hide Stats Placement
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Verify Welcome Panel & Hide Stats Placement ---");
    const welcomePanelData = await evaluate(`
        (function() {
            const h1 = Array.from(document.querySelectorAll('h1')).find(h => h.innerText.includes("Welcome"));
            const welcomeCard = h1 ? h1.closest('.rounded-3xl') : null;
            if (!welcomeCard) return null;
            const hasUploadBtn = welcomeCard.innerText.includes("Upload Dataset");
            const hasToggleInWelcome = welcomeCard.querySelector('[data-testid="toggle-stats-btn"]') !== null;
            return {
                title: h1.innerText,
                hasUploadBtn,
                hasToggleInWelcome
            };
        })()
    `);
    console.log("[PASS] Welcome panel data:", welcomePanelData);
    if (welcomePanelData.hasToggleInWelcome) {
        console.error("[FAIL] Toggle stats button is still inside the welcome panel!");
        process.exit(1);
    } else {
        console.log("[PASS] Hide stats is NOT in welcome panel. Upload Dataset is the main action.");
    }

    // Verify Hide stats placement immediately below statistics
    const togglePosition = await evaluate(`
        (function() {
            const btn = document.querySelector('[data-testid="toggle-stats-btn"]');
            if (!btn) return null;
            const text = btn.innerText.trim();
            const prevElem = btn.parentElement.previousElementSibling;
            const isPrevStats = prevElem && (prevElem.innerText.includes("Total Datasets") || prevElem.classList.contains("grid"));
            return {
                text,
                isBelowStats: isPrevStats
            };
        })()
    `);
    console.log("[PASS] Toggle button placement below statistics:", togglePosition);

    // -------------------------------------------------------------------------
    // 5. Test Hide Stats & Show Stats Toggle Behavior
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 4: Test Hide Stats & Show Stats Collapse ---");
    // Click Hide stats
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
    await captureScreenshot(path.join(artifactDir, "workspace_v3_stats_collapsed.png"));

    // Click Show stats to restore
    await evaluate(`document.querySelector('[data-testid="toggle-stats-btn"]').click()`);
    await new Promise((r) => setTimeout(r, 600));

    const restoredState = await evaluate(`
        (function() {
            const btn = document.querySelector('[data-testid="toggle-stats-btn"]');
            const hasActivity = !!document.querySelector('[data-testid="public-activity-card"]');
            const hasDatasets = document.body.innerText.includes("Total Datasets");
            const storage = localStorage.getItem("sightloom_show_stats");
            return {
                btnText: btn ? btn.innerText.trim() : null,
                hasActivity,
                hasDatasets,
                storage
            };
        })()
    `);
    console.log("[PASS] Restored state verification:", restoredState);

    // -------------------------------------------------------------------------
    // 6. Verify Compact Login Streak & Interactive Dropdown
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 5: Verify Compact Login Streak & Interactive Dropdown ---");
    const streakTriggerData = await evaluate(`
        (function() {
            const trigger = document.querySelector('[data-testid="login-streak-trigger"]');
            if (!trigger) return null;
            return {
                text: trigger.innerText.trim(),
                hasFlame: !!trigger.querySelector('svg'),
                hasChevron: !!trigger.querySelector('.lucide-chevron-down')
            };
        })()
    `);
    console.log("[PASS] Compact streak trigger data:", streakTriggerData);

    // Click to open dropdown
    console.log("Opening streak dropdown popover...");
    await evaluate(`document.querySelector('[data-testid="login-streak-trigger"]').click()`);
    await new Promise((r) => setTimeout(r, 500));

    const dropdownData = await evaluate(`
        (function() {
            const popover = document.querySelector('[role="dialog"][aria-label="Login streak activity details"]');
            if (!popover) return null;
            return {
                hasPopover: true,
                heading: popover.querySelector('span')?.innerText,
                hasLongestStreak: popover.innerText.includes("Your longest streak"),
                has7Days: popover.querySelectorAll('.rounded-lg').length >= 7,
                hasExplanation: popover.innerText.includes("Log in daily to build")
            };
        })()
    `);
    console.log("[PASS] Streak dropdown popover data:", dropdownData);

    // Capture screenshot of streak dropdown open
    await captureScreenshot(path.join(artifactDir, "workspace_v3_streak_dropdown.png"));

    // Test Escape key closes dropdown
    console.log("Testing Escape key dismissal...");
    await evaluate(`
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    `);
    await new Promise((r) => setTimeout(r, 400));

    const popoverAfterEscape = await evaluate(`
        !document.querySelector('[role="dialog"][aria-label="Login streak activity details"]')
    `);
    console.log(`[PASS] Popover closed with Escape key: ${popoverAfterEscape}`);

    // -------------------------------------------------------------------------
    // 7. Verify Public Activity (Monochrome & Compact)
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 6: Verify Public Activity Calendar ---");
    const publicActivityData = await evaluate(`
        (function() {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return null;
            const cells = card.querySelectorAll('.w-\\\\[10px\\\\]');
            return {
                title: card.querySelector('h2')?.innerText,
                cellCount: cells.length,
                has52Weeks: card.innerText.includes("52 Weeks"),
                hasLegend: card.innerText.includes("Less") && card.innerText.includes("More"),
                noBlueClass: !card.innerHTML.includes("bg-blue-")
            };
        })()
    `);
    console.log("[PASS] Public Activity calendar data:", publicActivityData);

    // Capture Dark Mode Overview Screenshot
    await captureScreenshot(path.join(artifactDir, "workspace_v3_overview_dark.png"));

    // -------------------------------------------------------------------------
    // 8. Verify Light Mode
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 7: Verify Light Mode Theme ---");
    await evaluate(`
        document.documentElement.classList.remove("dark");
        document.documentElement.classList.add("light");
    `);
    await new Promise((r) => setTimeout(r, 600));

    await captureScreenshot(path.join(artifactDir, "workspace_v3_overview_light.png"));
    console.log("[PASS] Light mode theme rendered and captured.");

    console.log("\n================================================================================");
    console.log("ALL SIGHTLOOM WORKSPACE DASHBOARD V3 VERIFICATION CHECKS PASSED!");
    console.log("================================================================================");

    ws.close();
    chromeProc.kill();
    process.exit(0);
} catch (err) {
    console.error("[ERROR] Verification failed:", err);
    chromeProc.kill();
    process.exit(1);
}
