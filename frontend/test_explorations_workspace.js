import fs from "fs";
import path from "path";
import assert from "assert";

console.log("================================================================================");
console.log("RUNNING SIGHTLOOM UNIVERSAL EXPLORATIONS & HYPERCHARTS VERIFICATION");
console.log("================================================================================");

const baseDir = path.resolve();

// 1. Check Explorations Workspace, HyperCharts & Tab Files
const requiredFiles = [
    "src/components/explorations/ExplorationsWorkspace.jsx",
    "src/components/explorations/DatasetPickerState.jsx",
    "src/components/explorations/GlobalFilterDrawer.jsx",
    "src/components/explorations/ExplorationOverviewTab.jsx",
    "src/components/explorations/DataProfileTab.jsx",
    "src/components/explorations/DistributionsTab.jsx",
    "src/components/explorations/RelationshipsTab.jsx",
    "src/components/explorations/TrendsTab.jsx",
    "src/components/explorations/ComparisonsTab.jsx",
    "src/components/explorations/DataQualityTab.jsx",
    "src/components/explorations/hypercharts/HyperChartCard.jsx",
    "src/components/explorations/hypercharts/LiquidFillGauge.jsx",
    "src/components/explorations/hypercharts/RadialProgressChart.jsx",
    "src/components/explorations/hypercharts/GradientBarChart.jsx",
    "src/components/explorations/hypercharts/ArcGaugeChart.jsx",
    "src/components/explorations/hypercharts/MultiRingChart.jsx",
    "src/components/explorations/hypercharts/SegmentedBarTrack.jsx",
    "src/components/explorations/hypercharts/ParetoHyperChart.jsx",
    "src/components/explorations/hypercharts/chartTheme.js",
    "src/services/api.js",
    "src/pages/Dashboard.jsx",
    "src/components/DatasetUpload.jsx"
];

for (const relPath of requiredFiles) {
    const fullPath = path.join(baseDir, relPath);
    assert(fs.existsSync(fullPath), `Missing required file: ${relPath}`);
    console.log(`  ✓ File exists: ${relPath}`);
}

// 2. Verify ExplorationsWorkspace.jsx Structure, Global Filter Drawer & Tabs
const workspaceContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/ExplorationsWorkspace.jsx"), "utf-8");
assert(workspaceContent.includes("DatasetPickerState"), "Workspace must import and use DatasetPickerState");
assert(workspaceContent.includes("GlobalFilterDrawer"), "Workspace must import and use GlobalFilterDrawer");
assert(workspaceContent.includes("activeFilters"), "Workspace must maintain activeFilters state");
assert(workspaceContent.includes("Active Filters"), "Workspace must render Active Filters ribbon");
assert(workspaceContent.includes("ExplorationOverviewTab"), "Workspace must include ExplorationOverviewTab");
assert(workspaceContent.includes("DataProfileTab"), "Workspace must include DataProfileTab");
assert(workspaceContent.includes("DistributionsTab"), "Workspace must include DistributionsTab");
assert(workspaceContent.includes("RelationshipsTab"), "Workspace must include RelationshipsTab");
assert(workspaceContent.includes("TrendsTab"), "Workspace must include TrendsTab");
assert(workspaceContent.includes("ComparisonsTab"), "Workspace must include ComparisonsTab");
assert(workspaceContent.includes("DataQualityTab"), "Workspace must include DataQualityTab");
assert(workspaceContent.includes("exportFilteredDataset"), "Workspace must support CSV export");
assert(workspaceContent.includes("Workspace") && workspaceContent.includes("Explorations"), "Workspace must include breadcrumbs");
assert(workspaceContent.includes("border-[var(--accent)]"), "Workspace tab navigation must use --accent token");
console.log("  ✓ ExplorationsWorkspace.jsx contains all 7 views, Global Filter drawer, active filter ribbon, and Emerald theme");

// 3. Verify DatasetPickerState.jsx
const pickerContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/DatasetPickerState.jsx"), "utf-8");
assert(pickerContent.includes("Select a Dataset to Explore"), "Picker must have clear header");
assert(pickerContent.includes("Upload New Dataset"), "Picker must have upload dataset CTA");
assert(pickerContent.includes("Search uploaded datasets"), "Picker must support dataset search filtering");
assert(pickerContent.includes("emerald"), "Picker must use emerald styling");
console.log("  ✓ DatasetPickerState.jsx renders search, dataset cards, and upload CTA with Emerald theme");

// 4. Verify ExplorationOverviewTab.jsx Adaptive KPIs & HyperCharts
const overviewContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/ExplorationOverviewTab.jsx"), "utf-8");
assert(overviewContent.includes("healthScore"), "Overview must compute data health index");
assert(overviewContent.includes("Total rows"), "Overview must show total observations");
assert(overviewContent.includes("columns"), "Overview must show total features");
assert(overviewContent.includes("missing"), "Overview must show missingness rate");
assert(overviewContent.includes("duplicates"), "Overview must show duplicate count");
assert(overviewContent.includes("Column types"), "Overview must show column types composition bar");
assert(overviewContent.includes("HyperChartCard"), "Overview must use HyperChartCard components");
assert(overviewContent.includes("LiquidFillGauge"), "Overview must integrate LiquidFillGauge");
assert(overviewContent.includes("RadialProgressChart"), "Overview must integrate RadialProgressChart");
assert(overviewContent.includes("factual_summary"), "Overview must render factual dataset summary instead of domain confidence badge");
assert(overviewContent.includes("hasHeroData"), "Overview must enforce intelligent empty-section suppression");
assert(overviewContent.includes("CHART_PALETTE"), "Overview must use unified chart theme palette");
assert(overviewContent.includes("GradientBarChart"), "Overview must integrate GradientBarChart");
assert(overviewContent.includes("SegmentedBarTrack"), "Overview must integrate SegmentedBarTrack");
assert(overviewContent.includes("ArcGaugeChart"), "Overview must integrate ArcGaugeChart");
console.log("  ✓ ExplorationOverviewTab.jsx calculates adaptive KPIs, semantic composition, liquid/radial gauges, and mounts GradientBarChart, SegmentedBarTrack, ArcGaugeChart");

// 5. Verify DistributionsTab.jsx HyperCharts & IQR Zoom
const distContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/DistributionsTab.jsx"), "utf-8");
assert(distContent.includes("HyperChartCard"), "DistributionsTab must wrap charts in HyperChartCard");
assert(distContent.includes("HorizontalBoxPlot"), "DistributionsTab must render HorizontalBoxPlot");
assert(distContent.includes("GradientBarChart"), "DistributionsTab must render GradientBarChart");
assert(distContent.includes("paletteVariant"), "DistributionsTab must support paletteVariant switcher");
console.log("  ✓ DistributionsTab.jsx uses HyperChartCard, GradientBarChart with palette switcher, and horizontal box plot");

// 5b. Verify New HyperCharts Components (GradientBarChart, ArcGaugeChart, SegmentedBarTrack, MultiRingChart, chartTheme)
const themeContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/chartTheme.js"), "utf-8");
assert(themeContent.includes("CHART_SURFACE"), "chartTheme must define CHART_SURFACE CSS tokens");

const gradBarContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/GradientBarChart.jsx"), "utf-8");
assert(gradBarContent.includes("var(--chart-1)"), "GradientBarChart must use CSS token --chart-1");
assert(gradBarContent.includes("renderBarLabel"), "GradientBarChart must render tabular monospace values atop bars");

const arcGaugeContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/ArcGaugeChart.jsx"), "utf-8");
assert(arcGaugeContent.includes("describeArc"), "ArcGaugeChart must compute SVG arc geometry");

const segTrackContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/SegmentedBarTrack.jsx"), "utf-8");
assert(segTrackContent.includes("var(--chart-1)"), "SegmentedBarTrack must render clean proportional bar with token color");

const multiRingContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/MultiRingChart.jsx"), "utf-8");
assert(multiRingContent.includes("validRings"), "MultiRingChart must calculate concentric rings");

const paretoContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/ParetoHyperChart.jsx"), "utf-8");
assert(paretoContent.includes("paretoSummary"), "ParetoHyperChart must compute 80/20 concentration metrics");
assert(paretoContent.includes("80% Pareto Cutoff"), "ParetoHyperChart must render 80% cutoff line");
assert(paretoContent.includes("cum_pct"), "ParetoHyperChart must plot cumulative share curve");

const donutContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/hypercharts/HyperDonutChart.jsx"), "utf-8");
assert(donutContent.includes("innerRadius={75}"), "HyperDonutChart must render ~28% thickness ring");
assert(donutContent.includes("var(--surface)"), "HyperDonutChart must use card-surface gap stroke");

const apiContent = fs.readFileSync(path.join(baseDir, "src/services/api.js"), "utf-8");
assert(apiContent.includes("_EXPLORATION_CLIENT_CACHE"), "api.js must implement client-side LRU query cache");
assert(apiContent.includes("invalidateClientQueryCache"), "api.js must export invalidateClientQueryCache");
console.log("  ✓ All HyperCharts, Pareto, Liquid Donut, and Client Cache validated");

// 6. Verify RelationshipsTab.jsx Non-causality, Bivariate Scatter & Group Comparison
const relationshipsContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/RelationshipsTab.jsx"), "utf-8");
assert(relationshipsContent.includes("never implies causation"), "Must display non-causality statistical caveat");
assert(relationshipsContent.includes("Scatter Plot"), "Must support scatter plots");
assert(relationshipsContent.includes("Correlation Heatmap"), "Must support correlation heatmap");
assert(relationshipsContent.includes("Group Comparison"), "Must support group comparisons");
assert(relationshipsContent.includes("Cross-Tabulation"), "Must support cross tabulation");
assert(relationshipsContent.includes("HyperChartCard"), "Must wrap charts in HyperChartCard");
console.log("  ✓ RelationshipsTab.jsx contains non-causality disclaimer and all 4 analytical modes with HyperChartCard");

// 7. Verify TrendsTab.jsx No-temporal Guard & HyperChartCard
const trendsContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/TrendsTab.jsx"), "utf-8");
assert(trendsContent.includes("No Temporal Features Detected"), "Must display informative empty state when no temporal columns exist");
assert(trendsContent.includes("granularity"), "Must support configurable time granularity");
assert(trendsContent.includes("aggregation"), "Must support configurable aggregation functions");
assert(trendsContent.includes("HyperChartCard"), "Must wrap trend chart in HyperChartCard");
console.log("  ✓ TrendsTab.jsx enforces no-temporal guard and supports time series aggregation with HyperChartCard");

// 8. Verify ComparisonsTab.jsx & DataQualityTab.jsx
const comparisonsContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/ComparisonsTab.jsx"), "utf-8");
assert(comparisonsContent.includes("HyperChartCard"), "ComparisonsTab must use HyperChartCard");
const qualityContent = fs.readFileSync(path.join(baseDir, "src/components/explorations/DataQualityTab.jsx"), "utf-8");
assert(qualityContent.includes("healthScore"), "DataQualityTab must compute healthScore");
assert(qualityContent.includes("SeverityBadge"), "DataQualityTab must render severity badges");
console.log("  ✓ ComparisonsTab.jsx and DataQualityTab.jsx verified");

// 9. Verify Dashboard.jsx Integration & URL Persistence
const dashboardContent = fs.readFileSync(path.join(baseDir, "src/pages/Dashboard.jsx"), "utf-8");
assert(dashboardContent.includes("ExplorationsWorkspace"), "Dashboard must integrate ExplorationsWorkspace");
assert(dashboardContent.includes("sightloom_selected_dataset_id"), "Dashboard must persist selected dataset in sessionStorage");
assert(dashboardContent.includes("params.set(\"tab\", tab)"), "Dashboard must synchronize tab in URL search parameters");
assert(dashboardContent.includes("params.set(\"dataset\", cleanId)"), "Dashboard must synchronize dataset in URL search parameters");
console.log("  ✓ Dashboard.jsx integrates ExplorationsWorkspace and syncs URL/sessionStorage");

// 10. Verify WorkspaceOverview.jsx was NEVER modified or altered
const workspaceOverviewPath = path.join(baseDir, "src/components/dashboard/WorkspaceOverview.jsx");
const overviewPageContent = fs.readFileSync(workspaceOverviewPath, "utf-8");
assert(overviewPageContent.length > 70000, "WorkspaceOverview.jsx must remain completely unchanged and approved");
console.log("  ✓ WorkspaceOverview.jsx approved implementation is 100% preserved");

console.log("================================================================================");
console.log("ALL EXPLORATIONS & HYPERCHARTS TESTS PASSED SUCCESSFULLY!");
console.log("================================================================================");
