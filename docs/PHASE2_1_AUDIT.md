# Sightloom — Phase 2.1 Audit: Analytical Quality Benchmarking & Adaptive Intelligent Dashboard Engine

> **Phase:** Phase 0 — Audit First  
> **Scope:** `backend/app/analytics/intelligence/` (`overview_builder.py`, `planner.py`, `orchestrator.py`, `discovery/*`, `ranking.py`, `investigator.py`, `evidence_verifier.py`), `backend/app/schemas/intelligence.py`, `backend/app/api/intelligence.py`, and frontend `ExplorationOverviewTab.jsx`, `AdaptiveIntelligenceSection.jsx`, `HyperChartCard.jsx`, `Dashboard.jsx`.

---

## 1. Current System Findings (Answering Audit Questions 1–10)

1. **How the current dashboard chooses its KPIs:**
   - **Frontend (`ExplorationOverviewTab.jsx` lines 279–395):** Currently ignores backend `intelligence.overview.kpis` and computes 4 static/semi-adaptive client cards: (1) first numeric column (`chooseDefaults(profile).measure`), (2) `Total rows`, (3) `Top <primaryCategoryCol>`, (4) `Data health score`.
   - **Backend (`overview_builder.py` & `planner.py`):** Builds up to `budget.max_kpis` `AdaptiveKPI` items from `plan.recommended_kpis` (`row_count`, `completeness`, first measure, top dimension distinct count). However, it produces **no mini-charts/sparklines**, **no importance scores**, **no discovery linkage**, and the frontend does not render `intelligence.overview.kpis`.
2. **How chart selection is currently performed:**
   - Frontend `ExplorationOverviewTab.jsx` unconditionally queries 3 hardcoded exploration slots (`heroTrend` or group bar, `composition` donut/pill, `ranking` horizontal bar) via `queryDatasetExploration`.
   - Backend `planner.py` pre-plans charts using column-type order (`dates[0]`, `dimensions[0]`, `measures[0]`, `measures[1]`) *before* statistical discovery runs.
3. **Static vs. dataset-adaptive:**
   - Currently **schema-adaptive only** (e.g., swaps trend to bar chart when `primaryDateCol` is absent), **not finding-adaptive**. It cannot promote a strong nonlinear relationship (`r`/`rho`), multivariate anomaly cluster, segment divergence (`Cohen's d`), or temporal change-point to the dashboard hero slot.
4. **Whether dashboard charts are based on statistically meaningful findings:**
   - **No.** Neither frontend `ExplorationOverviewTab` nor backend `build_adaptive_overview` ranks or filters candidate charts using discovered statistical effect sizes or `quality_tier`.
5. **Whether importance scores influence dashboard placement:**
   - **No.** In `orchestrator.py`, `build_adaptive_overview` runs at Step 5 **before** `synthesize_findings_and_narrative` (Step 6) and `run_bounded_investigations` (Step 7). Consequently, finding `importance_score`, `quality_tier`, and caveat penalties have zero effect on KPIs or charts.
6. **Duplication vs. complementarity with Explorations:**
   - `ExplorationOverviewTab` renders general summary visuals (`Hero`, `Share`, `Ranking`) above `AdaptiveIntelligenceSection`, while `DistributionsTab`, `RelationshipsTab`, `TrendsTab`, `ComparisonsTab`, and `DataQualityTab` provide dedicated deep workspaces. The upgraded Adaptive Intelligent Dashboard must therefore focus on **prioritized, finding-backed KPIs with sparklines and top-ranked executive charts with drill-down explanations + one-click tab/Ask Sightloom navigation**, rather than duplicating full tab controls.
7. **Chart types & Recharts / HyperChart components reusable today:**
   - Recharts (`ResponsiveContainer`, `AreaChart`, `LineChart`, `BarChart`, `ScatterChart`, `PieChart`, `ReferenceLine`), `HyperChartCard.jsx` (table/chart toggle, searchable/sortable paginated table, CSV download, `Escape`-closable expand modal, palette support, error boundary), `RadialProgressChart`, `ArcGaugeChart`, `GradientBarChart`, `SegmentedPillMeters`, `LiquidFillGauge`.
8. **Benchmarkable Discovery Engine Gaps Uncovered in Audit:**
   - **`relationships.py`:** `mutual_info_regression` only inspects `sub_cols[0]` as target and **does not emit a standalone finding** if Pearson `r` and Spearman `rho` are near zero (e.g., U-shaped $y = x^2$ or periodic $y = \sin(x)$ nonlinear patterns).
   - **`temporal.py`:** Inspects **only `num_cols[0]`** (ignoring `num_cols[1:]` if the first numeric column is noise); `_choose_freq` uses total date span (`> 900` days -> `"QE"`, `> 90` days -> `"ME"`), collapsing weekly or monthly cycles below the `>= 12` periods seasonality threshold or quarterly-squashing true monthly periodicity; lacks non-midpoint change-point screening (e.g., regime change at 30%–70% split or variance shift).
   - **`anomalies.py`:** Needs verification against controlled multivariate anomalies when features have moderate variance alongside irrelevant noise columns.
9. **API Modifications Required:**
   - Extend `AdaptiveKPI` and `AdaptiveChart` schemas (`sparkline_data`, `importance_score`, `why_important`, `drilldown_tab`, `quality_tier`, `finding_id`, `drilldown_details`, `explorations_tab`, `follow_up_question`).
   - Add `DashboardIntelligenceSummary` / dashboard metadata to `UniversalIntelligencePackage` (`overview` + optional `dashboard_summary`) and expose `GET /datasets/{dataset_id}/intelligence/dashboard` cleanly alongside existing endpoints (bumping `ENGINE_VERSION` & `PROMPT_SCHEMA_VERSION` cleanly so stale caches invalidate).
10. **Frontend Components to Modify / Add:**
    - Add `frontend/src/components/intelligence/AdaptiveDashboardGrid.jsx` (KPI cards with Recharts mini-sparklines + `HyperChartCard`-powered adaptive visualizations + rich drilldown modal with verified stats, caveats, alternative explanations, Explore tab button, and Ask Sightloom button).
    - Integrate cleanly into `AdaptiveIntelligenceSection.jsx` and forward existing `onNavigateTab` / `onAskFollowUp` / `activeFilters` / `onApplyFilter` without breaking any existing `WorkspaceOverview` or `ExplorationOverviewTab` layout contracts.
