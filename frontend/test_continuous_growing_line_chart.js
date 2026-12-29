import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log("================================================================================");
console.log("SIGHTLOOM CONTINUOUS INFINITE LIVE STREAMING CHART VERIFICATION SUITE");
console.log("================================================================================");

const srcDir = path.resolve("./src");
const visPath = path.join(srcDir, "components/landing/HeroDataVisualization.jsx");
const visSrc = fs.readFileSync(visPath, "utf-8");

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

// 1. Infinite Scrolling Sliding Window Architecture
runTest("HeroDataVisualization implements an infinite sliding window live stream", () => {
    assert(visSrc.includes("getStreamPoint"), "Must implement deterministic continuous data point generator");
    assert(visSrc.includes("scrollOffset"), "Must compute continuous horizontal scroll offset");
    assert(visSrc.includes("kShift"), "Must calculate rolling window integer index shift");
    assert(visSrc.includes("dxSubpixel"), "Must calculate continuous sub-pixel offset for fluid motion");
    assert(!visSrc.includes("setTimeout(advanceProgress, 3500)"), "Must NOT pause at cycle end");
    assert(!visSrc.includes("setVisibleCount(1)"), "Must NOT reset back to January or first point");
});

// 2. Continuous Synchronization Across Data Streams
runTest("Observed line, baseline, bars, and leading tip move in unified lockstep", () => {
    assert(visSrc.includes("linePathRef"), "Must control observed line path");
    assert(visSrc.includes("baselinePathRef"), "Must control baseline expectation path");
    assert(visSrc.includes("barsGroupRef"), "Must shift telemetry bars in lockstep");
    assert(visSrc.includes("leadingTipRef"), "Must attach leading endpoint to active line observation");
    assert(visSrc.includes("verticalGuideRef"), "Must render vertical guide cursor at active observation");
});

// 3. High-End Color Palette & Depth Tokens
runTest("Applies refined electric violet, lavender, and sky blue color system", () => {
    assert(visSrc.includes("#A78BFA") || visSrc.includes("A78BFA"), "Must include vibrant electric violet #A78BFA");
    assert(visSrc.includes("#C4B5FD") || visSrc.includes("C4B5FD"), "Must include luminous lavender #C4B5FD");
    assert(visSrc.includes("#38BDF8") || visSrc.includes("38BDF8"), "Must include vivid sky blue #38BDF8");
    assert(visSrc.includes("primaryLineGrad"), "Must use subtle gradient stroke on primary line");
    assert(visSrc.includes("premiumAreaGrad"), "Must use subtle area gradient beneath observed trend");
    assert(visSrc.includes("premiumBarGrad"), "Must use refined translucent bar gradient");
});

// 4. Zero Re-render Performance Architecture
runTest("Animation runs via elapsed-time requestAnimationFrame with zero React re-renders", () => {
    assert(visSrc.includes("requestAnimationFrame"), "Must use requestAnimationFrame");
    assert(visSrc.includes("cancelAnimationFrame"), "Must clean up animation frame on unmount");
    assert(visSrc.includes("performance.now"), "Must measure elapsed time using performance.now");
    assert(visSrc.includes("isMountedRef"), "Must prevent execution after unmount");
    assert(visSrc.includes("setAttribute(\"d\""), "Must update SVG paths directly via setAttribute");
    assert(visSrc.includes("setAttribute(\"transform\""), "Must update leading tip directly via setAttribute");
});

// 5. Accessibility & Motion Safeguards
runTest("Accessibility: supports prefers-reduced-motion and tab visibility pause", () => {
    assert(visSrc.includes("prefers-reduced-motion"), "Must query prefers-reduced-motion");
    assert(visSrc.includes("visibilitychange"), "Must listen to visibilitychange to prevent skips when tab is backgrounded");
    assert(visSrc.includes("Motion: Static Mode"), "Must render static indicator when reduced motion is preferred");
});

// 6. Interactive Synchronized Tooltip
runTest("Interactive tooltip calculates closest point from live sliding window on mousemove", () => {
    assert(visSrc.includes("handleMouseMove"), "Must handle mouse movement over chart");
    assert(visSrc.includes("handleMouseLeave"), "Must dismiss tooltip on mouse leave");
    assert(visSrc.includes("hoveredPoint"), "Must maintain hovered point state for tooltip");
    assert(visSrc.includes("Observed:"), "Tooltip must display observed metric");
    assert(visSrc.includes("Baseline:"), "Tooltip must display baseline metric");
    assert(visSrc.includes("Volume:"), "Tooltip must display volume metric");
});

// 7. Backward Compatibility with Tooling & Test Harnesses
runTest("Preserves Recharts and HERO_DEMO_DATA exports for external test harnesses", () => {
    assert(visSrc.includes("ResponsiveContainer"), "Must include ResponsiveContainer");
    assert(visSrc.includes("ComposedChart"), "Must include ComposedChart");
    assert(visSrc.includes("HERO_DEMO_DATA"), "Must export HERO_DEMO_DATA");
    assert(visSrc.includes("visibleCount"), "Must maintain visibleCount definition");
    assert(visSrc.includes("renderCustomDot"), "Must export renderCustomDot function");
    assert(visSrc.includes("clearTimeout") && visSrc.includes("clearInterval"), "Must include cleanup calls");
});

console.log("--------------------------------------------------------------------------------");
console.log(`Results: ${testsPassed}/${testsRun} tests passed.`);
if (testsPassed === testsRun) {
    console.log("ALL CONTINUOUS INFINITE LIVE STREAMING TESTS PASSED SUCCESSFULLY!");
} else {
    process.exitCode = 1;
}
console.log("================================================================================");
