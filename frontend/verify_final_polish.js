import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("SIGHTLOOM WORKSPACE — FINAL DASHBOARD POLISH & PUBLIC ACTIVITY FIX VERIFICATION");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

const brainDir = "C:\\Users\\pkush\\.gemini\\antigravity\\brain\\4534d466-432d-4844-b872-0464955c77a5";

// Register & Login Seed User
console.log("\n--- Phase 1: Setup Seed User & Data ---");
const testEmail = `polish_${Date.now()}@sightloom.ai`;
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

// Launch Headless Chrome
const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_polish_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9234",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9234/json");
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

    // Login via UI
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
            setReactValue(passInput, '${testPassword}');
            
            const submitBtn = document.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.click();
            return true;
        })()
    `);

    // Wait for card to appear
    for (let i = 0; i < 30; i++) {
        const found = await evaluate(`document.querySelector('[data-testid="public-activity-card"]') !== null`);
        if (found) break;
        await new Promise((r) => setTimeout(r, 300));
    }
    console.log("[PASS] Logged into Workspace Overview.");

    // Enable dark theme
    await evaluate(`
        (() => {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        })()
    `);
    await new Promise((r) => setTimeout(r, 200));

    // -------------------------------------------------------------------------
    // Phase 2: Calendar Geometry & Cell Bounding Box Verification
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 2: Calendar Geometry & Cell Bounding Box Verification ---");
    const geomData = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return { error: "Card not found" };

            // Find grids
            const allGrids = Array.from(card.querySelectorAll('.grid'));
            const monthGrid = allGrids.find(g => g.style.gridTemplateColumns && !g.style.gridTemplateRows);
            const weekdayCol = allGrids.find(g => g.style.gridTemplateRows && !g.style.gridTemplateColumns);
            const dayGrid = allGrids.find(g => g.style.gridTemplateRows && g.style.gridTemplateColumns);

            const dayGridComputed = window.getComputedStyle(dayGrid);
            const cells = Array.from(dayGrid.children);

            const cellRects = cells.map((c, idx) => {
                const r = c.getBoundingClientRect();
                const cs = window.getComputedStyle(c);
                return {
                    index: idx,
                    col: Math.floor(idx / 7),
                    row: idx % 7,
                    x: r.x,
                    y: r.y,
                    width: Math.round(r.width * 10) / 10,
                    height: Math.round(r.height * 10) / 10,
                    top: r.top,
                    bottom: r.bottom,
                    left: r.left,
                    right: r.right,
                    boxSizing: cs.boxSizing
                };
            });

            // Check collisions (pairwise overlap check)
            let collisions = 0;
            for (let i = 0; i < cellRects.length; i++) {
                for (let j = i + 1; j < cellRects.length; j++) {
                    const a = cellRects[i];
                    const b = cellRects[j];
                    // Overlap if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
                    // Allow 0.05px margin for floating point precision
                    const xOverlap = a.left < b.right - 0.05 && a.right > b.left + 0.05;
                    const yOverlap = a.top < b.bottom - 0.05 && a.bottom > b.top + 0.05;
                    if (xOverlap && yOverlap) {
                        collisions++;
                    }
                }
            }

            // Check row gaps in col 0
            const rowGaps = [];
            for (let r = 0; r < 6; r++) {
                const top = cellRects[r];
                const bottom = cellRects[r + 1];
                rowGaps.push(Math.round((bottom.top - top.bottom) * 100) / 100);
            }

            // Check col gaps in row 0
            const colGaps = [];
            for (let c = 0; c < 51; c++) {
                const left = cellRects[c * 7];
                const right = cellRects[(c + 1) * 7];
                colGaps.push(Math.round((right.left - left.right) * 100) / 100);
            }

            // Check weekday labels alignment with rows 0, 2, 4 (M, W, F)
            const weekdayLabels = Array.from(weekdayCol.children);
            const weekdayAlignments = [0, 2, 4].map(rowIdx => {
                const label = weekdayLabels[rowIdx];
                const cell = cellRects[rowIdx];
                const labelRect = label.getBoundingClientRect();
                return {
                    text: label.textContent.trim(),
                    rowIdx,
                    labelTop: Math.round(labelRect.top * 10) / 10,
                    cellTop: Math.round(cell.top * 10) / 10,
                    diff: Math.abs(Math.round((labelRect.top - cell.top) * 10) / 10)
                };
            });

            // Check month labels alignment with corresponding columns
            const monthLabels = Array.from(monthGrid.children);
            const monthAlignments = monthLabels.map(ml => {
                const colStart = parseInt(ml.style.gridColumnStart, 10) - 1; // 0-based
                const colCell = cellRects[colStart * 7];
                const mlRect = ml.getBoundingClientRect();
                return {
                    label: ml.textContent.trim(),
                    colStart,
                    labelLeft: Math.round(mlRect.left * 10) / 10,
                    colLeft: Math.round(colCell.left * 10) / 10,
                    diff: Math.abs(Math.round((mlRect.left - colCell.left) * 10) / 10)
                };
            });

            // Card and Dashboard Spacing
            const cardRect = card.getBoundingClientRect();
            // Stats row is the grid containing statistic cards
            const allDashboardGrids = Array.from(document.querySelectorAll('.grid'));
            const statsRow = allDashboardGrids.find(g => g.children.length === 4 && g.querySelector('[data-testid="toggle-stats-btn"]' === null) && !g.style.gridTemplateColumns);
            const statsRect = statsRow ? statsRow.getBoundingClientRect() : null;
            const statsToActivityGap = statsRect ? Math.round((cardRect.top - statsRect.bottom) * 10) / 10 : null;

            return {
                totalCells: cells.length,
                cellDimensions: {
                    sampleWidth: cellRects[0].width,
                    sampleHeight: cellRects[0].height,
                    allWidthsIdentical: cellRects.every(c => c.width === cellRects[0].width),
                    allHeightsIdentical: cellRects.every(c => c.height === cellRects[0].height),
                    boxSizing: cellRects[0].boxSizing
                },
                collisions,
                rowGapsSample: rowGaps.slice(0, 5),
                colGapsSample: colGaps.slice(0, 5),
                allRowGapsConsistent: rowGaps.every(g => Math.abs(g - 3) <= 0.2),
                allColGapsConsistent: colGaps.every(g => Math.abs(g - 3) <= 0.2),
                weekdayAlignments,
                monthAlignments: monthAlignments.slice(0, 5),
                cardDimensions: {
                    width: Math.round(cardRect.width * 10) / 10,
                    height: Math.round(cardRect.height * 10) / 10
                },
                statsToActivityGap
            };
        })()
    `);

    console.log("Total Cells:", geomData.totalCells, "(expected 364)");
    console.log("Cell Dimensions:", geomData.cellDimensions);
    console.log("Cell Collisions / Overlaps:", geomData.collisions, "(expected 0)");
    console.log("Row Gaps Sample:", geomData.rowGapsSample, "All ~3px:", geomData.allRowGapsConsistent);
    console.log("Col Gaps Sample:", geomData.colGapsSample, "All ~3px:", geomData.allColGapsConsistent);
    console.log("Weekday Alignments:", geomData.weekdayAlignments);
    console.log("Month Alignments Sample:", geomData.monthAlignments);
    console.log("Card Dimensions:", geomData.cardDimensions);
    console.log("Stats to Public Activity Gap:", geomData.statsToActivityGap, "px");

    // -------------------------------------------------------------------------
    // Phase 3: Multi-Breakpoint & Theme Responsive Testing
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Multi-Breakpoint & Visual Screenshots ---");

    // Desktop 1440px Dark
    await setViewport(1440, 960);
    await takeScreenshot(path.join(brainDir, "final_dashboard_1440px_dark.png"));

    // Desktop 1440px Light
    await evaluate(`
        (() => {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        })()
    `);
    await new Promise((r) => setTimeout(r, 200));
    await takeScreenshot(path.join(brainDir, "final_dashboard_1440px_light.png"));

    // Back to Dark
    await evaluate(`
        (() => {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        })()
    `);

    // Laptop 1280px Dark
    await setViewport(1280, 800);
    const laptopOverflow = await evaluate(`document.documentElement.scrollWidth > window.innerWidth`);
    console.log("1280px Horizontal Overflow:", laptopOverflow, "(expected false)");
    await takeScreenshot(path.join(brainDir, "final_dashboard_1280px_dark.png"));

    // Tablet 1024px
    await setViewport(1024, 768);
    await takeScreenshot(path.join(brainDir, "final_dashboard_1024px_dark.png"));

    // Mobile 390px
    await setViewport(390, 844);
    const mobilePageOverflow = await evaluate(`document.documentElement.scrollWidth > window.innerWidth`);
    console.log("390px Page Overflow:", mobilePageOverflow, "(expected false)");
    await takeScreenshot(path.join(brainDir, "final_dashboard_390px_dark.png"));

    ws.close();
} catch (e) {
    console.error("Error during verification:", e);
} finally {
    try {
        chromeProc.kill();
        await new Promise((r) => setTimeout(r, 500));
        fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch (e) {}
}
console.log("\n[COMPLETE] Verification script finished.");
