# Sightloom — Universal AI Analytics Intelligence Engine (Technical Report)

## 1. Core Design Philosophy

Sightloom is a universal, dataset-agnostic BI & analytics platform designed to analyze any tabular dataset (finance, healthcare, operations, IoT, surveys, generic/opaque tables) without hardcoded domain rules or column names (`revenue`, `sales`, `orders`, etc.).

The Intelligence Engine follows a strict separation of responsibilities:

> **AI decides -> Deterministic Python computes -> Verification gates enforce truth.**

- **LLMs never compute statistics, see raw row data, or execute arbitrary code.** They receive only sanitized metadata, aggregate stats, and pre-computed `EvidenceRegistry` metrics.
- **Deterministic Python analytics** (`pandas`, `numpy`, `scipy`, Sightloom's profiling, exploration engine, D1 statistical insights, and prediction feasibility engine) execute every calculation.
- **Deterministic fallbacks** ensure the full pipeline still returns a complete, verified package whenever AI providers are disabled, offline, rate-limited, malformed, or hallucinating.

---

## 2. End-to-End Pipeline Flow

Orchestrated by `generate_universal_intelligence(...)` in `backend/app/analytics/intelligence/orchestrator.py`:

```text
[Uploaded Dataset + Metadata Overrides]
   │
   ▼
0. Fingerprint & Cache Check (cache.py)
   │ Keyed by workspace_id + dataset_id + file hash/size/mtime + overrides hash + prompt_version ("u_v1")
   │ Checks hourly AI quota (check_user_ai_rate_limit) before running AI steps
   ▼
1. Universal Dataset Understanding (understanding.py)
   │ profile_dataset + compute_dataset_capabilities + classify_dataset_domain
   │ Metadata sufficiency check (sufficient / partial / insufficient)
   │ Optional AI semantic enrichment on sanitized schema + top-6 low-card samples (never raw rows)
   ▼
2. Adaptive Execution Budget (budget.py)
   │ Complexity tiers: minimal / lightweight / standard / heavy
   │ Auto-sampling above 50,000 rows -> 25,000-row deterministic sample with explicit disclosure
   ▼
3. AI Analytical Planner + Strict Validator (planner.py, plan_validator.py)
   │ Chooses analyses, KPIs, and visualizations from strict allowlists (with deterministic fallback)
   │ Validator rejects invented columns, unsafe code/SQL payloads, invalid types, and duplicates
   ▼
4. Deterministic Plan Execution -> EvidenceRegistry (executor.py)
   │ Executes allowlisted statistical operations (explorations, D1 insights, Chi-square, ANOVA, PCA, feasibility)
   │ Produces immutable EvidenceItem entries with valid IDs & sample notes
   ▼
5. Adaptive Overview Builder (overview_builder.py)
   │ Builds dataset-specific AdaptiveKPIs + non-redundant AdaptiveCharts strictly from EvidenceRegistry
   ▼
6. Findings Synthesis & Numerical Grounding Verifier (synthesizer.py, evidence_verifier.py)
   │ Multi-factor weighted ranking across 6 factors -> up to 12 findings + dataset narrative
   │ Verifier rejects any finding/narrative citing invalid evidence IDs, unknown columns, or ungrounded numbers
   ▼
7. Package Assembly & 4-Layer Cache Write (orchestrator.py)
   │ Caches understanding / plan / package layers; logs AI usage (AIUsageLog) when AI was used
```

---

## 3. Data Contracts (`backend/app/schemas/intelligence.py`)

All boundaries use strict Pydantic v2 models (`extra="ignore"`):

- **`DatasetUnderstandingResult`**:
  - `structural` (`StructuralUnderstanding`): `row_count`, `column_count`, `duplicate_rows`, `duplicate_pct`, `missing_cells_pct`, `data_health_score`, `health_grade`, `constant_columns`, `high_cardinality_columns`, `identifier_columns`, `date_columns`, `numeric_columns`, `categorical_columns`, `boolean_columns`, `text_columns`, `relationships_summary`.
  - `semantic` (`SemanticUnderstanding`): `likely_representation`, `likely_subject`, `analytical_purpose`, `potential_use_cases`, `domain_label`, `domain_confidence` (`high | medium | low | unknown`), `domain_confidence_score`, `epistemic_status` (`observed_fact | strong_inference | weak_inference | unknown`), `metadata_sufficiency` (`sufficient | partial | insufficient`), role column lists, `analytical_limitations`, `source` (`ai_hybrid | deterministic`).
  - `columns` (`List[ColumnUnderstanding]`) & `capabilities`.
- **`ExecutionBudget`**: `complexity_tier`, `max_analyses`, `max_kpis`, `max_charts`, `sampling_applied`, `sample_size`, `sampling_reason`, `allow_multivariate_advanced`, `max_scatter_points`, `max_matrix_columns`, `timeout_seconds`.
- **`AnalyticalPlan` + `PlanValidationReport`**: lists of `AnalyticalOperationSpec`, `PlannedKPISpec`, `PlannedChartSpec`, `prioritized_sections`, `recommended_deep_dives`, `suggested_next_questions`, `plan_source` (`ai_planned | deterministic`), plus accepted/rejected counts and rejection reasons.
- **`EvidenceRegistry`**: `items: List[EvidenceItem]` (each storing `evidence_id`, `operation`, `columns_used`, `metrics`, `summary_text`, `chart_data`, `sample_size`, `total_rows`, `sampling_applied`, `sampling_note`, `limitations`, `source_module`) and `valid_ids`.
- **`SynthesizedFinding`**: `finding_id`, `title`, `explanation`, `category` (`discovery | trend | anomaly | relationship | distribution | data_quality | segment_difference | statistical_finding`), `importance_score` (0–100), `ranking_factors`, `confidence`, `epistemic_status`, `relevant_columns`, `evidence_references`, `verified_metrics`.
- **`AnalyticalNarrative`**: `dataset_overview`, `important_observations`, `key_patterns`, `potential_limitations`, `opportunities`, `recommended_next_investigations`, `narrative_source` (`ai_synthesized | deterministic`), `grounding_verified`.
- **`AdaptiveOverviewConfig`**: `kpis: List[AdaptiveKPI]`, `charts: List[AdaptiveChart]`, `prioritized_sections`, `layout_rationale`.
- **`UniversalIntelligencePackage`**: combines all artifacts above with `status`, `model_used`, `provider_used`, `fallback_used`, `is_cached`, `content_fingerprint`, `prompt_version`, `execution_time_ms`, `recommendations`, `suggested_next_questions`, `fallback_message`.

---

## 4. Key Algorithms, Guardrails & Security Controls

### A. Epistemic Honesty & Metadata Sufficiency (`backend/app/analytics/intelligence/understanding.py`)
- Generic headers matching `^(?:col|column|var|field|f|c|x|y|v)_?\d+$` or short names (`<= 2` chars) trigger `metadata_sufficiency = "insufficient"` when `< 25%` of columns are descriptive.
- On insufficient metadata (or empty datasets), AI semantic enrichment is skipped cleanly and the engine assigns `epistemic_status="unknown"`, `domain_confidence="unknown"`, and plain structural descriptions instead of fabricating a domain.

### B. Strict Plan Validation (`backend/app/analytics/intelligence/plan_validator.py`)
- **Operation allowlist (15)**: `summary_stats`, `numeric_distribution`, `categorical_distribution`, `temporal_trend`, `scatter_relationship`, `correlation_association`, `group_comparison`, `cross_tabulation`, `anomaly_detection`, `data_quality_audit`, `segment_difference`, `predictive_feasibility`, `chi_square_test`, `anova_test`, `pca_summary`.
- **Chart allowlist (13)**: `bar`, `horizontal_bar`, `histogram`, `line`, `area`, `scatter`, `box_plot`, `heatmap`, `donut`, `pareto`, `kpi_card`, `liquid_fill`, `radial_gauge`.
- **Aggregation allowlist (12)**: `count`, `distinct`, `sum`, `mean`, `median`, `min`, `max`, `std`, `var`, `p25`, `p75`, `pct`.
- **Code/SQL injection blocking**: regex `_UNSAFE_CODE_SQL_RE` blocks SQL statements (`SELECT ... FROM`, `DROP TABLE`, `DELETE FROM`, `INSERT INTO`, `UPDATE ... SET`, `; --`) and Python execution strings (`eval(`, `exec(`, `__import__`, `os.system`, `subprocess.`).
- **Schema & semantic enforcement**: verifies every referenced column exists, rejects temporal analyses if `date_columns` is empty, rejects correlation on identifiers/constants, caps donuts (`<= 1` and low cardinality), and prevents duplicate `(chart_type, columns)` visualizations.

### C. Evidence Verification & Anti-Hallucination Gate (`backend/app/analytics/intelligence/evidence_verifier.py`)
- Builds `allowed_nums` directly from `understanding.structural`, every `EvidenceItem.metrics`, `sample_size`, `total_rows`, and up to 30 `chart_data` items (plus percentage equivalents `val * 100` for ratios `<= 1.0`, and ordinals `0..10`).
- Tolerance window per numeric check: `max(0.15, abs(ref) * 0.03)`.
- `verify_synthesized_findings(...)` drops any finding lacking valid `evidence_references` or containing ungrounded numbers in its `title` or `explanation`.
- `verify_narrative(...)` verifies AI-written narratives and falls back to `det_narrative` cleanly if ungrounded numbers appear.

### D. Privacy, Quotas & Tenant-Isolated Multi-Layer Caching (`cache.py`, `api/intelligence.py`, `orchestrator.py`)
- **Zero raw rows sent to LLMs**: prompts pass only sanitized column names/types/stats (`sanitize_untrusted_text`) and up to 6 category labels for low-cardinality (`<= 15`) columns, with explicit prompt-injection instructions telling the LLM to treat schema names as untrusted strings.
- **Provider routing**: `ProviderRouter.generate_structured_json(...)` reuses existing circuit breakers and failover.
- **Rate limits & isolation**: FastAPI endpoints verify user auth (`get_current_user`) and workspace ownership (`get_verified_dataset`); AI regeneration calls enforce `check_user_ai_rate_limit(user_id, db)` while keeping deterministic analytics functional (`status="rate_limited"`, `fallback_message` set).
- **Cache keys & invalidation**: `ws_{workspace_id}:ds_{dataset_id}:{layer}:{fingerprint}` (TTL 6h, LRU max 128 per layer across `"understanding"`, `"plan"`, `"evidence"`, `"package"`). Content fingerprint combines file size, mtime, SHA-256 head/tail bytes, row/col counts, metadata overrides, and `prompt_version`. Cache invalidation is hooked into `invalidate_dataset_cache(dataset_id)` in `backend/app/analytics/analytics_cache.py`.

---

## 5. Multi-Factor Finding Ranking Weights (`backend/app/analytics/intelligence/synthesizer.py`)

Each finding is scored on 6 normalized `[0, 1]` factors (`importance_score` scaled to `1.0–99.0`):

- `0.24 * magnitude`
- `0.22 * statistical_evidence`
- `0.16 * confidence_weight`
- `0.14 * novelty`
- `0.12 * data_quality_impact`
- `0.12 * analytical_usefulness`

Deduplicated by `(category, sorted(relevant_columns))` and capped at top 12 findings.

---

## 6. REST API & Modular Frontend Architecture

### API Router (`backend/app/api/intelligence.py`, registered in `backend/app/main.py`)
- `GET /datasets/{dataset_id}/intelligence` (full `UniversalIntelligencePackage`, supports `?use_ai=true|false`)
- `GET /datasets/{dataset_id}/intelligence/overview` (`IntelligenceOverviewResponse`)
- `GET /datasets/{dataset_id}/intelligence/findings` (`IntelligenceFindingsResponse`)
- `GET /datasets/{dataset_id}/intelligence/recommendations` (`IntelligenceRecommendationsResponse`)
- `POST /datasets/{dataset_id}/intelligence/regenerate` (enforces hourly AI quota when `use_ai=true`, bypasses & invalidates cache)

### Backend Files Created / Modified
- `backend/app/schemas/intelligence.py`
- `backend/app/services/ai/provider_router.py` (`generate_structured_json`)
- `backend/app/analytics/intelligence/__init__.py`
- `backend/app/analytics/intelligence/budget.py`
- `backend/app/analytics/intelligence/cache.py`
- `backend/app/analytics/intelligence/understanding.py`
- `backend/app/analytics/intelligence/plan_validator.py`
- `backend/app/analytics/intelligence/planner.py`
- `backend/app/analytics/intelligence/executor.py`
- `backend/app/analytics/intelligence/overview_builder.py`
- `backend/app/analytics/intelligence/evidence_verifier.py`
- `backend/app/analytics/intelligence/synthesizer.py`
- `backend/app/analytics/intelligence/orchestrator.py`
- `backend/app/analytics/analytics_cache.py` (`invalidate_intelligence_cache` hook)
- `backend/app/api/intelligence.py`
- `backend/app/main.py`
- `backend/tests/test_universal_intelligence.py`

### Frontend Modules (`frontend/src/`)
- **API client**: `frontend/src/services/api.js` (`getDatasetUniversalIntelligence`, `getDatasetIntelligenceOverview`, `getDatasetIntelligenceFindings`, `getDatasetIntelligenceRecommendations`, `regenerateDatasetIntelligence`)
- **Hook**: `frontend/src/hooks/useDatasetIntelligence.js` (AbortController cancellation, loading/regenerating states, error surfacing)
- **Components** (`frontend/src/components/intelligence/`, mounted in `ExplorationOverviewTab.jsx`):
  - `AdaptiveIntelligenceSection.jsx`
  - `IntelligenceStatusBar.jsx` (+ `IntelligenceLoadingState`)
  - `DatasetUnderstandingCard.jsx`
  - `FindingsPanel.jsx`
  - `RecommendedDeepDivesPanel.jsx`
  - `ConfidenceBadge.jsx`

---

## 7. Current Verification Status

- **Universal Intelligence Backend Suite (`backend/tests/test_universal_intelligence.py`)**: **7 passed, 0 failed**:
  - `test_understanding_diverse_dataset_shapes`
  - `test_plan_validator_rejects_invalid_and_unsafe_items`
  - `test_planner_handles_malformed_ai_output_and_provider_failure`
  - `test_adaptive_overview_differs_by_dataset_and_avoids_hardcoded_business_terms`
  - `test_large_dataset_sampling_is_explicitly_communicated`
  - `test_evidence_verifier_rejects_hallucinated_numbers_and_invalid_refs`
  - `test_intelligence_api_endpoints_cache_tenant_isolation_and_regeneration`
- **Combined Backend Run**: `test_universal_intelligence.py` + regression suites ran **146 passed, 6 failed** (all 6 failures in `test_ask_datavyn.py` occur only in a combined run due to shared `app.dependency_overrides` mutation; `test_ask_datavyn.py` passes **23/23** standalone).
- **Frontend Verification & Build**: `npm test` (11 verification scripts) passed; `vite build` succeeded cleanly (`2357` modules transformed).
- **Live Server Check**: Verified `http://127.0.0.1:8001/openapi.json` exposes all 5 `/datasets/{dataset_id}/intelligence*` endpoints.

---

## 8. Architectural Tradeoffs & Next Improvement Opportunities

1. **In-Memory Layer Cache vs. Distributed Store**: `_CACHE_LAYERS` uses per-process `OrderedDict` LRU caches (`max 128`). Multi-worker deployments or restarts would benefit from Redis/DB persistence of serialized `UniversalIntelligencePackage` keyed by `content_fingerprint`.
2. **Overview Integration**: `AdaptiveIntelligenceSection.jsx` currently surfaces understanding, narrative, findings, and recommendations alongside existing overview cards; `overview.kpis` and `overview.charts` are computed and returned by `/intelligence/overview` so a future UI redesign can render AI-selected chart layouts directly.
3. **Combined Pytest Fixture Isolation**: Earlier API test modules mutate global `app.dependency_overrides`, causing order-dependent failures in `test_ask_datavyn.py` when run together.
4. **LLM Token Cost / Latency Optimization**: Cold runs can execute up to 3 sequential structured LLM calls (`understand_dataset`, `generate_analytical_plan`, `synthesize_findings_and_narrative`) with 12s/14s/16s timeouts; future optimizations include combining understanding+planning or streaming progress via SSE.

---

## 9. Hardening Pass Updates (Production Audit & Fixes)

1. **Test-Suite Isolation (`backend/tests/conftest.py`, `backend/tests/test_global_controls_phase9.py`)**: Added an `autouse` fixture snapshotting and restoring FastAPI `app.dependency_overrides` around every test and eliminated unsafe `.clear()` calls that previously wiped shared `get_db` test bindings (`test_ask_datavyn.py`, `test_multi_provider_ai.py`).
2. **Versioned Fingerprinting & Thread-Safe Cache (`backend/app/analytics/intelligence/cache.py`, `orchestrator.py`, `api/datasets.py`, `api/intelligence.py`)**:
   - Split fingerprints into `data_fingerprint` (workspace, dataset, SHA-256 content up to 4 MB / stratified head+mid+tail above 4 MB, schema column names & dtypes, dataset version, overrides, filters, `ENGINE_VERSION`) and `intelligence_fingerprint` (`+ use_ai`, `provider_signature`, `PROMPT_SCHEMA_VERSION`).
   - Added `threading.RLock()`, exception-safe cache access, cache hit/miss counters, `replace_dataset_id` cache invalidation in `datasets.py`, and filter-aware intelligence querying (`?filters=...`).
3. **Metric-Typed Evidence Verification (`backend/app/analytics/intelligence/evidence_verifier.py`)**: Replaced uniform float tolerance with metric-typed bounds & tolerances (`counts`, `percentages`, `correlations`, `p_values`, `continuous`), deduplicated valid evidence references, normalized invalid confidence levels, and added contradiction checks (missingness, correlation sign/strength, significance boundary).
4. **Privacy & Secret Redaction (`evidence_sanitizer.py`, `understanding.py`, `synthesizer.py`, `planner.py`, `provider_router.py`)**: Added `is_sensitive_column_name` to withhold low-cardinality category samples on PII/identifier-named columns, applied `sanitize_evidence_dict` and `sanitize_untrusted_text` on LLM evidence/schema contexts, and applied `sanitize_provider_message` to redact API keys, DB URLs, and filesystem paths from logs and error payloads. *(Heuristic sanitization reduces leakage risk but does not guarantee formal k-anonymity or mathematical anonymization.)*
5. **Provider Failover & Evidence Reuse Latency (`provider_router.py`, `orchestrator.py`, `synthesizer.py`)**: Updated `generate_structured_json` to fail over across remaining providers when an upstream model returns invalid JSON/schema errors; wired `"evidence"` cache reuse across deterministic vs. AI runs; skipped redundant AI planner/synthesizer calls when `row_count < 10` or `metadata_sufficiency == "insufficient"`; added `X-Correlation-ID` response headers and per-stage latency telemetry.
