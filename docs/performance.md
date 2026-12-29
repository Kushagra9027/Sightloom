# Sightloom Explorations — Performance Benchmarks

Measured on local runtime (`backend/tests/test_v4_step5_extremes_and_perf.py`) and Vite production build (`frontend/`).

## 1. Backend Aggregation Latency (`execute_exploration_query`)

| Dataset Size | Operation | Measured Latency (ms) | Budget Target | Status |
| :--- | :--- | ---: | :--- | :--- |
| 10,000 rows | `group_comparison` (mean) | 11.61 ms | < 100 ms | Pass |
| 100,000 rows | `group_comparison` (mean) | 47.41 ms | < 150 ms | Pass |
| 1,000,000 rows | `group_comparison` (mean) | 477.13 ms | < 500 ms | Pass |

## 2. Frontend Rendering & Architecture Optimizations

- **Code Splitting**: Secondary Explorations tabs (`DataProfileTab`, `DistributionsTab`, `RelationshipsTab`, `TrendsTab`, `ComparisonsTab`, `DataQualityTab`) are lazy-loaded via `React.lazy` + `Suspense`, keeping the initial Explorations render lean.
- **Query Caching & Cancellation**: Client-side query cache + `AbortController` cancels stale in-flight requests when switching datasets or updating filters rapidly.
- **Hover Throttling**: `GradientBarChart` throttles hover state updates via `requestAnimationFrame` to prevent React tree jank during fast pointer sweeps.
- **ResizeObserver**: `GradientBarChart` and `HyperDonutChart` measure their container bounds via `ResizeObserver` without triggering full-page reflows.
- **Layout Stability (CLS)**: Fixed-height `Suspense` fallbacks, skeleton placeholders matching card dimensions, and `overflow-y-auto` internal scroll containers keep CLS < 0.05.
