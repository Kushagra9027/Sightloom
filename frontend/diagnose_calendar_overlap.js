import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

console.log("================================================================================");
console.log("DIAGNOSING SIGHTLOOM PUBLIC ACTIVITY CALENDAR CELL OVERLAP");
console.log("================================================================================");

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

const testEmail = `diagnose_${Date.now()}@sightloom.ai`;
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

const csvContent = "id,val\n1,10\n2,20\n";
const boundary = "----WebKitFormBoundary" + Math.random().toString(36).substring(2);
const multipartBody =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="sample.csv"\r\n` +
    `Content-Type: text/csv\r\n\r\n` +
    csvContent + "\r\n" +
    `--${boundary}--\r\n`;

await backendClient.post(`/datasets/upload/${workspaceId}`, multipartBody, {
    headers: {
        Authorization: `Bearer ${seedToken}`,
        "Content-Type": `multipart/form-data; boundary=${boundary}`
    }
});

const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_diag_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9235",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9235/json");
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

    // Run in-depth DOM & CSS diagnostics
    const diagnostics = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (!card) return { error: "Card not found" };

            // Find calendar elements
            const allGrids = Array.from(card.querySelectorAll('.grid'));
            const dayGrid = allGrids.find(g => g.style.gridTemplateRows && g.style.gridTemplateColumns);
            if (!dayGrid) return { error: "Day grid not found" };

            const dayGridCS = window.getComputedStyle(dayGrid);
            const parent = dayGrid.parentElement;
            const parentCS = window.getComputedStyle(parent);
            const grandParent = parent.parentElement;
            const grandParentCS = window.getComputedStyle(grandParent);

            const cells = Array.from(dayGrid.children);

            // Detailed inspection of all cells
            const cellDetails = cells.map((c, idx) => {
                const r = c.getBoundingClientRect();
                const cs = window.getComputedStyle(c);
                return {
                    idx,
                    col: Math.floor(idx / 7),
                    row: idx % 7,
                    rect: {
                        x: r.x,
                        y: r.y,
                        width: r.width,
                        height: r.height,
                        top: r.top,
                        bottom: r.bottom,
                        left: r.left,
                        right: r.right
                    },
                    classes: c.className,
                    styles: {
                        position: cs.position,
                        boxSizing: cs.boxSizing,
                        display: cs.display,
                        transform: cs.transform,
                        margin: cs.margin,
                        padding: cs.padding,
                        borderTopWidth: cs.borderTopWidth,
                        borderBottomWidth: cs.borderBottomWidth,
                        borderLeftWidth: cs.borderLeftWidth,
                        borderRightWidth: cs.borderRightWidth,
                        outline: cs.outline,
                        boxShadow: cs.boxShadow,
                        flexShrink: cs.flexShrink
                    }
                };
            });

            // Check for any overlapping cell pairs
            const overlaps = [];
            for (let i = 0; i < cellDetails.length; i++) {
                for (let j = i + 1; j < cellDetails.length; j++) {
                    const a = cellDetails[i].rect;
                    const b = cellDetails[j].rect;
                    // Strict geometric intersection check
                    const xOverlap = a.left < b.right && a.right > b.left;
                    const yOverlap = a.top < b.bottom && a.bottom > b.top;
                    if (xOverlap && yOverlap) {
                        overlaps.push({
                            cellA: { idx: cellDetails[i].idx, col: cellDetails[i].col, row: cellDetails[i].row, rect: a },
                            cellB: { idx: cellDetails[j].idx, col: cellDetails[j].col, row: cellDetails[j].row, rect: b },
                            xIntersection: Math.min(a.right, b.right) - Math.max(a.left, b.left),
                            yIntersection: Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
                        });
                    }
                }
            }

            // Check CSS rules and stylesheets applied to cells
            const sampleCell = cells[0];
            const sampleCS = window.getComputedStyle(sampleCell);

            // Active cell (isToday cell)
            const activeCell = cells.find(c => c.className.includes('ring'));
            let activeCellInfo = null;
            if (activeCell) {
                const acCS = window.getComputedStyle(activeCell);
                const acR = activeCell.getBoundingClientRect();
                activeCellInfo = {
                    classes: activeCell.className,
                    rect: { top: acR.top, bottom: acR.bottom, left: acR.left, right: acR.right },
                    boxShadow: acCS.boxShadow,
                    outline: acCS.outline
                };
            }

            return {
                gridStyles: {
                    display: dayGridCS.display,
                    gridTemplateColumns: dayGridCS.gridTemplateColumns,
                    gridTemplateRows: dayGridCS.gridTemplateRows,
                    gridAutoFlow: dayGridCS.gridAutoFlow,
                    columnGap: dayGridCS.columnGap,
                    rowGap: dayGridCS.rowGap,
                    width: dayGrid.getBoundingClientRect().width,
                    height: dayGrid.getBoundingClientRect().height,
                    overflow: dayGridCS.overflow
                },
                parentStyles: {
                    display: parentCS.display,
                    alignItems: parentCS.alignItems,
                    overflow: parentCS.overflow
                },
                grandParentStyles: {
                    display: grandParentCS.display,
                    overflow: grandParentCS.overflow
                },
                totalCellsCount: cells.length,
                overlapsCount: overlaps.length,
                overlapsSample: overlaps.slice(0, 10),
                activeCellInfo,
                sampleCellStyles: cellDetails[0].styles
            };
        })()
    `);

    console.log("Diagnostic Results:", JSON.stringify(diagnostics, null, 2));

    // Also test hover effect
    const hoverTest = await evaluate(`
        (() => {
            const card = document.querySelector('[data-testid="public-activity-card"]');
            const dayGrid = card.querySelector('.grid[style*="column"]');
            const cell = dayGrid ? dayGrid.children[10] : null;
            if (!cell) return null;

            // Simulate hover
            cell.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
            const rBefore = cell.getBoundingClientRect();
            const csHover = window.getComputedStyle(cell);

            return {
                transform: csHover.transform,
                boxShadow: csHover.boxShadow,
                outline: csHover.outline,
                width: rBefore.width,
                height: rBefore.height
            };
        })()
    `);

    console.log("Hover Diagnostics:", hoverTest);

    ws.close();
} catch (e) {
    console.error(e);
} finally {
    try {
        chromeProc.kill();
        await new Promise((r) => setTimeout(r, 500));
        fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch (e) {}
}
