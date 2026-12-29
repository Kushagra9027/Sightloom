# Sightloom — Phase 2 Analytical Discovery & Insight Quality Audit

> **Phase:** Phase 0 — Audit First  
> **Scope:** Existing `profiling.py`, `dataset_understanding.py`, `advanced_eda.py`, `insights/` (`detectors.py`, `scoring.py`, `engine.py`), `exploration_extensions.py`, `analytics/intelligence/` (`understanding.py`, `planner.py`, `plan_validator.py`, `executor.py`, `overview_builder.py`, `synthesizer.py`, `evidence_verifier.py`, `orchestrator.py`), `api/intelligence.py`, `services/ai/`, `chat_service.py`, and frontend `components/intelligence/` + `AskDatavynWorkspace.jsx`.

---

## 1. Existing Capabilities Reused

| Existing Module | Capabilities Already Present | How Phase 2 Reuses It |
| :--- | :--- | :--- |
| `profiling.py` / `profiling_v4.py` | Semantic types (`numeric`, `categorical`, `boolean`, `binary`, `temporal`, `datetime`, `identifier`, `text`), roles, missingness, duplicates, skewness, health score | Reused directly as column & structural foundation (`profile_dataset`) |
| `dataset_understanding.py` | Keyword domain scoring + structural capabilities (`has_temporal`, `has_bivariate_numeric`, `primary_metric`, etc.) | Reused inside `understand_dataset` |
| `advanced_eda.py` & `insights/detectors.py` | Quality insights, univariate skewness/IQR outliers, Pearson correlation, dominant categorical shares, basic period trend | Reused via `execute_intelligence_plan` + D1 evidence items |
| `exploration_extensions.py` | `compute_unified_association` (Pearson/Spearman, Cramér's V, Eta), OLS regression | Extended/invoked cleanly for unified associations |
| `analytics/intelligence/` | `budget.py`, `plan_validator.py`, `cache.py`, `evidence_verifier.py`, `orchestrator.py` | Extended incrementally rather than rewritten |
| `services/ai/` & `evidence_sanitizer.py` | Multi-provider circuit breakers, structured JSON failover, PII/injection sanitization, `sanitize_provider_message` | Preserved unchanged as AI safety perimeter |

---

## 2. Gaps, Missing Functionality & Duplication Identified

1. **Relationship Discovery Gaps**:
   - Currently `executor.py` only runs Pearson correlation (`compute_unified_association(..., method="pearson")`), basic OLS scatter, Chi-square, and ANOVA on pre-planned pairs.
   - Missing: **Spearman monotonic correlation** paired against Pearson (detects nonlinear monotonic trends), **Mutual Information** (sklearn `mutual_info_regression`/`mutual_info_classif` for nonlinear numeric/categorical dependencies), **Temporal–Categorical distribution/composition changes**, and uniform **effect-size reporting** (`cramers_v`, `eta_squared`, Cohen's `d` / standardized gap).
2. **Pattern Discovery Gaps**:
   - No dedicated detector for **repeated values / duplicate concentration**, **distribution multimodality or heavy-tail Pareto (`80/20`) concentration**, **high Pearson vs. Spearman divergence (nonlinear patterns)**, or **unexpected rare category-pair combinations**.
3. **Anomaly Discovery Gaps**:
   - Only univariate IQR outliers (`outlier_summary` / D1) run right now.
   - Missing: **Multivariate anomalies via bounded Isolation Forest** (with explicit feature/row gating, explaining *which features* drove unusual records without exposing raw PII rows), **Group-level unusual cohort behavior** (groups diverging >2 SD from overall mean/median), **Temporal point anomalies**, and small-sample safety guards (`n >= 20`).
4. **Trend & Temporal Discovery Gaps**:
   - Currently `synthesizer.py` only inspects endpoint percent change `(vals[-1] - vals[0]) / abs(vals[0])`.
   - Missing: **Directional trend slope / Mann-Kendall / OLS time trend test**, **Structural break / split-half before-vs-after mean shift** (Welch t / % change), **Periodic / seasonality check** when `>= 12` periods exist, and **Temporal spike/drop anomalies** — with strict guards so non-temporal tables never fabricate trends.
5. **Segment Discovery Gaps**:
   - Only single ANOVA or group mean exists; missing automated screening of bounded low-to-moderate cardinality categorical segments (`2 <= uniq <= 15`, `min_group_n >= 5`) for **meaningful high/low outcome segments**, **variance heterogeneity**, and bounded **2-way categorical interaction hotspots**.
6. **Structural Change & Distribution Shift Gaps**:
   - Missing subset distribution shift detection (early vs. late half on temporal or ordered index: KS test / PSI-style category composition shift / correlation sign shift between subsets) and clear distinction between genuine shift vs. sampling noise.
7. **Misleading Relationships & Analytical Caveats Gaps**:
   - Currently only boilerplate strings `"Correlation does not imply causation"` exist.
   - Missing automated screening for:
     - **Outlier-leveraged correlations** (re-computing correlation after removing extreme IQR points — flagging when `|r|` drops sharply!)
     - **Simpson's Paradox / Confounding subgroup reversal** (aggregate correlation sign reverses within top categorical strata!)
     - **Missing-data bias across segments** (missingness concentrated disproportionately in a subgroup!)
     - **High-cardinality ID/quasi-leakage risk** (features nearly `1:1` with unique rows or strongly tracking IDs)
     - **Multiple-comparison & small-sample caveats**.
8. **Unified Finding Quality, Ranking & Explanation Gaps**:
   - Current `_score_finding` lacks explicit **quality classification** (`Strong`, `Moderate`, `Exploratory`, `Low confidence`), **sample-size / reliability / interpretability weighting**, and structured explanation fields (`what_happened`, `why_interesting`, `reliability_summary`, `potential_explanation`, `recommended_investigation`, `recommended_visualization`).
9. **Bounded Investigation Engine & Interactive Transition Missing**:
   - No bounded multi-step investigation loop examining top initial findings -> testing robustness/confounding/segments/alternative explanations -> emitting verified `InvestigationTrace` + interactive follow-up questions that launch cleanly into **Ask Sightloom** or **Explorations** tabs (`distributions`, `relationships`, `trends`, `comparisons`, `quality`).
10. **Duplication**:
    - `insights/scoring.py` and `intelligence/synthesizer.py` score insights independently; unifying Phase 2 scoring inside `analytics/intelligence/ranking.py` while keeping `insights/scoring.py` intact for legacy `/insights` preserves backwards compatibility cleanly.

---

## 3. Target Phase 2 Modular Architecture (Incremental Extensions)

- Extend schemas in `backend/app/schemas/intelligence.py` with structured explanation fields, `quality_tier` (`strong | moderate | exploratory | low_confidence`), `CaveatItem`, `InvestigationStep`, `InvestigationSummary`, `RecommendedAnalysisItem`, and optional discovery metadata on `UniversalIntelligencePackage` (backwards-compatible defaults so existing clients/tests never break!).
- Add modular discovery & investigation package `backend/app/analytics/intelligence/discovery/`:
  - `relationships.py`: Pearson vs. Spearman, Mutual Information, Cramér's V, Eta-squared, temporal-categorical shift.
  - `patterns.py`: nonlinear Spearman-vs-Pearson gaps, value repetition/concentration (80/20 Pareto), rare cross-combinations.
  - `anomalies.py`: Isolation Forest multivariate anomalies (with safe aggregate deviation drivers, no raw PII exposure), group/cohort anomalies, distributional heavy-tail check.
  - `temporal.py`: directional trend slope/Spearman-over-time, split-half structural break, seasonality check, temporal period anomalies (strict `date_columns` guard).
  - `segments.py`: minimum-sample-gated high/low outcome segments, categorical interactions.
  - `drift.py`: temporal/split distribution shift (KS / categorical composition shift / correlation regime change).
  - `caveats.py`: outlier leverage sensitivity, Simpson's paradox reversal check, subgroup missingness bias, leakage/high-cardinality warnings, small-n & multiple-comparisons caveats.
- Add unified quality scoring, ranking, investigation & recommendation modules in `backend/app/analytics/intelligence/`:
  - `ranking.py`: transparent 9-factor weighted quality model + `Strong / Moderate / Exploratory / Low confidence` classifier.
  - `investigator.py`: bounded step-budgeted deterministic investigation engine (tests top 2–3 findings for outlier robustness, subgroup confounding/Simpson's reversal, related columns, limitations, follow-ups) with optional bounded AI explanation enrichment verified through `evidence_verifier.py`.
- Extend `api/intelligence.py` (`GET /datasets/{id}/intelligence/investigations` optional or included cleanly inside `UniversalIntelligencePackage` & existing endpoints) + enhance `FindingsPanel.jsx` and `RecommendedDeepDivesPanel.jsx` cleanly without redesigning layouts, supporting `"Investigate in Ask Sightloom"` and deep-link tab exploration.
