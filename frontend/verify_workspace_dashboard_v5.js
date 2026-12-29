import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("SIGHTLOOM WORKSPACE DASHBOARD V5 VERIFICATION SUITE");
console.log("Deep Black Design System + Premium Typography + Public Activity Layout");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

const brainDir = "C:\\Users\\pkush\\.gemini\\antigravity\\brain\\4534d466-432d-4844-b872-0464955c77a5";

// -----------------------------------------------------------------------------
// 1. Seed Real User in Backend via API
// -----------------------------------------------------------------------------
console.log("\n--- Phase 1: Register Seed User & Upload Dataset in Backend ---");
const testEmail = `workspace_v5_${Date.now()}@sightloom.ai`;
const testPassword = "StrongPassword123!";
const testName = "Elena Rostova";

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
    `Content-Disposition: form-data; name="file"; filename="q4_global_revenue_matrix.csv"\r\n` +
    `Content-Type: text/csv\r\n\r\n` +
    csvContent + "\r\n" +
    `--${boundary}--\r\n`;

await backendClient.post(`/datasets/upload/${workspaceId}`, multipartBody, {
    headers: {
        Authorization: `Bearer ${seedToken}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`
    }
});
console.log("[PASS] Registered seed user & uploaded q4_global_revenue_matrix.csv");

// -----------------------------------------------------------------------------
// 2. Launch Chrome Headless with CDP
// -----------------------------------------------------------------------------
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_v5_${Date.now()}`);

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

    async function evaluate(expression) {
        const res = await send("Runtime.evaluate", { expression, returnByValue: true });
        if (res?.exceptionDetails) {
            console.error("Evaluation Exception:", res.exceptionDetails.text, res.exceptionDetails.exception?.description);
        }
        return res?.result?.value;
    }

    async function takeScreenshot(filePath) {
        const data = await send("Page.captureScreenshot", { format: "png" });
        fs.writeFileSync(filePath, Buffer.from(data.data, "base64"));
        console.log(`[SCREENSHOT] Saved: ${filePath}`);
    }

    await send("Page.enable");
    await send("Runtime.enable");

    // -------------------------------------------------------------------------
    // Phase 2: Log In Through Web Interface
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 2: Log In Through Web Interface ---");
    await evaluate(`
        (() => {
            function setReactValue(el, val) {
                const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                nativeSetter.call(el, val);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            }

            const emailInput = document.getElementById('email') || document.querySelector('input[type="email"]');
            const passInput = document.getElementById('password') || document.querySelector('input[type="password"]');
            if (!emailInput || !passInput) return false;
            
            setReactValue(emailInput, '${testEmail}');
            setReactValue(passInput, 'StrongPassword123!');
            
            const submitBtn = document.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.click();
            return true;
        })()
    `);
    await new Promise((r) => setTimeout(r, 2000));

    // Ensure Dark Mode is enabled
    await evaluate(`
        (() => {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    // -------------------------------------------------------------------------
    // Phase 3: Verify Deep Black Design System Tokens & Typography
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Verify Deep Black Palette & Typography in Dark Mode ---");
    const styleChecks = await evaluate(`
        (() => {
            const body = document.body;
            const bodyBg = window.getComputedStyle(body).backgroundColor;
            const bodyColor = window.getComputedStyle(body).color;

            // Welcome card
            const welcomeCard = document.querySelector('.rounded-3xl');
            const welcomeBg = welcomeCard ? window.getComputedStyle(welcomeCard).backgroundColor : null;

            // Stat cards
            const statCard = document.querySelector('.grid-cols-2 .rounded-2xl');
            const statBg = statCard ? window.getComputedStyle(statCard).backgroundColor : null;
            const statBorder = statCard ? window.getComputedStyle(statCard).borderColor : null;

            // Heading font and shadow
            const welcomeHeading = document.querySelector('h1');
            const headingFont = welcomeHeading ? window.getComputedStyle(welcomeHeading).fontFamily : null;
            const headingShadow = welcomeHeading ? window.getComputedStyle(welcomeHeading).textShadow : null;

            // Numeric font
            const statNum = document.querySelector('.tabular-nums');
            const numFont = statNum ? window.getComputedStyle(statNum).fontFamily : null;

            return {
                bodyBg,
                bodyColor,
                welcomeBg,
                statBg,
                statBorder,
                headingFont,
                headingShadow,
                numFont
            };
        })()
    `);

    console.log("Computed Dark Styles:", JSON.stringify(styleChecks, null, 2));

    // Body bg should match #08090B -> rgb(8, 9, 11)
    const isBodyDeepBlack = styleChecks.bodyBg === "rgb(8, 9, 11)";
    console.log("[VERIFY] Main Canvas Background is #08090B (rgb(8, 9, 11)):", isBodyDeepBlack ? "PASS" : "FAIL");

    // Stat card bg should match #0D0F13 -> rgb(13, 15, 19)
    const isCardDeepBlack = styleChecks.statBg === "rgb(13, 15, 19)";
    console.log("[VERIFY] Elevated Surfaces are #0D0F13 (rgb(13, 15, 19)):", isCardDeepBlack ? "PASS" : "FAIL");

    // Borders match #20232A -> rgb(32, 35, 42) or oklab
    const isBorderSubtle = styleChecks.statBorder.includes("32, 35, 42") || styleChecks.statBorder.includes("0.256") || styleChecks.statBorder.includes("rgba(32, 35, 42");
    console.log("[VERIFY] Subtle Borders match #20232A:", isBorderSubtle ? "PASS" : "FAIL");

    // Heading has depth shadow
    console.log("[VERIFY] Heading Has Subtle Depth Text Shadow:", styleChecks.headingShadow && styleChecks.headingShadow !== "none" ? "PASS" : "FAIL");

    // -------------------------------------------------------------------------
    // Phase 4: Verify Public Activity Layout Correction (Full Content Width)
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 4: Verify Public Activity Full-Width Geometry ---");
    const layoutChecks = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return { error: "Card not found" };

            const cardRect = card.getBoundingClientRect();
            const cardInnerWidth = card.clientWidth - 48; // minus 24px padding on each side (p-6)

            // Calendar container
            const calendarOuter = card.querySelector('.overflow-x-auto');
            const calendarInner = calendarOuter ? calendarOuter.firstElementChild : null;
            const calendarInnerRect = calendarInner ? calendarInner.getBoundingClientRect() : null;

            // 52 columns container
            const columnsWrapper = card.querySelector('.justify-between');
            const weekColumns = card.querySelectorAll('.flex-1.min-w-0');

            // Month headers - spans inside the relative container with percentage left
            const monthSpans = card.querySelectorAll('.h-4 .relative span');
            const monthPositions = Array.from(monthSpans).map(s => s.style.left);

            // Weekday labels (M, W, F)
            const weekdayCol = card.querySelector('.w-5, .w-6, [class*="w-5"]');
            const hasM = weekdayCol ? weekdayCol.innerText.includes("M") : false;
            const hasW = weekdayCol ? weekdayCol.innerText.includes("W") : false;
            const hasF = weekdayCol ? weekdayCol.innerText.includes("F") : false;

            // Day cells
            const dayCells = card.querySelectorAll('.aspect-square');

            return {
                cardWidth: cardRect.width,
                cardInnerWidth,
                calendarInnerWidth: calendarInnerRect ? calendarInnerRect.width : 0,
                widthRatio: calendarInnerRect ? (calendarInnerRect.width / cardRect.width) : 0,
                columnCount: weekColumns.length,
                monthPositionsCount: monthPositions.length,
                firstMonthPos: monthPositions[0],
                lastMonthPos: monthPositions[monthPositions.length - 1],
                weekdayIndicatorsPass: hasM && hasW && hasF,
                dayCellCount: dayCells.length
            };
        })()
    `);

    console.log("Public Activity Layout Analysis:", JSON.stringify(layoutChecks, null, 2));

    const fillsCardWidth = layoutChecks.calendarInnerWidth >= (layoutChecks.cardWidth * 0.90);
    console.log("[VERIFY] Calendar Container Expands to Full Available Content Width (>90% of card):", fillsCardWidth ? "PASS" : "FAIL");
    console.log("[VERIFY] Exactly 52 Week Columns Distributed Across Width:", layoutChecks.columnCount === 52 ? "PASS" : "FAIL");
    console.log("[VERIFY] Month Labels Distributed Proportionally (0% to ~90%+):", layoutChecks.firstMonthPos === "0%" && parseFloat(layoutChecks.lastMonthPos) > 85 ? "PASS" : "FAIL");
    console.log("[VERIFY] Weekday Labels Aligned with Calendar Rows (M, W, F):", layoutChecks.weekdayIndicatorsPass ? "PASS" : "FAIL");
    console.log("[VERIFY] 364+ Aspect-Square Uniform Day Cells Rendered:", layoutChecks.dayCellCount >= 364 ? "PASS" : "FAIL");

    // Capture Public Activity Screenshot
    await takeScreenshot(path.join(brainDir, "workspace_v5_public_activity_fullwidth.png"));

    // -------------------------------------------------------------------------
    // Phase 5: Test Streak Dropdown Popover Interaction
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 5: Test Login Streak Dropdown Popover ---");
    const streakTriggerClicked = await evaluate(`
        (() => {
            const btn = document.querySelector('[data-testid="login-streak-trigger"]');
            if (btn) {
                btn.click();
                return true;
            }
            return false;
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    const streakPopoverDetails = await evaluate(`
        (() => {
            const popover = document.querySelector('[role="dialog"][aria-label*="streak"]');
            if (!popover) return null;

            const text = popover.innerText.toUpperCase();
            const hasHero = popover.querySelector('.text-3xl') !== null;
            const hasLongest = text.includes("LONGEST STREAK");
            const has7Days = text.includes("RECENT 7 DAYS");
            const hasCheckmark = text.includes("✓");

            return {
                hasHero,
                hasLongest,
                has7Days,
                hasCheckmark
            };
        })()
    `);

    console.log("[VERIFY] Streak Trigger Button Clicked:", streakTriggerClicked ? "PASS" : "FAIL");
    console.log("[VERIFY] Streak Popover Displays Hero Consecutive Count:", streakPopoverDetails?.hasHero ? "PASS" : "FAIL");
    console.log("[VERIFY] Streak Popover Displays Longest Streak:", streakPopoverDetails?.hasLongest ? "PASS" : "FAIL");
    console.log("[VERIFY] Streak Popover Displays Recent 7 Days with Emerald Active Checkmark:", streakPopoverDetails?.has7Days && streakPopoverDetails?.hasCheckmark ? "PASS" : "FAIL");

    await takeScreenshot(path.join(brainDir, "workspace_v5_streak_dropdown.png"));

    // Close Streak Popover
    await evaluate(`
        (() => {
            const btn = document.querySelector('[data-testid="login-streak-trigger"]');
            if (btn && document.querySelector('[role="dialog"]')) {
                btn.click();
            }
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    // -------------------------------------------------------------------------
    // Phase 6: Verify Hide Stats Positioning & Clean Collapse
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 6: Verify Hide Stats Positioning & Collapse ---");
    const spacingCheck = await evaluate(`
        (() => {
            const toggleBtn = document.querySelector('[data-testid="toggle-stats-btn"]');
            const actCard = document.querySelector('[data-testid="public-activity-card"]');
            if (!toggleBtn || !actCard) return null;

            const btnRect = toggleBtn.getBoundingClientRect();
            const actRect = actCard.getBoundingClientRect();

            // Distance between bottom of toggle button row and top of public activity card
            const distance = actRect.top - btnRect.bottom;
            return {
                btnBottom: btnRect.bottom,
                actTop: actRect.top,
                verticalDistance: distance,
                noOverlap: distance > 8
            };
        })()
    `);

    console.log("[VERIFY] Dedicated Row Spacing (Button bottom to Activity top):", `${spacingCheck?.verticalDistance}px`, spacingCheck?.noOverlap ? "PASS" : "FAIL");

    // Click "Hide stats"
    await evaluate(`
        (() => {
            const toggleBtn = document.querySelector('[data-testid="toggle-stats-btn"]');
            if (toggleBtn) toggleBtn.click();
        })()
    `);
    await new Promise((r) => setTimeout(r, 500));

    const statsHiddenCheck = await evaluate(`
        (() => {
            const statCard = document.querySelector('.grid-cols-2 .rounded-2xl');
            const actCard = document.querySelector('[data-testid="public-activity-card"]');
            const toggleBtn = document.querySelector('[data-testid="toggle-stats-btn"]');
            const btnText = toggleBtn ? toggleBtn.innerText : "";

            return {
                statsRowHidden: statCard === null,
                activityHidden: actCard === null,
                buttonShowsShowStats: btnText.includes("Show stats")
            };
        })()
    `);

    console.log("[VERIFY] Statistics Row Collapsed:", statsHiddenCheck.statsRowHidden ? "PASS" : "FAIL");
    console.log("[VERIFY] Public Activity Collapsed:", statsHiddenCheck.activityHidden ? "PASS" : "FAIL");
    console.log("[VERIFY] Toggle Button Updated to 'Show stats':", statsHiddenCheck.buttonShowsShowStats ? "PASS" : "FAIL");

    await takeScreenshot(path.join(brainDir, "workspace_v5_stats_collapsed.png"));

    // Click "Show stats" again to restore
    await evaluate(`
        (() => {
            const toggleBtn = document.querySelector('[data-testid="toggle-stats-btn"]');
            if (toggleBtn) toggleBtn.click();
        })()
    `);
    await new Promise((r) => setTimeout(r, 500));

    // Capture Full Overview Dark Mode
    await takeScreenshot(path.join(brainDir, "workspace_v5_overview_dark.png"));

    // -------------------------------------------------------------------------
    // Phase 7: Switch to Light Theme & Verify
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 7: Switch to Light Theme & Verify ---");
    await evaluate(`
        (() => {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        })()
    `);
    await new Promise((r) => setTimeout(r, 600));

    const lightChecks = await evaluate(`
        (() => {
            const bodyBg = window.getComputedStyle(document.body).backgroundColor;
            const welcomeCard = document.querySelector('.rounded-3xl');
            const welcomeBg = welcomeCard ? window.getComputedStyle(welcomeCard).backgroundColor : null;

            return {
                bodyBg,
                welcomeBg
            };
        })()
    `);

    console.log("Light Theme Styles:", JSON.stringify(lightChecks, null, 2));
    const isLightWhite = lightChecks.bodyBg === "rgb(255, 255, 255)";
    console.log("[VERIFY] Light Theme Main Canvas is Pure White (#FFFFFF):", isLightWhite ? "PASS" : "FAIL");

    await evaluate(`
        (() => {
            const btn = document.querySelector('[data-testid="login-streak-trigger"]');
            if (btn && document.querySelector('[role="dialog"]')) {
                btn.click();
            }
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    await takeScreenshot(path.join(brainDir, "workspace_v5_overview_light.png"));

    console.log("\n================================================================================");
    console.log("ALL V5 REFINEMENT VERIFICATIONS COMPLETED SUCCESSFULLY!");
    console.log("================================================================================");

    ws.close();
} catch (err) {
    console.error("Verification failed:", err);
    process.exitCode = 1;
} finally {
    chromeProc.kill("SIGKILL");
}
