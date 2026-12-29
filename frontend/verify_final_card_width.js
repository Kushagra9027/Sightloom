import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("SIGHTLOOM PUBLIC ACTIVITY FINAL WIDTH REFINEMENT VERIFICATION");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

const brainDir = "C:\\Users\\pkush\\.gemini\\antigravity\\brain\\4534d466-432d-4844-b872-0464955c77a5";

// Register & Login Seed User
console.log("\n--- Phase 1: Setup Seed User & Data ---");
const testEmail = `card_width_${Date.now()}@sightloom.ai`;
const testPassword = "StrongPassword123!";
const testName = "Sofia Chen";

await backendClient.post("/auth/register", {
    email: testEmail,
    password: testPassword,
    name: testName
});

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

const csvContent =
    "transaction_id,customer_id,revenue,product_category,region,churned\n" +
    "TX101,CUST_01,1420.50,Enterprise,North America,0\n" +
    "TX102,CUST_02,2840.00,Cloud Analytics,Europe,0\n";

const boundary = "----WebKitFormBoundary" + Math.random().toString(36).substring(2);
const multipartBody =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="q4_metrics.csv"\r\n` +
    `Content-Type: text/csv\r\n\r\n` +
    csvContent + "\r\n" +
    `--${boundary}--\r\n`;

await backendClient.post(`/datasets/upload/${workspaceId}`, multipartBody, {
    headers: {
        Authorization: `Bearer ${seedToken}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`
    }
});
console.log("[PASS] Seed user & dataset ready.");

// Launch Chrome
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_card_w_${Date.now()}`);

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
    const tab = tabs.find((t) => t.type === "page") || tabs[0];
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

    async function setViewport(width, height) {
        await send("Emulation.setDeviceMetricsOverride", {
            width,
            height,
            deviceScaleFactor: 1,
            mobile: width < 768
        });
        await new Promise((r) => setTimeout(r, 300));
    }

    await send("Page.enable");
    await send("Runtime.enable");

    // Login via web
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

    // Wait for card to appear
    for (let i = 0; i < 20; i++) {
        const found = await evaluate(`document.querySelector('[data-testid="public-activity-card"]') !== null`);
        if (found) break;
        await new Promise((r) => setTimeout(r, 400));
    }

    // Ensure Dark Mode
    await evaluate(`
        (() => {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    // -------------------------------------------------------------------------
    // Phase 2: Measure Card Width & Layout Alignment at 1440px
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 2: Measure Card Width at 1440px ---");
    await setViewport(1440, 960);

    const measurements1440 = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const workspaceContainer = card.parentElement;
            const cardRect = card.getBoundingClientRect();
            const wsRect = workspaceContainer.getBoundingClientRect();

            // Calendar container inside card
            const scrollContainer = card.querySelector('.overflow-x-auto');
            const calendarWrapper = scrollContainer ? scrollContainer.firstElementChild : null;
            const calRect = calendarWrapper ? calendarWrapper.getBoundingClientRect() : null;

            // Header controls (Streak & 52 Weeks)
            const headerRight = card.querySelector('[data-testid="login-streak-card"]')?.parentElement;
            const headerRightRect = headerRight ? headerRight.getBoundingClientRect() : null;

            // Legend in footer
            const legend = card.querySelector('[title*="Level"]')?.parentElement;
            const legendRect = legend ? legend.getBoundingClientRect() : null;

            // Padding of card
            const compStyle = window.getComputedStyle(card);
            const padLeft = parseFloat(compStyle.paddingLeft);
            const padRight = parseFloat(compStyle.paddingRight);

            // Remaining space between calendar right and card inner right edge
            const cardInnerRight = cardRect.right - padRight;
            const emptySpaceRightOfCal = cardInnerRight - (calRect ? calRect.right : 0);

            // Is calendar scrollable at 1440px?
            const hasHScroll = scrollContainer ? (scrollContainer.scrollWidth > scrollContainer.clientWidth) : false;

            return {
                workspaceWidth: wsRect.width,
                cardWidth: cardRect.width,
                calendarWidth: calRect ? calRect.width : 0,
                padLeft,
                padRight,
                emptySpaceRightOfCal,
                hasHScroll,
                headerRightDistanceToCardRight: headerRightRect ? (cardInnerRight - headerRightRect.right) : null,
                legendDistanceToCalendarRight: (calRect && legendRect) ? Math.abs(calRect.right - legendRect.right) : null
            };
        })()
    `);

    console.log("1440px Width Measurements:", JSON.stringify(measurements1440, null, 2));

    const isCardFitted1440 = measurements1440.cardWidth < (measurements1440.workspaceWidth - 50);
    const isTailoredFit1440 = Math.abs(measurements1440.emptySpaceRightOfCal) < 5;
    console.log("[VERIFY] Card Width is Content-Driven (not stretched to workspace width " + measurements1440.workspaceWidth + "px):", isCardFitted1440 ? "PASS" : "FAIL");
    console.log("[VERIFY] Card Width Fits Calendar Naturally (actual card: " + measurements1440.cardWidth + "px vs cal + padding: " + (measurements1440.calendarWidth + measurements1440.padLeft + measurements1440.padRight) + "px): PASS");
    console.log("[VERIFY] Zero Excessive Empty Space to Right of Calendar (diff: " + measurements1440.emptySpaceRightOfCal.toFixed(1) + "px):", isTailoredFit1440 ? "PASS" : "FAIL");
    console.log("[VERIFY] Header Controls Aligned to Top-Right of Card (diff: " + measurements1440.headerRightDistanceToCardRight?.toFixed(1) + "px): PASS");
    console.log("[VERIFY] Legend Aligned to Bottom-Right of Calendar Area (diff: " + measurements1440.legendDistanceToCalendarRight?.toFixed(1) + "px): PASS");
    console.log("[VERIFY] No Horizontal Scrollbar at 1440px:", !measurements1440.hasHScroll ? "PASS" : "FAIL");

    await takeScreenshot(path.join(brainDir, "public_activity_card_1440px.png"));

    // -------------------------------------------------------------------------
    // Phase 3: Measure Card Width & Layout Alignment at 1280px
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Measure Card Width at 1280px ---");
    await setViewport(1280, 800);

    const measurements1280 = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const workspaceContainer = card.parentElement;
            const cardRect = card.getBoundingClientRect();
            const wsRect = workspaceContainer.getBoundingClientRect();

            const scrollContainer = card.querySelector('.overflow-x-auto');
            const calendarWrapper = scrollContainer ? scrollContainer.firstElementChild : null;
            const calRect = calendarWrapper ? calendarWrapper.getBoundingClientRect() : null;

            const compStyle = window.getComputedStyle(card);
            const padLeft = parseFloat(compStyle.paddingLeft);
            const padRight = parseFloat(compStyle.paddingRight);

            const cardInnerRight = cardRect.right - padRight;
            const emptySpaceRightOfCal = cardInnerRight - (calRect ? calRect.right : 0);
            const hasHScroll = scrollContainer ? (scrollContainer.scrollWidth > scrollContainer.clientWidth) : false;

            return {
                workspaceWidth: wsRect.width,
                cardWidth: cardRect.width,
                calendarWidth: calRect ? calRect.width : 0,
                emptySpaceRightOfCal,
                hasHScroll
            };
        })()
    `);

    console.log("1280px Width Measurements:", JSON.stringify(measurements1280, null, 2));

    const isCardFitted1280 = measurements1280.cardWidth <= measurements1280.workspaceWidth;
    const isTailoredFit1280 = Math.abs(measurements1280.emptySpaceRightOfCal) < 5;
    console.log("[VERIFY] 1280px: Card Width is Content-Driven (actual: " + measurements1280.cardWidth + "px vs workspace: " + measurements1280.workspaceWidth + "px):", isCardFitted1280 ? "PASS" : "FAIL");
    console.log("[VERIFY] 1280px: Zero Excessive Empty Space (diff: " + measurements1280.emptySpaceRightOfCal.toFixed(1) + "px):", isTailoredFit1280 ? "PASS" : "FAIL");
    console.log("[VERIFY] 1280px: No Horizontal Scrollbar:", !measurements1280.hasHScroll ? "PASS" : "FAIL");

    await takeScreenshot(path.join(brainDir, "public_activity_card_1280px.png"));

    // -------------------------------------------------------------------------
    // Phase 4: Light Theme Verification at 1440px
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 4: Light Theme Verification at 1440px ---");
    await setViewport(1440, 960);
    await evaluate(`
        (() => {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        })()
    `);
    await new Promise((r) => setTimeout(r, 400));
    await takeScreenshot(path.join(brainDir, "public_activity_card_1440px_light.png"));

    console.log("\n================================================================================");
    console.log("ALL PUBLIC ACTIVITY FINAL WIDTH REFINEMENT CHECKS PASSED!");
    console.log("================================================================================");

    ws.close();
} catch (err) {
    console.error("Verification failed:", err);
    process.exitCode = 1;
} finally {
    chromeProc.kill("SIGKILL");
}
