# Sightloom Profiling & Data Correctness Heuristics

All thresholds, weights, and token lists are centralized in [`backend/app/analytics/profiling_config.py`](../backend/app/analytics/profiling_config.py) with no dataset-specific column names or domain vocabularies.

## 1. Header Detection (`HEADER_DETECTION_CONFIG`)
- **Signals** (`score_header_row`):
  - **Type disagreement (0.42)**: Candidate cell parses as text while >= 70% of cells below parse as numeric or date. Strong penalty if candidate row parses like the numeric/date data below.
  - **Uniqueness (0.20)**: Ratio of unique non-empty cells in candidate row.
  - **Non-recurrence (0.20)**: Candidate cell values do not reappear verbatim in data rows.
  - **Name-likeness (0.18)**: Short (<= 64 chars), non-numeric-only, label-like strings.
- **Threshold**: `confidence_threshold = 0.62`. Below this, `hasHeader = False`, `col_1..col_N` names are generated, and the UI shows a dismissible banner with `[Edit names]` and `[Use first row as header]`.
- **Sanitization**: Blank headers become `col_N`; duplicates become `name`, `name_2`, `name_3`...

## 2. Ingestion & Dialect Detection (`INGESTION_CONFIG`)
- **CSV / TSV**: Auto-detects encoding (`utf-8-sig`, `utf-8`, `cp1252`, `latin-1`, `iso-8859-1`), delimiter (`,`, `;`, `\t`, `|`), quotechar, trailing delimiters, European comma-decimal vs dot-decimal, and ragged rows. Parse issues are surfaced in `parse_warnings`.
- **XLSX / XLS**: Scans top `xlsx_max_scan_rows = 12` rows to skip title/banner blocks and supports multi-sheet selection.
- **JSON / Parquet**: Normalizes arrays/columnar objects and Apache Parquet schemas.

## 3. Missing-Value Normalization (`DEFAULT_MISSING_TOKENS`, `MISSING_DETECTION_CONFIG`)
- Default case-insensitive trimmed tokens: `""`, `"?"`, `"na"`, `"n/a"`, `"null"`, `"none"`, `"nan"`, `"-"`, `"--"`.
- Low-frequency (`<= 5%`) unparseable tokens inside `>= 85%` numeric or date columns are marked `NaN` and counted as `type_inconsistent_cells`.
- Editable per dataset via `PATCH /datasets/{id}/overrides`. Rendered as `"Missing"` in distributions (`include_missing = True` by default for distributions, `False` for aggregates).

## 4. Evidence-Based Typing & Roles (`ROLE_CONFIG`)
- **Types**: `integer`, `float`, `boolean`, `categorical`, `text`, `date`, `datetime`, `time`, `currency`, `percent`, `geo`, `json`.
- **Roles**: `identifier` (`unique_ratio >= 0.95` or monotonic sequence or UUID/hash), `measure` (numeric with meaningful spread, not ID/weight), `dimension` (`cardinality <= 50` or `unique_ratio <= 0.10`), `date`, `target-candidate` (binary outcome with measures), `weight-candidate` (always positive, high-cardinality, low correlation `<= 0.15` with other measures), `free-text` (avg length `>= 32`).
- Weak name hints are low-weight tiebreakers only and can be overridden per column in Data Profile.

## 5. Data Health Score (`HEALTH_SCORE_CONFIG`)
- `score = floor(100 - sum(penalties))` with strict rule: `score <= 99` whenever any penalty is non-zero.
- Capped weighted penalties:
  - Missing cells: weight `40`
  - Duplicate rows: weight `25`
  - Type-inconsistent cells: weight `20`
  - Measure outliers (IQR `1.5x`): weight `15`

## 6. Default Selection (`choose_defaults`)
- Never selects `identifier` or `weight-candidate` as default measure.
- Falls back to Row count (`__row_count__`) when no valid `measure` exists.
- Chooses `sum` for non-negative additive quantities/currency and `mean`/`median` for rates, ratios, and continuous measures.
