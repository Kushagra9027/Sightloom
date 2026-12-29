// test_auth_redesign_frontend.js
// Automated verification test suite for SIGHTLOOM Authentication UI & Architecture

import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log("================================================================================");
console.log("SIGHTLOOM FRONTEND AUTHENTICATION REDESIGN AUTOMATED VERIFICATION SUITE");
console.log("================================================================================");

let testsRun = 0;
let testsPassed = 0;

function test(name, fn) {
    testsRun++;
    try {
        fn();
        testsPassed++;
        console.log(`[PASS] ${name}`);
    } catch (err) {
        console.error(`[FAIL] ${name}:`, err.message);
        throw err;
    }
}

// -----------------------------------------------------------------------------
// Test 1: Verify all required UI files exist
// -----------------------------------------------------------------------------
test("All required Auth components and pages exist on disk", () => {
    const requiredFiles = [
        "src/components/common/DatavynLogo.jsx",
        "src/components/auth/AuthThemeToggle.jsx",
        "src/components/auth/AuthBrandPanel.jsx",
        "src/components/auth/AuthInput.jsx",
        "src/components/auth/SocialAuthButtons.jsx",
        "src/components/auth/OAuthSetupModal.jsx",
        "src/components/auth/AuthLayout.jsx",
        "src/components/auth/ProtectedRoute.jsx",
        "src/context/ThemeContext.jsx",
        "src/context/AuthContext.jsx",
        "src/pages/LoginPage.jsx",
        "src/pages/SignupPage.jsx",
        "src/pages/ForgotPasswordPage.jsx",
        "src/pages/ResetPasswordPage.jsx",
        "src/services/api.js",
        "src/App.jsx",
        "src/index.css"
    ];

    for (const relPath of requiredFiles) {
        const fullPath = path.join(__dirname, relPath);
        assert.ok(fs.existsSync(fullPath), `Missing required file: ${relPath}`);
    }
});

// -----------------------------------------------------------------------------
// Test 2: Verify API service exports all mandatory authentication methods
// -----------------------------------------------------------------------------
test("API service exports all required authentication methods & interceptors", async () => {
    const apiFile = fs.readFileSync(path.join(__dirname, "src/services/api.js"), "utf8");

    const requiredExports = [
        "loginUser",
        "registerUser",
        "refreshSession",
        "logoutUser",
        "forgotPassword",
        "resetPassword",
        "getOAuthProviders",
        "getOAuthAuthorizeUrl",
        "getStoredToken",
        "setStoredToken",
        "clearStoredTokens"
    ];

    for (const exp of requiredExports) {
        assert.ok(
            apiFile.includes(`export const ${exp}`) || apiFile.includes(`export function ${exp}`),
            `api.js must export ${exp}`
        );
    }

    // Verify withCredentials is enabled
    assert.ok(apiFile.includes("withCredentials: true"), "api.js must configure withCredentials: true");
    // Verify 401 refresh handler
    assert.ok(apiFile.includes("isRefreshing"), "api.js must include automatic 401 refresh mechanism");
});

// -----------------------------------------------------------------------------
// Test 3: Verify Design Visual Reference fidelity in LoginPage
// -----------------------------------------------------------------------------
test("LoginPage mirrors reference design elements precisely", () => {
    const loginFile = fs.readFileSync(path.join(__dirname, "src/pages/LoginPage.jsx"), "utf8");

    assert.ok(loginFile.includes("Welcome back"), "Must contain 'Welcome back' heading");
    assert.ok(
        loginFile.includes("Sign in to your data intelligence workspace"),
        "Must contain 'Sign in to your data intelligence workspace' subtitle"
    );
    assert.ok(loginFile.includes("SocialAuthButtons"), "Must include SocialAuthButtons");
    assert.ok(loginFile.includes("Or continue with email"), "Must include 'Or continue with email' divider");
    assert.ok(loginFile.includes("Remember me"), "Must include 'Remember me' option");
    assert.ok(loginFile.includes("Forgot password?"), "Must include 'Forgot password?' link");
    assert.ok(loginFile.includes("Sign in"), "Must include 'Sign in' action");
    assert.ok(loginFile.includes("Create an account"), "Must include link to create account");
});

// -----------------------------------------------------------------------------
// Test 4: Verify AuthBrandPanel contains all showcase elements
// -----------------------------------------------------------------------------
test("AuthBrandPanel contains Dataset Overview card and 3 feature highlights", () => {
    const brandFile = fs.readFileSync(path.join(__dirname, "src/components/auth/AuthBrandPanel.jsx"), "utf8");

    assert.ok(brandFile.includes("Turn data into"), "Must contain 'Turn data into' headline");
    assert.ok(brandFile.includes("direction."), "Must contain 'direction.' headline");
    assert.ok(brandFile.includes("Dataset Overview"), "Must render 'Dataset Overview' card");
    assert.ok(brandFile.includes("Rows"), "Must display 'Rows' metric");
    assert.ok(brandFile.includes("500"), "Must display '500' value");
    assert.ok(brandFile.includes("Columns"), "Must display 'Columns' metric");
    assert.ok(brandFile.includes("6"), "Must display '6' value");
    assert.ok(brandFile.includes("Column quality"), "Must display 'Column quality' bar");
    assert.ok(brandFile.includes("87%"), "Must display '87%' quality percentage");
    assert.ok(brandFile.includes("Explore"), "Must include 'Explore' highlight");
    assert.ok(brandFile.includes("Predict"), "Must include 'Predict' highlight");
    assert.ok(brandFile.includes("Ask Sightloom") || brandFile.includes("Ask DATAVYN"), "Must include 'Ask Sightloom' highlight");
});

// -----------------------------------------------------------------------------
// Test 5: Verify ThemeContext persistence and class toggling
// -----------------------------------------------------------------------------
test("ThemeContext manages classList and localStorage", () => {
    const themeFile = fs.readFileSync(path.join(__dirname, "src/context/ThemeContext.jsx"), "utf8");

    assert.ok(themeFile.includes("sightloom_theme") || themeFile.includes("datavyn_theme"), "Must use theme localStorage key");
    assert.ok(themeFile.includes("classList.add(\"dark\")"), "Must toggle dark class on html root");
    assert.ok(themeFile.includes("classList.remove(\"dark\")"), "Must remove dark class on light mode");
});

// -----------------------------------------------------------------------------
// Test 6: Verify AuthContext state and methods
// -----------------------------------------------------------------------------
test("AuthContext provides login, register, logout, and session restoration", () => {
    const authCtxFile = fs.readFileSync(path.join(__dirname, "src/context/AuthContext.jsx"), "utf8");

    assert.ok(authCtxFile.includes("apiRefresh"), "Must call refresh on mount to restore session");
    assert.ok(authCtxFile.includes("apiLogin"), "Must call login API");
    assert.ok(authCtxFile.includes("apiRegister"), "Must call register API");
    assert.ok(authCtxFile.includes("apiLogout"), "Must call logout API");
    assert.ok(authCtxFile.includes("apiForgotPassword"), "Must handle forgot password");
    assert.ok(authCtxFile.includes("apiResetPassword"), "Must handle reset password");
});

// -----------------------------------------------------------------------------
// Test 7: Verify SignupPage password strength and terms validation
// -----------------------------------------------------------------------------
test("SignupPage includes strength evaluation and terms acceptance", () => {
    const signupFile = fs.readFileSync(path.join(__dirname, "src/pages/SignupPage.jsx"), "utf8");

    assert.ok(signupFile.includes("getPasswordStrength"), "Must compute password strength score");
    assert.ok(signupFile.includes("confirmPassword"), "Must have confirm password input");
    assert.ok(signupFile.includes("agreeTerms"), "Must enforce terms acceptance checkbox");
    assert.ok(signupFile.includes("Terms of Service"), "Must reference Terms of Service");
});

// -----------------------------------------------------------------------------
// Test 8: Verify Dashboard integration & Upload Gating
// -----------------------------------------------------------------------------
test("Dashboard gates dataset upload and handles redirect parameter", () => {
    const dashFile = fs.readFileSync(path.join(__dirname, "src/pages/Dashboard.jsx"), "utf8");

    assert.ok(dashFile.includes("useAuth"), "Dashboard must use AuthContext");
    assert.ok(dashFile.includes("/login?redirect=upload"), "Unauthenticated upload must redirect to login");
    assert.ok(dashFile.includes("openUpload"), "Must check for ?openUpload=true on return");
    // Verify old raw JWT modal was eliminated
    assert.ok(!dashFile.includes("JWT Access Token"), "Old raw JWT modal must be removed");
});

// -----------------------------------------------------------------------------
// Test 9: Verify App Router configuration
// -----------------------------------------------------------------------------
test("App.jsx registers all auth routes with ThemeProvider and AuthProvider", () => {
    const appFile = fs.readFileSync(path.join(__dirname, "src/App.jsx"), "utf8");

    assert.ok(appFile.includes("ThemeProvider"), "Must wrap app with ThemeProvider");
    assert.ok(appFile.includes("AuthProvider"), "Must wrap app with AuthProvider");
    assert.ok(appFile.includes("path=\"/login\""), "Must declare /login route");
    assert.ok(appFile.includes("path=\"/signup\""), "Must declare /signup route");
    assert.ok(appFile.includes("path=\"/forgot-password\""), "Must declare /forgot-password route");
    assert.ok(appFile.includes("path=\"/reset-password\""), "Must declare /reset-password route");
    assert.ok(appFile.includes("/oauth/callback"), "Must declare /oauth/callback route");
});

// -----------------------------------------------------------------------------
// Test 10: Verify OAuth Architecture & Callback Integration
// -----------------------------------------------------------------------------
test("OAuth callback page and API methods are fully integrated", () => {
    assert.ok(fs.existsSync(path.join(__dirname, "src/pages/OAuthCallbackPage.jsx")), "OAuthCallbackPage.jsx must exist");
    const callbackFile = fs.readFileSync(path.join(__dirname, "src/pages/OAuthCallbackPage.jsx"), "utf8");
    assert.ok(callbackFile.includes("handleOAuthCallback"), "Must invoke handleOAuthCallback from context");
    assert.ok(callbackFile.includes("providerDisplayName"), "Must show provider display name");
    assert.ok(callbackFile.includes("Return to Sign In"), "Must provide recovery link on error");

    const apiFile = fs.readFileSync(path.join(__dirname, "src/services/api.js"), "utf8");
    assert.ok(apiFile.includes("exchangeOAuthCode"), "api.js must export exchangeOAuthCode");

    const authCtxFile = fs.readFileSync(path.join(__dirname, "src/context/AuthContext.jsx"), "utf8");
    assert.ok(authCtxFile.includes("handleOAuthCallback"), "AuthContext must expose handleOAuthCallback");
});

// -----------------------------------------------------------------------------
// Test 11: Verify Responsive Split Layout & Overlap Safeguards
// -----------------------------------------------------------------------------
test("AuthLayout and AuthBrandPanel prevent layout overlap with responsive grid", () => {
    const layoutFile = fs.readFileSync(path.join(__dirname, "src/components/auth/AuthLayout.jsx"), "utf8");
    assert.ok(layoutFile.includes("grid-cols-1 md:grid-cols-12"), "Must use responsive grid-cols-12 layout");
    assert.ok(layoutFile.includes("overflow-x-hidden"), "Must prevent horizontal scrolling");

    const brandFile = fs.readFileSync(path.join(__dirname, "src/components/auth/AuthBrandPanel.jsx"), "utf8");
    assert.ok(brandFile.includes("overflow-hidden"), "Brand panel must strictly constrain overflow");
    assert.ok(brandFile.includes("Turn data into"), "Must contain clean headline");

    const socialFile = fs.readFileSync(path.join(__dirname, "src/components/auth/SocialAuthButtons.jsx"), "utf8");
    assert.ok(socialFile.includes("min-h-[44px]"), "OAuth buttons must have at least 44px height");
    assert.ok(socialFile.includes("Continue with Google"), "Must have distinct Google button");
    assert.ok(socialFile.includes("Continue with GitHub"), "Must have distinct GitHub button");
});

console.log("--------------------------------------------------------------------------------");
console.log(`Results: ${testsPassed}/${testsRun} tests passed.`);
console.log("SIGHTLOOM Frontend Authentication Redesign verification SUCCESSFUL!");
console.log("================================================================================");

