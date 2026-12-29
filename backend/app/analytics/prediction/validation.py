import logging
from typing import List, Optional, Tuple
import numpy as np
from sklearn.model_selection import KFold, StratifiedKFold

logger = logging.getLogger(__name__)


def get_regression_cv_splits(
    n_samples: int,
    n_splits: int = 5,
    random_state: int = 42
) -> Tuple[List[Tuple[np.ndarray, np.ndarray]], List[str]]:
    """
    Constructs cross-validation splits for tabular regression.
    Adapts fold count conservatively when sample size is small.
    Returns (splits_list, warnings).
    """
    warnings: List[str] = []

    if n_samples < 10:
        # Minimal train/test split (70/30)
        split_point = max(1, int(n_samples * 0.7))
        train_idx = np.arange(split_point)
        val_idx = np.arange(split_point, n_samples)
        warnings.append(f"Sample size ({n_samples}) is very small; using single 70/30 train/val split instead of K-Fold.")
        return [(train_idx, val_idx)], warnings

    # Adaptive fold count
    actual_splits = n_splits
    if n_samples < 20:
        actual_splits = 2
        warnings.append(f"Sample size ({n_samples}) requires reduced 2-fold cross-validation.")
    elif n_samples < 40 and n_splits > 3:
        actual_splits = 3
        warnings.append(f"Sample size ({n_samples}) requires reduced 3-fold cross-validation.")

    kf = KFold(n_splits=actual_splits, shuffle=True, random_state=random_state)
    splits = list(kf.split(np.zeros(n_samples)))
    return splits, warnings


def get_classification_cv_splits(
    y: np.ndarray,
    n_splits: int = 5,
    random_state: int = 42
) -> Tuple[List[Tuple[np.ndarray, np.ndarray]], List[str]]:
    """
    Constructs cross-validation splits for tabular classification.
    Enforces stratified cross-validation when class support permits.
    Gracefully degrades with explicit warnings when minority classes are underpowered.
    Returns (splits_list, warnings).
    """
    warnings: List[str] = []
    n_samples = len(y)

    if n_samples < 10:
        split_point = max(1, int(n_samples * 0.7))
        train_idx = np.arange(split_point)
        val_idx = np.arange(split_point, n_samples)
        warnings.append(f"Sample size ({n_samples}) is very small; using single train/val split.")
        return [(train_idx, val_idx)], warnings

    # Count class frequencies
    classes, counts = np.unique(y, return_counts=True)
    min_count = int(np.min(counts))

    if min_count < 2:
        # Singleton class present: StratifiedKFold cannot guarantee all folds have each class
        # Fallback to standard KFold with clear warning
        warnings.append(
            f"At least one class has only {min_count} observation(s); "
            f"stratified cross-validation is impossible. Using unstratified K-Fold."
        )
        actual_splits = min(n_splits, max(2, n_samples // 5))
        kf = KFold(n_splits=actual_splits, shuffle=True, random_state=random_state)
        return list(kf.split(y)), warnings

    # Determine allowable stratified folds
    actual_splits = min(n_splits, min_count)
    if actual_splits < n_splits:
        warnings.append(
            f"Minority class support ({min_count}) is smaller than requested folds ({n_splits}); "
            f"adjusted to {actual_splits}-fold Stratified cross-validation."
        )

    skf = StratifiedKFold(n_splits=actual_splits, shuffle=True, random_state=random_state)
    return list(skf.split(np.zeros(n_samples), y)), warnings


def get_walk_forward_temporal_splits(
    n_samples: int,
    horizon: int,
    n_folds: int = 3,
    min_train_size: Optional[int] = None
) -> Tuple[List[Tuple[np.ndarray, np.ndarray]], List[str]]:
    """
    Constructs chronological walk-forward backtesting splits (expanding origin).
    Random shuffling is strictly prohibited.
    Guarantees that training windows strictly precede evaluation horizons with zero future leakage.
    Returns (splits_list, warnings).
    """
    warnings: List[str] = []

    if horizon < 1:
        horizon = 1

    # Check minimum history requirements
    min_train = min_train_size or max(horizon * 2, 10)
    total_required = min_train + (n_folds * horizon)

    actual_folds = n_folds
    if n_samples < total_required:
        # Calculate maximum possible folds with at least min_train
        available_eval = n_samples - min_train
        max_possible_folds = max(1, available_eval // horizon)
        if max_possible_folds < n_folds:
            actual_folds = max_possible_folds
            warnings.append(
                f"History length ({n_samples}) cannot support {n_folds} folds with horizon={horizon} "
                f"and min_train={min_train}; reduced to {actual_folds} walk-forward fold(s)."
            )

    splits: List[Tuple[np.ndarray, np.ndarray]] = []
    for k in range(actual_folds):
        # Earliest fold to latest fold
        # fold index: 0 is earliest eval window, actual_folds - 1 is latest eval window
        val_end = n_samples - ((actual_folds - 1 - k) * horizon)
        val_start = val_end - horizon
        train_end = val_start

        train_idx = np.arange(0, train_end)
        val_idx = np.arange(val_start, val_end)

        splits.append((train_idx, val_idx))

    return splits, warnings

