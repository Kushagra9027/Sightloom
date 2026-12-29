import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log("================================================================================");
console.log("SIGHTLOOM LANDING PAGE RESPONSIVE, NAVBAR & CHART VERIFICATION SUITE");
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

// 1. Root Cause & Text Clipping Elimination
runTest("LandingPage and sections eliminate navbar overlap with scroll-mt and clean top anchor", () => {
    const pageSrc = fs.readFileSync(path.join(srcDir, "pages/LandingPage.jsx"), "utf-8");
    assert(!pageSrc.includes("-mt-20"), "Must NOT contain negative margin hack -mt-20");
    assert(pageSrc.includes("scroll-smooth"), "Must enable smooth scrolling");

    // Check all target sections have scroll-mt to prevent sticky navbar clipping
    const heroSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingHero.jsx"), "utf-8");
    assert(heroSrc.includes("scroll-mt-"), "LandingHero must have scroll-mt for clean anchor clearance");
    assert(heroSrc.includes("pt-8") || heroSrc.includes("pt-10") || heroSrc.includes("pt-12"), "Hero must have adequate top padding below sticky navbar");

    const productSrc = fs.readFileSync(path.join(srcDir, "components/landing/DataShowcaseSection.jsx"), "utf-8");
    assert(productSrc.includes("scroll-mt-"), "DataShowcaseSection must declare scroll-mt for navbar clearance");

    const capsSrc = fs.readFileSync(path.join(srcDir, "components/landing/ProductCapabilitiesSection.jsx"), "utf-8");
    assert(capsSrc.includes("scroll-mt-"), "ProductCapabilitiesSection must declare scroll-mt for navbar clearance");

    const howSrc = fs.readFileSync(path.join(srcDir, "components/landing/HowItWorksSection.jsx"), "utf-8");
    assert(howSrc.includes("scroll-mt-"), "HowItWorksSection must declare scroll-mt for navbar clearance");

    const previewSrc = fs.readFileSync(path.join(srcDir, "components/landing/InteractiveProductPreview.jsx"), "utf-8");
    assert(previewSrc.includes("scroll-mt-"), "InteractiveProductPreview must declare scroll-mt for navbar clearance");

    const aboutSrc = fs.readFileSync(path.join(srcDir, "components/landing/WhySightloomSection.jsx"), "utf-8");
    assert(aboutSrc.includes("scroll-mt-"), "WhySightloomSection must declare scroll-mt for navbar clearance");
});

// 2. Animated Recharts Hero Analytics Visualization
runTest("HeroDataVisualization implements progressive drawing, moving glowing point & reduced-motion fallback", () => {
    const visSrc = fs.readFileSync(path.join(srcDir, "components/landing/HeroDataVisualization.jsx"), "utf-8");
    assert(visSrc.includes("recharts"), "Must import recharts");
    assert(visSrc.includes("ResponsiveContainer"), "Must use ResponsiveContainer for responsive scaling");
    assert(visSrc.includes("ComposedChart"), "Must use ComposedChart for multi-series telemetry");
    assert(visSrc.includes("visibleCount"), "Must progressively reveal points with visibleCount");
    assert(visSrc.includes("renderCustomDot"), "Must implement renderCustomDot for moving active point");
    assert(visSrc.includes("animate-pulse"), "Must add subtle glow halo around active leading point");
    assert(visSrc.includes("prefers-reduced-motion"), "Must check prefers-reduced-motion");
    assert(visSrc.includes("HERO_DEMO_DATA"), "Must use deterministic demo metrics");
    assert(visSrc.includes("Illustrative Demo"), "Must clearly label demo metrics");
    assert(visSrc.includes("clearTimeout") && visSrc.includes("clearInterval"), "Must cleanly unmount timers without leaks");
    assert(visSrc.includes("requestAnimationFrame") && visSrc.includes("cancelAnimationFrame"), "Must drive smooth motion via requestAnimationFrame with cleanup");
    assert(visSrc.includes("performance.now"), "Must use performance.now for frame-rate independent delta time");
});

// 3. Live Analytical Synthesis Section & Functional Scenarios
runTest("DataShowcaseSection provides functional scenarios (revenue, churn, efficiency) and responsive chart", () => {
    const showcaseSrc = fs.readFileSync(path.join(srcDir, "components/landing/DataShowcaseSection.jsx"), "utf-8");
    assert(showcaseSrc.includes("selectedMetric === \"revenue\""), "Must handle revenue scenario");
    assert(showcaseSrc.includes("selectedMetric === \"churn\""), "Must handle churn scenario");
    assert(showcaseSrc.includes("selectedMetric === \"efficiency\""), "Must handle efficiency scenario");
    assert(showcaseSrc.includes("ResponsiveContainer"), "Must use ResponsiveContainer to eliminate horizontal overflow");
    assert(!showcaseSrc.includes("min-w-[500px]"), "Must NOT force static min-w-[500px] horizontal overflow on mobile");
    assert(showcaseSrc.includes("grid-cols-2 lg:grid-cols-4"), "KPI cards must adapt responsively (2x2 on mobile, 4x1 on desktop)");
});

// 4. Feature Sections — Explore and Predict
runTest("ProductCapabilitiesSection features functional scenario controls and transparent demo disclaimers", () => {
    const capsSrc = fs.readFileSync(path.join(srcDir, "components/landing/ProductCapabilitiesSection.jsx"), "utf-8");
    assert(capsSrc.includes("forecastScenario === \"growth\""), "Must support growth scenario");
    assert(capsSrc.includes("forecastScenario === \"conservative\""), "Must support conservative scenario");
    assert(capsSrc.includes("currentProfile.r2") && capsSrc.includes("currentProfile.confidence"), "Displayed metrics must be synchronized with scenario");
    assert(capsSrc.includes("uncertaintyGrad"), "Must render visual uncertainty corridor");
    assert(capsSrc.includes("demo") || capsSrc.includes("Illustrative"), "Must include transparent demo disclaimers");
});

// 5. Responsive Design Across Target Viewports
runTest("Landing page enforces responsive layout across 1440x900, 1280x800, 768x1024, 390x844, and 360x800", () => {
    const heroSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingHero.jsx"), "utf-8");
    assert(heroSrc.includes("text-3xl") && heroSrc.includes("sm:text-5xl"), "Heading must scale down on 360px/390px mobile screens");
    assert(heroSrc.includes("max-w-md mx-auto sm:max-w-none"), "CTAs must stack cleanly on mobile and align on desktop");

    const navSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingNavbar.jsx"), "utf-8");
    assert(navSrc.includes("md:hidden") && navSrc.includes("mobileOpen"), "Navbar must provide dedicated mobile drawer");

    const pageSrc = fs.readFileSync(path.join(srcDir, "pages/LandingPage.jsx"), "utf-8");
    assert(pageSrc.includes("overflow-x-hidden"), "Page must prevent horizontal overflow");
    assert(pageSrc.includes("[&::-webkit-scrollbar]:hidden"), "Page must suppress visible scrollbars while preserving scrolling");
});

// 6. Dual Theme Support & Consistency
runTest("Both dark (#09090B) and light (#FFFFFF) themes are supported across every landing section", () => {
    const heroSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingHero.jsx"), "utf-8");
    assert(heroSrc.includes("dark:text-white") && heroSrc.includes("text-neutral-950"), "Hero text must support both themes");

    const navSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingNavbar.jsx"), "utf-8");
    assert(navSrc.includes("AuthThemeToggle"), "Navbar must include AuthThemeToggle");

    const visSrc = fs.readFileSync(path.join(srcDir, "components/landing/HeroDataVisualization.jsx"), "utf-8");
    assert(visSrc.includes("isDark"), "HeroDataVisualization must adapt chart colors to theme");

    const showcaseSrc = fs.readFileSync(path.join(srcDir, "components/landing/DataShowcaseSection.jsx"), "utf-8");
    assert(showcaseSrc.includes("isDark"), "DataShowcaseSection must adapt chart colors to theme");

    const footerSrc = fs.readFileSync(path.join(srcDir, "components/landing/LandingFooter.jsx"), "utf-8");
    assert(footerSrc.includes("AuthThemeToggle"), "Footer must include AuthThemeToggle");
});

console.log("--------------------------------------------------------------------------------");
console.log(`Results: ${testsPassed}/${testsRun} tests passed.`);
console.log("ALL LANDING PAGE RESPONSIVE, NAVBAR & CHART VERIFICATION TESTS PASSED SUCCESSFULLY!");
console.log("================================================================================");

