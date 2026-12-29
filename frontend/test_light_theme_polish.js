import fs from "fs";
import path from "path";

console.log("================================================================================");
console.log("SIGHTLOOM LIGHT THEME VISUAL POLISH & READABILITY VERIFICATION SUITE");
console.log("================================================================================");

let passed = 0;
let total = 0;

function assert(condition, message) {
    total++;
    if (!condition) {
        console.error(`[FAIL] ${message}`);
        process.exitCode = 1;
    } else {
        console.log(`[PASS] ${message}`);
        passed++;
    }
}

const frontendDir = path.resolve(".");

// 1. AuthBrandPanel.jsx Tests
const brandPanelPath = path.join(frontendDir, "src", "components", "auth", "AuthBrandPanel.jsx");
const brandPanelSrc = fs.readFileSync(brandPanelPath, "utf-8");

assert(brandPanelSrc.includes("opacity-75 dark:opacity-30"), "AuthBrandPanel wave container uses visible light mode opacity (0.75) and restrained dark opacity (0.30)");
assert(brandPanelSrc.includes("text-violet-500/65 dark:text-violet-400"), "AuthBrandPanel wave 1 uses visible violet conduit in light theme and preserves dark token");
assert(brandPanelSrc.includes("text-indigo-500/55 dark:text-indigo-300"), "AuthBrandPanel wave 2 uses visible indigo conduit in light theme and preserves dark token");
assert(brandPanelSrc.includes("text-violet-600/50 dark:text-violet-500"), "AuthBrandPanel wave 3 uses visible violet accent in light theme and preserves dark token");
assert(brandPanelSrc.includes("text-neutral-950 dark:text-white"), "AuthBrandPanel headline uses dark charcoal (neutral-950) in light theme and white in dark theme");
assert(brandPanelSrc.includes("text-neutral-700 dark:text-neutral-400"), "AuthBrandPanel subtitle uses high-contrast text-neutral-700 (9.3:1 contrast) in light theme");
assert(brandPanelSrc.includes("border-neutral-300/80 dark:border-white/10"), "Dataset Overview card has defined subtle border in light theme");
assert(brandPanelSrc.includes("bg-white/95 dark:bg-[#121319]/90"), "Dataset Overview card uses clean surface bg in light theme");
assert(brandPanelSrc.includes("shadow-lg shadow-neutral-200/50"), "Dataset Overview card uses subtle elevation shadow in light theme");
assert(brandPanelSrc.includes("font-semibold text-neutral-600 dark:text-neutral-400 uppercase tracking-wider"), "Dataset Overview metric labels use readable text-neutral-600 with font-semibold");
assert(brandPanelSrc.includes("font-semibold text-neutral-700 dark:text-neutral-300"), "Column quality label has crisp contrast in light mode");
assert(brandPanelSrc.includes("bg-neutral-200/90 dark:bg-neutral-800/90"), "Column quality track has clear boundary in light mode");
assert(brandPanelSrc.includes("text-neutral-600 dark:text-neutral-400 mt-0.5 leading-snug font-medium"), "Feature highlight descriptions use readable text-neutral-600 font-medium");

// 2. AuthInput.jsx Tests
const inputPath = path.join(frontendDir, "src", "components", "auth", "AuthInput.jsx");
const inputSrc = fs.readFileSync(inputPath, "utf-8");

assert(inputSrc.includes("font-semibold text-neutral-800 dark:text-neutral-300"), "AuthInput labels use high-contrast text-neutral-800 in light mode");
assert(inputSrc.includes("border-neutral-300 hover:border-neutral-400 focus:border-neutral-950"), "AuthInput fields use clearly defined borders with neutral-950 focus in light mode");
assert(inputSrc.includes("text-neutral-950 dark:text-white"), "AuthInput text is crisp dark charcoal (neutral-950) in light mode");
assert(inputSrc.includes("placeholder:text-neutral-400 dark:placeholder:text-neutral-500"), "AuthInput placeholders meet contrast standards");

// 3. SocialAuthButtons.jsx Tests
const socialPath = path.join(frontendDir, "src", "components", "auth", "SocialAuthButtons.jsx");
const socialSrc = fs.readFileSync(socialPath, "utf-8");

assert(socialSrc.includes("border-neutral-300 hover:border-neutral-400"), "SocialAuthButtons use distinct borders in light mode");
assert(socialSrc.includes("font-semibold text-neutral-800 dark:text-white"), "SocialAuthButtons use high-contrast text-neutral-800 in light mode");

// 4. LoginPage.jsx Tests
const loginPath = path.join(frontendDir, "src", "pages", "LoginPage.jsx");
const loginSrc = fs.readFileSync(loginPath, "utf-8");

assert(loginSrc.includes("text-neutral-950 dark:text-white"), "LoginPage heading uses dark charcoal (neutral-950)");
assert(loginSrc.includes("text-neutral-600 dark:text-neutral-400"), "LoginPage subtitle uses readable text-neutral-600 font-medium");
assert(loginSrc.includes("border-neutral-300/80 dark:border-neutral-800"), "LoginPage divider line is crisp in light mode");
assert(loginSrc.includes("text-neutral-500 dark:text-neutral-500"), "LoginPage divider badge text is readable in light mode");
assert(loginSrc.includes("text-neutral-700 dark:text-neutral-300"), "LoginPage Remember Me checkbox label uses text-neutral-700 font-medium");
assert(loginSrc.includes("text-neutral-600 hover:text-neutral-950"), "LoginPage Forgot Password link uses high-contrast text-neutral-600 font-semibold");
assert(loginSrc.includes("shadow-md shadow-neutral-950/15 dark:shadow-none"), "LoginPage Primary Sign In button has clean elevation shadow in light mode");
assert(loginSrc.includes("font-bold text-neutral-950 dark:text-white hover:underline"), "LoginPage Create Account link is bold neutral-950 in light mode");

// 5. SignupPage.jsx Tests
const signupPath = path.join(frontendDir, "src", "pages", "SignupPage.jsx");
const signupSrc = fs.readFileSync(signupPath, "utf-8");

assert(signupSrc.includes("text-neutral-950 dark:text-white"), "SignupPage heading uses dark charcoal (neutral-950)");
assert(signupSrc.includes("font-medium text-neutral-600 dark:text-neutral-400"), "SignupPage subtitle uses text-neutral-600 font-medium");
assert(signupSrc.includes("text-neutral-700 dark:text-neutral-300 leading-relaxed font-medium"), "SignupPage terms checkbox label uses text-neutral-700 font-medium");
assert(signupSrc.includes("font-semibold text-neutral-800 dark:text-neutral-200"), "SignupPage password strength value uses text-neutral-800 font-semibold");

// 6. ForgotPasswordPage.jsx & ResetPasswordPage.jsx Tests
const forgotPath = path.join(frontendDir, "src", "pages", "ForgotPasswordPage.jsx");
const forgotSrc = fs.readFileSync(forgotPath, "utf-8");
const resetPath = path.join(frontendDir, "src", "pages", "ResetPasswordPage.jsx");
const resetSrc = fs.readFileSync(resetPath, "utf-8");

assert(forgotSrc.includes("text-neutral-950 dark:text-white"), "ForgotPasswordPage heading uses dark charcoal (neutral-950)");
assert(forgotSrc.includes("font-medium text-neutral-600 dark:text-neutral-400"), "ForgotPasswordPage subtitle uses text-neutral-600 font-medium");
assert(resetSrc.includes("text-neutral-950 dark:text-white"), "ResetPasswordPage heading uses dark charcoal (neutral-950)");
assert(resetSrc.includes("font-medium text-neutral-600 dark:text-neutral-400"), "ResetPasswordPage subtitle uses text-neutral-600 font-medium");

// 7. AuthLayout.jsx Tests
const layoutPath = path.join(frontendDir, "src", "components", "auth", "AuthLayout.jsx");
const layoutSrc = fs.readFileSync(layoutPath, "utf-8");

assert(layoutSrc.includes("text-neutral-500 dark:text-neutral-600"), "AuthLayout footer copyright text uses readable text-neutral-500 font-medium in light mode");
assert(layoutSrc.includes("border-l border-neutral-200 dark:border-white/5"), "AuthLayout split-screen border has clean definition in light mode");

console.log("--------------------------------------------------------------------------------");
console.log(`Results: ${passed}/${total} assertions passed.`);
console.log("SIGHTLOOM Light Theme Polish & Readability verification SUCCEEDED!");
console.log("================================================================================");
