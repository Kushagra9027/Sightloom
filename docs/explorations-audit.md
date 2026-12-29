# Explorations Overview & Global Bar Audit

Audit of every interactive control on the Explorations Global Bar and Overview tab.

| Control | Location | Expected behavior | Initial status | Fixed |
|---|---|---|---|---|
| Dataset selector `<select>` | Global bar | Switch dataset, reset state, abort in-flight requests, reload all tabs with skeletons | Works (no AbortController / stale guard) | Y |
| Rows / Cols chips | Global bar | Show `"filtered of total rows"` when filters active + column count | Stub (only showed total rows) | Y |
| Filters button & builder | Global bar | Condition builder `(column, operator, value)` with type-specific operators & inputs, AND/OR grouping | Partial (basic checkbox/min-max drawer only) | Y |
| Active filter chips & Clear all | Global bar | Removable chips beneath bar + Clear all with Undo toast | Works (no Undo toast) | Y |
| Refresh button | Global bar | Re-fetch & re-profile with spinner, `"Updated Xs ago"` timestamp, error toast on fail | Partial (no timestamp or error toast) | Y |
| Export menu | Global bar | Menu with CSV (filtered rows), JSON, and PNG/SVG of view named `{dataset}-{view}-{date}` | Partial (CSV only, no JSON/PNG) | Y |
| Drag-and-drop Upload | Page / Global | Drag-and-drop anywhere on page with progress bar, parse warnings, opens new dataset | Broken (only modal button in header) | Y |
| Command Palette (`Cmd/Ctrl+K`) | Global bar | Search datasets, columns (jump to Data Profile), tabs, actions with keyboard nav & recent items | Stub (header search only filtered datasets) | Y |
| Tab bar (`Overview`..`Data Quality`) | Global bar | Switch tabs, sync URL, keyboard `1`-`7` shortcuts | Works (no `1`-`7` shortcuts) | Y |
| KPI cards (Rows, Measures, Top Value, Health) | Overview | Generated from `chooseDefaults(profile)`, click opens `"How is this calculated?"` drawer with SQL + Copy SQL; Health opens breakdown popover; per-card measure/agg menu | Partial (static modal, no SQL, no per-card menu, no health popover) | Y |
| Hero / Bar / Donut / Ranking / Share cards | Overview | Unified controls: Measure, Group-by, Sort, Top-N (with Other toggle), Include Missing, Orientation, Chart/Table switch, Download CSV/PNG, Fullscreen modal | Partial (missing Sort, Group-by, Other toggle, Include Missing, PNG export on Overview) | Y |
| Cross-filtering (bars, slices, rows) | Overview charts | Click filters page, click again clears, Shift-click multi-selects, Esc clears, dims unselected to 40% | Partial (no Shift-click, no Esc clear, no 40% dim) | Y |
| Keyboard shortcuts (`?` modal) | Global | `Cmd/Ctrl+K`, `/`, `F`, `1`-`7`, `Esc`, `?` shortcut sheet | Missing | Y |


## Step 4 Controls (All Explorations Tabs)

| Control | Expected behavior | Current status | Fixed |
| :--- | :--- | :--- | :--- |
| Data Profile type chips & sort | Filter columns by semantic type (`numeric`, `categorical`, `date`, `text`, `identifier`) and sort any column | Works | Y |
| Data Profile sparklines & side panel | Show inline mini distribution per row and open full live distribution + stats + quick actions on click | Works | Y |
| Distributions bin / log / split / range | Adjust histogram bins, toggle log Y, split by category, and apply numeric range filter | Works | Y |
| Relationships Association Matrix | Compute Pearson/Spearman, Cramér's V, and Eta; click cell or Top relationship to inspect | Works | Y |
| Relationships Scatter OLS & Size-by | Display regression $R^2$, optional size dimension, and >50k sampling notice | Works | Y |
| Trends MA / PoP / Split / Date role override | Moving average overlay, prev-period/year compare, split-by series, gap breaks, and date role override when no date exists | Works | Y |
| Comparisons Segment A vs B | Compare two filtered segments with Welch's t-test hint and save comparisons in `localStorage` | Works | Y |
| Data Quality Cleaning Pipeline | Add/toggle/undo/redo/remove non-destructive `cleaning_steps` flowing into all tabs | Works | Y |
| `"How is this calculated?"` Drawer | Show lineage, columns, filters, cleaning steps, SQL & pandas snippets | Works | Y |


## Step 5 Polish, Responsiveness, Accessibility & Performance

| Control / System | Expected behavior | Current status | Fixed |
| :--- | :--- | :--- | :--- |
| 12-column grid & equal row heights | `max-w-[1440px]`, 24px (`gap-6`) gutters, `items-stretch`, internal scroll on Share list | Works | Y |
| Sticky Global Bar & Tab Bar | Pinned at top with `var(--bg)`, 1px bottom border on scroll, zero shadow/bleed | Works | Y |
| Responsive charts (`ResizeObserver`) | Dynamic container width measurement, middle-ellipsis + tooltip, nice tick counts | Works | Y |
| Card ErrorBoundary & Retry | Per-card React ErrorBoundary with error logging and `"Retry"` action | Works | Y |
| Motion & `prefers-reduced-motion` | 150ms ease transitions, `< 400ms` chart enter, reduced-motion media query | Works | Y |
| Lazy-loaded tabs & live region | `React.lazy` + `Suspense` per tab and `aria-live="polite"` filter/toast announcements | Works | Y |


## Phase 9–10 Global Header Controls Audit & Fixes

| Control / Feature | Expected behavior | Root cause found | Fix applied | Status |
| :--- | :--- | :--- | :--- | :--- |
| Palette Engine popover | Clicking presets, `+ Custom palette`, `Chart surface`, `Reduce effects` updates live | `fixed inset-0 z-40` backdrop overlapped dialog at `var(--z-dropdown)` (`30`) and intercepted clicks | Removed backdrop div; added `mousedown` outside-click ref + `zIndex: 70` + Close button | Works (`e2e_global_controls.mjs`) |
| Palette Engine -> charts | Built-in & custom palettes recolor all Overview/Distributions/Comparisons/Trends charts & SVG gradients | Overview Hero `AreaChart` hardcoded `CHART_PALETTE.mint`/`#888`, Overview Hero Bar hardcoded `variant="spectrum"`, `SegmentedPillMeters` built invalid `var(--chart-1)55` shadows, Distributions/Comparisons held stale `useState` | Wired `GradientBarChart`, `ExplorationOverviewTab`, `SegmentedPillMeters`, `DistributionsTab`, `ComparisonsTab` directly to reactive `PaletteContext` tokens | Works (`e2e_global_controls.mjs`) |
| Custom palette builder & persistence | Add/remove/reorder hex colors with picker & validation, edit/delete/restore defaults, persist per user | Only hue slider existed; no `/auth/preferences` endpoint; Postgres missing `users.preferences_json` column (`PRAGMA` failed on Postgres) | Added `GET/PUT /auth/preferences`, dialect-agnostic SQLAlchemy `inspect()` migration, full custom palette CRUD in `PalettePopover.jsx` & `PaletteContext.jsx` | Works (`test_global_controls_phase9.py`, `e2e_global_controls.mjs`) |
| Chart surface (`Auto` / `Always dark`) | Darken all chart containers while keeping light page shell intact | Only `.hyper-card` had dark vars, leaving Share card light | Added `data-chart-surface="card"` + deduplicated `.chart-always-dark` CSS vars in `index.css` | Works (`e2e_global_controls.mjs`) |
| Global Filter Builder (`AND` / `OR`) | Type-specific operators, multi-condition `AND`/`OR` logic, validation, chips, matching backend CSV export | Drawer had partial operators; backend `_eval_condition_mask` lacked full operators & `export` payload format mismatch | Added full operators (`in`, `not_in`, `equals`, `not_equals`, `contains`, `not_contains`, `starts_with`, `ends_with`, numeric `=/!=/</>`, `between`, date ops, `is_true/is_false/is_null/is_not_null`), inline validation, SQL-consistent `notna()` masking | Works (`test_global_controls_phase9.py`, `e2e_global_controls.mjs`) |
| Export CSV / JSON / PNG / Copy link | Filtered CSV row count match, clean JSON snapshot, full visible dashboard PNG canvas export, clipboard link | CSV ignored drawer conditions; PNG only captured first `.recharts-surface`; Copy link had no error handling | Unified `POST /datasets/{id}/export` with `X-Filtered-Row-Count`, created `exportDashboardPng.js` full-dashboard compositor, added explicit toast after real outcome | Works (`test_global_controls_phase9.py`, `e2e_global_controls.mjs`) |
| Refresh button (`R`) | Invalidate backend & client cache (`?refresh=true`), guard concurrent clicks, preserve data on fail | No `?refresh=true` server cache bypass or concurrency lock; errors wiped prior UI state | Added `?refresh=true` cache invalidation on `/profile` & `/advanced-eda`, `refreshing` lock, preserved previous data on error | Works (`test_global_controls_phase9.py`, `e2e_global_controls.mjs`) |
| Keyboard shortcuts (`?` modal) | `Cmd/Ctrl+K`, `/`, `Cmd/Ctrl+Shift+U`, `Cmd/Ctrl+E`, `Cmd/Ctrl+Shift+F`, `F`, `P`, `R`, `1-7`, `?`, `Esc`; ignored in inputs | Duplicate `keydown` listeners; missing `Cmd/Ctrl+Shift+U/F/E`; `P` & `R` missing from modal legend | Consolidated single `keydown` listener with input/textarea/select guard + OS-aware `ShortcutSheetModal.jsx` | Works (`e2e_global_controls.mjs`) |
| Relationships Scatter & Cross-Tab | Render bivariate scatter points, Group By, Size By `ZAxis`, OLS trendline, and Cross-Tabulation contingency matrix | Scatter read `scatterData?.points` instead of `data_points` (rendering blank axes); Cross-Tab read top-level `crossData.columns` instead of `summary.cols` | Wired `scatterData?.data_points \|\| scatterData?.points`, `ZAxis`, OLS `ReferenceLine`, `summary.cols/rows/matrix`, and reactive `usePalette()` tokens | Works (`e2e_global_controls.mjs`) |
| Y-axis tick clipping (`.00.0M`) | Large numeric labels never clip on vertical bar charts | `YAxis width={52}` clipped large formatted tick labels | Increased vertical `GradientBarChart` `YAxis width={64}` | Works (`GradientBarChart.jsx`) |
