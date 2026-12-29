import logging
import math
from typing import List, Optional, Tuple, Union
import numpy as np

from app.analytics.prediction.training_utils import safe_float
from app.schemas.prediction import PredictionIntervalDiagnostics

logger = logging.getLogger(__name__)


def compute_conformal_prediction_intervals(
    y_true_calibration: Union[np.ndarray, List[float]],
    y_pred_calibration: Union[np.ndarray, List[float]],
    target_coverage_levels: Tuple[float, float] = (0.80, 0.95)
) -> PredictionIntervalDiagnostics:
    """
    Computes split-conformal prediction interval diagnostics from held-out calibration residuals.
    
    CRITICAL UNCERTAINTY SAFEGUARDS:
    - Residuals must come STRICTLY from held-out validation or calibration observations.
    - Uses finite-sample conformal adjustment: quantile level = ceil((n+1)*(1-alpha)) / n.
    - Warns when calibration sample size is small (<20) or uninformative.
    - Validates that lower bound <= point prediction <= upper bound (half-width >= 0).
    """
    y_t = np.asarray(y_true_calibration, dtype=float)
    y_p = np.asarray(y_pred_calibration, dtype=float)

    mask = np.isfinite(y_t) & np.isfinite(y_p)
    y_t = y_t[mask]
    y_p = y_p[mask]

    n = len(y_t)
    warnings: List[str] = []

    if n < 5:
        return PredictionIntervalDiagnostics(
            method="split_conformal",
            coverage_80_half_width=None,
            coverage_95_half_width=None,
            calibration_sample_size=n,
            is_statistically_sound=False,
            warnings=[f"Insufficient calibration samples (n={n}); at least 5 observations required for conformal intervals."]
        )

    if n < 20:
        warnings.append(f"Small calibration sample (n={n}); nominal coverage guarantees are approximate.")

    # Compute absolute non-conformity residuals
    abs_residuals = np.abs(y_t - y_p)

    def _get_conformal_quantile(coverage: float) -> Optional[float]:
        alpha = 1.0 - coverage
        # Exact finite-sample conformal quantile index
        q_level = min(1.0, math.ceil((n + 1) * (1.0 - alpha)) / float(n))
        try:
            q_val = float(np.quantile(abs_residuals, q_level, method="higher"))
            return safe_float(max(0.0, q_val))
        except Exception:
            return None

    hw_80 = _get_conformal_quantile(target_coverage_levels[0])
    hw_95 = _get_conformal_quantile(target_coverage_levels[1])

    # Validate interval ordering (95% interval half-width must be >= 80% interval half-width)
    if hw_80 is not None and hw_95 is not None and hw_95 < hw_80:
        hw_95 = hw_80

    return PredictionIntervalDiagnostics(
        method="split_conformal",
        coverage_80_half_width=hw_80,
        coverage_95_half_width=hw_95,
        calibration_sample_size=n,
        is_statistically_sound=(hw_80 is not None and hw_95 is not None and n >= 10),
        warnings=warnings
    )


def compute_time_series_uncertainty_diagnostics(
    residuals_by_fold: List[np.ndarray],
    target_coverage_levels: Tuple[float, float] = (0.80, 0.95)
) -> PredictionIntervalDiagnostics:
    """
    Computes time-series forecast uncertainty diagnostics using out-of-sample backtesting residuals.
    """
    all_residuals = []
    for r in residuals_by_fold:
        r_arr = np.asarray(r, dtype=float)
        all_residuals.extend(r_arr[np.isfinite(r_arr)].tolist())

    n = len(all_residuals)
    warnings: List[str] = []

    if n < 3:
        return PredictionIntervalDiagnostics(
            method="empirical_walk_forward_residuals",
            coverage_80_half_width=None,
            coverage_95_half_width=None,
            calibration_sample_size=n,
            is_statistically_sound=False,
            warnings=[f"Insufficient walk-forward evaluation observations (n={n}) to compute forecast uncertainty."]
        )

    abs_residuals = np.abs(np.array(all_residuals))
    rmse = float(np.sqrt(np.mean(abs_residuals ** 2)))

    # Use empirical quantiles if n >= 15, otherwise Gaussian multiplier (z_0.80=1.282, z_0.95=1.960)
    if n >= 15:
        hw_80 = safe_float(float(np.quantile(abs_residuals, 0.80)))
        hw_95 = safe_float(float(np.quantile(abs_residuals, 0.95)))
    else:
        hw_80 = safe_float(1.282 * rmse)
        hw_95 = safe_float(1.960 * rmse)
        warnings.append(f"Small residual sample (n={n}); using Gaussian approximation for prediction intervals.")

    if hw_80 is not None and hw_95 is not None and hw_95 < hw_80:
        hw_95 = hw_80

    return PredictionIntervalDiagnostics(
        method="empirical_walk_forward_residuals",
        coverage_80_half_width=hw_80,
        coverage_95_half_width=hw_95,
        calibration_sample_size=n,
        is_statistically_sound=(hw_80 is not None and hw_95 is not None and n >= 10),
        warnings=warnings
    )


def apply_prediction_bounds(
    y_pred: np.ndarray,
    half_width: Optional[float],
    min_bound: Optional[float] = None,
    max_bound: Optional[float] = None
) -> Tuple[np.ndarray, np.ndarray]:
    """
    Applies symmetric half-width bounds around point predictions, ensuring:
    lower <= point <= upper, and clamping to physical min/max bounds if provided.
    """
    if half_width is None or half_width < 0:
        return y_pred.copy(), y_pred.copy()

    lower = y_pred - half_width
    upper = y_pred + half_width

    if min_bound is not None:
        lower = np.maximum(lower, min_bound)
    if max_bound is not None:
        upper = np.minimum(upper, max_bound)

    return lower, upper

