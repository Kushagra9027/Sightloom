"""
General, configuration-driven ingestion & header detection for Sightloom.

Supports:
- CSV / TSV (auto-detect delimiter, encoding, quotechar, decimal & thousands separators,
  BOM, trailing delimiters, ragged rows)
- XLSX / XLS (multi-sheet enumeration + sheet selector, multi-row/title-block header detection)
- JSON (records, columns, or nested arrays)
- Parquet

Also manages per-dataset persisted overrides (column renames, header toggle,
missing-value tokens, role overrides, selected sheet) without altering raw files on disk.
"""

import csv
import io
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple, Union

import numpy as np
import pandas as pd

from app.analytics.profiling_config import HEADER_DETECTION_CONFIG, INGESTION_CONFIG
from app.core.config import settings


# =============================================================================
# PER-DATASET OVERRIDE PERSISTENCE (Sidecar JSON)
# =============================================================================

def _overrides_dir() -> Path:
    base = Path(settings.STORAGE_DIR).resolve().parent / "metadata"
    base.mkdir(parents=True, exist_ok=True)
    return base


def _overrides_path(dataset_id: Union[int, str]) -> Path:
    return _overrides_dir() / f"dataset_{dataset_id}_overrides.json"


def load_dataset_overrides(dataset_id: Union[int, str]) -> Dict[str, Any]:
    path = _overrides_path(dataset_id)
    if not path.exists():
        return {}
    try:
        with path.open("r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_dataset_overrides(dataset_id: Union[int, str], patch: Dict[str, Any]) -> Dict[str, Any]:
    current = load_dataset_overrides(dataset_id)
    for k, v in patch.items():
        if v is None:
            current.pop(k, None)
        elif k in ("column_renames", "role_overrides") and isinstance(v, dict):
            merged = dict(current.get(k) or {})
            for sub_k, sub_v in v.items():
                if sub_v is None or sub_v == "":
                    merged.pop(sub_k, None)
                else:
                    merged[sub_k] = sub_v
            current[k] = merged
        else:
            current[k] = v
    path = _overrides_path(dataset_id)
    with path.open("w", encoding="utf-8") as f:
        json.dump(current, f, indent=2)
    return current


# =============================================================================
# HEADER SANITIZATION & DEDUPLICATION
# =============================================================================

def sanitize_and_deduplicate_headers(raw_headers: List[Any]) -> List[str]:
    """
    Ensures every column has a non-empty, unique raw name.
    Blank names become col_1...col_N; duplicates become name, name_2, name_3...
    """
    seen: Dict[str, int] = {}
    result: List[str] = []
    for idx, h in enumerate(raw_headers):
        s = "" if h is None or (isinstance(h, float) and np.isnan(h)) else str(h).lstrip("\ufeff").strip()
        # Treat pandas default 'Unnamed: X' as blank
        if not s or s.startswith("Unnamed:"):
            s = f"col_{idx + 1}"
        if s in seen:
            seen[s] += 1
            unique_name = f"{s}_{seen[s]}"
            while unique_name in seen:
                seen[s] += 1
                unique_name = f"{s}_{seen[s]}"
            seen[unique_name] = 1
            result.append(unique_name)
        else:
            seen[s] = 1
            result.append(s)
    return result


# =============================================================================
# GENERAL HEADER DETECTION
# =============================================================================

_NUMERIC_RE = re.compile(r"^[+-]?(\d[\d\s.,]*|\.\d+)$")
_DATE_RE = re.compile(
    r"^\d{4}[-/.]\d{1,2}[-/.]\d{1,2}"
    r"|^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}"
    r"|^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}"
)


def _cell_kind(val: Any) -> str:
    """Classifies a raw cell string as 'empty', 'numeric', 'date', or 'text'."""
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return "empty"
    s = str(val).strip()
    if not s or s.lower() in {"na", "n/a", "null", "none", "nan", "?", "-", "--"}:
        return "empty"
    # Check numeric (allowing comma or dot decimals, currency symbol)
    cleaned = re.sub(r"[$€£¥₹%,\s]", "", s)
    try:
        float(cleaned)
        return "numeric"
    except ValueError:
        pass
    if _DATE_RE.match(s):
        return "date"
    return "text"


def _looks_like_name(cell: str) -> float:
    """Scores [0, 1] how much a string resembles a column name rather than data."""
    s = cell.strip()
    if not s or len(s) > HEADER_DETECTION_CONFIG["max_header_cell_length"]:
        return 0.0
    # Pure digits/numbers are poor header names
    if _NUMERIC_RE.match(s):
        return 0.0
    if _DATE_RE.match(s):
        return 0.0
    score = 0.5
    # Short, identifier-style (letters/underscores/hyphens)
    if re.match(r"^[A-Za-z][A-Za-z0-9_.\- ]{0,40}$", s):
        score += 0.3
    if " " not in s and len(s) <= 28:
        score += 0.2
    return min(1.0, score)


def score_header_row(rows: List[List[Any]], candidate_idx: int = 0) -> Dict[str, Any]:
    """
    Scores whether `rows[candidate_idx]` is a header row against subsequent rows.
    Signals:
      1. Type disagreement: candidate cell is text while column below parses as numeric/date.
      2. Uniqueness: non-empty cells in candidate row are unique.
      3. Non-recurrence: candidate cell values do not reappear verbatim in data rows.
      4. Name-likeness: short, non-numeric-only, label-like strings.
    Returns {hasHeader, confidence, reason}.
    """
    if not rows or candidate_idx >= len(rows):
        return {"hasHeader": True, "confidence": 0.5, "reason": "No rows available to score."}

    if len(rows) == 1:
        return {"hasHeader": True, "confidence": 0.5, "reason": "Single-row dataset; header ambiguous."}

    cand = [str(c).strip() if c is not None else "" for c in rows[candidate_idx]]
    n_cols = len(cand)
    if n_cols == 0:
        return {"hasHeader": False, "confidence": 0.0, "reason": "Candidate row has 0 columns."}

    max_sample = int(HEADER_DETECTION_CONFIG["sample_rows"])
    data_rows = rows[candidate_idx + 1 : candidate_idx + 1 + max_sample]

    # 1. Type disagreement & 3. Non-recurrence
    type_disagree_votes = 0.0
    comparable_cols = 0
    recur_count = 0
    non_empty_cand = [c for c in cand if c != ""]

    for col_i in range(n_cols):
        c_val = cand[col_i]
        c_kind = _cell_kind(c_val)
        col_vals = [
            str(r[col_i]).strip() if col_i < len(r) and r[col_i] is not None else ""
            for r in data_rows
        ]
        col_kinds = [_cell_kind(v) for v in col_vals]
        non_empty_kinds = [k for k in col_kinds if k != "empty"]
        if not non_empty_kinds:
            continue

        comparable_cols += 1
        num_or_date = sum(1 for k in non_empty_kinds if k in ("numeric", "date"))
        dominant_ratio = num_or_date / len(non_empty_kinds)

        if c_kind == "text" and dominant_ratio >= 0.70:
            type_disagree_votes += 1.0
        elif c_kind in ("numeric", "date") and dominant_ratio >= 0.70:
            # First row parses just like the numeric/date data below -> strong evidence of NO header
            type_disagree_votes -= 0.85

        # Recurrence check: does the exact value appear below?
        if c_val and c_val in col_vals:
            recur_count += 1

    if comparable_cols > 0:
        raw_td = type_disagree_votes / comparable_cols
        type_disagree_score = max(0.0, min(1.0, (raw_td + 0.5) / 1.5))
        # Penalize strongly if ALL comparable columns are numeric/date in row 0
        if raw_td <= -0.5:
            type_disagree_score = 0.0
    else:
        type_disagree_score = 0.5

    # 2. Uniqueness
    if non_empty_cand:
        uniqueness_score = len(set(non_empty_cand)) / len(non_empty_cand)
    else:
        uniqueness_score = 0.0

    # 3. Non-recurrence
    if non_empty_cand:
        non_recurrence_score = 1.0 - (recur_count / len(non_empty_cand))
    else:
        non_recurrence_score = 0.0

    # 4. Name-likeness
    if non_empty_cand:
        name_likeness_score = sum(_looks_like_name(c) for c in non_empty_cand) / len(non_empty_cand)
    else:
        name_likeness_score = 0.0

    cfg = HEADER_DETECTION_CONFIG
    confidence = (
        cfg["weight_type_disagreement"] * type_disagree_score
        + cfg["weight_uniqueness"] * uniqueness_score
        + cfg["weight_non_recurrence"] * non_recurrence_score
        + cfg["weight_name_likeness"] * name_likeness_score
    )
    confidence = round(max(0.0, min(1.0, confidence)), 3)

    # Strong override rule: if ALL first-row cells look like data numbers/dates
    # OR if multiple first-row cells parse as numeric/date matching numeric/date columns below
    all_data_like = comparable_cols > 0 and all(
        _cell_kind(cand[i]) in ("numeric", "date") for i in range(n_cols) if cand[i] != ""
    )
    numeric_or_date_cells = sum(1 for c in non_empty_cand if _cell_kind(c) in ("numeric", "date"))
    if all_data_like or (len(non_empty_cand) > 0 and numeric_or_date_cells >= max(2, int(len(non_empty_cand) * 0.15))):
        confidence = min(confidence, 0.35)

    # Conversely, if ALL first-row cells are unique, non-numeric, non-date strings that do not recur below
    all_label_like = len(non_empty_cand) == n_cols and uniqueness_score == 1.0 and recur_count == 0 and all(
        _cell_kind(c) == "text" for c in non_empty_cand
    )
    if all_label_like and not all_data_like:
        confidence = max(confidence, 0.85)

    has_header = confidence >= cfg["confidence_threshold"]

    reasons = []
    if all_data_like:
        reasons.append("First row contains numeric/date values matching data rows below")
    elif type_disagree_score >= 0.7:
        reasons.append("First row is text while columns below are numeric/dates")
    if uniqueness_score < 0.9:
        reasons.append("First row contains duplicate values")
    if recur_count > 0:
        reasons.append(f"{recur_count} first-row value(s) recur in data rows")
    if not reasons:
        reasons.append(
            "First row values look like unique column labels"
            if has_header
            else "First row resembles data observations"
        )

    return {
        "hasHeader": bool(has_header),
        "confidence": confidence,
        "reason": "; ".join(reasons),
    }


# =============================================================================
# CSV / TSV DIALECT & ENCODING DETECTION
# =============================================================================

def _decode_bytes(raw_bytes: bytes) -> Tuple[str, str, bool, bool]:
    """Returns (decoded_text, encoding_used, is_fallback, has_bom)."""
    has_bom = raw_bytes.startswith(b"\xef\xbb\xbf")
    for enc, is_fallback in INGESTION_CONFIG["candidate_encodings"]:
        try:
            text = raw_bytes.decode(enc, errors="strict")
            return text, enc, is_fallback, has_bom
        except (UnicodeDecodeError, UnicodeError):
            continue
    return raw_bytes.decode("utf-8-sig", errors="replace"), "utf-8-sig (replace)", True, has_bom


def _detect_decimal_and_thousands(sample_rows: List[List[str]]) -> Tuple[str, Optional[str]]:
    """
    Infers decimal separator ('.' vs ',') and thousands separator.
    Supports US ('1,200', '1,234,567.89'), Indian ('1,23,456', '12,34,567.89'),
    and European ('1.234,56', '12,34') number formats without confusing US
    thousands separators like '1,200' for decimal commas.
    """
    eu_hits = 0          # e.g. '1.234,56' or '12,34' (1-2 decimals, NOT 3-digit grouping)
    us_in_hits = 0       # e.g. '1,200', '1,234,567.89', '1,23,456'

    re_eu_full = re.compile(r"^[+-]?\d{1,3}(\.\d{3})+,\d{1,4}$")
    re_eu_simple = re.compile(r"^[+-]?\d+,\d{1,2}$")
    re_us_with_dec = re.compile(r"^[+-]?\d{1,3}(,\d{3})+\.\d{1,4}$")
    re_us_group_int = re.compile(r"^[+-]?\d{1,3}(,\d{3})+$")
    re_in_group = re.compile(r"^[+-]?\d{1,2}(,\d{2})*,\d{3}(\.\d{1,4})?$")
    re_dot_dec = re.compile(r"^[+-]?\d+\.\d{1,4}$")

    for row in sample_rows[1:60]:
        for cell in row:
            s = cell.strip()
            if not s:
                continue
            if re_eu_full.match(s):
                eu_hits += 2
            elif re_us_with_dec.match(s) or re_in_group.match(s):
                us_in_hits += 2
            elif re_us_group_int.match(s):
                # '1,200' is standard thousands grouping unless contradicted by strong EU evidence
                us_in_hits += 1
            elif re_eu_simple.match(s):
                eu_hits += 1
            elif re_dot_dec.match(s):
                us_in_hits += 1

    if eu_hits > us_in_hits and eu_hits >= 3:
        return ",", "."
    return ".", ","


def detect_csv_dialect(path: Path, forced_delimiter: Optional[str] = None) -> Dict[str, Any]:
    """Reads a sample of the file to detect encoding, delimiter, quotechar, decimal, thousands, and trailing delimiters."""
    with path.open("rb") as f:
        sample_bytes = f.read(INGESTION_CONFIG["sample_bytes_for_dialect"])

    if b"\x00" in sample_bytes[:4096]:
        raise ValueError("Binary or null-byte sequence detected in delimited text file.")

    text, encoding_used, is_fallback, has_bom = _decode_bytes(sample_bytes)
    lines = [ln for ln in text.splitlines() if ln.strip()][:50]
    if not lines:
        raise ValueError("Delimited file contains no readable lines.")

    # Candidate delimiter scoring by column-count consistency across sample lines
    best_delim = forced_delimiter or ","
    if not forced_delimiter:
        best_score = -1.0
        for delim in INGESTION_CONFIG["candidate_delimiters"]:
            try:
                parsed = list(csv.reader(io.StringIO("\n".join(lines[:25])), delimiter=delim))
                counts = [len(r) for r in parsed if r]
                if not counts:
                    continue
                median_len = float(np.median(counts))
                if median_len < 2:
                    continue
                consistency = sum(1 for c in counts if c == counts[0]) / len(counts)
                score = consistency * 10.0 + min(median_len, 20.0) * 0.1
                if score > best_score:
                    best_score = score
                    best_delim = delim
            except Exception:
                continue

    # Quotechar detection via csv.Sniffer fallback
    quotechar = '"'
    try:
        dialect = csv.Sniffer().sniff("\n".join(lines[:15]), delimiters=best_delim)
        if dialect.quotechar in INGESTION_CONFIG["candidate_quotes"]:
            quotechar = dialect.quotechar
    except Exception:
        pass

    sample_rows = list(csv.reader(io.StringIO("\n".join(lines[:45])), delimiter=best_delim, quotechar=quotechar))

    # Detect trailing delimiter (e.g. "a,b,c,\n1,2,3,\n")
    has_trailing_delim = False
    if len(sample_rows) >= 2 and all(len(r) >= 2 and r[-1] == "" for r in sample_rows[:10]):
        has_trailing_delim = True
        sample_rows = [r[:-1] for r in sample_rows]

    decimal, thousands = _detect_decimal_and_thousands(sample_rows)

    return {
        "encoding": encoding_used,
        "is_fallback_encoding": is_fallback,
        "has_bom": has_bom,
        "delimiter": best_delim,
        "quotechar": quotechar,
        "decimal": decimal,
        "thousands": thousands,
        "has_trailing_delimiter": has_trailing_delim,
        "sample_rows": sample_rows,
    }


def _read_delimited_robust(
    path: Path,
    dialect: Dict[str, Any],
    use_header: bool,
    max_rows: int,
) -> Tuple[pd.DataFrame, List[Dict[str, Any]]]:
    """
    Reads CSV/TSV handling ragged rows, trailing delimiters, and recording parse warnings.
    """
    warnings: List[Dict[str, Any]] = []
    enc = dialect["encoding"].split(" ")[0]
    errors_mode = "replace" if dialect["is_fallback_encoding"] else "strict"
    delim = dialect["delimiter"]
    quotechar = dialect["quotechar"]

    all_rows: List[List[str]] = []
    with path.open("r", encoding=enc, errors=errors_mode, newline="") as f:
        reader = csv.reader(f, delimiter=delim, quotechar=quotechar)
        for row_num, row in enumerate(reader, start=1):
            if not row or all(c.strip() == "" for c in row):
                continue
            if dialect["has_trailing_delimiter"] and row and row[-1] == "":
                row = row[:-1]
            all_rows.append(row)
            if len(all_rows) >= max_rows + 5:
                break

    if not all_rows:
        raise ValueError("Dataset contains no readable rows.")

    expected_cols = max(len(all_rows[0]), int(np.median([len(r) for r in all_rows[:30]])))

    normalized_rows: List[List[str]] = []
    for idx, row in enumerate(all_rows):
        row_num = idx + 1
        if len(row) < expected_cols:
            if len(warnings) < INGESTION_CONFIG["max_warnings"]:
                warnings.append({"row": row_num, "issue": f"Ragged row: expected {expected_cols} cells, found {len(row)} (padded)."})
            row = row + [""] * (expected_cols - len(row))
        elif len(row) > expected_cols:
            if len(warnings) < INGESTION_CONFIG["max_warnings"]:
                warnings.append({"row": row_num, "issue": f"Extra cells: expected {expected_cols} cells, found {len(row)} (truncated)."})
            row = row[:expected_cols]
        normalized_rows.append([c.strip() for c in row])

    if use_header:
        headers = sanitize_and_deduplicate_headers(normalized_rows[0])
        data_rows = normalized_rows[1:]
    else:
        headers = [f"col_{i + 1}" for i in range(expected_cols)]
        data_rows = normalized_rows

    df = pd.DataFrame(data_rows, columns=headers)

    # Normalize formatted numeric strings (US '1,200', Indian '1,23,456', European '1.234,56')
    re_eu_col = re.compile(r"^[+-]?\d{1,3}(\.\d{3})+,\d+$|^[+-]?\d+,\d{1,2}$")
    re_us_in_col = re.compile(
        r"^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$|^[+-]?\d{1,2}(,\d{2})*,\d{3}(\.\d+)?$"
    )
    if dialect["decimal"] == ",":
        for col in df.columns:
            s = df[col].astype(str).str.strip()
            non_empty = s[s != ""]
            if len(non_empty) == 0:
                continue
            looks_eu = non_empty.str.match(re_eu_col)
            if looks_eu.sum() >= max(2, int(len(non_empty) * 0.5)):
                df[col] = s.str.replace(".", "", regex=False).str.replace(",", ".", regex=False)
    else:
        for col in df.columns:
            s = df[col].astype(str).str.strip()
            non_empty = s[s != ""]
            if len(non_empty) == 0:
                continue
            # Only strip commas when cells match valid US/Indian grouping (never corrupt text lists)
            looks_grouped = non_empty.str.match(re_us_in_col)
            if looks_grouped.sum() >= 1 and (
                non_empty.str.replace(",", "", regex=False).map(
                    lambda v: bool(re.match(r"^[+-]?\d+(\.\d+)?$", v))
                ).all()
            ):
                df[col] = s.str.replace(",", "", regex=False)

    # Restore native numeric dtypes where 100% of non-empty cells are clean numbers without leading zeros
    for col in df.columns:
        s = df[col].replace("", np.nan).dropna()
        if s.empty:
            continue
        has_leading_zero = s.astype(str).map(
            lambda v: len(v) > 1 and v.startswith("0") and not v.startswith("0.") and v.isdigit()
        ).any()
        if has_leading_zero:
            continue
        num_test = pd.to_numeric(s, errors="coerce")
        if num_test.notna().all():
            converted = pd.to_numeric(df[col].replace("", np.nan), errors="coerce")
            if (converted.dropna() % 1 == 0).all() and converted.isna().sum() == 0:
                df[col] = converted.astype("int64")
            else:
                df[col] = converted

    return df, warnings


# =============================================================================
# EXCEL MULTI-ROW HEADER & MULTI-SHEET SUPPORT
# =============================================================================

def _find_best_xlsx_header_row(preview_rows: List[List[Any]]) -> Tuple[int, Dict[str, Any]]:
    """
    Scans top N rows of an Excel sheet (to handle title blocks / merged banners above headers)
    and picks the row with the highest header confidence and column density.
    """
    max_scan = min(len(preview_rows), int(HEADER_DETECTION_CONFIG["xlsx_max_scan_rows"]))
    best_idx = 0
    best_score = -1.0
    best_info = {"hasHeader": True, "confidence": 0.5, "reason": "Default top row"}

    for idx in range(max_scan):
        row = preview_rows[idx]
        non_empty = [c for c in row if c is not None and str(c).strip() != "" and not str(c).startswith("Unnamed:")]
        if len(non_empty) < 2 and len(row) >= 2:
            continue
        density = len(non_empty) / max(len(row), 1)
        info = score_header_row(preview_rows, candidate_idx=idx)
        combined = info["confidence"] * 0.75 + density * 0.25
        if combined > best_score:
            best_score = combined
            best_idx = idx
            best_info = info

    return best_idx, best_info


def _read_excel_robust(
    path: Path,
    ext: str,
    selected_sheet: Optional[str],
    use_first_row_override: Optional[bool],
    max_rows: int,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    engine = "openpyxl" if ext == "xlsx" else "xlrd"
    xl = pd.ExcelFile(path, engine=engine)
    sheets = list(xl.sheet_names)
    active_sheet = selected_sheet if selected_sheet in sheets else sheets[0]

    raw_df = xl.parse(active_sheet, header=None, nrows=max_rows + 15)
    if raw_df.empty:
        raise ValueError(f"Excel sheet '{active_sheet}' is empty.")

    preview_rows = raw_df.head(45).values.tolist()
    header_idx, header_info = _find_best_xlsx_header_row(preview_rows)

    warnings: List[Dict[str, Any]] = []
    if header_idx > 0:
        warnings.append({"row": header_idx + 1, "issue": f"Skipped {header_idx} title/banner row(s) above detected header."})

    if use_first_row_override is True:
        header_idx = 0
        has_header = True
        header_info = {"hasHeader": True, "confidence": 1.0, "reason": "User selected first row as header."}
    elif use_first_row_override is False:
        has_header = False
        header_info = {"hasHeader": False, "confidence": 0.0, "reason": "User opted for generated column names."}
    else:
        has_header = header_info["hasHeader"]

    if has_header:
        headers = sanitize_and_deduplicate_headers(raw_df.iloc[header_idx].tolist())
        df = raw_df.iloc[header_idx + 1 :].copy()
        df.columns = headers
    else:
        df = raw_df.copy()
        df.columns = [f"col_{i + 1}" for i in range(df.shape[1])]

    df = df.reset_index(drop=True)
    return df, {
        "sheets": sheets,
        "selected_sheet": active_sheet,
        "header_info": header_info,
        "warnings": warnings,
    }


# =============================================================================
# UNIFIED INGESTION ENTRY POINT
# =============================================================================

_CURRENCY_NUM_STRIP_RE = re.compile(r"[₹$€£¥,\s]")
_LEADING_ZERO_ID_RE = re.compile(r"^0\d+$")
_ACCOUNTING_NEG_RE = re.compile(r"^\(([^()]+)\)$")


def _coerce_formatted_numeric_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Safely parses currency ($/₹/€/£/¥), US/Indian comma grouping (1,200 / 1,00,000),
    and accounting negatives ((450) -> -450) while preserving leading-zero IDs (000123).
    """
    missing_tokens = {"", "na", "n/a", "null", "none", "nan", "-", "--", "n.a."}
    for col in df.columns:
        if df[col].dtype != object and not pd.api.types.is_string_dtype(df[col]):
            continue
        non_null = df[col].dropna().astype(str).str.strip()
        non_missing = non_null[~non_null.str.lower().isin(missing_tokens)]
        if len(non_missing) == 0:
            continue

        # Never corrupt leading-zero identifier columns like '000123'
        sample_vals = non_missing.head(200)
        if sample_vals.apply(lambda v: bool(_LEADING_ZERO_ID_RE.match(v))).any():
            continue

        def _clean_num(val: str) -> Optional[str]:
            s = str(val).strip()
            if s.lower() in missing_tokens:
                return None
            neg = False
            m_neg = _ACCOUNTING_NEG_RE.match(s)
            if m_neg:
                neg = True
                s = m_neg.group(1).strip()
            s = _CURRENCY_NUM_STRIP_RE.sub("", s)
            if not s:
                return None
            if neg and not s.startswith("-"):
                s = f"-{s}"
            return s

        cleaned = df[col].map(lambda v: None if pd.isna(v) else _clean_num(str(v)))
        parsed = pd.to_numeric(cleaned, errors="coerce")
        valid_parsed = int(parsed.notna().sum())
        if valid_parsed / len(non_missing) >= 0.75:
            had_formatting = sample_vals.str.contains(r"[₹$€£¥,()]", regex=True).any()
            if had_formatting or valid_parsed == len(non_missing):
                df[col] = parsed
    return df


def ingest_dataset_file(
    path: Path,
    ext: str,
    overrides: Optional[Dict[str, Any]] = None,
    max_rows: Optional[int] = None,
) -> Tuple[pd.DataFrame, Dict[str, Any]]:
    """
    Universal dataset loader returning (raw_dataframe, ingestion_metadata).
    """
    overrides = overrides or {}
    max_rows = max_rows or settings.MAX_DATASET_ROWS
    use_header_override: Optional[bool] = overrides.get("use_first_row_as_header")
    selected_sheet: Optional[str] = overrides.get("selected_sheet")

    meta: Dict[str, Any] = {
        "file_name": path.name,
        "file_type": ext,
        "encoding_used": None,
        "is_fallback_encoding": False,
        "delimiter": None,
        "decimal": ".",
        "header_info": {"hasHeader": True, "confidence": 1.0, "reason": "Structured schema"},
        "sheets": None,
        "selected_sheet": None,
        "parse_warnings": [],
    }

    if ext in ("csv", "tsv"):
        forced_delim = "\t" if ext == "tsv" else None
        dialect = detect_csv_dialect(path, forced_delimiter=forced_delim)
        header_info = score_header_row(dialect["sample_rows"], candidate_idx=0)

        if use_header_override is True:
            use_header = True
            header_info = {"hasHeader": True, "confidence": 1.0, "reason": "User selected first row as header."}
        elif use_header_override is False:
            use_header = False
            header_info = {"hasHeader": False, "confidence": 0.0, "reason": "User opted for generated column names."}
        else:
            use_header = header_info["hasHeader"]

        df, warnings = _read_delimited_robust(path, dialect, use_header=use_header, max_rows=max_rows)
        meta.update({
            "encoding_used": dialect["encoding"],
            "is_fallback_encoding": dialect["is_fallback_encoding"],
            "delimiter": dialect["delimiter"],
            "decimal": dialect["decimal"],
            "header_info": header_info,
            "parse_warnings": warnings,
        })
        if dialect["is_fallback_encoding"]:
            meta["parse_warnings"].insert(0, {
                "row": 0,
                "issue": f"Decoded with fallback encoding '{dialect['encoding']}'.",
            })

    elif ext in ("xlsx", "xls"):
        df, xl_meta = _read_excel_robust(path, ext, selected_sheet, use_header_override, max_rows)
        meta.update({
            "encoding_used": "binary-xml" if ext == "xlsx" else "binary-ole2",
            "sheets": xl_meta["sheets"],
            "selected_sheet": xl_meta["selected_sheet"],
            "header_info": xl_meta["header_info"],
            "parse_warnings": xl_meta["warnings"],
        })

    elif ext == "json":
        with path.open("r", encoding="utf-8-sig") as f:
            raw_json = json.load(f)
        if isinstance(raw_json, list):
            df = pd.json_normalize(raw_json)
        elif isinstance(raw_json, dict):
            # Support {data: [...]} or columnar dict
            list_vals = [v for v in raw_json.values() if isinstance(v, list)]
            if len(raw_json) == 1 and list_vals:
                df = pd.json_normalize(list_vals[0])
            else:
                df = pd.DataFrame(raw_json)
        else:
            raise ValueError("JSON dataset must be an array of objects or a columnar object.")
        df.columns = sanitize_and_deduplicate_headers(list(df.columns))
        meta["encoding_used"] = "utf-8-json"

    elif ext == "parquet":
        df = pd.read_parquet(path)
        df.columns = sanitize_and_deduplicate_headers(list(df.columns))
        meta["encoding_used"] = "apache-parquet"

    else:
        raise ValueError(f"Unsupported dataset format: .{ext}")

    df = _coerce_formatted_numeric_columns(df)
    return df, meta
