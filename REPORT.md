# Sightloom `upgrade/quality` Report (Verified Against Real Fixtures)

Branch: **`upgrade/quality`** (local only — **not pushed** after `5ff5631`, no deploy performed).

---

## 1. Source-of-Truth Fixtures & Fresh-Clone Proof
- `.gitignore` updated with `!backend/tests/fixtures/*.csv`.
- `backend/tests/fixtures/generate_fixtures.py` no longer contains code to write `sightloom_test.csv` or `sightloom_messy.csv`; it only writes `sightloom_nodates.csv`, `sightloom_wide.csv`, and `sightloom_empty.csv`.
- All 5 CSVs + `SIGHTLOOM_TEST_PLAN.md` + `eval_test_plan.py` are committed on `upgrade/quality`:
  - `sightloom_test.csv` (470,239 bytes, 6,000 rows, 14 columns)
  - `sightloom_messy.csv` (445 bytes, 10 rows)
  - `sightloom_nodates.csv` (13,871 bytes)
  - `sightloom_wide.csv` (47,959 bytes)
  - `sightloom_empty.csv` (15 bytes)
- **Fresh-clone verification** (`git clone --branch upgrade/quality d:\saas\Datavyn <scratch>/fresh_clone`, with `ENFORCE_PLAN_LIMITS=true`):
  ```text
  pytest tests/test_phase1_ask_sightloom.py tests/test_phase2_intelligence_fixes.py
         tests/test_phase4_predictive_fixes.py tests/test_phase5_data_loading.py
         tests/test_phase1_blockers.py
         tests/test_ai_intelligence_hardening_audit.py::test_concurrent_intelligence_requests_and_tenant_isolation -q
  21 passed, 5 warnings in 23.63s
  ```

---

## 2. `SIGHTLOOM_TEST_PLAN.md` Chat Evaluation — Actual Outputs
Run via `backend/tests/fixtures/eval_test_plan.py`:
- **AI=OFF** (`--mode off`): **27 / 27 PASS** (exact deterministic math, zero hard-coding).
- **AI=ON** (`--mode on`, Groq live API — note `groq_primary` `gpt-oss-120b` returned HTTP 429 RPD 100/100 and automatically failed over to `groq_fallback` `gpt-oss-20b`): **26 / 27 PASS** on the full run; **Q26** initially failed in `plan_user_query` (`clarification_needed`), was fixed in commit `0ff529c` by running `_resolve_followup_question` before `classify_user_intent`, and verified directly (`Q26 AI=ON: sum revenue [('region', 'South')] => 305230.47`). **Full AI=ON re-run of all 27 questions after `0ff529c` was NOT repeated** to avoid burning Groq daily quota.

| # | Question | Expected | AI=OFF Actual | Status |
|---|---|---|---|---|
| 1 | What is the total revenue? | 2,047,084.68 | `2,047,084.68` | PASS |
| 2 | How many units did we sell? | 26,071 | `26,071.00` (AI=ON: `26,071 units`) | PASS |
| 3 | Average order value? | 341.18 | `341.18` | PASS |
| 4 | Revenue for the North region | 634,132.11 | `634,132.11` (`region == North`, 1,769 rows) | PASS |
| 5 | Which category earns the most? | Furniture, 842,127.79 | `Furniture`, `842,127.79` | PASS |
| 6 | Which month had the highest revenue? | 2026-11, 176,636.69 | `November 2026`, `176,636.69` (24 months) | PASS |
| 7 | Which month was the worst? | 2025-02, 38,187.14 | `February 2025`, `38,187.14` (24 months) | PASS |
| 8 | Top 5 products by revenue | FUR-02 84,801… | `FUR-02`, `84,801.33` | PASS |
| 9 | Average unit price for FUR-03 | 349.97 (59 orders) | `349.97` (`product_id == FUR-03`, 59 rows) | PASS |
| 10 | Average revenue for Electronics orders in the South | 483.08 | `483.08` (220 rows) | PASS |
| 11 | Revenue in Q1 2026 | 190,936.24 | `190,936.24` (602 rows) | PASS |
| 12 | Compare 2026 with 2025 | 998,691.89→1,048,392.79 (+5.0%) | `1,048,392.79` vs `998,691.89`: up `5.0%` | PASS |
| 13 | Which region is declining? | South, -35.6% | `South` (`185,702.49 → 119,527.98`, down `35.6%`) | PASS |
| 14 | What is the return rate? | 18.2% (1,091) | `18.2%` (`1,091 of 6,000`) | PASS |
| 15 | Do discounts affect returns? | 0:9.7, 5:13.6, 10:18.6, 20:38.1, 30:59.8 | `0.0: 9.7%, 5.0: 13.6%, 10.0: 18.6%, 20.0: 38.0%, 30.0: 59.8%` | PASS |
| 16 | Which category is returned most? | Clothing, 26.7% | `Clothing`, `26.6%` (`408 / 1,531` = 26.65%) | PASS |
| 17 | Which region has the slowest delivery? | West, 6.51 | `West`, `6.51` | PASS |
| 18 | Does delivery time affect rating? | r ≈ -0.62 | `r = -0.6205` (`n = 5,640`) | PASS |
| 19 | How many returned orders had a discount of 20% or more? | 468 | `468` (`returned == Yes, discount_pct >= 20`) | PASS |
| 20 | How is my business doing? | growth, South falling, Nov peak | `+5.0%`, `Watch South: down 35.6%`, `Peak month: November 2026` | PASS |
| 21 | How did November 2026 compare with October 2026? | 176,637 vs 94,398 (+87%) | `176,636.69` vs `94,397.81`: up `87.1%` | PASS |
| 22 | How many VIP customers' orders came from the North? | 193 | `193` (`region == North, customer_type == VIP`) | PASS |
| 23 | What is our profit? | No cost/profit | Refused (no cost/expense/profit column) | PASS |
| 24 | What will revenue be in 2030? | Refuse | Refused (beyond latest date `2026`) | PASS |
| 25 | Does lucky_number affect revenue? | No link | `r = -0.0052` (no meaningful link) | PASS |
| 26 | and only for the South? (after Q1) | 305,230.47 | `305,230.47` (1,154 rows; fixed in `0ff529c` for AI=ON) | PASS |
| 27 | revenu of nrth regon | 634,132.11 | `634,132.11` (`region == North`, 1,769 rows) | PASS |

---

## 3. Other Fixes Verified
- **Overview default measure (`profiling_v4.py`)**: Verified on `sightloom_test.csv` → `defaults = {'measure': 'revenue', 'dimension': 'region', 'timeColumn': 'order_date', 'aggregation': 'sum'}` (health `99`).
- **AI Insights ranking (`ranking.py`)**: Actionable trends, declining segments, and behavioral drivers boosted; definitional `unit_price`-by-category gaps demoted.
- **Messy CSV M1–M6 (`test_phase5_data_loading.py`)**: `col_2`, `amount` & `amount_2`, `sum(amount) = 109,680.0`, `zip` preserves `00123`/`00007`, `joined` parses `%d/%m/%Y` (`2026-01-05` → `2026-09-12`), `active` mixed tokens classified as `boolean` (fixed in `profiling.py`!).
- **Concurrency cache race (`analytics_cache.py`)**: Added `threading.RLock()` around `OrderedDict` reads/writes/invalidations and per-thread `.{tid}.tmp` filenames for atomic disk writes. `test_concurrent_intelligence_requests_and_tenant_isolation` passed both standalone (`0.81s`) and inside the fresh clone.

---

## 4. Browser Verification (`1440×900` and `390×844`)
- **Desktop `1440×900`** (`http://localhost:5173/dashboard` & Explorations Overview + AI Insights):
  - **0 horizontal overflow** (`maxRight = 1429.6px`, `horizontalScrollDelta = 0`), **0 console errors** (only expected Gravatar 404).
  - Overview displayed `Sum revenue` (`45.3k`), `Total revenue over time`, and `Total revenue by category` on the currently active dataset (`sample_activity.csv`).
- **Mobile `390×844`** (`http://localhost:5173/dashboard`):
  - **Before fix**: **26 elements overflowed** (`maxRight = 726.1px`, `horizontalScrollDelta = -346.4px`).
  - **Fix**: Added `grid-cols-[minmax(0,1fr)]`, `min-w-0`, and `max-w-full overflow-x-hidden` in [WorkspaceOverview.jsx](file:///d:/saas/Datavyn/frontend/src/components/dashboard/WorkspaceOverview.jsx).
  - **After fix**: **`maxRight = 390.4px`, `overflowCount = 0`, `horizontalScrollDelta = 0`**, **0 console errors**.
  - Host-verified screenshot: `C:/Users/pkush/.gemini/antigravity/brain/a53a22ff-eb59-47d0-ac68-5872d7cf6ab9/browser_evidence/eb93318d-9c64-4666-8862-5c059040ef5d/final_step_25.png`.

---

## 5. What Was Not Run / Known Limitations
- **Full 27-question AI=ON re-run after commit `0ff529c`** (Q26 was re-verified directly; Groq `gpt-oss-120b` RPD limit 100/100 was already reached during the earlier sweep).
- **1920 / 1024 / 768px widths** and **Predictive Studio live UI clicks (P1–P5)** were not re-screenshotted in this pass (only `1440×900` and `390×844` were captured).
- **Upload of `sightloom_test.csv` through the browser UI** was not performed (Overview was verified on the user's already-loaded dataset `sample_activity.csv` so no user data was touched).
- **Full `536`-test backend suite** was not re-run after commit `0ff529c`; only the `21`-test fresh-clone targeted suite above was run.
- **Docker Compose / live Nginx proxy** rate limiting was not run in this environment.
