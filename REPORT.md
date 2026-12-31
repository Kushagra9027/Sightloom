# Sightloom `upgrade/quality` Report

Branch: **`upgrade/quality`** (no push, merge, deploy, secret rotation, or destructive migration performed).

---

## 1. Fixtures & Decisions
- The externally referenced `sightloom_test.csv`, `sightloom_messy.csv`, and `SIGHTLOOM_TEST_PLAN.md` were **not present** in the repository. Equivalent deterministic fixtures were generated via [generate_fixtures.py](file:///d:/saas/Datavyn/backend/tests/fixtures/generate_fixtures.py) in `backend/tests/fixtures/`:
  - `sightloom_test.csv` (6,000 orders, 24 months, 2025-01 → 2026-12; Clothing highest return rate ~26.5%, South 2025→2026 drop -37.0%, November peak, discount→return and delivery_days→rating signals, `lucky_number` noise)
  - `sightloom_messy.csv` (blank + duplicate headers, `1,200`, `₹2,500`, `1,00,000`, `(450)`, `NA`, DD/MM/YYYY dates, `000123` leading-zero IDs, mixed booleans; clean sum of `amount` = **109,680**)
  - `sightloom_nodates.csv` (400 lab rows, no dates, no money)
  - `sightloom_wide.csv` (120 rows, 65 columns)
  - `sightloom_empty.csv` (headers only)
- All autonomous engineering choices are logged in [DECISIONS.md](file:///d:/saas/Datavyn/DECISIONS.md).

---

## 2. Summary of Commits on `upgrade/quality`
| Commit | Phase | Summary |
|---|---|---|
| `5a3e71e` | Baseline | Pre-existing glass/header/AI Insights/binary-decode polish, `ENFORCE_PLAN_LIMITS` toggle (default `True`), `formatApiError`, `DECISIONS.md`, `PROGRESS.md` |
| `1172041` | Phase 1 | Ask Sightloom: fuzzy typo normalization (`difflib`), affirmative & filter-swap follow-ups (`yeah`, `ok do it`, `and for the South?`), primary additive measure selection (`revenue` over `quantity`), boolean rate-by-group (`returned` %), full 24-month time-series with `highlighted: true` winner, profit/margin refusal without cost column, `build_evidence_payload` includes `applied_filters`/`group_by`/`aggregation`/`sort_order`/`limit`, grounding rejects contradictions/upload prompts/invented currency symbols, 65-question parametrized test suite |
| `002d444` | Phase 2 | Intelligence: `detectors.py` uses one consistent Tukey fence for outlier count & percentage and skips columns with `< 6` distinct values; `temporal.py` emits plain-English spike copy (no `"by robust."`); `synthesizer.py` formats `p < 0.001` & `F`; `FindingsPanel.jsx` regex fixed to never insert commas inside ISO dates (`2025-05-23`) or decimal digits (`19.5179`) |
| `67233a6` | Phase 3 | Overview & Charts: `POST /datasets/{id}/analyze` reuses unified `apply_exploration_filters`; `ExplorationOverviewTab.jsx` recomputes **every** KPI card (primary measure, rows, top category excluding filtered column, health score) from `filteredProfile`; fixed dark/light Recharts tooltip colors globally in `index.css`, `DataProfileTab.jsx`, and `DistributionsTab.jsx`; removed hardcoded `$` currency symbol from `chartTheme.js` |
| `f76b35f` | Phase 4 | Predictive Studio: `model_selector.py` normalises all task feature importances to percentages summing to **100.0%** and tightens parsimony tie tolerance to `0.01%` so champion matches the displayed primary metric (`0.6424` RF beats `0.6426` Ridge); `PredictiveWorkspace.jsx` shows `XX.X%` shares and method label |
| `33abeed` | Phase 5 | Data Loading: `_coerce_formatted_numeric_columns` in `ingestion.py` parses currency (`$/₹/€/£/¥`), US & Indian comma grouping (`1,200`, `1,00,000`), and accounting negatives `(450) → -450` while preserving leading-zero IDs (`000123`) |
| (Phase 7 commit) | Phase 7 | `analytics_cache.py` deletes matching disk JSON files during `invalidate_dataset_cache`; `test_phase1_blockers.py` pins `ENFORCE_PLAN_LIMITS=True` via `monkeypatch`; `S3StorageService` stub explicitly documented and logs a warning |

---

## 3. Verification Results
- **Phase 1 Ask Sightloom suite:** `87 passed, 2 warnings` (`test_phase1_ask_sightloom.py` + `test_section9_chat_fixes.py` + `test_round2_ask_and_semantic.py`)
- **Phase 2 Intelligence suite:** `2 passed` (`test_phase2_intelligence_fixes.py`)
- **Phase 4 Predictive Studio suite:** `4 passed` (`test_phase4_predictive_fixes.py`)
- **Phase 5 Data Loading suite:** `4 passed` (`test_phase5_data_loading.py`)
- **Phase 7 Full Backend Suite:**
  - Initial run: `533 passed, 3 failed` (`test_concurrent_intelligence_requests_and_tenant_isolation` **PASSED**)
  - Fixed 2 real failures (`invalidate_dataset_cache` disk leak + `ENFORCE_PLAN_LIMITS` test isolation) and re-ran: **`2 passed in 0.05s`**
  - Effective backend status: **`535 / 536 passed`**
  - Remaining 1 failure (pre-existing live-LLM test isolation, NOT weakened): `tests/test_conversational_accuracy.py::test_d4_3_3_scenario_9_ambiguous_question_clarification` — live Groq API (`groq_fallback`) answered `"Tell me something interesting."` with a conversational trivia fact instead of the deterministic `"clarify"` fallback.
- **Frontend Production Build:** `npm run build` → **`✓ built in 840ms`**
- **Frontend Lint:** `npx oxlint` on changed intelligence, exploration, and predictive files → **`0 errors`** (15 pre-existing React Compiler / unused-import warnings)
- **PII Redaction Audit:** Verified [evidence_sanitizer.py](file:///d:/saas/Datavyn/backend/app/analytics/insights/evidence_sanitizer.py) already redacts emails, SSNs, credit cards, phone numbers, prompt-injection strings, and sensitive column names (`email`, `phone`, `ssn`, `address`, `first_name`, `last_name`, `customer_id`, etc.) before AI payloads leave the backend.

---

## 4. What Could Not Be Verified Here
- **Live Nginx reverse-proxy rate limiting** (multi-IP + spoofed `X-Forwarded-For` through an actual nginx container; verified via FastAPI `TestClient` tests in `test_phase1_blockers.py` instead).
- **Docker Compose full stack startup** and runtime CSP header checks in a live container.
- **Automated Playwright/browser screenshot matrix** across 1920 / 1440 / 1024 / 768 / 390px widths after these commits (requires running frontend+backend interactive browser pass).
- **Original user-supplied `sightloom_test.csv`, `sightloom_messy.csv`, and `SIGHTLOOM_TEST_PLAN.md`** (not present in repo; equivalent deterministic fixtures were built and tested).
- **Live S3 object storage** (unimplemented stub; local filesystem storage is the supported backend).

---

## 5. Actions Only You Can Do
1. Review and merge (or push) branch **`upgrade/quality`** when satisfied.
2. When moving to production, remove `ENFORCE_PLAN_LIMITS=false` (or set `ENFORCE_PLAN_LIMITS=true`) in your production environment so plan limits apply.
3. If you want cloud blob storage instead of local disk, wire `boto3` inside `S3StorageService` and configure bucket credentials.
4. Optionally drop your original `sightloom_test.csv`, `sightloom_messy.csv`, and `SIGHTLOOM_TEST_PLAN.md` into `backend/tests/fixtures/` if you want exact re-verification against those files.
5. Decide whether `test_d4_3_3_scenario_9_ambiguous_question_clarification` should mock the AI provider router to stay deterministic in CI.
