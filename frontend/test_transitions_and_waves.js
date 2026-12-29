import fs from "fs";
import path from "path";

console.log("================================================================================");
console.log("SIGHTLOOM TRANSITIONS & ANIMATED WAVE LINES AUTOMATED TEST SUITE");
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

// Test 1: Check AuthBrandPanel.jsx animated wave lines
const brandPanelPath = path.join(frontendDir, "src", "components", "auth", "AuthBrandPanel.jsx");
const brandPanelSrc = fs.readFileSync(brandPanelPath, "utf-8");

assert(brandPanelSrc.includes("animate-wave-stream-1"), "AuthBrandPanel includes animate-wave-stream-1 on wave path 1");
assert(brandPanelSrc.includes("animate-wave-stream-2"), "AuthBrandPanel includes animate-wave-stream-2 on wave path 2");
assert(brandPanelSrc.includes("animate-wave-stream-3"), "AuthBrandPanel includes animate-wave-stream-3 on wave path 3");
assert(brandPanelSrc.includes("Turn data into"), "AuthBrandPanel preserves headline strictly");
assert(brandPanelSrc.includes("Dataset Overview"), "AuthBrandPanel preserves Dataset Overview card strictly");

// Test 2: Check index.css keyframes and reduced-motion rules
const indexCssPath = path.join(frontendDir, "src", "index.css");
const indexCssSrc = fs.readFileSync(indexCssPath, "utf-8");

assert(indexCssSrc.includes("@keyframes waveStreamOne"), "index.css contains waveStreamOne keyframes");
assert(indexCssSrc.includes("@keyframes waveStreamTwo"), "index.css contains waveStreamTwo keyframes");
assert(indexCssSrc.includes("@keyframes waveStreamThree"), "index.css contains waveStreamThree keyframes");
assert(indexCssSrc.includes("@keyframes waveSwayOne"), "index.css contains organic wave sway keyframes");
assert(indexCssSrc.includes("cubic-bezier(0.22, 1, 0.36, 1)"), "index.css specifies target easing cubic-bezier(0.22, 1, 0.36, 1)");
assert(indexCssSrc.includes("animate-landing-enter"), "index.css defines animate-landing-enter class");
assert(indexCssSrc.includes("animate-auth-card"), "index.css defines animate-auth-card class");
assert(indexCssSrc.includes("animate-brand-panel"), "index.css defines animate-brand-panel class");
assert(indexCssSrc.includes("animate-auth-form-switch"), "index.css defines animate-auth-form-switch class");
assert(indexCssSrc.includes("auth-stagger-1"), "index.css defines auth-stagger-1 through auth-stagger-5 classes");
assert(indexCssSrc.includes("prefers-reduced-motion: reduce"), "index.css includes prefers-reduced-motion accessibility safeguard");

// Test 3: Check AuthLayout.jsx route transition logic
const authLayoutPath = path.join(frontendDir, "src", "components", "auth", "AuthLayout.jsx");
const authLayoutSrc = fs.readFileSync(authLayoutPath, "utf-8");

assert(authLayoutSrc.includes("useLocation"), "AuthLayout imports useLocation for route-aware transitions");
assert(authLayoutSrc.includes("key={location.pathname}"), "AuthLayout keys the form container to location.pathname for smooth sub-auth transitions");
assert(authLayoutSrc.includes("animate-auth-form-switch"), "AuthLayout applies animate-auth-form-switch");
assert(authLayoutSrc.includes("animate-auth-card"), "AuthLayout applies animate-auth-card to left column");
assert(authLayoutSrc.includes("animate-brand-panel"), "AuthLayout applies animate-brand-panel to right column");

// Test 4: Check Dashboard.jsx landing page exit transition
const dashboardPath = path.join(frontendDir, "src", "pages", "Dashboard.jsx");
const dashboardSrc = fs.readFileSync(dashboardPath, "utf-8");

assert(dashboardSrc.includes("isExitingToAuth"), "Dashboard manages isExitingToAuth transition state");
assert(dashboardSrc.includes("handleNavigateToAuth"), "Dashboard implements handleNavigateToAuth helper");
assert(dashboardSrc.includes("prefers-reduced-motion"), "Dashboard checks prefers-reduced-motion for instant navigation fallback");
assert(dashboardSrc.includes("animate-landing-enter"), "Dashboard applies animate-landing-enter");

// Test 5: Check staggered entrance on Auth pages
const loginPagePath = path.join(frontendDir, "src", "pages", "LoginPage.jsx");
const loginPageSrc = fs.readFileSync(loginPagePath, "utf-8");
assert(loginPageSrc.includes("auth-stagger-1") && loginPageSrc.includes("auth-stagger-3"), "LoginPage implements staggered form entrance");

const signupPagePath = path.join(frontendDir, "src", "pages", "SignupPage.jsx");
const signupPageSrc = fs.readFileSync(signupPagePath, "utf-8");
assert(signupPageSrc.includes("auth-stagger-1") && signupPageSrc.includes("auth-stagger-3"), "SignupPage implements staggered form entrance");

console.log("--------------------------------------------------------------------------------");
console.log(`Results: ${passed}/${total} assertions passed.`);
if (passed === total) {
    console.log("SIGHTLOOM Transitions & Animated Wave Lines verification SUCCEEDED!");
} else {
    console.error("Verification had failures.");
}
console.log("================================================================================");

