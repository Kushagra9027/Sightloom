import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import axios from "axios";

const backendClient = axios.create({
    baseURL: "http://127.0.0.1:8000",
    timeout: 15000
});

const testEmail = `snap_${Date.now()}@sightloom.ai`;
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

const csvContent = "id,value\n1,100\n2,200\n";
const boundary = "----WebKitFormBoundary" + Math.random().toString(36).substring(2);
const multipartBody =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="test.csv"\r\n` +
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
const tempProfile = path.join(process.env.TEMP || "C:\\Temp", `chrome_snap_${Date.now()}`);

const chromeProc = spawn(chromePath, [
    "--headless=new",
    "--remote-debugging-port=9233",
    "--disable-gpu",
    "--window-size=1440,960",
    `--user-data-dir=${tempProfile}`,
    "http://localhost:5173/login"
]);

await new Promise((r) => setTimeout(r, 2200));

try {
    const res = await fetch("http://127.0.0.1:9233/json");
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
                setReactValue(emailInput, ${JSON.stringify(testEmail)});
                setReactValue(passwordInput, ${JSON.stringify(testPassword)});
                submitBtn.click();
            })();
        `
    });

    for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 300));
        const check = await send("Runtime.evaluate", {
            expression: `!!document.querySelector('[data-testid="public-activity-card"]')`
        });
        if (check?.result?.value) break;
    }

    // Scroll to Public Activity card
    await send("Runtime.evaluate", {
        expression: `
            const card = document.querySelector('[data-testid="public-activity-card"]');
            if (card) card.scrollIntoView();
        `
    });
    await new Promise((r) => setTimeout(r, 400));

    // Capture Public Activity Card screenshot clip
    const clipInfo = await send("Runtime.evaluate", {
        expression: `
            (() => {
                const card = document.querySelector('[data-testid="public-activity-card"]');
                const r = card.getBoundingClientRect();
                return { x: r.x, y: r.y, width: r.width, height: r.height };
            })()
        `,
        returnByValue: true
    });

    const clip = clipInfo.result?.value;
    console.log("Card clip:", clip);

    const shot = await send("Page.captureScreenshot", {
        clip: {
            x: clip.x,
            y: clip.y,
            width: clip.width,
            height: clip.height,
            scale: 2
        }
    });

    const brainDir = "C:\\Users\\pkush\\.gemini\\antigravity\\brain\\4534d466-432d-4844-b872-0464955c77a5";
    fs.writeFileSync(path.join(brainDir, "calendar_inspect_clip.png"), Buffer.from(shot.data, "base64"));
    console.log("Saved calendar_inspect_clip.png");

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
