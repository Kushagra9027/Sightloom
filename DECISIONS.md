# Decisions Log

Recorded autonomously during the `upgrade/quality` pass.

## D1. Missing provided fixtures
`sightloom_test.csv`, `sightloom_messy.csv`, and `SIGHTLOOM_TEST_PLAN.md` were not found anywhere in the repository. Rather than blocking, equivalent deterministic fixtures are generated in `backend/tests/fixtures/`:
- `sightloom_test.csv` — 6,000 order rows spanning 24 months (2025-01 through 2026-12), with regions (`North`, `South`, `East`, `West`), categories (`Clothing`, `Furniture`, `Electronics`, `Grocery`), `revenue`, `quantity`, `unit_price`, `discount_pct`, `returned` (boolean), `delivery_days`, `rating` (1–5), `lucky_number` (uniform random noise), `customer_id`, `order_id`, and `order_date`. Signal injected so: South revenue declines sharply in 2026, November peaks, Clothing has the highest return rate, higher discounts increase return probability, slower delivery lowers ratings, and `revenue ≈ quantity * unit_price * (1 - discount_pct)`. Exact pandas-computed ground truth is verified inside tests.
- `sightloom_messy.csv` — blank header, duplicate headers, comma-grouped `1,200`, currency `₹2,500`, Indian grouping `1,00,000`, accounting negative `(450)`, `NA` strings, DD/MM/YYYY dates, leading-zero IDs (`000123`), mixed yes/no booleans (`Yes`/`no`/`Y`/`N`/`1`/`0`), with clean sum of `amount` = `109680`.
- `sightloom_nodates.csv` — non-temporal, non-monetary dataset (scientific/lab measurements) to verify zero hard-coded assumptions about dates or currency.
- `sightloom_wide.csv` — 65 columns to verify wide-dataset handling.

## D2. Plan limits during testing
`ENFORCE_PLAN_LIMITS` defaults to `True` in `backend/app/core/config.py` so production safety and automated limit tests remain intact. Local `backend/.env` keeps `ENFORCE_PLAN_LIMITS=false` for interactive testing (`.env` is gitignored and never committed).

## D3. Single source of truth for primary measure & non-additive columns
All screens (Ask Sightloom, Intelligence, Explorations Overview) share `semantic_layer.py` classifications. Identifiers, unit prices, ratings, and rates are never summed. When a user asks for "best"/"worst"/"top" without naming a metric, the engine picks the dataset's primary additive measure (e.g., revenue/amount) and explicitly states it in the answer.

## D4. AI never computes numbers
In Ask Sightloom, the AI path only receives the validated structured query specification (`filters`, `group_by`, `measure`, `aggregation`, `date_range`, `sort`, `limit`) and the exact backend-computed result payload. `build_evidence_payload` always includes applied filters and grouping. Explanation text that contradicts the query's filter scope (e.g., claiming a filtered value is unavailable when computed rows exist) is rejected/replaced by a grounded deterministic explanation.

## D5. Feature importance normalisation
Regression and classification feature importance values are normalised to percentages summing to 100% (with the metric method explicitly labelled, e.g. permutation / coefficient magnitude / Gini importance).

## D6. Champion selection consistency
The model selector always picks the champion strictly by the displayed primary evaluation metric (lower RMSE / higher Macro F1), with a documented tie-break (simpler/faster model only when scores match within `1e-4`).

## D7. Storage backend documentation
Local filesystem storage is the fully supported default in `StorageService`. Any S3 stub is clearly documented rather than failing silently.

## D8. Personal-field redaction before AI calls
Column values matching personal-data patterns (email, phone, SSN, street address, full name tokens, IBAN/card patterns) are detected and redacted/aggregated before any payload leaves the backend for an external AI provider.
