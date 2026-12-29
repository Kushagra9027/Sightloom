"""
Adaptive Analysis Depth & Execution Budget Calculator (Phase 8).
Determines safe analysis counts, sampling strategies, and multivariate gates
based on dataset size, width, semantic mix, and complexity.
"""

from typing import Optional, Tuple
import pandas as pd

from app.schemas.intelligence import ExecutionBudget


SAMPLING_THRESHOLD_ROWS = 50_000
MAX_SAMPLE_ROWS = 25_000


def compute_execution_budget(
    row_count: int,
    col_count: int,
    numeric_count: int = 0,
    categorical_count: int = 0,
    temporal_count: int = 0,
) -> ExecutionBudget:
    """Computes a validated analytical execution budget from dataset shape."""
    if row_count <= 0 or col_count <= 0:
        return ExecutionBudget(
            total_rows=max(0, row_count),
            total_columns=max(0, col_count),
            complexity_tier="minimal",
            max_analyses=0,
            max_kpis=1,
            max_charts=0,
            sampling_applied=False,
            allow_multivariate_advanced=False,
            max_scatter_points=0,
            max_matrix_columns=0,
            timeout_seconds=5.0,
        )

    if row_count < 15 or col_count < 2:
        return ExecutionBudget(
            total_rows=row_count,
            total_columns=col_count,
            complexity_tier="minimal",
            max_analyses=4,
            max_kpis=min(3, col_count + 1),
            max_charts=2,
            sampling_applied=False,
            allow_multivariate_advanced=False,
            max_scatter_points=min(row_count, 500),
            max_matrix_columns=min(col_count, 10),
            timeout_seconds=8.0,
        )

    sampling_applied = row_count > SAMPLING_THRESHOLD_ROWS
    sample_size = MAX_SAMPLE_ROWS if sampling_applied else None
    sampling_reason = (
        f"Dataset has {row_count:,} rows (> {SAMPLING_THRESHOLD_ROWS:,}); expensive pairwise, "
        f"scatter, and multivariate analyses operate on a deterministic {MAX_SAMPLE_ROWS:,}-row sample "
        f"while headline row/column counts remain exact."
        if sampling_applied
        else None
    )

    if col_count > 60 or row_count > 200_000:
        tier = "heavy"
        max_analyses = 7
        max_matrix_cols = 14
        timeout = 20.0
    elif col_count <= 5 and row_count <= 1_000:
        tier = "lightweight"
        max_analyses = 6
        max_matrix_cols = col_count
        timeout = 10.0
    else:
        tier = "standard"
        max_analyses = 9
        max_matrix_cols = min(col_count, 18)
        timeout = 15.0

    allow_multivariate = row_count >= 25 and numeric_count >= 2

    return ExecutionBudget(
        total_rows=row_count,
        total_columns=col_count,
        complexity_tier=tier,
        max_analyses=max_analyses,
        max_kpis=5 if numeric_count >= 2 else 4,
        max_charts=5 if (numeric_count + categorical_count + temporal_count) >= 3 else 3,
        sampling_applied=sampling_applied,
        sample_size=sample_size,
        sampling_reason=sampling_reason,
        allow_multivariate_advanced=allow_multivariate,
        max_scatter_points=500,
        max_matrix_columns=max_matrix_cols,
        timeout_seconds=timeout,
    )


def get_working_dataframe(df: pd.DataFrame, budget: ExecutionBudget, seed: int = 42) -> Tuple[pd.DataFrame, bool]:
    """
    Returns (working_df, is_sampled). Full DataFrame is returned when within budget;
    deterministic fixed-seed sample when dataset exceeds SAMPLING_THRESHOLD_ROWS.
    """
    if budget.sampling_applied and budget.sample_size and len(df) > budget.sample_size:
        return df.sample(n=budget.sample_size, random_state=seed).sort_index(), True
    return df, False
