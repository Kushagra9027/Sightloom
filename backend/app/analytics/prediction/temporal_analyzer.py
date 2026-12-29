from typing import List, Optional, Tuple
import pandas as pd

from app.schemas.prediction import TemporalDiagnostics


def infer_plausible_frequency(median_seconds: float) -> Tuple[Optional[str], float]:
    """
    Maps median time intervals in seconds to standard calendar frequencies and expected interval.
    Returns: (frequency_label, expected_seconds)
    """
    if median_seconds < 1800:
        return "minute", 60.0
    elif 1800 <= median_seconds < 14400:  # ~1 to 4 hours
        return "hour", 3600.0
    elif 50000 <= median_seconds < 130000:  # ~1 day (86,400s)
        return "day", 86400.0
    elif 400000 <= median_seconds < 800000:  # ~1 week (604,800s)
        return "week", 604800.0
    elif 2000000 <= median_seconds < 3200000:  # ~1 month (2.628e6s)
        return "month", 2628000.0
    elif 7000000 <= median_seconds < 9000000:  # ~1 quarter (7.884e6s)
        return "quarter", 7884000.0
    elif 28000000 <= median_seconds < 35000000:  # ~1 year (3.154e7s)
        return "year", 31536000.0
    return None, median_seconds


def analyze_temporal_structure(
    df: pd.DataFrame,
    time_column: str
) -> TemporalDiagnostics:
    """
    Robust temporal analyzer evaluating timestamps for:
    - Timezone awareness / normalization
    - Chronological continuity and frequency inference
    - Sampling regularity vs. event-based burstiness
    - Missing time periods without synthetic data fabrication
    - Non-destructive aggregation recommendations
    """
    warnings: List[str] = []

    if time_column not in df.columns:
        return TemporalDiagnostics(
            time_column=time_column,
            is_valid_temporal=False,
            total_observations=len(df),
            parsed_success_rate=0.0,
            duplicate_timestamps_count=0,
            has_duplicates=False,
            regularity_score=0.0,
            is_irregular=True,
            suitability_warnings=[f"Column '{time_column}' not found in dataset."]
        )

    series = df[time_column]
    total_obs = len(series)

    # 1. Parse timestamps safely with UTC normalization to handle tz-aware and naive strings
    try:
        dt_parsed = pd.to_datetime(series, errors="coerce", utc=True)
    except Exception as e:
        return TemporalDiagnostics(
            time_column=time_column,
            is_valid_temporal=False,
            total_observations=total_obs,
            parsed_success_rate=0.0,
            duplicate_timestamps_count=0,
            has_duplicates=False,
            regularity_score=0.0,
            is_irregular=True,
            suitability_warnings=[f"Failed to parse timestamps in '{time_column}': {str(e)}"]
        )

    valid_mask = dt_parsed.notna()
    valid_count = int(valid_mask.sum())
    parse_rate = round(valid_count / total_obs, 4) if total_obs > 0 else 0.0

    if valid_count < 5 or parse_rate < 0.50:
        return TemporalDiagnostics(
            time_column=time_column,
            is_valid_temporal=False,
            total_observations=total_obs,
            parsed_success_rate=parse_rate,
            duplicate_timestamps_count=0,
            has_duplicates=False,
            regularity_score=0.0,
            is_irregular=True,
            suitability_warnings=[
                f"Insufficient valid timestamps in '{time_column}' ({parse_rate*100:.1f}% parsed successfully)."
            ]
        )

    valid_dt = dt_parsed[valid_mask]

    # 2. Duplicate timestamp inspection
    dup_count = int(valid_dt.duplicated().sum())
    has_duplicates = dup_count > 0

    if has_duplicates:
        dup_pct = round(dup_count / valid_count * 100, 2)
        warnings.append(
            f"Detected {dup_count:,} duplicate timestamps ({dup_pct}%). "
            "Classical time-series forecasting requires distinct chronological time steps."
        )

    # 3. Sort chronologically and evaluate continuity
    unique_dt = valid_dt.drop_duplicates().sort_values()
    start_dt = unique_dt.iloc[0]
    end_dt = unique_dt.iloc[-1]
    span_seconds = (end_dt - start_dt).total_seconds()
    span_days = round(span_seconds / 86400.0, 2)

    start_iso = start_dt.strftime("%Y-%m-%d %H:%M:%S") if start_dt else None
    end_iso = end_dt.strftime("%Y-%m-%d %H:%M:%S") if end_dt else None

    # 4. Frequency & Regularity calculation
    detected_freq = None
    regularity_score = 1.0
    is_irregular = False
    expected_periods = len(unique_dt)
    missing_periods = 0
    is_event_series = False

    if len(unique_dt) >= 3 and span_seconds > 0:
        diffs = unique_dt.diff().dropna()
        diff_secs = diffs.dt.total_seconds()
        median_sec = float(diff_secs.median())

        detected_freq, expected_sec = infer_plausible_frequency(median_sec)

        if expected_sec > 0:
            # Measure regularity: percentage of intervals within 20% of expected interval
            # For months, tolerate 28-31 days
            if detected_freq == "month":
                within_tol = diff_secs.apply(lambda s: 27 * 86400 <= s <= 32 * 86400)
            elif detected_freq == "year":
                within_tol = diff_secs.apply(lambda s: 360 * 86400 <= s <= 370 * 86400)
            else:
                tol_lower = expected_sec * 0.80
                tol_upper = expected_sec * 1.20
                within_tol = diff_secs.apply(lambda s: tol_lower <= s <= tol_upper)

            regularity_score = round(float(within_tol.mean()), 4)

            # Expected periods count over span
            expected_periods = max(len(unique_dt), int(round(span_seconds / expected_sec)) + 1)
            missing_periods = max(0, expected_periods - len(unique_dt))

        # Check irregularity & event series characteristics
        if regularity_score < 0.75:
            is_irregular = True
            warnings.append(
                f"Sampling intervals are irregular (regularity score: {regularity_score*100:.1f}%). "
                f"Intervals vary significantly around the median step of {detected_freq or 'unknown'}."
            )

        if (dup_count / valid_count > 0.15) or (regularity_score < 0.50 and diff_secs.std() > median_sec):
            is_event_series = True
            warnings.append(
                "Timestamps exhibit event-based characteristics (bursty observations or repeated timestamps) "
                "rather than regular periodic measurements."
            )

    # 5. Non-destructive aggregation recommendations
    recommended_agg = None
    if has_duplicates or is_irregular or is_event_series:
        target_unit = detected_freq if detected_freq in ("day", "week", "month") else "day"
        recommended_agg = (
            f"Recommend resampling and aggregating observations to regular {target_unit} intervals "
            f"(using SUM or MEAN) to resolve duplicate timestamps and fill missing gaps before modeling."
        )

    is_valid_temporal = parse_rate >= 0.80 and len(unique_dt) >= 5

    return TemporalDiagnostics(
        time_column=time_column,
        is_valid_temporal=is_valid_temporal,
        total_observations=total_obs,
        parsed_success_rate=parse_rate,
        duplicate_timestamps_count=dup_count,
        has_duplicates=has_duplicates,
        detected_frequency=detected_freq,
        regularity_score=regularity_score,
        is_irregular=is_irregular,
        start_date=start_iso,
        end_date=end_iso,
        span_days=span_days,
        expected_periods_count=expected_periods,
        missing_periods_count=missing_periods,
        is_event_series=is_event_series,
        recommended_aggregation=recommended_agg,
        suitability_warnings=warnings
    )

