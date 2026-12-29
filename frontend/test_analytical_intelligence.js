/**
 * Automated test runner for analyticalIntelligence.js
 */
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
    computeComparison,
    getMethodologyInfo,
    generateContextualInquiry
} from "./src/utils/analyticalIntelligence.js";
import { generateDatasetAwareSuggestions } from "./src/utils/suggestionGenerator.js";

console.log("Running analytical intelligence automated unit tests...");

// 1. Comparison with normal values
const comp1 = computeComparison({ value: 100 }, { value: 150 }, "value");
assert.strictEqual(comp1.diff, 50);
assert.strictEqual(comp1.pctChange, 50);
assert.strictEqual(comp1.pctFormatted, "+50.00%");
assert.strictEqual(comp1.isHigher, true);
assert.strictEqual(comp1.isLower, false);

// 2. Comparison with negative change
const comp2 = computeComparison({ value: 200 }, { value: 150 }, "value");
assert.strictEqual(comp2.diff, -50);
assert.strictEqual(comp2.pctChange, -25);
assert.strictEqual(comp2.pctFormatted, "-25.00%");
assert.strictEqual(comp2.isLower, true);

// 3. Comparison with ZERO denominator (division by zero guard)
const compZero = computeComparison({ value: 0 }, { value: 50 }, "value");
assert.strictEqual(compZero.diff, 50);
assert.strictEqual(compZero.pctChange, null);
assert.strictEqual(compZero.pctFormatted, "N/A (base is 0)");

// 4. Comparison with equal values
const compEqual = computeComparison({ value: 75 }, { value: 75 }, "value");
assert.strictEqual(compEqual.diff, 0);
assert.strictEqual(compEqual.pctChange, 0);
assert.strictEqual(compEqual.isEqual, true);

// 5. Methodology info
const methCorr = getMethodologyInfo("correlation", "quality_correlation", ["alcohol", "quality"]);
assert.ok(methCorr.name.includes("Pearson"));
assert.strictEqual(methCorr.isCausal, false);

const methOutliers = getMethodologyInfo("outlier_summary", "outliers_residual_sugar", ["residual_sugar"]);
assert.ok(methOutliers.name.includes("Tukey 1.5"));
assert.strictEqual(methOutliers.isCausal, false);

// 6. Contextual inquiries
const barInquiry = generateContextualInquiry("bar_element", {
    category: "North",
    value: 50000,
    targetColumn: "revenue"
});
assert.ok(barInquiry.includes("North"));
assert.ok(barInquiry.includes("revenue"));

const lineInquiry = generateContextualInquiry("line_element", {
    period: "2024-Q1",
    targetColumn: "expenses"
});
assert.ok(lineInquiry.includes("2024-Q1"));
assert.ok(lineInquiry.includes("expenses"));

const pieInquiry = generateContextualInquiry("pie_element", {
    category: "Mobile",
    targetColumn: "users"
});
assert.ok(pieInquiry.includes("Mobile"));

const kpiMeanInquiry = generateContextualInquiry("kpi_mean", {
    targetColumn: "fixed_acidity"
});
assert.ok(kpiMeanInquiry.includes("fixed_acidity"));
assert.ok(kpiMeanInquiry.includes("distribution"));

const kpiOutlierInquiry = generateContextualInquiry("kpi_outlier_count", {
    targetColumn: "chlorides"
});
assert.ok(kpiOutlierInquiry.includes("chlorides"));
assert.ok(kpiOutlierInquiry.includes("outliers"));

const compInquiry = generateContextualInquiry("comparison", {
    category: "Region A",
    elementB: "Region B",
    targetColumn: "profit"
});
assert.ok(compInquiry.includes("Region A"));
assert.ok(compInquiry.includes("Region B"));
assert.ok(compInquiry.includes("profit"));

const findingInquiry = generateContextualInquiry("finding", {
    findingText: "Strong positive correlation between alcohol and wine quality (r = 0.48)"
});
assert.ok(findingInquiry.includes("alcohol and wine quality"));

// 11. Suggestions with null profile (fallback pool): must NOT contain any specific column names
const nullSugg = generateDatasetAwareSuggestions(null, "Test Dataset", []);
assert.ok(nullSugg.length > 0);
for (const s of nullSugg) {
    assert.strictEqual(s.query.includes("column_10"), false);
    assert.strictEqual(s.query.includes("industry_code_ANZSIC"), false);
}

// 12. Suggestions with empty columns list: fallback pool only
const emptySugg = generateDatasetAwareSuggestions({ columns: [] }, "Test Dataset", []);
assert.ok(emptySugg.length > 0);
for (const s of emptySugg) {
    assert.strictEqual(s.query.includes("column_10"), false);
    assert.strictEqual(s.query.includes("industry_code_ANZSIC"), false);
}

// 13. Suggestions with active dataset: uses only active columns
const wineProfile = {
    columns: [
        { name: "fixed_acidity", data_type: "float", semantic_type: "numeric" },
        { name: "volatile_acidity", data_type: "float", semantic_type: "numeric" },
        { name: "alcohol", data_type: "float", semantic_type: "numeric" }
    ]
};
const wineSugg = generateDatasetAwareSuggestions(wineProfile, "Wine Quality", []);
assert.ok(wineSugg.length > 0);
for (const s of wineSugg) {
    // Must NOT contain columns from other datasets
    assert.strictEqual(s.query.includes("column_10"), false);
    assert.strictEqual(s.query.includes("industry_code_ANZSIC"), false);
    assert.strictEqual(s.query.includes("revenue"), false);
}

// 14. Filtering out already asked questions
const asked = ["What is the average alcohol?"];
const filteredWineSugg = generateDatasetAwareSuggestions(wineProfile, "Wine Quality", asked);
for (const s of filteredWineSugg) {
    assert.notStrictEqual(s.query.toLowerCase(), "what is the average alcohol?");
}

// 15. Frontend AI Chat & Adaptive Intelligence reliability invariants
const askWorkspaceSrc = fs.readFileSync(path.resolve("src/components/chat/AskDatavynWorkspace.jsx"), "utf8");
assert.ok(askWorkspaceSrc.includes("skipNextConvFetchRef"), "Must guard against wiping optimistic messages on auto-create");
assert.ok(askWorkspaceSrc.includes("activeDatasetIdRef"), "Must guard async responses against dataset switch race");
assert.ok(askWorkspaceSrc.includes("sendingRef"), "Must block duplicate concurrent message sends");
assert.ok(askWorkspaceSrc.includes("handleRetryLastMessage"), "Must support retrying last failed message");

const msgPanelSrc = fs.readFileSync(path.resolve("src/components/chat/ChatMessagesPanel.jsx"), "utf8");
assert.ok(msgPanelSrc.includes("onRetry"), "ChatMessagesPanel must render Retry action on error");

const intelHookSrc = fs.readFileSync(path.resolve("src/hooks/useDatasetIntelligence.js"), "utf8");
assert.ok(intelHookSrc.includes("regeneratingRef"), "useDatasetIntelligence must deduplicate concurrent regenerate calls");
assert.ok(intelHookSrc.includes("activeDatasetRef"), "useDatasetIntelligence must ignore stale dataset responses");

const intelSectionSrc = fs.readFileSync(path.resolve("src/components/intelligence/AdaptiveIntelligenceSection.jsx"), "utf8");
assert.ok(intelSectionSrc.includes("onClick={refetch}"), "AdaptiveIntelligenceSection must provide Retry button on error");
assert.ok(intelSectionSrc.includes("investigations={intelligence.investigations}"), "AdaptiveIntelligenceSection must pass investigations to FindingsPanel");
assert.ok(intelSectionSrc.includes("onAskFollowUp={onAskFollowUp}"), "AdaptiveIntelligenceSection must forward onAskFollowUp callback");

// 16. Phase 5 interactive discovery findings & Ask Sightloom handoff invariants
const findingsSrc = fs.readFileSync(path.resolve("src/components/intelligence/FindingsPanel.jsx"), "utf8");
assert.ok(findingsSrc.includes("what_happened"), "FindingsPanel must render structured what_happened explanation");
assert.ok(findingsSrc.includes("recommended_investigation"), "FindingsPanel must render recommended_investigation");
assert.ok(findingsSrc.includes("onNavigateTab"), "FindingsPanel must allow jumping to target exploration tab");
assert.ok(findingsSrc.includes("Ask Sightloom"), "FindingsPanel must expose Ask Sightloom follow-up handoff");

const deepDiveSrc = fs.readFileSync(path.resolve("src/components/intelligence/RecommendedDeepDivesPanel.jsx"), "utf8");
assert.ok(deepDiveSrc.includes("onAskFollowUp"), "RecommendedDeepDivesPanel must support clicking recommendations/questions into Ask Sightloom");

const dashSrc = fs.readFileSync(path.resolve("src/pages/Dashboard.jsx"), "utf8");
assert.ok(dashSrc.includes("pendingAskQuestion"), "Dashboard must hand off discovery follow-up questions to Ask Sightloom");

// 17. Phase 2.1 Adaptive Intelligent Dashboard Grid & Overview unification
const gridSrc = fs.readFileSync(path.resolve("src/components/intelligence/AdaptiveDashboardGrid.jsx"), "utf8");
assert.ok(gridSrc.includes("KPISparkline"), "AdaptiveDashboardGrid must render KPI mini-charts");
assert.ok(gridSrc.includes("LiquidDonutChart"), "AdaptiveDashboardGrid must restore LiquidDonutChart for donut composition");
assert.ok(gridSrc.includes('chart.chart_type === "donut"'), "AdaptiveChartRenderer must handle donut chart_type explicitly");
assert.ok(gridSrc.includes("lg:col-span-5"), "AdaptiveDashboardGrid must render balanced 7/5 layout alongside hero visual");
assert.ok(gridSrc.includes("HyperChartCard"), "AdaptiveDashboardGrid must reuse HyperChartCard");
assert.ok(gridSrc.includes("selectedKpi"), "AdaptiveDashboardGrid must provide clickable KPI Detail Modal");
assert.ok(gridSrc.includes("sql_equivalent"), "KPI Detail Modal must display calculation SQL specification");
assert.ok(gridSrc.includes("drilldownChart"), "AdaptiveDashboardGrid must provide interactive Chart Drilldown modal");
assert.ok(gridSrc.includes("onAskFollowUp"), "AdaptiveDashboardGrid must connect drilldowns to Ask Sightloom");

const overviewTabSrc = fs.readFileSync(path.resolve("src/components/explorations/ExplorationOverviewTab.jsx"), "utf8");
assert.ok(overviewTabSrc.includes("useDatasetIntelligence"), "ExplorationOverviewTab must connect useDatasetIntelligence for AI Insights mode");
assert.ok(overviewTabSrc.includes("SegmentedControl"), "ExplorationOverviewTab must provide native SegmentedControl switcher between General and AI Insights");
assert.ok(overviewTabSrc.includes("General") && overviewTabSrc.includes("AI Insights"), "ExplorationOverviewTab must expose General and AI Insights modes");
assert.ok(overviewTabSrc.includes("showGeneralDashboard") && overviewTabSrc.includes("showAiDashboard"), "General and AI Insights modes must render independently without replacing each other");
assert.ok(overviewTabSrc.includes("aiActivated"), "Toggling between General and AI Insights must latch aiActivated so switching avoids duplicate API calls");
assert.ok(overviewTabSrc.includes("Switch to General Dashboard"), "AI Insights error fallback must provide direct recovery back to General Dashboard");
assert.ok(overviewTabSrc.includes("hideDashboardGrid={hasBackendDashboard}"), "AI Insights mode must prevent duplicate dashboard grids inside AdaptiveIntelligenceSection");

console.log("All 18 analytical intelligence, Phase 5 discovery, Hyper Donut & Dual-Mode Dashboard tests passed successfully!");

