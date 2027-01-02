"""Shared, deterministic date parsing helper for Sightloom analytics.

Detects a column's date format (ISO, epoch, unambiguous D/M/Y vs M/D/Y) ONCE
across the column so profiling, exploration filters, trends, chat, and
predictions agree on every single row.
"""
from __future__ import annotations

import re
import warnings
from typing import Optional, Tuple

import pandas as pd

from app.analytics.profiling_config import INGESTION_CONFIG

# Matches numeric slash/dash/dot dates like 01/02/2025 or 13-02-2025
_AMBIGUOUS_DMY_RE = re.compile(
    r"^\s*(\d{1,2})\s*([/\-.])\s*(\d{1,2})\s*\2\s*(\d{2,4})(?:\s+.*)?$"
)


def _infer_dayfirst_from_values(str_values: pd.Series) -> Optional[bool]:
    """Inspect all sampled values for a column and decide dayfirst unambiguously.

    Returns:
      - True if any first component > 12 (and none > 12 in second component).
      - False if any second component > 12 (and none > 12 in first component).
      - None if ambiguous or conflicting.
    """
    sample = str_values.dropna().astype(str).str.strip()
    if sample.empty:
        return None
    if len(sample) > 5000:
        sample = sample.iloc[:5000]

    first_gt_12 = False
    second_gt_12 = False
    matched_any = False

    for val in sample:
        m = _AMBIGUOUS_DMY_RE.match(val)
        if not m:
            continue
        matched_any = True
        a = int(m.group(1))
        b = int(m.group(3))
        if a > 12 and a <= 31:
            first_gt_12 = True
        if b > 12 and b <= 31:
            second_gt_12 = True
        if first_gt_12 and second_gt_12:
            # Mixed / corrupted column
            return None

    if not matched_any:
        return None
    if first_gt_12 and not second_gt_12:
        return True
    if second_gt_12 and not first_gt_12:
        return False
    return None


def parse_dates_smart(series: pd.Series) -> Tuple[pd.Series, Optional[str]]:
    """Parse a pandas Series into datetimes using consistent column-level format detection.

    Returns ``(parsed_series, detected_format_label)``.
    """
    non_null = series.dropna()
    if non_null.empty:
        return pd.to_datetime(series, errors="coerce"), None

    # Already datetime dtype
    if pd.api.types.is_datetime64_any_dtype(series):
        return pd.to_datetime(series, errors="coerce"), "datetime64"

    # Numeric epoch timestamps (plausible 1990-2050 range)
    if pd.api.types.is_numeric_dtype(non_null):
        s_min, s_max = float(non_null.min()), float(non_null.max())
        if 631_152_000 <= s_min and s_max <= 2_524_608_000:
            return pd.to_datetime(series, unit="s", errors="coerce"), "epoch_s"
        if 631_152_000_000 <= s_min and s_max <= 2_524_608_000_000:
            return pd.to_datetime(series, unit="ms", errors="coerce"), "epoch_ms"
        return pd.Series(pd.NaT, index=series.index), None

    str_s = non_null.astype(str).str.strip()
    str_s = str_s[str_s != ""]
    if str_s.empty:
        return pd.Series(pd.NaT, index=series.index), None

    # Fast rejection: skip text columns (names, reviews, cities) before invoking dateutil.
    # Avoids 100s+ stalls on large datasets where every string column fell into pd.to_datetime.
    quick_sample = str_s.head(50)
    if float(quick_sample.str.contains(r"\d", regex=True).mean()) < 0.5:
        return pd.Series(pd.NaT, index=series.index), None
    if float(quick_sample.str.contains(r"[-/.:]", regex=True).mean()) < 0.4 and float(
        quick_sample.str.contains(r"[A-Za-z]{3,}", regex=True).mean()
    ) < 0.4:
        return pd.Series(pd.NaT, index=series.index), None

    # 1. Inspect the whole column (up to 5,000 rows) for >12 day/month evidence
    inferred_dayfirst = _infer_dayfirst_from_values(str_s)

    # 2. If unambiguous dayfirst/monthfirst evidence exists, respect it directly
    if inferred_dayfirst is not None:
        preferred_formats = (
            ("%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y", "%d/%m/%y", "%d-%m-%y")
            if inferred_dayfirst
            else ("%m/%d/%Y", "%m-%d/%Y", "%m.%d/%Y", "%m/%d/%y", "%m-%d/%y")
        )
        sample_head = str_s.head(200)
        for fmt in preferred_formats:
            try:
                attempt = pd.to_datetime(sample_head, format=fmt, errors="coerce")
                if float(attempt.notna().mean()) >= 0.90:
                    full = pd.to_datetime(series.astype(str).str.strip(), format=fmt, errors="coerce")
                    return full, fmt
            except Exception:
                continue

        full = pd.to_datetime(series, errors="coerce", dayfirst=inferred_dayfirst)
        if float(full.notna().mean()) >= 0.60:
            return full, ("dayfirst" if inferred_dayfirst else "monthfirst")

    # 3. Try ISO and non-ambiguous explicit formats (require high match rate)
    sample_head = str_s.head(200)
    for fmt in INGESTION_CONFIG["date_formats"]:
        # Skip ambiguous %m/%d or %d/%m formats when we haven't disambiguated
        if "%d" in fmt and "%m" in fmt and not fmt.startswith("%Y"):
            continue
        try:
            attempt = pd.to_datetime(sample_head, format=fmt, errors="coerce")
            if float(attempt.notna().mean()) >= 0.90:
                full = pd.to_datetime(series.astype(str).str.strip(), format=fmt, errors="coerce")
                return full, fmt
        except Exception:
            continue

    # 4. Fallback: pre-probe a small 25-row sample cleanly to reject non-dates fast
    probe = str_s.head(25)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        p_probe = pd.to_datetime(probe, errors="coerce", dayfirst=False)
        if float(p_probe.notna().mean()) < 0.45:
            p_probe_dmy = pd.to_datetime(probe, errors="coerce", dayfirst=True)
            if float(p_probe_dmy.notna().mean()) < 0.45:
                return pd.Series(pd.NaT, index=series.index), None

        # Compare dayfirst=False vs dayfirst=True across a larger sample (up to 500)
        sample_eval = str_s.head(500)
        p_mdy = pd.to_datetime(sample_eval, errors="coerce", dayfirst=False)
        p_dmy = pd.to_datetime(sample_eval, errors="coerce", dayfirst=True)
        r_mdy = float(p_mdy.notna().mean())
        r_dmy = float(p_dmy.notna().mean())

        use_dayfirst = r_dmy > r_mdy
        best_ratio = max(r_mdy, r_dmy)
        if best_ratio >= 0.75:
            full = pd.to_datetime(series, errors="coerce", dayfirst=use_dayfirst)
            return full, ("dayfirst" if use_dayfirst else "monthfirst")

    return pd.Series(pd.NaT, index=series.index), None
