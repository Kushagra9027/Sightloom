import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const BACKEND_DIR = path.resolve(process.cwd(), "../backend");
const FIXTURE_CSV = path.resolve(BACKEND_DIR, "tests/fixtures/sightloom_test.csv");

function resolvePythonExecutable() {
    if (process.env.E2E_PYTHON) return process.env.E2E_PYTHON;
    const winVenv = path.join(BACKEND_DIR, "venv", "Scripts", "python.exe");
    if (fs.existsSync(winVenv)) return winVenv;
    const nixVenv = path.join(BACKEND_DIR, "venv", "bin", "python");
    if (fs.existsSync(nixVenv)) return nixVenv;
    return "python";
}

function mintVerificationToken(userId, email) {
    const py = resolvePythonExecutable();
    const script =
        "import sys; sys.path.insert(0, '.'); " +
        "from app.core.security import create_email_verification_token; " +
        `print(create_email_verification_token(${Number(userId)}, ${JSON.stringify(email)}))`;
    return execFileSync(py, ["-c", script], { cwd: BACKEND_DIR, encoding: "utf-8" }).trim().split(/\r?\n/).pop();
}

test.describe("Sightloom Launch Core Flows (Sign up, Upload, Filter, Chat, Train)", () => {
    test("Legal pages render draft notices and AI provider disclosures", async ({ page }) => {
        await page.goto("/terms");
        await expect(page.getByRole("heading", { name: "Terms of Service" })).toBeVisible();
        await expect(page.getByText(/Draft Notice/i)).toBeVisible();
        await expect(page.getByText("support@sightloom.ai").first()).toBeVisible();

        await page.goto("/privacy");
        await expect(page.getByRole("heading", { name: "Privacy Policy" })).toBeVisible();
        await expect(page.getByText(/Google Gemini/i).first()).toBeVisible();
        await expect(page.getByText(/Groq/i).first()).toBeVisible();
        await expect(page.getByText(/OpenRouter/i).first()).toBeVisible();
    });

    test("Sign up -> Email Verification -> Upload -> Filter -> Ask Sightloom Chat -> Predictive Training", async ({ page }) => {
        const uid = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
        const email = `e2e_${uid}@sightloom.ai`;
        const password = "StrongE2EPassword!2027";

        // 1. Sign up via UI
        await page.goto("/signup");
        await expect(page.getByRole("link", { name: /Terms of Service/i })).toBeVisible();
        await expect(page.getByRole("link", { name: /Privacy Policy/i })).toBeVisible();

        await page.getByPlaceholder("Alex Morgan").fill("Playwright Verifier");
        await page.getByPlaceholder("you@example.com").fill(email);
        await page.getByPlaceholder("Create a strong password").fill(password);
        await page.getByPlaceholder("Confirm your password").fill(password);
        await page.locator('input[type="checkbox"]').check();

        const [regRes] = await Promise.all([
            page.waitForResponse((r) => r.url().includes("/auth/register") && r.request().method() === "POST"),
            page.getByRole("button", { name: /Create account/i }).click(),
        ]);
        expect(regRes.status()).toBe(201);
        const regUser = await regRes.json();

        await page.waitForURL(/\/dashboard/);

        // Wait for First-Time Onboarding to render and dismiss it cleanly
        const skipIntro = page.getByRole("button", { name: /Skip intro/i });
        await skipIntro.waitFor({ state: "visible", timeout: 15000 });
        await skipIntro.click();
        await page.getByRole("button", { name: /My Datasets/i }).first().waitFor({ state: "visible", timeout: 15000 });

        // Verify email cleanly via /verify-email UI route
        const token = mintVerificationToken(regUser.id, email);
        await page.goto(`/verify-email?token=${encodeURIComponent(token)}`);
        await expect(page.getByRole("heading", { name: /Email Verified/i })).toBeVisible();
        await page.getByRole("link", { name: /Open Workspace/i }).click();
        await page.waitForURL(/\/dashboard/);

        if (await skipIntro.isVisible({ timeout: 2000 }).catch(() => false)) {
            await skipIntro.click();
        }
        await page.getByRole("button", { name: /My Datasets/i }).first().waitFor({ state: "visible", timeout: 15000 });

        // 2. Upload dataset (sightloom_test.csv)
        await page.getByRole("button", { name: /My Datasets/i }).first().click();
        const uploadTrigger = page.getByRole("button", { name: /Upload Dataset/i }).first();
        await uploadTrigger.click();

        const tmpCsv = path.join(os.tmpdir(), `e2e_orders_${uid}.csv`);
        fs.copyFileSync(FIXTURE_CSV, tmpCsv);
        try {
            await page.locator("#dataset-file-input").setInputFiles(tmpCsv);
            const [upRes] = await Promise.all([
                page.waitForResponse((r) => r.url().includes("/datasets/upload/") && r.request().method() === "POST"),
                page.locator('form button[type="submit"]').click(),
            ]);
            expect(upRes.status()).toBe(201);
        } finally {
            if (fs.existsSync(tmpCsv)) fs.unlinkSync(tmpCsv);
        }

        // Should navigate to Explorations automatically after upload
        await page.getByRole("button", { name: /Filters/i }).first().waitFor({ state: "visible", timeout: 25000 });
        await expect(page.getByText(/6,000/).first()).toBeVisible();

        // 3. Apply a Global Filter (region -> East) & verify KPI row count updates to East (1,645)
        await page.getByRole("button", { name: /Filters/i }).first().click();
        await page.locator("button", { hasText: "East" }).filter({ hasText: "1,645" }).click();
        await page.getByRole("button", { name: /Apply & Done/i }).click();

        await expect(page.getByText(/1,645/).first()).toBeVisible({ timeout: 15000 });

        // 4. Ask Sightloom Chat (Beta badge, accurate answer, "What I calculated", disclaimer)
        await page.getByRole("button", { name: /Ask Sightloom/i }).first().click();
        await expect(page.getByText("Beta").first()).toBeVisible();

        const promptBox = page.getByPlaceholder(/Ask anything about your data/i);
        await promptBox.fill("Revenue excluding Furniture");
        await promptBox.press("Enter");

        await expect(page.getByText(/1,204,956\.89/).first()).toBeVisible({ timeout: 20000 });
        await expect(page.getByText(/What I calculated/i).first()).toBeVisible();
        await expect(page.getByText(/Check important numbers/i).first()).toBeVisible();

        // 5. Predictive Studio Model Training
        await page.getByRole("button", { name: /Predictive Studio/i }).first().click();
        const trainBtn = page.getByRole("button", { name: /Train .* Models/i }).first();
        await expect(trainBtn).toBeEnabled({ timeout: 15000 });

        const [jobRes] = await Promise.all([
            page.waitForResponse((r) => r.url().includes("/predictions/jobs") && r.request().method() === "POST"),
            trainBtn.click(),
        ]);
        expect(jobRes.status()).toBe(201);
        await expect(page.getByText(/Training Models|Queued|Running|Completed|SUCCEEDED/i).first()).toBeVisible({ timeout: 15000 });

        // Clean up created E2E account via API using active cookie/token
        const settingsBtn = page.getByRole("button", { name: /Settings/i }).first();
        await settingsBtn.click();
        await expect(page.getByText(/Free Public Beta/i).first()).toBeVisible();
        await page.getByRole("button", { name: /Delete Account/i }).click();
        await page.getByPlaceholder("Type DELETE to confirm").fill("DELETE");
        await page.getByRole("button", { name: /Confirm Delete/i }).click();
        await page.waitForURL(/\/(login)?$/);
    });
});
