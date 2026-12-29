import { spawn } from "node:child_process";
import fs from "node:fs";

console.log("Starting 360 Perimeter Visual Verification...");

const chromePath = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9222",
    "--disable-gpu",
    "--window-size=1440,960",
    "http://localhost:5173"
]);

await new Promise(r => setTimeout(r, 2000));

try {
    const res = await fetch("http://127.0.0.1:9222/json");
    const tabs = await res.json();
    const tab = tabs.find(t => t.url.includes("localhost:5173")) || tabs[0];
    const ws = new WebSocket(tab.webSocketDebuggerUrl);

    await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = reject;
    });

    let msgId = 1;
    function send(method, params = {}) {
        return new Promise((resolve) => {
            const id = msgId++;
            const handler = (e) => {
                const data = JSON.parse(e.data);
                if (data.id === id) {
                    ws.removeEventListener("message", handler);
                    resolve(data.result);
                }
            };
            ws.addEventListener("message", handler);
            ws.send(JSON.stringify({ id, method, params }));
        });
    }

    await send("Page.enable");
    await send("Runtime.enable");

    // Wait for page to load
    await new Promise(r => setTimeout(r, 1500));

    // Scroll to #product section
    await send("Runtime.evaluate", {
        expression: `
            const el = document.getElementById("product");
            if (el) el.scrollIntoView({ block: "center" });
        `
    });

    await new Promise(r => setTimeout(r, 1000));

    // Find the preview element
    const rectRes = await send("Runtime.evaluate", {
        expression: `
            (() => {
                const el = document.querySelector("#product")?.querySelectorAll("div")[4] || document.getElementById("product");
                // Find element with 375px or 385px height
                const all = document.getElementById("product").querySelectorAll("div");
                let target = null;
                for (const d of all) {
                    const h = d.getBoundingClientRect().height;
                    if (Math.abs(h - 385) < 5 || Math.abs(h - 375) < 5) {
                        target = d;
                        break;
                    }
                }
                const r = (target || document.getElementById("product")).getBoundingClientRect();
                return JSON.stringify({
                    x: Math.max(0, Math.floor(r.x - 30)),
                    y: Math.max(0, Math.floor(r.y - 30)),
                    width: Math.ceil(r.width + 60),
                    height: Math.ceil(r.height + 60)
                });
            })()
        `,
        returnByValue: true
    });

    console.log("Evaluation output:", rectRes);
    const clipRect = JSON.parse(rectRes.result.value);
    console.log("Captured Preview Shell Clip Rect:", clipRect);

    // Multi-timestamp capture: 0s, 2.5s, 5.0s, 7.5s, 10.0s
    const steps = [
        { label: "01_t0s_top", wait: 0 },
        { label: "02_t2s5_right", wait: 2500 },
        { label: "03_t5s0_bottom", wait: 2500 },
        { label: "04_t7s5_left", wait: 2500 },
        { label: "05_t10s0_full_circle", wait: 2500 }
    ];

    for (const step of steps) {
        if (step.wait > 0) {
            await new Promise(r => setTimeout(r, step.wait));
        }
        const shot = await send("Page.captureScreenshot", {
            format: "png",
            clip: {
                x: clipRect.x,
                y: clipRect.y,
                width: clipRect.width,
                height: clipRect.height,
                scale: 1
            }
        });
        const buf = Buffer.from(shot.data, "base64");
        const filename = `d:\\saas\\Datavyn\\frontend\\perimeter_${step.label}.png`;
        fs.writeFileSync(filename, buf);
        console.log(`[SAVED] ${filename} (${buf.length} bytes)`);
    }

    // Now test light theme
    await send("Runtime.evaluate", {
        expression: `
            // Toggle to light theme
            const themeBtn = document.querySelector("button[aria-label*='theme' i]") || document.querySelector("header button");
            if (themeBtn) themeBtn.click();
            // Or toggle document dark class
            document.documentElement.classList.remove("dark");
        `
    });

    await new Promise(r => setTimeout(r, 1000));
    const shotLight = await send("Page.captureScreenshot", {
        format: "png",
        clip: {
            x: clipRect.x,
            y: clipRect.y,
            width: clipRect.width,
            height: clipRect.height,
            scale: 1
        }
    });
    fs.writeFileSync("d:\\saas\\Datavyn\\frontend\\perimeter_06_light_theme.png", Buffer.from(shotLight.data, "base64"));
    console.log("[SAVED] perimeter_06_light_theme.png");

    // Test pause toggle: click pause button and verify perimeter keeps moving
    await send("Runtime.evaluate", {
        expression: `
            document.documentElement.classList.add("dark");
            const pauseBtn = document.querySelector("button[aria-label*='walkthrough' i]");
            if (pauseBtn) pauseBtn.click();
        `
    });

    await new Promise(r => setTimeout(r, 2000));
    const shotPaused = await send("Page.captureScreenshot", {
        format: "png",
        clip: {
            x: clipRect.x,
            y: clipRect.y,
            width: clipRect.width,
            height: clipRect.height,
            scale: 1
        }
    });
    fs.writeFileSync("d:\\saas\\Datavyn\\frontend\\perimeter_07_paused_active_beam.png", Buffer.from(shotPaused.data, "base64"));
    console.log("[SAVED] perimeter_07_paused_active_beam.png");

    ws.close();
    console.log("All visual verification captures completed!");
} catch (err) {
    console.error("Verification error:", err);
} finally {
    chromeProc.kill();
    console.log("Chrome finished.");
}


