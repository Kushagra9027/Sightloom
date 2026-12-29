import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

// Create seed user & dataset if needed
const testEmail = `inspect_${Date.now()}@sightloom.ai`;
const testPassword = "StrongPassword123!";
const testName = "Geometry Inspector";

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
    "TX101,CUST_01,1420.50\n";
const boundary = "----WebKitFormBoundary" + Math.random().toString(36).substring(2);
const multipartBody =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="seed.csv"\r\n` +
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
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_geom_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9232",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9232/json");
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

    await send("Page.enable");
    await send("Runtime.enable");
    await send("DOM.enable");

    // Login via UI
    await send("Runtime.evaluate", {
        expression: `
            (() => {
                function setReactValue(el, val) {
                    const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
                    nativeSetter.call(el, val);
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                }

                const emailInput = document.getElementById('email') || document.querySelector('input[type="email"]');
                const passwordInput = document.getElementById('password') || document.querySelector('input[type="password"]');
                const submitBtn = document.querySelector('button[type="submit"]');
                if (!emailInput || !passwordInput || !submitBtn) return { error: "Login inputs not found" };

                setReactValue(emailInput, ${JSON.stringify(testEmail)});
                setReactValue(passwordInput, ${JSON.stringify(testPassword)});
                submitBtn.click();
                return { success: true };
            })();
        `,
        awaitPromise: true
    });

    // Wait for Public Activity card
    for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 400));
        const check = await send("Runtime.evaluate", {
            expression: `!!document.querySelector('[data-testid="public-activity-card"]')`
        });
        if (check?.result?.value) break;
    }

    // Inspect Calendar DOM and Geometry
    const inspection = await send("Runtime.evaluate", {
        expression: `
            (() => {
                const card = document.querySelector('[data-testid="public-activity-card"]');
                if (!card) return { error: "Card not found" };

                // Find calendar grid container
                // It's the div with gridTemplateColumns
                const allGrids = Array.from(card.querySelectorAll('.grid'));
                const monthGrid = allGrids.find(g => g.style.gridTemplateColumns && !g.style.gridTemplateRows);
                const weekdayCol = allGrids.find(g => g.style.gridTemplateRows && !g.style.gridTemplateColumns);
                const dayGrid = allGrids.find(g => g.style.gridTemplateRows && g.style.gridTemplateColumns);

                const dayGridComputed = window.getComputedStyle(dayGrid);
                const cells = Array.from(dayGrid.children);

                // Collect bounding rects of first 14 cells (first 2 columns of 7 rows)
                const cellRects = cells.slice(0, 14).map((c, idx) => {
                    const r = c.getBoundingClientRect();
                    const cs = window.getComputedStyle(c);
                    return {
                        index: idx,
                        col: Math.floor(idx / 7),
                        row: idx % 7,
                        x: r.x,
                        y: r.y,
                        width: r.width,
                        height: r.height,
                        top: r.top,
                        bottom: r.bottom,
                        left: r.left,
                        right: r.right,
                        boxSizing: cs.boxSizing,
                        borderTopWidth: cs.borderTopWidth,
                        borderBottomWidth: cs.borderBottomWidth,
                        borderLeftWidth: cs.borderLeftWidth,
                        borderRightWidth: cs.borderRightWidth,
                        padding: cs.padding,
                        margin: cs.margin
                    };
                });

                // Check collisions or overlaps between consecutive rows
                const verticalGaps = [];
                for (let r = 0; r < 6; r++) {
                    const topCell = cellRects[r]; // row r in col 0
                    const bottomCell = cellRects[r + 1]; // row r+1 in col 0
                    verticalGaps.push({
                        betweenRows: \`\${r} and \${r+1}\`,
                        topCellBottom: topCell.bottom,
                        bottomCellTop: bottomCell.top,
                        gap: bottomCell.top - topCell.bottom
                    });
                }

                // Check horizontal gaps between col 0 and col 1
                const horizontalGaps = [];
                for (let r = 0; r < 7; r++) {
                    const leftCell = cellRects[r]; // col 0, row r
                    const rightCell = cellRects[r + 7]; // col 1, row r
                    horizontalGaps.push({
                        row: r,
                        leftCellRight: leftCell.right,
                        rightCellLeft: rightCell.left,
                        gap: rightCell.left - leftCell.right
                    });
                }

                // Check weekday labels
                const weekdayComputed = window.getComputedStyle(weekdayCol);
                const weekdayLabels = Array.from(weekdayCol.children).map((lbl, idx) => {
                    const r = lbl.getBoundingClientRect();
                    return {
                        idx,
                        text: lbl.textContent,
                        top: r.top,
                        bottom: r.bottom,
                        height: r.height,
                        y: r.y
                    };
                });

                // Check card dimensions
                const cardRect = card.getBoundingClientRect();
                const cardComputed = window.getComputedStyle(card);

                // Check total calendar days count
                const totalCells = cells.length;

                return {
                    totalCells,
                    cardDimensions: {
                        width: cardRect.width,
                        height: cardRect.height,
                        paddingTop: cardComputed.paddingTop,
                        paddingBottom: cardComputed.paddingBottom,
                        paddingLeft: cardComputed.paddingLeft,
                        paddingRight: cardComputed.paddingRight
                    },
                    dayGridStyle: {
                        gridTemplateColumns: dayGridComputed.gridTemplateColumns,
                        gridTemplateRows: dayGridComputed.gridTemplateRows,
                        gridAutoFlow: dayGridComputed.gridAutoFlow,
                        rowGap: dayGridComputed.rowGap,
                        columnGap: dayGridComputed.columnGap,
                        width: dayGrid.getBoundingClientRect().width,
                        height: dayGrid.getBoundingClientRect().height
                    },
                    cellRectsSample: cellRects.slice(0, 7),
                    verticalGaps,
                    horizontalGaps,
                    weekdayLabels
                };
            })();
        `,
        returnByValue: true
    });

    console.log("Inspection Results:", JSON.stringify(inspection.result?.value, null, 2));

    ws.close();
} catch (e) {
    console.error("Error during inspection:", e);
} finally {
    try {
        chromeProc.kill();
        await new Promise((r) => setTimeout(r, 500));
        fs.rmSync(tempProfile, { recursive: true, force: true });
    } catch (e) {}
}
