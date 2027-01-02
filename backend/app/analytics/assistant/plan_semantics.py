"""Shared, schema-aware semantic extraction and follow-up plan inheritance helpers.

Used by both the deterministic query planner and conversational intent classifier so
natural-language phrasing (units, exclusions, thresholds, null checks, periods, shares,
missing concepts, and multi-turn follow-ups) compiles cleanly into StructuredQueryPlan.
"""
from __future__ import annotations

import difflib
import re
from typing import Any, Callable, Dict, List, Optional, Tuple

from app.schemas.chat import (
    AggregationFunction,
    AnalyticalOperation,
    FilterOperator,
    QueryFilter,
    StructuredQueryPlan,
    TimeGranularity,
    UserIntent,
)

# Common English and analytical words that fuzzy typo correction must NEVER alter
# (prevents e.g. 'fewest' -> 'west' or 'shrank' -> 'rank').
PROTECTED_WORDS = {
    "the", "and", "for", "with", "that", "this", "from", "what", "which",
    "when", "where", "how", "are", "was", "were", "has", "have", "had",
    "not", "but", "you", "your", "our", "all", "can", "most", "more",
    "less", "than", "into", "over", "under", "about", "been", "does",
    "yeah", "yes", "yep", "yup", "sure", "okay", "then", "also", "just",
    "doing", "show", "give", "tell", "list", "find", "please", "mean",
    "fewest", "fewer", "many", "much", "only", "excluding", "exclude",
    "except", "without", "other", "apart", "outside", "instead", "same",
    "taking", "took", "take", "days", "day", "week", "weeks", "month",
    "months", "quarter", "quarters", "year", "years", "time", "times",
    "empty", "blank", "missing", "null", "none", "zero", "lack", "lacks",
    "share", "shares", "proportion", "percent", "percentage", "split",
    "shrank", "shrunk", "shrink", "shrinking", "grew", "grow", "growing",
    "expanded", "contracted", "declined", "declining", "dropped", "dropping",
    "fell", "falling", "rose", "rising", "fastest", "slowest", "longest",
    "shortest", "highest", "lowest", "largest", "smallest", "biggest",
    "cheapest", "priciest", "expensive", "best", "worst", "first", "last",
    "top", "bottom", "records", "orders", "rows", "items", "units", "unit",
    "both", "either", "neither", "between", "above", "below", "exceed",
    "exceeds", "exceeding", "least", "comes", "came", "made", "earn", "earns",
}

NON_ADDITIVE_NAME_RE = re.compile(
    r"(^id$|_id$|price|unit_price|rate|pct|percent|discount|rating|score|"
    r"stars|delivery|duration|days|hours|minutes|age|ratio|margin|weight|"
    r"height|bmi|temperature|latitude|longitude)",
    re.I,
)

QUANTITY_NAME_RE = re.compile(
    r"(^qty$|^quantity$|units_sold|unit_count|item_count|total_units|^units$|^volume$)",
    re.I,
)

MONEY_NAME_RE = re.compile(
    r"(revenue|total_amount|total_sales|sales|amount|gmv|income|subtotal|item_total|gross|net_sales|spend)",
    re.I,
)


def extract_schema_parts(schema_info: Dict[str, Any]) -> Dict[str, Any]:
    """Extracts typed column lists cleanly from compact dataset schema metadata."""
    raw_cols = schema_info.get("columns", []) if isinstance(schema_info, dict) else []
    cols = [c["name"] if isinstance(c, dict) else str(c) for c in raw_cols]

    id_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if isinstance(c, dict) and (c.get("is_identifier") or c.get("semantic_type") == "identifier")
    ]
    if isinstance(schema_info, dict) and "identifier_columns" in schema_info:
        id_cols = list(dict.fromkeys(id_cols + [str(c) for c in schema_info["identifier_columns"]]))

    eligible_metrics = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if isinstance(c, dict) and c.get("is_eligible_metric")
    ]
    if not eligible_metrics and isinstance(schema_info, dict) and "eligible_metrics" in schema_info:
        eligible_metrics = [str(c) for c in schema_info["eligible_metrics"]]

    num_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if (c.get("semantic_type") in ("numeric", "binary") if isinstance(c, dict) else False)
    ]
    if not num_cols and isinstance(schema_info, dict) and "numerical_columns" in schema_info:
        num_cols = [str(c) for c in schema_info["numerical_columns"]]

    if not eligible_metrics:
        eligible_metrics = [
            c for c in num_cols
            if c not in id_cols and not c.lower().endswith("_id") and c.lower() != "id"
        ]

    cat_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if (c.get("semantic_type") in ("categorical", "text") if isinstance(c, dict) else False)
    ]
    if not cat_cols and isinstance(schema_info, dict) and "categorical_columns" in schema_info:
        cat_cols = [str(c) for c in schema_info["categorical_columns"] if str(c) not in id_cols]

    bool_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if isinstance(c, dict) and c.get("semantic_type") in ("boolean", "binary")
    ]

    date_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if (c.get("semantic_type") in ("datetime", "temporal") if isinstance(c, dict) else False)
    ]
    if not date_cols and isinstance(schema_info, dict) and "datetime_columns" in schema_info:
        date_cols = [str(c) for c in schema_info["datetime_columns"]]

    return {
        "raw_cols": raw_cols,
        "cols": cols,
        "id_cols": id_cols,
        "eligible_metrics": eligible_metrics,
        "num_cols": num_cols,
        "cat_cols": cat_cols,
        "bool_cols": bool_cols,
        "date_cols": date_cols,
    }


def _col_candidates(col_meta: Dict[str, Any]) -> List[str]:
    candidates: List[str] = []
    for tv in col_meta.get("top_values") or []:
        val = tv.get("value") if isinstance(tv, dict) else tv
        if val is not None and str(val).strip():
            candidates.append(str(val).strip())
    for sv in col_meta.get("_local_distinct_values") or []:
        if sv is not None and str(sv).strip():
            candidates.append(str(sv).strip())
    for sv in col_meta.get("sample_values") or []:
        if sv is not None and str(sv).strip():
            candidates.append(str(sv).strip())
    return candidates


def has_schema_value_mention(q_lower: str, schema_info: Optional[Dict[str, Any]]) -> bool:
    """Returns True if the text explicitly mentions a categorical/ID value from the dataset."""
    if not schema_info or not q_lower:
        return False
    for col_meta in schema_info.get("columns") or []:
        if not isinstance(col_meta, dict):
            continue
        sem = str(col_meta.get("semantic_type") or "").lower()
        if sem in ("numeric", "datetime", "temporal", "date"):
            continue
        for val_str in _col_candidates(col_meta):
            v_low = val_str.strip().lower()
            if len(v_low) < 2 or v_low in {"yes", "no", "true", "false", "0", "1", "nan", "none"}:
                continue
            if re.search(rf"(?<![a-z0-9_]){re.escape(v_low)}(?![a-z0-9_])", q_lower):
                return True
    return False


def is_non_additive_measure(col_name: Optional[str], schema_info: Dict[str, Any]) -> bool:
    """True for rates, prices, ratings, durations, discounts, ratios that should default to MEAN."""
    if not col_name:
        return False
    for c in schema_info.get("columns") or []:
        if isinstance(c, dict) and c.get("name") == col_name:
            if c.get("is_additive") is False:
                return True
            role = str(c.get("semantic_role") or "").lower()
            if any(k in role for k in ("price", "rate", "rating", "duration", "ratio", "percentage")):
                return True
    return bool(NON_ADDITIVE_NAME_RE.search(col_name))


def resolve_metric_column(
    text: str,
    schema_info: Dict[str, Any],
    find_matching_fn: Callable[[List[str], str], Optional[str]],
    default_num: Optional[str] = None,
) -> Optional[str]:
    """Resolves a natural-language measure mention against numeric schema columns cleanly.

    Crucially maps 'units' / 'qty' / 'sold' to additive quantity columns rather than
    substituting 'unit_price' via partial token overlap.
    """
    parts = extract_schema_parts(schema_info)
    num_cols: List[str] = parts["num_cols"]
    if not num_cols:
        return None
    t = (text or "").lower()

    # 1. Explicit "unit price" -> price column (before generic "unit" synonym)
    if re.search(r"\b(unit[\s_]+price|price\s+per\s+unit)\b", t):
        for c in num_cols:
            if "unit" in c.lower() and "price" in c.lower():
                return c
        for c in num_cols:
            if "price" in c.lower():
                return c

    # 2. Units / qty / items sold -> additive quantity column (never unit_price!)
    if re.search(r"\b(units?|qty|quantity|pieces|items?\s+sold)\b", t) and not re.search(r"\bprice\b", t):
        for c in num_cols:
            if QUANTITY_NAME_RE.search(c) or (
                any(k in c.lower() for k in ("qty", "quantity", "units", "items"))
                and "price" not in c.lower()
                and "rate" not in c.lower()
            ):
                return c

    # 3. Direct / token match on column names (skip partial 'unit' -> 'unit_price' when user said units)
    if re.search(r"\bunits?\b", t) and not re.search(r"\bprice\b", t):
        non_price_num = [c for c in num_cols if "price" not in c.lower()]
        hit = find_matching_fn(non_price_num, t)
        if hit:
            return hit
    else:
        hit = find_matching_fn(num_cols, t)
        if hit:
            return hit

    # 4. Semantic synonyms
    if re.search(r"\b(delivery\s+time|delivery|shipping\s+time|lead\s+time|slowest|fastest|transit)\b", t) and not re.search(r"\b(grew|grow|growing|growth|expanded)\b", t):
        for c in num_cols:
            if re.search(r"(delivery|ship|lead|transit|duration|days)", c, re.I):
                return c
    if re.search(r"\b(earns?|earning|makes?|revenue|sales|turnover|income|aov|order\s+val\w*)\b", t):
        if default_num:
            return default_num
        for c in num_cols:
            if MONEY_NAME_RE.search(c):
                return c
    if re.search(r"\b(discounts?|markdowns?|rebates?)\b", t):
        for c in num_cols:
            if re.search(r"(discount|markdown|rebate|promo)", c, re.I):
                return c
    if re.search(r"\b(rating|ratings|stars|score)\b", t):
        for c in num_cols:
            if re.search(r"(rating|stars|score)", c, re.I):
                return c
    if re.search(r"\b(price|cost|expensive|cheapest)\b", t):
        for c in num_cols:
            if re.search(r"(price|cost)", c, re.I):
                return c
    if re.search(r"\bsold\b", t):
        for c in num_cols:
            if QUANTITY_NAME_RE.search(c):
                return c
    return None


def safe_normalize_typos(question: str, schema_info: Dict[str, Any], vocab: List[str]) -> str:
    """Fuzzy-corrects genuine typos while protecting common English and analytical words."""
    vocab_set = {v.lower() for v in vocab}
    # Do not let short categorical values (<=4 chars like 'west', 'east', 'vip') overwrite unrelated words
    protected_lower = {w.lower() for w in PROTECTED_WORDS}

    def _replace_tok(match: re.Match) -> str:
        tok = match.group(0)
        low = tok.lower()
        if len(low) < 4 or low in vocab_set or low in protected_lower or not low.isalpha():
            return tok
        candidates = [v for v in vocab if abs(len(v) - len(low)) <= 2 and (len(v) >= 5 or low[0] == v[0])]
        hits = difflib.get_close_matches(low, candidates, n=1, cutoff=0.8)
        if not hits:
            return tok
        fixed = hits[0]
        return fixed.capitalize() if tok[0].isupper() else fixed

    return re.sub(r"\b[A-Za-z]{4,}\b", _replace_tok, question)


def _span_overlaps(start: int, end: int, claimed: List[Tuple[int, int]]) -> bool:
    return any(not (end <= s or start >= e) for s, e in claimed)


def _find_boolean_literal(col_meta: Dict[str, Any], truthy: bool) -> Any:
    vals = col_meta.get("_local_distinct_values") or col_meta.get("sample_values") or []
    for tv in col_meta.get("top_values") or []:
        vals.append(tv.get("value") if isinstance(tv, dict) else tv)
    target_set = {"yes", "y", "true", "t", "1"} if truthy else {"no", "n", "false", "f", "0"}
    for v in vals:
        if v is not None and str(v).strip().lower() in target_set:
            return v
    return "Yes" if truthy else "No"


def extract_structured_filters(
    question: str,
    schema_info: Dict[str, Any],
    find_matching_fn: Callable[[List[str], str], Optional[str]],
    extract_date_filters_fn: Callable[[str, List[str]], Tuple[List[QueryFilter], Optional[str]]],
    include_dates: bool = True,
) -> Tuple[List[QueryFilter], Optional[str]]:
    """Extracts IS_NULL/NOT_NULL, NEQ/NOT_IN exclusions, numeric thresholds, dates, and EQ/IN filters cleanly."""
    parts = extract_schema_parts(schema_info)
    raw_cols = parts["raw_cols"]
    cols = parts["cols"]
    num_cols = parts["num_cols"]
    date_cols = parts["date_cols"]

    q_lower = (question or "").lower()
    filters: List[QueryFilter] = []
    claimed_spans: List[Tuple[int, int]] = []
    null_filtered_cols: set[str] = set()
    excluded_cols: set[str] = set()
    threshold_cols: set[str] = set()

    # ------------------------------------------------------------------
    # 1. Null / Empty / Missing filters (MUST run before boolean 'No'!)
    # ------------------------------------------------------------------
    col_variants: List[Tuple[str, str]] = []
    for c in cols:
        c_l = c.lower()
        col_variants.append((c, re.escape(c_l)))
        if "_" in c_l:
            col_variants.append((c, re.escape(c_l.replace("_", " "))))
    col_variants.sort(key=lambda item: len(item[1]), reverse=True)

    for col_name, c_pat in col_variants:
        null_pats = [
            rf"\b(?:with\s+no|has\s+no|have\s+no|without(?:\s+any)?|no|empty|missing|null|blank|lacking)\s+(?:a\s+|an\s+|any\s+)?{c_pat}\b",
            rf"\b{c_pat}\s+(?:is\s+)?(?:empty|missing|null|blank)\b",
        ]
        not_null_pats = [
            rf"\b(?:non[- ]?empty|non[- ]?null|with\s+a|has\s+a)\s+{c_pat}\b",
            rf"\b{c_pat}\s+is\s+not\s+(?:empty|missing|null|blank)\b",
        ]
        matched_null = False
        for pat in not_null_pats:
            m = re.search(pat, q_lower)
            if m and not _span_overlaps(m.start(), m.end(), claimed_spans):
                if col_name not in null_filtered_cols:
                    filters.append(QueryFilter(column=col_name, operator=FilterOperator.NOT_NULL, value=None))
                    null_filtered_cols.add(col_name)
                claimed_spans.append((m.start(), m.end()))
                matched_null = True
                break
        if matched_null:
            continue
        for pat in null_pats:
            m = re.search(pat, q_lower)
            if m and not _span_overlaps(m.start(), m.end(), claimed_spans):
                # Do not turn overall dataset audit "missing values" or "no correlation" into column null filter
                if col_name not in null_filtered_cols:
                    filters.append(QueryFilter(column=col_name, operator=FilterOperator.IS_NULL, value=None))
                    null_filtered_cols.add(col_name)
                claimed_spans.append((m.start(), m.end()))
                break

    # ------------------------------------------------------------------
    # 2. Exclusion filters ("excluding Furniture", "except East and West", "not Clothing")
    # ------------------------------------------------------------------
    cat_or_id_meta = [
        c for c in raw_cols
        if isinstance(c, dict) and str(c.get("semantic_type", "")).lower() not in ("numeric", "datetime", "temporal", "date")
    ]
    excl_re = re.compile(
        r"\b(?:excluding|exclude|except(?:\s+for)?|other\s+than|apart\s+from|outside(?:\s+of)?|without|not\s+(?:in|from)?)\s+([a-z0-9_\-\s,&/]+?)(?=(?:\s+(?:for|in|by|from|where|with|during|between|on|over|under|than|and\s+with)\b|[?.!]|$))",
        re.I,
    )
    for m in excl_re.finditer(q_lower):
        clause = m.group(1)
        matched_vals_by_col: Dict[str, List[str]] = {}
        for col_meta in cat_or_id_meta:
            col_name = col_meta.get("name")
            if not col_name:
                continue
            for val_str in sorted(set(_col_candidates(col_meta)), key=len, reverse=True):
                if len(val_str.strip()) < 2:
                    continue
                if re.search(rf"(?<![a-z0-9_]){re.escape(val_str.lower())}(?![a-z0-9_])", clause):
                    matched_vals_by_col.setdefault(col_name, [])
                    if val_str not in matched_vals_by_col[col_name]:
                        matched_vals_by_col[col_name].append(val_str)
        if matched_vals_by_col:
            claimed_spans.append((m.start(), m.end()))
            for col_name, vals in matched_vals_by_col.items():
                excluded_cols.add(col_name)
                if len(vals) == 1:
                    filters.append(QueryFilter(column=col_name, operator=FilterOperator.NEQ, value=vals[0]))
                else:
                    filters.append(QueryFilter(column=col_name, operator=FilterOperator.NOT_IN, value=vals))

    # ------------------------------------------------------------------
    # 3. Numeric threshold filters (including "taking more than 7 days", "rating < 3", "20% or more")
    # ------------------------------------------------------------------
    def _resolve_threshold_col(left_ctx: str, right_ctx: str) -> Optional[str]:
        combined = f"{left_ctx} {right_ctx}"
        # Prefer column explicitly adjacent to operator/unit
        for ctx in (right_ctx, left_ctx, combined):
            hit = resolve_metric_column(ctx, schema_info, find_matching_fn, default_num=None)
            if hit:
                return hit
        if re.search(r"\bdays?\b", combined):
            for c in num_cols:
                if "day" in c.lower() or "delivery" in c.lower() or "duration" in c.lower():
                    return c
        if re.search(r"%|percent", combined):
            for c in num_cols:
                if "pct" in c.lower() or "percent" in c.lower() or "discount" in c.lower():
                    return c
        if re.search(r"\bunits?\b", combined):
            for c in num_cols:
                if QUANTITY_NAME_RE.search(c):
                    return c
        return None

    # Between A and B
    for m in re.finditer(
        r"\b([a-z0-9_\s]{0,30}?)\s+between\s+(-?\d+(?:\.\d+)?)\s*(?:%|\bdays?\b)?\s+and\s+(-?\d+(?:\.\d+)?)\s*(%|days?|units?)?",
        q_lower,
    ):
        col = _resolve_threshold_col(m.group(1), m.group(4) or "")
        if col:
            lo = int(m.group(2)) if "." not in m.group(2) else float(m.group(2))
            hi = int(m.group(3)) if "." not in m.group(3) else float(m.group(3))
            filters.append(QueryFilter(column=col, operator=FilterOperator.GTE, value=min(lo, hi)))
            filters.append(QueryFilter(column=col, operator=FilterOperator.LTE, value=max(lo, hi)))
            threshold_cols.add(col)
            claimed_spans.append((m.start(), m.end()))

    thresh_patterns = [
        (r"(-?\d+(?:\.\d+)?)\s*%?\s*(?:or\s+more|and\s+above|or\s+higher|or\s+greater|\+)", FilterOperator.GTE),
        (r"(-?\d+(?:\.\d+)?)\s*%?\s*(?:or\s+less|or\s+fewer|and\s+below|or\s+lower)", FilterOperator.LTE),
        (r"(?:>=|=>|at\s+least)\s*(-?\d+(?:\.\d+)?)\s*(%|days?|hours?|units?|stars?)?", FilterOperator.GTE),
        (r"(?:<=|=<|at\s+most|up\s+to)\s*(-?\d+(?:\.\d+)?)\s*(%|days?|hours?|units?|stars?)?", FilterOperator.LTE),
        (r"(?:>|more\s+than|greater\s+than|above|over|exceeds?|exceeding|longer\s+than|higher\s+than|older\s+than)\s*(-?\d+(?:\.\d+)?)\s*(%|days?|hours?|units?|stars?)?", FilterOperator.GT),
        (r"(?:<|less\s+than|fewer\s+than|below|under|shorter\s+than|lower\s+than|younger\s+than)\s*(-?\d+(?:\.\d+)?)\s*(%|days?|hours?|units?|stars?)?", FilterOperator.LT),
    ]
    for pat, op in thresh_patterns:
        for m in re.finditer(pat, q_lower):
            if _span_overlaps(m.start(), m.end(), claimed_spans):
                continue
            raw_num = m.group(1)
            right_unit = m.group(2) if (m.lastindex and m.lastindex >= 2 and m.group(2)) else ""
            # Ignore 4-digit years like "after 2025" unless explicitly paired with numeric column
            if len(raw_num) == 4 and raw_num.startswith(("19", "20")) and not right_unit:
                left_snippet = q_lower[max(0, m.start() - 25):m.start()]
                if not find_matching_fn(num_cols, left_snippet):
                    continue
            left_ctx = q_lower[max(0, m.start() - 40):m.start()]
            right_ctx = f"{right_unit} {q_lower[m.end():min(len(q_lower), m.end() + 25)]}"
            col = _resolve_threshold_col(left_ctx, right_ctx)
            if col:
                val: Any = int(raw_num) if "." not in raw_num else float(raw_num)
                filters.append(QueryFilter(column=col, operator=op, value=val))
                threshold_cols.add(col)
                claimed_spans.append((m.start(), m.end()))

    # Explicit numeric equality ("for discount_pct = 0" / "for quality 7")
    for col in num_cols:
        if col in threshold_cols or col in null_filtered_cols:
            continue
        col_pat = re.escape(col.lower()).replace("_", r"[_\s]+")
        eq_m = re.search(
            rf"\b(?:for|where|in|with|when)\s+{col_pat}\s*(?:=|==|equals?|is|of)?\s*(-?\d+(?:\.\d+)?)\b",
            q_lower,
        ) or re.search(
            rf"\b{col_pat}\s*(?:=|==|equals?)\s*(-?\d+(?:\.\d+)?)\b",
            q_lower,
        )
        if eq_m and not _span_overlaps(eq_m.start(), eq_m.end(), claimed_spans):
            raw = eq_m.group(1)
            val = int(raw) if "." not in raw else float(raw)
            filters.append(QueryFilter(column=col, operator=FilterOperator.EQ, value=val))
            claimed_spans.append((eq_m.start(), eq_m.end()))

    # ------------------------------------------------------------------
    # 4. Date filters
    # ------------------------------------------------------------------
    date_err: Optional[str] = None
    if include_dates and date_cols:
        date_filters, date_err = extract_date_filters_fn(q_lower, date_cols)
        filters.extend(date_filters)

    # ------------------------------------------------------------------
    # 5. ID & Categorical / Boolean Equality filters outside claimed spans
    # ------------------------------------------------------------------
    # Map known literal values to their owning column so 'FUR-03' never binds to 'order_id'
    known_literal_owners: Dict[str, str] = {}
    for col_meta in raw_cols:
        if not isinstance(col_meta, dict) or not col_meta.get("name"):
            continue
        for cval in _col_candidates(col_meta):
            c_low = str(cval).strip().lower()
            if c_low and c_low not in known_literal_owners:
                known_literal_owners[c_low] = str(col_meta["name"])

    eq_cols: set[str] = set()
    id_or_code_cols = [
        c for c in raw_cols
        if isinstance(c, dict) and (c.get("is_identifier") or c.get("semantic_type") in ("identifier", "categorical", "text"))
    ]
    for col_meta in id_or_code_cols:
        col_name = col_meta.get("name")
        if not col_name or col_name in excluded_cols or col_name in null_filtered_cols:
            continue
        base_kw = col_name.lower()[:-3] if col_name.lower().endswith("_id") else col_name.lower()
        code_pat = rf"\b(?:for|of|in|with|where)\s+(?:{re.escape(col_name.lower())}\s+|{re.escape(base_kw)}\s+)?([a-z]{{2,6}}[-_]\d+|[a-z]+\d{{2,}})\b"
        for m in re.finditer(code_pat, q_lower):
            if _span_overlaps(m.start(), m.end(), claimed_spans):
                continue
            raw_val = m.group(1).strip()
            owner = known_literal_owners.get(raw_val.lower())
            if owner and owner != col_name:
                continue
            orig_m = re.search(re.escape(raw_val), question, re.IGNORECASE)
            filters.append(QueryFilter(column=col_name, operator=FilterOperator.EQ, value=orig_m.group(0) if orig_m else raw_val))
            eq_cols.add(col_name)
            claimed_spans.append((m.start(), m.end()))
            break

    # Categorical literals (supporting multi-value e.g. "East and West")
    for col_meta in raw_cols:
        if not isinstance(col_meta, dict):
            continue
        col_name = col_meta.get("name")
        if not col_name or col_name in eq_cols or col_name in excluded_cols or col_name in null_filtered_cols:
            continue
        sem = str(col_meta.get("semantic_type", "")).lower()
        if sem in ("numeric", "datetime", "temporal", "date"):
            continue

        # Special guard for boolean columns ('returned', 'churn', 'passed_qa', etc.)
        cands = sorted(set(_col_candidates(col_meta)), key=len, reverse=True)
        is_bool_like = sem in ("boolean", "binary") or {v.lower() for v in cands} <= {"yes", "no", "true", "false", "0", "1", "y", "n"}
        if is_bool_like:
            # Never match bare 'yes'/'no' unless column itself or explicit boolean modifier appears
            root = re.sub(r"(ed|ing|s)$", "", col_name.lower())
            col_or_adj_pat = rf"\b(?:{re.escape(col_name.lower())}|{re.escape(root)}(?:ed|s)?)\b"
            m_col = re.search(col_or_adj_pat, q_lower)
            if m_col:
                # Only treat as filter if modifying record noun ("returned orders", "for returned")
                # NOT when asking for rate/affect ("return rate", "returned most", "affect returns")
                is_rate_target = bool(
                    re.search(rf"\b(?:return|returns|{re.escape(col_name.lower())})\s+rate\b", q_lower)
                    or re.search(rf"\b{re.escape(col_name.lower())}\s+(?:most|least|highest|lowest)\b", q_lower)
                    or re.search(r"\b(?:affect|impact|correlate|drive|value\s+counts)\b", q_lower)
                    or re.search(rf"\bby\s+{re.escape(col_name.lower())}\b", q_lower)
                )
                is_modifier_filter = bool(
                    re.search(rf"\b(?:un{re.escape(col_name.lower())}|not\s+{re.escape(col_name.lower())}|non[- ]{re.escape(col_name.lower())})\b", q_lower)
                    or re.search(rf"\b{re.escape(col_name.lower())}\s+(?:orders?|records?|rows?|items?|customers?|sales?|transactions?)\b", q_lower)
                    or re.search(rf"\b(?:for|where|with|only)\s+{re.escape(col_name.lower())}\b", q_lower)
                )
                if is_modifier_filter and not is_rate_target:
                    neg = bool(re.search(rf"\b(?:un{re.escape(col_name.lower())}|not\s+{re.escape(col_name.lower())}|non[- ]{re.escape(col_name.lower())})\b", q_lower))
                    lit = _find_boolean_literal(col_meta, truthy=not neg)
                    filters.append(QueryFilter(column=col_name, operator=FilterOperator.EQ, value=lit))
                    eq_cols.add(col_name)
            continue

        matched_vals: List[str] = []
        for val_str in cands:
            v_low = val_str.strip().lower()
            if len(v_low) < 2 and not re.search(rf"\bcategory\s+{re.escape(v_low)}\b", q_lower):
                continue
            for vm in re.finditer(rf"(?<![a-z0-9_]){re.escape(v_low)}(?![a-z0-9_])", q_lower):
                if not _span_overlaps(vm.start(), vm.end(), claimed_spans):
                    if val_str not in matched_vals:
                        matched_vals.append(val_str)
                    claimed_spans.append((vm.start(), vm.end()))
                    break

        if matched_vals:
            if len(matched_vals) == 1:
                filters.append(QueryFilter(column=col_name, operator=FilterOperator.EQ, value=matched_vals[0]))
            else:
                filters.append(QueryFilter(column=col_name, operator=FilterOperator.IN, value=matched_vals))
            eq_cols.add(col_name)

    return filters, date_err


MISSING_CONCEPT_TERMS = (
    "churn", "churn_rate", "retention", "ltv", "clv", "cac",
    "salary", "wage", "compensation", "headcount",
    "tax", "shipping_cost", "freight_cost", "inventory", "stock_level",
)


def check_missing_requested_column(q_lower: str, schema_info: Dict[str, Any]) -> Optional[str]:
    """Detects when user asks for an analytical metric/column not in the schema and names what does exist."""
    parts = extract_schema_parts(schema_info)
    cols = parts["cols"]
    cols_lower = {c.lower() for c in cols}
    col_tokens = {tok for c in cols for tok in re.split(r"[_\W]+", c.lower()) if tok}

    for concept in MISSING_CONCEPT_TERMS:
        if re.search(rf"\b{re.escape(concept.replace('_', '[ _]+'))}\b", q_lower):
            if concept in cols_lower or any(concept in cl for cl in cols_lower) or concept.split("_")[0] in col_tokens:
                return None
            # Also check categorical values (e.g., if 'Churn' is a category value)
            if has_schema_value_mention(q_lower, schema_info):
                return None
            return (
                f"I cannot compute **{concept.replace('_', ' ')}** because this dataset does not contain a "
                f"`{concept}` column. Available columns are: {', '.join(cols)}."
            )
    return None


def _is_date_filter(f: QueryFilter, date_cols: List[str]) -> bool:
    if f.column in date_cols:
        return True
    col_l = f.column.lower()
    return "date" in col_l or "time" in col_l


def _reconstruct_previous_plan(
    recent_messages: Optional[List[Dict[str, Any]]],
    schema_info: Dict[str, Any],
    base_planner_fn: Callable[[str, Dict[str, Any], Optional[List[Dict[str, Any]]]], StructuredQueryPlan],
) -> Optional[StructuredQueryPlan]:
    """Finds the previous analytical StructuredQueryPlan from stored query_plan or prior user message."""
    if not recent_messages:
        return None

    # 1. Prefer stored query_plan from the most recent analytical assistant message
    for msg in reversed(recent_messages):
        if not isinstance(msg, dict):
            continue
        qp = msg.get("query_plan")
        if msg.get("role") == "assistant" and isinstance(qp, dict):
            op = qp.get("operation")
            if op and op not in ("clarification_needed", "unsupported", "account_identity"):
                try:
                    return StructuredQueryPlan.model_validate(qp)
                except Exception:
                    pass

    # 2. Fallback for history dictionaries without stored query_plan: replay prior analytical user turns
    user_turns = [
        str(m.get("content") or "").strip()
        for m in recent_messages
        if isinstance(m, dict) and m.get("role") == "user" and str(m.get("content") or "").strip()
    ]
    if not user_turns:
        return None

    accumulated_history: List[Dict[str, Any]] = []
    last_plan: Optional[StructuredQueryPlan] = None
    for turn in user_turns:
        p = base_planner_fn(turn, schema_info, accumulated_history)
        if p.operation not in (AnalyticalOperation.CLARIFICATION_NEEDED, AnalyticalOperation.UNSUPPORTED):
            last_plan = p
        accumulated_history.append({"role": "user", "content": turn})
        accumulated_history.append({"role": "assistant", "content": "", "query_plan": p.model_dump()})
    return last_plan


def resolve_followup_inheritance(
    question: str,
    recent_messages: Optional[List[Dict[str, Any]]],
    schema_info: Dict[str, Any],
    find_matching_fn: Callable[[List[str], str], Optional[str]],
    extract_date_filters_fn: Callable[[str, List[str]], Tuple[List[QueryFilter], Optional[str]]],
    base_planner_fn: Callable[[str, Dict[str, Any], Optional[List[Dict[str, Any]]]], StructuredQueryPlan],
) -> Optional[StructuredQueryPlan]:
    """Inherits the previous StructuredQueryPlan and applies only the user's delta."""
    if not recent_messages:
        return None

    q_clean = re.sub(r"[?!.]+$", "", (question or "").strip()).strip()
    q_low = q_clean.lower()

    base_plan = _reconstruct_previous_plan(recent_messages, schema_info, base_planner_fn)
    if base_plan is None:
        return None

    # 1. Affirmative follow-up ("yeah", "ok do it", "go ahead")
    if q_low in {
        "yeah", "yes", "yep", "yup", "sure", "ok", "okay", "ok do it",
        "do it", "go ahead", "please do", "proceed", "run it", "yes please",
    }:
        return base_plan.model_copy(deep=True)

    # Reject full standalone analytical questions so we don't hijack a new topic
    has_standalone_op = bool(
        re.search(
            r"\b(how is my business|overview|summarize|correlat|outlier|missing values|"
            r"duplicate rows|compare .+ (?:with|vs|against)|which (?:month|region|category|product))\b",
            q_low,
        )
    )
    if has_standalone_op:
        return None

    parts = extract_schema_parts(schema_info)
    date_cols = parts["date_cols"]
    cat_cols = parts["cat_cols"]
    id_cols = parts["id_cols"]
    num_cols = parts["num_cols"]

    new_filters, date_err = extract_structured_filters(
        question, schema_info, find_matching_fn, extract_date_filters_fn, include_dates=True
    )
    if date_err:
        return None

    new_date_filters = [f for f in new_filters if _is_date_filter(f, date_cols)]
    new_val_filters = [f for f in new_filters if not _is_date_filter(f, date_cols)]
    new_metric = resolve_metric_column(q_low, schema_info, find_matching_fn, default_num=None)

    by_match = re.search(r"\bby\s+([a-z0-9_\s]+)$", q_low)
    new_group = find_matching_fn(cat_cols + id_cols, by_match.group(1)) if by_match else None

    explicit_followup_cue = bool(
        re.search(r"^(?:and\s+|what\s+about\s+|how\s+about\s+|now\s+|instead\s+|only\s+)", q_low)
        or re.search(r"\bonly\b$", q_low)
        or re.search(r"^(?:excluding|except|without|not|by)\b", q_low)
        or (len(q_low.split()) <= 4 and (new_date_filters or new_val_filters or new_group))
    )
    if not explicit_followup_cue:
        return None

    # Do not treat a new metric + explicit total/average question as filter-only delta unless it carries a filter cue
    if re.search(r"\b(total|sum|average|mean|median|min|max|how many)\b", q_low) and new_metric and new_metric != base_plan.target_column and not re.search(r"^(?:and\s+|what\s+about|how\s+about)", q_low):
        return None

    updated = base_plan.model_copy(deep=True)
    updated.filters = list(updated.filters or [])

    if new_metric:
        updated.target_column = new_metric
    if new_group:
        updated.group_by = [new_group]
        if updated.operation in (AnalyticalOperation.SUM, AnalyticalOperation.MEAN, AnalyticalOperation.COUNT):
            updated.aggregation = AggregationFunction.MEAN if updated.operation == AnalyticalOperation.MEAN else AggregationFunction.SUM
            updated.operation = AnalyticalOperation.GROUP_BY_AGGREGATION

    if re.search(r"\b(share|percentage|percent|%)\b", q_low):
        updated.show_shares = True

    if new_date_filters:
        # Replace existing date filters, preserve all non-date filters
        updated.filters = [f for f in updated.filters if not _is_date_filter(f, date_cols)] + new_date_filters
        updated.date_range = None

    if new_val_filters:
        # Replace filters on the SAME column, preserve filters on OTHER columns ("East" -> "Clothing only?")
        # Exception: "what about X?" / "only X" on an empty-match column or adding another column preserves other columns cleanly.
        for nf in new_val_filters:
            updated.filters = [f for f in updated.filters if f.column != nf.column]
            updated.filters.append(nf)

    if re.search(r"\b(all\s+(?:regions?|categories?|years?|dates?|records?|rows?)|clear\s+filters|no\s+filters)\b", q_low):
        updated.filters = []
        updated.date_range = None

    updated.confidence = max(float(updated.confidence or 0.9), 0.95)
    updated.intent = UserIntent.ANALYTICAL_QUERY
    return updated
