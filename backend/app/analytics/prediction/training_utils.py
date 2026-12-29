import math
import time
from contextlib import contextmanager
from typing import Any, Dict, Generator, List, Optional, Tuple
import numpy as np
import pandas as pd

DEFAULT_RANDOM_STATE = 42
MAX_TRAIN_ROWS = 50_000
DEFAULT_N_ESTIMATORS = 100
DEFAULT_MAX_DEPTH = 6


def safe_float(val: Any, decimals: int = 4) -> Optional[float]:
    """
    Converts a value to finite float or None, ensuring RFC 8259 compliance.
    """
    if val is None:
        return None
    try:
        f_val = float(val)
        if math.isnan(f_val) or math.isinf(f_val):
            return None
        return round(f_val, decimals)
    except (TypeError, ValueError):
        return None


def bound_dataset_rows(
    df: pd.DataFrame,
    max_rows: int = MAX_TRAIN_ROWS,
    random_state: int = DEFAULT_RANDOM_STATE,
    is_time_series: bool = False
) -> Tuple[pd.DataFrame, bool]:
    """
    Safely bounds training rows to prevent excessive memory/CPU exhaustion.
    For time series, keeps the most recent contiguous observations.
    For tabular, performs a deterministic sample with fixed seed.
    Returns (bounded_df, was_truncated).
    """
    if len(df) <= max_rows:
        return df, False

    if is_time_series:
        # Keep most recent chronological window
        return df.iloc[-max_rows:].copy(), True
    else:
        # Uniform random sample with fixed seed
        sampled = df.sample(n=max_rows, random_state=random_state).sort_index().copy()
        return sampled, True


@contextmanager
def execution_timer() -> Generator[Dict[str, float], None, None]:
    """
    Context manager measuring elapsed execution time in seconds.
    """
    timing_info: Dict[str, float] = {"elapsed": 0.0}
    start = time.perf_counter()
    try:
        yield timing_info
    finally:
        timing_info["elapsed"] = round(time.perf_counter() - start, 4)


def format_confusion_matrix(
    cm_array: np.ndarray,
    labels: List[Any]
) -> Dict[str, Any]:
    """
    Converts a scikit-learn confusion matrix to a JSON-safe structured representation.
    """
    str_labels = [str(l) for l in labels]
    matrix_list = []
    for row in cm_array:
        matrix_list.append([int(val) for val in row])

    return {
        "labels": str_labels,
        "matrix": matrix_list
    }

