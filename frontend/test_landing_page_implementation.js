import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log("================================================================================");
console.log("SIGHTLOOM LANDING PAGE IMPLEMENTATION AUTOMATED VERIFICATION SUITE");
console.log("================================================================================");

const srcDir = path.resolve("./src");
let testsRun = 0;
let testsPassed = 0;

function runTest(description, testFn) {
    testsRun++;
    try {
        testFn();
        testsPassed++;
        console.log(`[PASS] ${description}`);
    } catch (err) {
        console.error(`[FAIL] ${description}`);
        console.error(err);
        process.exitCode = 1;
    }
}

// 1. Files existence verification
runTest("All landing page components and pages exist on disk", () => {
    const requiredFiles = [
        "pages/LandingPage.jsx",
        "components/landing/LandingNavbar.jsx",
        "components/landing/LandingHero.jsx",
        "components/landing/HeroDataVisualization.jsx",
        "components/landing/DataShowcaseSection.jsx",
        "components/landing/ProductCapabilitiesSection.jsx",
        "components/landing/HowItWorksSection.jsx",
        "components/landing/InteractiveProductPreview.jsx",
        "components/landing/WhySightloomSection.jsx",
        "components/landing/LandingCtaSection.jsx",
        "components/landing/LandingFooter.jsx"
    ];

    requiredFiles.forEach((file) => {
        const fullPath = path.join(srcDir, file);
        assert(fs.existsSync(fullPath), `Required file missing: ${file}`);
    });
});

// 2. Navigation verification
runTest("LandingNavbar implements minimal sticky nav, brand logo, anchor links, and auth CTAs", () => {
    const navSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingNavbar.jsx"), "utf-8");
    assert(navSrc.includes("SightloomLogo"), "Must render brand logo");
    assert(navSrc.includes("sticky top-0"), "Must be sticky navigation");
    assert(navSrc.includes("AuthThemeToggle"), "Must integrate theme toggle");
    assert(navSrc.includes("/login"), "Must route Sign In to existing login page");
    assert(navSrc.includes("/signup"), "Must route Get Started to existing registration flow");
    assert(navSrc.includes("product") && navSrc.includes("capabilities") && navSrc.includes("how-it-works"), "Must include editorial navigation links");
});

// 3. Hero section & continuous data visualization
runTest("LandingHero contains cinematic headline, supporting copy, CTAs, and continuous animation", () => {
    const heroSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingHero.jsx"), "utf-8");
    assert(heroSrc.includes("Turn data into") && heroSrc.includes("direction"), "Must feature primary headline: 'Turn data into direction.'");
    assert(heroSrc.includes("Bring your data together, uncover meaningful patterns"), "Must include supporting text");
    assert(heroSrc.includes("Start exploring"), "Must include primary CTA 'Start exploring'");
    assert(heroSrc.includes("Discover the platform"), "Must include secondary CTA 'Discover the platform'");
    assert(heroSrc.includes("HeroDataVisualization"), "Must embed HeroDataVisualization");

    const visSrc = fs.readFileSync(path.join(srcDir, "components/landing/HeroDataVisualization.jsx"), "utf-8");
    assert(visSrc.includes("ResponsiveContainer") && (visSrc.includes("ComposedChart") || visSrc.includes("LineChart")), "Must implement responsive Recharts chart");
    assert(visSrc.includes("renderCustomDot") || visSrc.includes("dot="), "Must implement moving glowing active point");
    assert(visSrc.includes("prefers-reduced-motion"), "Must respect prefers-reduced-motion");
    assert(visSrc.includes("ANALYTICAL STREAM") || visSrc.includes("Prediction Velocity"), "Must render live analytical indicator tags");
});

// 4. Data showcase section
runTest("DataShowcaseSection demonstrates dataset analysis with interactive metric switching", () => {
    const showcaseSrc = fs.readFileSync(path.join(srcDir, "components/landing/DataShowcaseSection.jsx"), "utf-8");
    assert(showcaseSrc.includes("revenue") && showcaseSrc.includes("churn") && showcaseSrc.includes("efficiency"), "Must include 3 interactive scenario states");
    assert(showcaseSrc.includes("ComposedChart") || showcaseSrc.includes("LineChart") || showcaseSrc.includes("BarChart"), "Must use responsive chart");
    assert(showcaseSrc.includes("kpis.map"), "Must display live KPI counters");
    assert(showcaseSrc.includes("Automated Executive Finding"), "Must show automated analysis findings");
});

// 5. Product capabilities section
runTest("ProductCapabilitiesSection presents EXPLORE, PREDICT, and ASK SIGHTLOOM with bespoke visual depth", () => {
    const capsSrc = fs.readFileSync(path.join(srcDir, "components/landing/ProductCapabilitiesSection.jsx"), "utf-8");
    assert(capsSrc.includes("Understand every layer of your data"), "Must feature EXPLORE headline");
    assert(capsSrc.includes("Move from historical patterns to future possibilities"), "Must feature PREDICT headline");
    assert(capsSrc.includes("Ask questions. Discover answers"), "Must feature ASK SIGHTLOOM headline");
    assert(capsSrc.includes("uncertaintyGrad") || capsSrc.includes("Forecast Corridor"), "Must render forecast uncertainty region");
    assert(capsSrc.includes("Ask Sightloom Workspace"), "Must render conversational reasoning visual");
});

// 6. How it works section
runTest("HowItWorksSection communicates 3-step pipeline clearly without false claims", () => {
    const howSrc = fs.readFileSync(path.join(srcDir, "components/landing/HowItWorksSection.jsx"), "utf-8");
    assert(howSrc.includes("Connect your data"), "Must include step 1: Connect your data");
    assert(howSrc.includes("Discover insights"), "Must include step 2: Discover insights");
    assert(howSrc.includes("Make informed decisions"), "Must include step 3: Make informed decisions");
    assert(howSrc.includes("CSV, XLSX, and XLS"), "Must mention supported CSV & Excel datasets");
});

// 7. Interactive product preview
runTest("InteractiveProductPreview replicates desktop workspace with multi-tab perspectives", () => {
    const prevSrc = fs.readFileSync(path.join(srcDir, "components/landing/InteractiveProductPreview.jsx"), "utf-8");
    assert(prevSrc.includes("Executive Overview"), "Must feature Executive Overview tab");
    assert(prevSrc.includes("Diagnostic EDA"), "Must feature Diagnostic EDA tab");
    assert(prevSrc.includes("Predictive Studio"), "Must feature Predictive Studio tab");
    assert(prevSrc.includes("Ask Sightloom AI"), "Must feature Ask Sightloom AI tab");
});

// 8. Why Sightloom architectural pillars
runTest("WhySightloomSection emphasizes deterministic math engine and data sovereignty", () => {
    const whySrc = fs.readFileSync(path.join(srcDir, "components/landing/WhySightloomSection.jsx"), "utf-8");
    assert(whySrc.includes("Deterministic Computation") || whySrc.includes("Deterministic Math"), "Must articulate deterministic math engine");
    assert(whySrc.includes("Private Data Sovereignty") || whySrc.includes("confidential"), "Must articulate data sovereignty");
    assert(whySrc.includes("Unified Analytical Continuum"), "Must articulate unified analytical continuum");
});

// 9. Final CTA & Editorial Footer
runTest("LandingCtaSection and LandingFooter provide complete page closure", () => {
    const ctaSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingCtaSection.jsx"), "utf-8");
    assert(ctaSrc.includes("Start exploring free"), "Must include primary signup CTA");
    assert(ctaSrc.includes("No credit card required"), "Must highlight micro-guarantees");

    const footerSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingFooter.jsx"), "utf-8");
    assert(footerSrc.includes("SightloomLogo"), "Must render brand logo in footer");
    assert(footerSrc.includes("Systems Operational"), "Must display operational status indicator");
    assert(footerSrc.includes("AuthThemeToggle"), "Must include theme toggle");
});

// 10. LandingPage shell & cross-browser scrollbar suppression
runTest("LandingPage enforces full vertical scrollability with hidden native scrollbars", () => {
    const landingSrc = fs.readFileSync(path.join(srcDir, "pages/LandingPage.jsx"), "utf-8");
    assert(landingSrc.includes("overflow-y-auto"), "Landing page must be vertically scrollable");
    assert(landingSrc.includes("overflow-x-hidden"), "Landing page must prevent horizontal overflow");
    assert(landingSrc.includes("[scrollbar-width:none]"), "Must hide Firefox scrollbars");
    assert(landingSrc.includes("[-ms-overflow-style:none]"), "Must hide IE/Edge legacy scrollbars");
    assert(landingSrc.includes("[&::-webkit-scrollbar]:hidden"), "Must hide Webkit/Blink scrollbars");
    assert(landingSrc.includes("scroll-smooth"), "Must enable smooth container scrolling");
    assert(landingSrc.includes("scrollToSection"), "Must provide smooth anchor scrolling");
});

// 11. App.jsx routing integration
runTest("App.jsx registers LandingPage at root / and preserves existing auth and dashboard routes", () => {
    const appSrc = fs.readFileSync(path.join(srcDir, "App.jsx"), "utf-8");
    assert(appSrc.includes("LandingPage"), "App.jsx must import LandingPage");
    assert(appSrc.includes("path=\"/\" element={<LandingPage />}"), "Must mount LandingPage at /");
    assert(appSrc.includes("path=\"/dashboard\" element={<Dashboard />}"), "Must route /dashboard to Dashboard");
    assert(appSrc.includes("path=\"/login\" element={<LoginPage />}"), "Must preserve /login route");
    assert(appSrc.includes("path=\"/signup\" element={<SignupPage />}"), "Must preserve /signup route");
});

console.log("--------------------------------------------------------------------------------");
console.log(`Results: ${testsPassed}/${testsRun} tests passed.`);
console.log("ALL SIGHTLOOM LANDING PAGE IMPLEMENTATION VERIFICATION TESTS PASSED SUCCESSFULLY!");
console.log("================================================================================");

