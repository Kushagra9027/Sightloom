import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("VERIFYING PUBLIC ACTIVITY CALENDAR CELL OVERLAP FIX");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

const brainDir = "C:\\Users\\pkush\\.gemini\\antigravity\\brain\\4534d466-432d-4844-b872-0464955c77a5";

// Register & Login Seed User
console.log("\n--- Phase 1: Setup Seed User & Data ---");
const testEmail = `overlap_fix_${Date.now()}@sightloom.ai`;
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
    "transaction_id,customer_id,revenue\n" +
    "TX101,CUST_01,1420.50\n" +
    "TX102,CUST_02,2840.00\n";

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
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_overlap_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9236",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9236/json");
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
            setReactValue(emailInput, '${testEmail}');
            setReactValue(passInput, '${testPassword}');
            const submitBtn = document.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.click();
        })()
    `);

    for (let i = 0; i < 30; i++) {
        const found = await evaluate(`document.querySelector('[data-testid="public-activity-card"]') !== null`);
        if (found) break;
        await new Promise((r) => setTimeout(r, 300));
    }

    // Set dark theme
    await evaluate(`
        (() => {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        })()
    `);
    await new Promise((r) => setTimeout(r, 200));

    // -------------------------------------------------------------------------
    // Phase 2: Measure Every Single Cell & Pairwise Overlap Verification
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 2: Comprehensive Cell Overlap & Geometry Measurement ---");

    const measurement = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return { error: "Card not found" };

            // Find all week columns
            const weekCols = Array.from(card.querySelectorAll('.flex.flex-col.shrink-0')).filter(col => {
                return col.children.length === 7 && col.style.width === '11px';
            });

            if (weekCols.length !== 52) {
                return { error: \`Expected 52 week columns, found \${weekCols.length}\` };
            }

            const allCells = [];
            weekCols.forEach((colEl, colIdx) => {
                const days = Array.from(colEl.children);
                days.forEach((dayEl, rowIdx) => {
                    const r = dayEl.getBoundingClientRect();
                    const cs = window.getComputedStyle(dayEl);
                    allCells.push({
                        colIdx,
                        rowIdx,
                        x: r.x,
                        y: r.y,
                        width: Math.round(r.width * 10) / 10,
                        height: Math.round(r.height * 10) / 10,
                        top: r.top,
                        bottom: r.bottom,
                        left: r.left,
                        right: r.right,
                        boxSizing: cs.boxSizing,
                        isToday: dayEl.className.includes('ring'),
                        boxShadow: cs.boxShadow
                    });
                });
            });

            // 1. Check pairwise intersections across all 364 cells
            let totalOverlaps = 0;
            const overlapDetails = [];
            for (let i = 0; i < allCells.length; i++) {
                for (let j = i + 1; j < allCells.length; j++) {
                    const a = allCells[i];
                    const b = allCells[j];
                    // Overlap exists if bounds intersect with tolerance
                    const xOverlap = a.left < b.right - 0.05 && a.right > b.left + 0.05;
                    const yOverlap = a.top < b.bottom - 0.05 && a.bottom > b.top + 0.05;
                    if (xOverlap && yOverlap) {
                        totalOverlaps++;
                        if (overlapDetails.length < 5) {
                            overlapDetails.push({ a: { col: a.colIdx, row: a.rowIdx }, b: { col: b.colIdx, row: b.rowIdx } });
                        }
                    }
                }
            }

            // 2. Measure vertical gaps across all 52 columns
            const verticalGaps = [];
            for (let c = 0; c < 52; c++) {
                const colCells = allCells.filter(cell => cell.colIdx === c);
                for (let r = 0; r < 6; r++) {
                    const topCell = colCells[r];
                    const bottomCell = colCells[r + 1];
                    const gap = Math.round((bottomCell.top - topCell.bottom) * 10) / 10;
                    verticalGaps.push(gap);
                }
            }

            // 3. Measure horizontal gaps across all 51 adjacent column pairs
            const horizontalGaps = [];
            for (let c = 0; c < 51; c++) {
                const leftCell = allCells.find(cell => cell.colIdx === c && cell.rowIdx === 0);
                const rightCell = allCells.find(cell => cell.colIdx === c + 1 && cell.rowIdx === 0);
                const gap = Math.round((rightCell.left - leftCell.right) * 10) / 10;
                horizontalGaps.push(gap);
            }

            // 4. Check active cell (isToday)
            const activeCell = allCells.find(c => c.isToday);
            let activeCellInset = false;
            if (activeCell) {
                activeCellInset = activeCell.boxShadow.includes('inset');
            }

            // 5. Month alignment
            const allGrids = Array.from(card.querySelectorAll('.grid'));
            const monthGrid = allGrids.find(g => g.style.gridTemplateColumns && !g.style.gridTemplateRows);
            const monthLabels = Array.from(monthGrid.children);
            const monthAlignments = monthLabels.map(ml => {
                const colStart = parseInt(ml.style.gridColumnStart, 10) - 1;
                const col = weekCols[colStart];
                const mlRect = ml.getBoundingClientRect();
                const colRect = col.getBoundingClientRect();
                return {
                    label: ml.textContent.trim(),
                    colStart,
                    labelLeft: Math.round(mlRect.left * 10) / 10,
                    colLeft: Math.round(colRect.left * 10) / 10,
                    diff: Math.abs(Math.round((mlRect.left - colRect.left) * 10) / 10)
                };
            });

            // 6. Weekday alignment
            const weekdayCol = allGrids.find(g => g.style.gridTemplateRows && !g.style.gridTemplateColumns);
            const weekdayLabels = Array.from(weekdayCol.children);
            const weekdayAlignments = [0, 2, 4].map(rowIdx => {
                const label = weekdayLabels[rowIdx];
                const firstCell = allCells.find(c => c.colIdx === 0 && c.rowIdx === rowIdx);
                const labelRect = label.getBoundingClientRect();
                return {
                    text: label.textContent.trim(),
                    rowIdx,
                    labelTop: Math.round(labelRect.top * 10) / 10,
                    cellTop: Math.round(firstCell.top * 10) / 10,
                    diff: Math.abs(Math.round((labelRect.top - firstCell.top) * 10) / 10)
                };
            });

            return {
                totalWeekColumns: weekCols.length,
                totalCellsCount: allCells.length,
                cellDimensions: {
                    width: allCells[0].width,
                    height: allCells[0].height,
                    allWidthsIdentical: allCells.every(c => c.width === allCells[0].width),
                    allHeightsIdentical: allCells.every(c => c.height === allCells[0].height),
                    boxSizing: allCells[0].boxSizing
                },
                totalOverlaps,
                overlapDetails,
                verticalGaps: {
                    totalMeasured: verticalGaps.length,
                    sample: verticalGaps.slice(0, 7),
                    allConsistent3px: verticalGaps.every(g => g === 3.0)
                },
                horizontalGaps: {
                    totalMeasured: horizontalGaps.length,
                    sample: horizontalGaps.slice(0, 7),
                    allConsistent3px: horizontalGaps.every(g => g === 3.0)
                },
                activeCell: {
                    found: !!activeCell,
                    boxShadow: activeCell ? activeCell.boxShadow : null,
                    isInset: activeCellInset
                },
                monthAlignments: monthAlignments.slice(0, 6),
                weekdayAlignments
            };
        })()
    `);

    console.log("Total Week Columns:", measurement.totalWeekColumns, "(expected 52)");
    console.log("Total Cells:", measurement.totalCellsCount, "(expected 364)");
    console.log("Cell Dimensions:", measurement.cellDimensions);
    console.log("Pairwise Overlaps / Collisions:", measurement.totalOverlaps, "(expected 0)");
    console.log("Vertical Gaps (52 cols x 6 rows = 312 gaps):", measurement.verticalGaps);
    console.log("Horizontal Gaps (51 gaps):", measurement.horizontalGaps);
    console.log("Active Day Indicator:", measurement.activeCell);
    console.log("Month Alignments:", measurement.monthAlignments);
    console.log("Weekday Alignments:", measurement.weekdayAlignments);

    // -------------------------------------------------------------------------
    // Phase 3: Hover Verification via Native CDP Mouse Events
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 3: Hover Verification with CDP Mouse Events ---");
    const hoverCheck = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const weekCols = Array.from(card.querySelectorAll('.flex.flex-col.shrink-0')).filter(col => col.children.length === 7);
            const targetCell = weekCols[10].children[2]; // Week 10, Row 2 (Wednesday)
            const r = targetCell.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height };
        })()
    `);

    await send("Input.dispatchMouseEvent", {
        type: "mouseMoved",
        x: hoverCheck.x,
        y: hoverCheck.y
    });
    await new Promise((r) => setTimeout(r, 200));

    const hoverResult = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const weekCols = Array.from(card.querySelectorAll('.flex.flex-col.shrink-0')).filter(col => col.children.length === 7);
            const targetCell = weekCols[10].children[2];
            const r = targetCell.getBoundingClientRect();
            const cs = window.getComputedStyle(targetCell);

            // Check tooltip text in footer
            const footer = card.querySelector('.border-t');
            const tooltipText = footer ? footer.textContent : "";

            return {
                width: Math.round(r.width * 10) / 10,
                height: Math.round(r.height * 10) / 10,
                transform: cs.transform,
                boxShadow: cs.boxShadow,
                tooltipActive: tooltipText.includes(':')
            };
        })()
    `);
    console.log("Hover Result:", hoverResult);

    // -------------------------------------------------------------------------
    // Phase 4: Multi-Breakpoint Screenshots
    // -------------------------------------------------------------------------
    console.log("\n--- Phase 4: Multi-Breakpoint Screenshots & Clipping Checks ---");

    // 1440px Dark
    await setViewport(1440, 960);
    const dark1440Clip = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const r = card.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
        })()
    `);
    const shot1440Dark = await send("Page.captureScreenshot", {
        clip: { ...dark1440Clip, scale: 2 }
    });
    fs.writeFileSync(path.join(brainDir, "overlap_fixed_card_1440px_dark.png"), Buffer.from(shot1440Dark.data, "base64"));
    console.log("[SCREENSHOT] Saved overlap_fixed_card_1440px_dark.png");

    // 1440px Light
    await evaluate(`
        (() => {
            document.documentElement.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        })()
    `);
    await new Promise((r) => setTimeout(r, 200));
    const shot1440Light = await send("Page.captureScreenshot", {
        clip: { ...dark1440Clip, scale: 2 }
    });
    fs.writeFileSync(path.join(brainDir, "overlap_fixed_card_1440px_light.png"), Buffer.from(shot1440Light.data, "base64"));
    console.log("[SCREENSHOT] Saved overlap_fixed_card_1440px_light.png");

    // 1280px Dark
    await evaluate(`
        (() => {
            document.documentElement.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        })()
    `);
    await setViewport(1280, 800);
    const dark1280Clip = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const r = card.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, height: r.height };
        })()
    `);
    const shot1280Dark = await send("Page.captureScreenshot", {
        clip: { ...dark1280Clip, scale: 2 }
    });
    fs.writeFileSync(path.join(brainDir, "overlap_fixed_card_1280px_dark.png"), Buffer.from(shot1280Dark.data, "base64"));
    console.log("[SCREENSHOT] Saved overlap_fixed_card_1280px_dark.png");

    // Full dashboard 1440px
    await setViewport(1440, 960);
    await takeScreenshot(path.join(brainDir, "overlap_fixed_dashboard_1440px.png"));

    ws.close();
} catch (e) {
    console.error("Verification error:", e);
} finally {
    try {
        chromeProc.kill();
        await new Promise((r) => setTimeout(r, 500));
        fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch (e) {}
}
console.log("\n[COMPLETE] All overlap checks finished.");
