import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BACKEND_DIR = path.resolve(process.cwd(), "../backend");
const PASSWORD = "LaunchPass2027!";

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
  return execFileSync(py, ["-c", script], { cwd: BACKEND_DIR, encoding: "utf-8" })
    .trim()
    .split(/\r?\n/)
    .pop();
}

async function signupAndCompleteOnboarding(page, email) {
  await page.goto("/signup");
  await page.fill('input[placeholder="Alex Morgan"]', "Phase4 E2E User");
  await page.fill('input[placeholder="you@example.com"]', email);
  await page.fill('input[placeholder="Create a strong password"]', PASSWORD);
  await page.fill('input[placeholder="Confirm your password"]', PASSWORD);
  await page.locator('input[type="checkbox"]').check();

  const regPromise = page.waitForResponse(
    (resp) => resp.url().includes("/auth/register") && resp.request().method() === "POST"
  );
  await page.getByRole("button", { name: /create account/i }).click();
  const regResp = await regPromise;
  expect(regResp.status()).toBe(201);
  const regData = await regResp.json();
  const userId = regData?.user?.id || regData?.id;
  expect(userId).toBeTruthy();

  await page.waitForURL(/\/dashboard/, { timeout: 15_000 });
  const token = mintVerificationToken(userId, email);
  await page.goto(`/verify-email?token=${encodeURIComponent(token)}`);
  await expect(page.getByText(/email verified/i)).toBeVisible({ timeout: 10_000 });

  await page.goto("/dashboard?tab=overview");
  await page.waitForURL(/\/dashboard/);
  const skipIntro = page.getByRole("button", { name: /skip intro/i });
  const sampleBtn = page.getByTestId("try-sample-dataset-btn");
  await Promise.race([
    skipIntro.waitFor({ state: "visible", timeout: 10_000 }).then(async () => {
      await skipIntro.click();
      await skipIntro.waitFor({ state: "hidden", timeout: 8_000 }).catch(() => {});
    }),
    sampleBtn.waitFor({ state: "visible", timeout: 10_000 })
  ]).catch(() => {});
}

test("one-click sample dataset, exploration tabs, and latest-only suggestion chips", async ({ page }) => {
  const email = `p4_sample_${Date.now()}@sightloom.ai`;
  await signupAndCompleteOnboarding(page, email);

  // Empty home screen shows one-click sample dataset CTA
  const sampleBtn = page.getByTestId("try-sample-dataset-btn");
  await expect(sampleBtn).toBeVisible({ timeout: 10_000 });
  await sampleBtn.click();

  // Sample dataset loads and opens Explorations
  await expect(page.getByText(/6,000\s*rows/i).first()).toBeVisible({ timeout: 25_000 });

  // Visit each Exploration tab cleanly (verifying lazy chunks & non-empty states)
  for (const label of ["Data Profile", "Distributions", "Relationships", "Trends", "Comparisons", "Data Quality"]) {
    const tabBtn = page.getByRole("button", { name: new RegExp(label, "i") }).first();
    await tabBtn.click();
    await expect(page.locator("body")).not.toContainText("Something went wrong");
  }

  // Ask Sightloom: ask two sequential turns and confirm suggestion chips appear ONLY under latest answer
  await page.getByRole("button", { name: /ask sightloom/i }).first().click();
  const chatInput = page.locator("textarea").first();
  await expect(chatInput).toBeVisible({ timeout: 10_000 });

  await chatInput.fill("Which month sold the fewest units?");
  await chatInput.press("Enter");
  await expect(page.getByText(/2025-02|536/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("latest-suggestion-chips")).toHaveCount(1);

  await chatInput.fill("Delivery days for returned orders?");
  await chatInput.press("Enter");
  await expect(page.getByText(/5\.00/).first()).toBeVisible({ timeout: 30_000 });
  // Even after 2 assistant answers, suggestion chip group is rendered ONLY under the latest answer
  await expect(page.getByTestId("latest-suggestion-chips")).toHaveCount(1);
});

test("zero horizontal overflow at 390, 768, 1024, and 1440 px viewports", async ({ page }) => {
  const viewports = [
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1440, height: 900 }
  ];

  const assertNoOverflow = async (label) => {
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    expect(
      metrics.scrollWidth,
      `Horizontal overflow on ${label}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`
    ).toBeLessThanOrEqual(metrics.innerWidth + 1);
  };

  for (const vp of viewports) {
    await page.setViewportSize(vp);
    for (const route of ["/", "/login", "/terms", "/privacy"]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await assertNoOverflow(`${route} @ ${vp.width}px`);
    }
  }

  // Sign in once at 1440px and check authenticated dashboard sections at all 4 breakpoints
  await page.setViewportSize({ width: 1440, height: 900 });
  await signupAndCompleteOnboarding(page, `p4_resp_${Date.now()}@sightloom.ai`);
  const sampleBtn = page.getByTestId("try-sample-dataset-btn");
  if (await sampleBtn.isVisible({ timeout: 6_000 }).catch(() => false)) {
    await sampleBtn.click();
    await expect(page.getByText(/6,000\s*rows/i).first()).toBeVisible({ timeout: 25_000 });
  }

  for (const vp of viewports) {
    await page.setViewportSize(vp);
    for (const tab of ["overview", "explorations", "ask-sightloom", "predictions", "settings"]) {
      await page.goto(`/dashboard?tab=${tab}`);
      await page.waitForTimeout(350);
      await assertNoOverflow(`/dashboard?tab=${tab} @ ${vp.width}px`);
    }
  }
});
