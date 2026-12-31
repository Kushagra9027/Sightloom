import difflib
import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
from sqlalchemy.orm import Session

from app.analytics.assistant.assistant_utils import disarm_prompt_injections
from app.analytics.assistant.intent_classifier import classify_user_intent
from app.schemas.chat import (
    AggregationFunction,
    AnalyticalOperation,
    FilterOperator,
    QueryFilter,
    StructuredQueryPlan,
    TimeGranularity,
    UserIntent,
)
from app.services.ai.provider_router import get_provider_router, sanitize_provider_message

logger = logging.getLogger(__name__)

PLANNER_SYSTEM_PROMPT = """You are the Sightloom Analytics Query Planner.
Your role is to translate a user's natural language business or statistical question into a deterministic, structured analytical query plan.

CRITICAL OPERATIONAL RULES:
1. NEVER generate executable code (no Python, no SQL, no eval, no script).
2. Choose strictly ONE operation from the allowlisted operations:
   - Basic stats: count, sum, mean, median, min, max, std, var
   - Data quality: missing_count, missing_percentage, duplicate_count, unique_count, distinct_summary
   - Categorical: value_counts, top_n_categories, category_proportions, group_by_aggregation
   - Numerical: correlation, quantiles, distribution_summary, outlier_summary
   - Observations & thresholds: top_n_observations, bottom_n_observations, threshold_count, filter_observations
   - Time series: time_aggregation, trend_summary, period_over_period
   - Comparisons: compare_groups, compare_categories, compare_metrics, highest_lowest_groups
   - Fallbacks: clarification_needed, unsupported
3. Column names MUST come strictly from the provided dataset schema. NEVER fabricate columns, and NEVER reuse columns from previous unrelated conversations.
4. If the question is conversational (greetings, 'who are you', general chat, help requests) or unsupported (predictive forecasting, machine learning, what-if simulations, regression modeling, PDF/PowerPoint exports), return operation="clarification_needed" with a concise, helpful clarification_message explaining the platform boundaries without injecting dataset columns.
5. If the user asks for dataset recommendations, an overview, key insights, or summary of the data, select the most informative analytical breakdown (e.g. highest_lowest_groups or group_by_aggregation with the primary numeric column and primary categorical dimension) so that concrete data and visualizations can be produced along with recommendations.
6. If the user asks about an unknown column or concept not in the schema, return operation="clarification_needed" asking which column they meant.
7. For group-by operations, limit grouping dimensions to at most 2 columns.
8. For time-series queries, specify time_column and time_granularity ("day", "week", "month", "quarter", "year").
9. CORRELATION RULES:
   - When the user asks for correlation between specific columns (e.g., 'correlation between A and B'), set target_column='A' and comparison_columns=['B']. Calculate requested correlations using EXACTLY the specified columns.
   - For default or discovery correlation queries (e.g. 'What correlates with X?' or 'Show correlation rankings'), comparison_columns MUST contain ONLY eligible analytical features, strictly EXCLUDING identifier columns (IDs, keys, codes, record numbers).
   - If the user explicitly asks to correlate an identifier column (e.g. 'Is patient_id correlated with recovery?'), permit it with target_column and comparison_columns set to those exact columns.
10. OBSERVATION RANKING & THRESHOLD RULES:
   - When the user asks for top/highest/peak or bottom/lowest individual observations/records/values of a numeric column (e.g. 'highest observations in X', 'top 5 values of X', 'what are the highest observations and peak drivers in X'), use operation='top_n_observations' (or 'bottom_n_observations') with target_column='X'. Do NOT substitute an unrelated categorical grouping column.
   - When the user asks to count records meeting a numerical threshold (e.g. 'how many records have X > 50', 'records where X exceeds 10'), use operation='threshold_count' with appropriate filter.
11. RETURN ONLY A STRICT JSON OBJECT matching the StructuredQueryPlan schema:
{
  "operation": "...",
  "target_column": "exact_column_or_null",
  "group_by": ["dimension_column"] or null,
  "filters": [
    {"column": "col_name", "operator": "==" | "!=" | ">" | ">=" | "<" | "<=" | "in" | "contains", "value": "val"}
  ] or null,
  "aggregation": "sum" | "mean" | "median" | "min" | "max" | "count" | "std" or null,
  "sort_order": "asc" | "desc",
  "limit": 10,
  "time_column": "date_col_or_null",
  "time_granularity": "month" or null,
  "comparison_columns": ["col1", "col2"] or null,
  "confidence": 0.95,
  "clarification_message": "..." or null
}
"""


def extract_json_from_text(text: str) -> Optional[Dict[str, Any]]:
    """Robustly extracts JSON object from LLM response text."""
    if not text or not isinstance(text, str):
        return None

    cleaned = text.strip()

    # Direct parse
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            return data
    except Exception:
        pass

    # Extract markdown ```json ... ``` blocks
    match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, re.DOTALL)
    if match:
        try:
            data = json.loads(match.group(1))
            if isinstance(data, dict):
                return data
        except Exception:
            pass

    # Find first '{' and matching last '}'
    first_brace = cleaned.find("{")
    last_brace = cleaned.rfind("}")
    if first_brace != -1 and last_brace > first_brace:
        try:
            data = json.loads(cleaned[first_brace : last_brace + 1])
            if isinstance(data, dict):
                return data
        except Exception:
            pass

    return None


_MONTH_MAP = {
    "january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3,
    "april": 4, "apr": 4, "may": 5, "june": 6, "jun": 6,
    "july": 7, "jul": 7, "august": 8, "aug": 8, "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
}


def _extract_date_filters(q_lower: str, date_cols: List[str]) -> Tuple[List[QueryFilter], Optional[str]]:
    """Extracts deterministic ISO date-range filters from natural-language questions.

    Returns ``(filters, unsupported_reason)``. If the user mentions a month/year/range
    and there is no date column, returns an explicit unsupported reason so we never
    silently return unfiltered totals.
    """
    import calendar

    range_match = re.search(
        r"\bbetween\s+(\d{4}-\d{2}-\d{2})\s+and\s+(\d{4}-\d{2}-\d{2})\b", q_lower
    )
    if range_match:
        if not date_cols:
            return [], "A date range filter was requested, but this dataset has no detected date column."
        t_col = find_matching_column(date_cols, q_lower) or date_cols[0]
        return [
            QueryFilter(column=t_col, operator=FilterOperator.GTE, value=range_match.group(1)),
            QueryFilter(column=t_col, operator=FilterOperator.LTE, value=range_match.group(2)),
        ], None

    # Quarter filter: "in Q1 2026", "for Q4 2025"
    q_match = re.search(r"\b(?:in|for|during|of)?\s*q([1-4])\s*(\d{4})\b", q_lower)
    if q_match:
        if not date_cols:
            return [], "A quarter filter was requested, but this dataset has no detected date column."
        q_num = int(q_match.group(1))
        year_num = int(q_match.group(2))
        start_m = (q_num - 1) * 3 + 1
        end_m = start_m + 2
        last_day = calendar.monthrange(year_num, end_m)[1]
        t_col = find_matching_column(date_cols, q_lower) or date_cols[0]
        return [
            QueryFilter(column=t_col, operator=FilterOperator.GTE, value=f"{year_num:04d}-{start_m:02d}-01"),
            QueryFilter(column=t_col, operator=FilterOperator.LTE, value=f"{year_num:04d}-{end_m:02d}-{last_day:02d}"),
        ], None

    month_pattern = "|".join(_MONTH_MAP.keys())
    my_match = re.search(rf"\b({month_pattern})\s+(\d{{4}})\b", q_lower)
    if my_match:
        if not date_cols:
            return [], "A month/year filter was requested, but this dataset has no detected date column."
        month_num = _MONTH_MAP[my_match.group(1)]
        year_num = int(my_match.group(2))
        last_day = calendar.monthrange(year_num, month_num)[1]
        t_col = find_matching_column(date_cols, q_lower) or date_cols[0]
        return [
            QueryFilter(column=t_col, operator=FilterOperator.GTE, value=f"{year_num:04d}-{month_num:02d}-01"),
            QueryFilter(column=t_col, operator=FilterOperator.LTE, value=f"{year_num:04d}-{month_num:02d}-{last_day:02d}"),
        ], None

    yr_match = re.search(r"\b(?:in|for|during|of)\s+(19\d{2}|20\d{2})\b", q_lower)
    if yr_match:
        if not date_cols:
            return [], "A year filter was requested, but this dataset has no detected date column."
        year_num = int(yr_match.group(1))
        t_col = find_matching_column(date_cols, q_lower) or date_cols[0]
        return [
            QueryFilter(column=t_col, operator=FilterOperator.GTE, value=f"{year_num:04d}-01-01"),
            QueryFilter(column=t_col, operator=FilterOperator.LTE, value=f"{year_num:04d}-12-31"),
        ], None

    return [], None


def find_matching_column(candidate_cols: List[str], text: str) -> Optional[str]:
    """
    Finds best matching column name in text using:
    1. Exact word-boundary match (length-descending to prefer 'total_sales' over 'sales').
    2. Singular/plural tolerant match ('products' -> 'product', 'categories' -> 'category').
    3. Meaningful token overlap ('item price' -> 'item_price' or 'unit_price').
    """
    if not candidate_cols or not text:
        return None
    text_l = text.lower()
    for col in sorted(candidate_cols, key=len, reverse=True):
        col_l = col.lower()
        if re.search(rf"\b{re.escape(col_l)}\b", text_l):
            return col
        spaced = col_l.replace("_", " ")
        if spaced != col_l and re.search(rf"\b{re.escape(spaced)}\b", text_l):
            return col

    # Singular/plural stem match (also strips trailing '_id' so 'products' matches 'product_id')
    for col in sorted(candidate_cols, key=len, reverse=True):
        col_l = col.lower()
        stems = [col_l]
        if col_l.endswith("_id") and len(col_l) > 4:
            stems.append(col_l[:-3])
        forms = set()
        for st in stems:
            forms.update({st, st + "s", st + "es"})
            if st.endswith("y") and len(st) > 2:
                forms.add(st[:-1] + "ies")
        for f in forms:
            if re.search(rf"\b{re.escape(f)}\b", text_l):
                return col

    # Token overlap match (score by number of matching significant tokens)
    stop = {"by", "of", "in", "for", "the", "a", "an", "and", "or", "total", "avg", "average", "mean", "sum", "top", "bottom", "highest", "lowest", "what", "which", "is", "are", "with"}
    q_tokens = {t.rstrip("s") for t in re.findall(r"[a-z0-9]+", text_l) if t not in stop and len(t) > 1}
    best_col = None
    best_score = 0
    for col in candidate_cols:
        c_tokens = {t.rstrip("s") for t in re.findall(r"[a-z0-9]+", col.lower()) if t not in stop and len(t) > 1}
        if not c_tokens:
            continue
        overlap = len(q_tokens & c_tokens)
        if overlap > best_score:
            best_score = overlap
            best_col = col
    return best_col if best_score > 0 else None


def _extract_value_filters(
    question: str,
    schema_info: Dict[str, Any],
) -> List[QueryFilter]:
    """
    Match literal categorical, ID, and numeric equality values mentioned in the question
    (e.g. 'for North', 'for product P000001', 'for quality 7', 'where quality = 7').
    """
    q_lower = question.lower()
    filters: List[QueryFilter] = []
    seen_cols = set()

    raw_cols = schema_info.get("columns", []) if isinstance(schema_info, dict) else []

    # 1. Explicit "<col> [=] <number>" equality filters on numeric columns (e.g. "for quality 7")
    for col_meta in raw_cols:
        if not isinstance(col_meta, dict):
            continue
        col_name = col_meta.get("name")
        if not col_name or col_name in seen_cols:
            continue
        sem = str(col_meta.get("semantic_type", "")).lower()
        if sem in ("numeric", "binary", "integer", "float"):
            col_pat = re.escape(col_name.lower()).replace("_", r"[_\s]+")
            # Match: "for quality 7", "where quality = 7", "in quality 7", "quality equals 7"
            m = re.search(
                rf"\b(?:for|where|in|with|when)\s+{col_pat}\s*(?:=|==|equals?|is)?\s*(-?\d+(?:\.\d+)?)\b",
                q_lower,
            ) or re.search(
                rf"\b{col_pat}\s*(?:=|==|equals?)\s*(-?\d+(?:\.\d+)?)\b",
                q_lower,
            )
            if m:
                raw_num = m.group(1)
                num_val: Any = int(raw_num) if "." not in raw_num else float(raw_num)
                filters.append(QueryFilter(column=col_name, operator=FilterOperator.EQ, value=num_val))
                seen_cols.add(col_name)

    # 2. Explicit "for [<col>] <ID_CODE>" patterns (e.g. "for P000001" or "for product P000001")
    for col_meta in raw_cols:
        if not isinstance(col_meta, dict):
            continue
        col_name = col_meta.get("name")
        if not col_name or col_name in seen_cols:
            continue
        col_l = col_name.lower()
        col_pat = re.escape(col_l).replace("_", r"[_\s]+")
        # Also allow base stem before "_id" (e.g. "product" for "product_id")
        base_stem = col_l[:-3] if col_l.endswith("_id") else col_l
        m = re.search(
            rf"\b(?:for|where|of)\s+(?:{col_pat}|{re.escape(base_stem)})\s*(?:=|==|is)?\s*['\"]?([a-z0-9][a-z0-9_\-]*\d[a-z0-9_\-]*)['\"]?(?![a-z0-9_])",
            q_lower,
        )
        if m:
            raw_val = m.group(1).strip()
            # Keep uppercase casing if present in original question (e.g., P000001)
            orig_m = re.search(re.escape(raw_val), question, re.IGNORECASE)
            filters.append(QueryFilter(column=col_name, operator=FilterOperator.EQ, value=orig_m.group(0) if orig_m else raw_val))
            seen_cols.add(col_name)

    # 3. Literal top/sample values on categorical/ID/text columns
    for col_meta in raw_cols:
        if not isinstance(col_meta, dict):
            continue
        col_name = col_meta.get("name")
        if not col_name or col_name in seen_cols:
            continue
        sem = str(col_meta.get("semantic_type", "")).lower()
        if sem in ("numeric", "datetime", "temporal", "date"):
            continue
        candidates: List[str] = []
        for tv in col_meta.get("top_values") or []:
            val = tv.get("value") if isinstance(tv, dict) else tv
            if val is not None and str(val).strip():
                candidates.append(str(val).strip())
        for sv in col_meta.get("_local_distinct_values") or []:
            if sv and str(sv).strip():
                candidates.append(str(sv).strip())
        for sv in col_meta.get("sample_values") or []:
            if sv is not None and str(sv).strip():
                candidates.append(str(sv).strip())
        for val_str in sorted(set(candidates), key=len, reverse=True):
            if len(val_str) < 2 and not re.search(rf"\bcategory\s+{re.escape(val_str.lower())}\b", q_lower):
                continue
            if re.search(rf"(?<![a-z0-9_]){re.escape(val_str.lower())}(?![a-z0-9_])", q_lower):
                filters.append(QueryFilter(column=col_name, operator=FilterOperator.EQ, value=val_str))
                seen_cols.add(col_name)
                break
    return filters


_ANALYTICAL_VOCAB = {
    "average", "mean", "median", "total", "sum", "count", "value", "order",
    "orders", "revenue", "sales", "amount", "region", "category", "month",
    "quarter", "year", "week", "daily", "monthly", "yearly", "highest", "lowest",
    "best", "worst", "slowest", "fastest", "longest", "shortest",
    "declining", "falling", "dropping", "shrinking",
    "units", "unit", "sold", "sell", "customers", "customer", "affect", "impact",
    "returned", "return", "churn", "rate", "discount", "discounts",
    "delivery", "rating", "quantity", "price", "profit", "margin", "correlation",
    "compare", "breakdown", "outliers", "missing", "duplicates", "summary",
}


def _build_fuzzy_vocab(schema_info: Dict[str, Any]) -> List[str]:
    vocab = set(_ANALYTICAL_VOCAB)
    for col_meta in (schema_info.get("columns") or []) if isinstance(schema_info, dict) else []:
        if isinstance(col_meta, dict):
            name = str(col_meta.get("name") or "")
            if name:
                for tok in re.findall(r"[a-zA-Z0-9]+", name.lower()):
                    if len(tok) >= 3:
                        vocab.add(tok)
            for tv in (col_meta.get("top_values") or []):
                val = tv.get("value") if isinstance(tv, dict) else tv
                if val is not None:
                    for tok in re.findall(r"[a-zA-Z]+", str(val).lower()):
                        if len(tok) >= 3:
                            vocab.add(tok)
            for sv in (col_meta.get("sample_values") or []):
                if sv is not None:
                    for tok in re.findall(r"[a-zA-Z]+", str(sv).lower()):
                        if len(tok) >= 3:
                            vocab.add(tok)
    return sorted(vocab)


def _normalize_question_typos(question: str, schema_info: Dict[str, Any]) -> str:
    """Fuzzy-corrects minor typos in column names, categorical values, and analytical keywords."""
    vocab = _build_fuzzy_vocab(schema_info)
    vocab_set = set(vocab)
    skip = {
        "the", "and", "for", "with", "that", "this", "from", "what", "which",
        "when", "where", "how", "are", "was", "were", "has", "have", "had",
        "not", "but", "you", "your", "our", "all", "can", "most", "more",
        "less", "than", "into", "over", "under", "about", "been", "does",
        "yeah", "yes", "yep", "yup", "sure", "okay", "then", "also", "just",
        "doing", "show", "give", "tell", "list", "find", "please", "mean",
    }

    def _replace_tok(match: re.Match) -> str:
        tok = match.group(0)
        low = tok.lower()
        if len(low) < 4 or low in vocab_set or low in skip or not low.isalpha():
            return tok
        hits = difflib.get_close_matches(low, vocab, n=1, cutoff=0.78)
        if not hits:
            return tok
        fixed = hits[0]
        return fixed.capitalize() if tok[0].isupper() else fixed

    return re.sub(r"\b[A-Za-z]{4,}\b", _replace_tok, question)


def _pick_primary_measure(
    schema_info: Dict[str, Any],
    eligible_metrics: List[str],
    num_cols: List[str],
) -> Optional[str]:
    """Selects the single best additive primary measure for unqualified 'best/worst/top/AOV' questions."""
    candidates = [c for c in eligible_metrics] if eligible_metrics else list(num_cols)
    if not candidates:
        return None
    raw_meta = {
        str(c.get("name")): c
        for c in (schema_info.get("columns") or [])
        if isinstance(c, dict) and c.get("name")
    }
    money_re = re.compile(r"(revenue|total|amount|sales|gmv|income|subtotal|item_total|gross|net_sales|spend|value)", re.I)
    non_primary_re = re.compile(r"(^id$|_id$|price|unit_price|rate|pct|percent|discount|rating|score|stars|lucky|random|noise|rank|index|year|month|day|days|duration|age|zip|postal|code|phone)", re.I)
    qty_re = re.compile(r"(quantity|qty|units|count)", re.I)

    def _score(col: str) -> tuple:
        meta = raw_meta.get(col, {})
        role = str(meta.get("semantic_role") or meta.get("semantic_type") or "").lower()
        is_money = 1 if ("money" in role or "currency" in role or money_re.search(col)) else 0
        is_non_primary = 1 if non_primary_re.search(col) or ("price" in role or "rate" in role or "rating" in role) else 0
        is_qty = 1 if qty_re.search(col) else 0
        is_additive = 1 if meta.get("is_additive", True) and not is_non_primary else 0
        # Higher is better: additive money > additive other > qty > non-primary
        return (is_additive, is_money, 1 - is_qty, 1 - is_non_primary)

    return max(candidates, key=_score)


def _find_boolean_rate_column(q_lower: str, schema_info: Dict[str, Any]) -> Optional[str]:
    """Finds a boolean/Yes-No column matching rate/frequency terms like 'returned most' or 'churn rate'."""
    raw_cols = schema_info.get("columns", []) if isinstance(schema_info, dict) else []
    q_words = set(re.findall(r"[a-z]+", q_lower))
    q_stems = {w.rstrip("s") for w in q_words if len(w) >= 3}
    for stem in list(q_stems):
        if stem.endswith("ed") and len(stem) > 4:
            q_stems.add(stem[:-2])
        if stem.endswith("ing") and len(stem) > 5:
            q_stems.add(stem[:-3])

    for col_meta in raw_cols:
        if not isinstance(col_meta, dict):
            continue
        col_name = str(col_meta.get("name") or "")
        if not col_name:
            continue
        sem = str(col_meta.get("semantic_type", "")).lower()
        dtype = str(col_meta.get("dtype", "")).lower()
        top_vals = {
            str(tv.get("value") if isinstance(tv, dict) else tv).strip().lower()
            for tv in (col_meta.get("top_values") or [])
        }
        is_bool_like = (
            sem in ("binary", "boolean", "bool")
            or "bool" in dtype
            or (0 < len(top_vals) <= 2 and top_vals.issubset({"yes", "no", "y", "n", "true", "false", "0", "1"}))
        )
        if not is_bool_like:
            continue
        col_tokens = re.findall(r"[a-z]+", col_name.lower())
        col_stems = set()
        for ct in col_tokens:
            col_stems.add(ct)
            col_stems.add(ct.rstrip("s"))
            if ct.endswith("ed") and len(ct) > 4:
                col_stems.add(ct[:-2])
        if col_stems & q_stems:
            return col_name
    return None


def _resolve_followup_question(
    question: str,
    recent_messages: Optional[List[Dict[str, str]]],
    schema_info: Dict[str, Any],
) -> Optional[str]:
    """Resolves short affirmative ('yeah', 'ok do it') or filter-swap ('and for the South?') follow-ups."""
    if not recent_messages:
        return None
    q_clean = re.sub(r"[!?.]+$", "", question.strip().lower()).strip()

    affirmative = q_clean in {
        "yeah", "yes", "yep", "yup", "sure", "ok", "okay", "ok do it",
        "do it", "go ahead", "please do", "proceed", "run it", "yes please",
    }
    if affirmative:
        for msg in reversed(recent_messages):
            if (msg or {}).get("role") == "user":
                prev = str((msg or {}).get("content") or "").strip()
                prev_low = re.sub(r"[!?.]+$", "", prev.lower()).strip()
                if prev and prev_low != q_clean and prev_low not in {"yeah", "yes", "ok", "okay", "do it", "ok do it"}:
                    return prev
        return None

    swap_match = re.match(r"^(?:and\s+(?:only\s+)?(?:for|in|about)|what\s+about|how\s+about)\s+(?:the\s+)?(.+)$", q_clean)
    if swap_match:
        new_val = swap_match.group(1).strip()
        for msg in reversed(recent_messages):
            if (msg or {}).get("role") == "user":
                prev = str((msg or {}).get("content") or "").strip()
                if prev and not re.match(r"^(?:and|what about|how about|yes|yeah|ok)", prev.lower()):
                    prev_filters = _extract_value_filters(prev, schema_info)
                    if prev_filters:
                        old_val = str(prev_filters[0].value)
                        return re.sub(re.escape(old_val), new_val, prev, flags=re.IGNORECASE)
                    return f"{prev} for {new_val}"
    return None


def _extract_recent_context_columns(
    recent_messages: Optional[List[Dict[str, str]]],
    candidate_cols: List[str],
) -> List[str]:
    """Resolves column names recently discussed in sanitized conversation turns."""
    if not recent_messages or not candidate_cols:
        return []
    found: List[str] = []
    for msg in reversed(recent_messages[-4:]):
        text = disarm_prompt_injections(str((msg or {}).get("content") or "")).lower()
        for col in sorted(candidate_cols, key=len, reverse=True):
            col_l = str(col).lower()
            if re.search(rf"\b{re.escape(col_l)}\b", text) or (len(col_l) > 3 and col_l in text):
                if col not in found:
                    found.append(col)
    return found


def generate_heuristic_plan(
    question: str,
    schema_info: Dict[str, Any],
    recent_messages: Optional[List[Dict[str, str]]] = None,
) -> StructuredQueryPlan:
    """
    Deterministic rule-based fallback planner when AI providers are unavailable or offline.
    Uses universal semantic type awareness, identifier exclusions, and schema analysis.
    """
    cleaned = disarm_prompt_injections(question)

    # 0a. Resolve conversational follow-ups ('yeah', 'ok do it', 'and for the South?')
    followup_resolved = _resolve_followup_question(cleaned, recent_messages, schema_info)
    if followup_resolved:
        cleaned = disarm_prompt_injections(followup_resolved)

    # 0b. Fuzzy-correct minor typos ('revenu' -> 'revenue', 'nrth' -> 'North', 'vlaue' -> 'value')
    cleaned = _normalize_question_typos(cleaned, schema_info)
    q_lower = cleaned.lower()

    # 0c. Deterministic Intent Classification Priority
    intent, immediate_msg = classify_user_intent(cleaned, schema_info)
    if intent != UserIntent.ANALYTICAL_QUERY:
        return StructuredQueryPlan(
            operation=AnalyticalOperation.CLARIFICATION_NEEDED,
            intent=intent,
            clarification_message=immediate_msg,
            confidence=1.0
        )

    raw_cols = schema_info.get("columns", [])
    cols = [c["name"] if isinstance(c, dict) else str(c) for c in raw_cols]

    # 0d-2. Refuse future-year forecast questions ('what will revenue be in 2030?')
    max_data_year = None
    for col_meta in raw_cols:
        if isinstance(col_meta, dict) and col_meta.get("max_date"):
            try:
                yr = int(str(col_meta["max_date"])[:4])
                if max_data_year is None or yr > max_data_year:
                    max_data_year = yr
            except ValueError:
                pass
    yr_future_hits = [int(y) for y in re.findall(r"\b(20\d{2})\b", q_lower)]
    if (
        re.search(r"\b(what will|will .+ be|projected?|projection|forecast|predict)\b", q_lower)
        or (max_data_year is not None and any(y > max_data_year for y in yr_future_hits))
    ):
        if max_data_year is None or any(y > max_data_year for y in yr_future_hits):
            return StructuredQueryPlan(
                operation=AnalyticalOperation.UNSUPPORTED,
                intent=UserIntent.UNSUPPORTED,
                clarification_message=(
                    f"I can't forecast future values beyond the dataset's latest date ({max_data_year}). "
                    "Use Predictive Studio's Time Series Forecasting to explore historical projections with confidence bands."
                    if max_data_year else
                    "Forward predictive forecasting is not computed in chat. Use Predictive Studio to build a model."
                ),
                unsupported_reason="Requested year is beyond the dataset's date range.",
                confidence=0.98,
            )
    # 0d. Refuse clearly when user asks for profit/margin/ROI without matching or cost columns
    if re.search(r"\b(profit|profits|net income|gross margin|profit margin|roi)\b", q_lower):
        cols_lower = {c.lower() for c in cols}
        has_profit_col = any(re.search(r"(profit|margin|net_income|roi)", c) for c in cols_lower)
        has_cost_col = any(re.search(r"(cost|expense|cogs)", c) for c in cols_lower)
        if not has_profit_col and not has_cost_col:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.UNSUPPORTED,
                intent=UserIntent.UNSUPPORTED,
                clarification_message=(
                    "I can't calculate profit or margin because this dataset has no cost, expense, or profit column. "
                    "I can analyze revenue, volume, discounts, or returns instead."
                ),
                unsupported_reason="Missing cost/expense/profit column required to compute profit or margin.",
                confidence=0.98,
            )

    # Universal semantic resolution
    id_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if isinstance(c, dict) and (c.get("is_identifier") or c.get("semantic_type") == "identifier")
    ]
    if "identifier_columns" in schema_info:
        id_cols = list(set(id_cols + [str(c) for c in schema_info["identifier_columns"]]))

    eligible_metrics = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if isinstance(c, dict) and c.get("is_eligible_metric")
    ]
    if not eligible_metrics and "eligible_metrics" in schema_info:
        eligible_metrics = [str(c) for c in schema_info["eligible_metrics"]]

    num_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if (c.get("semantic_type") in ("numeric", "binary") if isinstance(c, dict) else False)
    ]
    if not num_cols and "numerical_columns" in schema_info:
        num_cols = [str(c) for c in schema_info["numerical_columns"]]

    if not eligible_metrics:
        eligible_metrics = [c for c in num_cols if c not in id_cols and not c.lower().endswith("id") and not c.lower() == "id"]

    cat_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if (c.get("semantic_type") in ("categorical", "text") if isinstance(c, dict) else False)
    ]
    if not cat_cols and "categorical_columns" in schema_info:
        cat_cols = [str(c) for c in schema_info["categorical_columns"] if str(c) not in id_cols]

    date_cols = [
        c["name"] if isinstance(c, dict) else str(c)
        for c in raw_cols
        if (c.get("semantic_type") in ("datetime", "temporal") if isinstance(c, dict) else False)
    ]
    if not date_cols and "datetime_columns" in schema_info:
        date_cols = [str(c) for c in schema_info["datetime_columns"]]

    default_num = _pick_primary_measure(schema_info, eligible_metrics, num_cols)
    recent_cols = _extract_recent_context_columns(recent_messages, [c for c in cols if c not in id_cols])
    ctx_num = next((c for c in recent_cols if c in num_cols), None)
    ctx_cat = next((c for c in recent_cols if c in cat_cols), None)

    # 0e-0. Synonym map for universal business vocabulary -> schema column matching
    def _find_metric_with_synonyms(text: str) -> Optional[str]:
        t = text.lower()
        # Units / items sold -> additive quantity column (check BEFORE token overlap so 'units' never hits 'unit_price'!)
        if re.search(r"\b(units?|qty|items?\s+sold)\b", t) and not re.search(r"\bprice\b", t):
            for c in num_cols:
                if re.search(r"(qty|quantity|units_sold|units$|items?)", c, re.I) and "price" not in c.lower():
                    return c
        # Direct column name match
        hit = find_matching_column(num_cols, t)
        if hit:
            return hit
        # Delivery time / shipping duration -> duration column
        if re.search(r"\b(delivery\s+time|delivery|shipping\s+time|lead\s+time|slowest|fastest)\b", t):
            for c in num_cols:
                if re.search(r"(delivery|ship|lead|transit|duration|days)", c, re.I):
                    return c
        # Earns / revenue / sales -> primary money column
        if re.search(r"\b(earns?|earning|makes?|revenue|sales|turnover|income)\b", t):
            return default_num
        # Discount(s) -> discount/markdown column
        if re.search(r"\b(discounts?|markdowns?|rebates?)\b", t):
            for c in num_cols:
                if re.search(r"(discount|markdown|rebate|promo)", c, re.I):
                    return c
        return None

    def _extract_numeric_threshold_filters(text: str) -> List[QueryFilter]:
        t = text.lower()
        out: List[QueryFilter] = []
        # Match "<metric> of X% or more", "<metric> >= X", "at least X <metric>", "<metric> over/above/below X"
        patterns = [
            (r"\b([a-z][a-z_\s]{2,24}?)\s+of\s+(-?\d+(?:\.\d+)?)\s*%?\s*(?:or\s+more|and\s+above|or\s+higher|or\s+greater|\+)", FilterOperator.GTE),
            (r"\b([a-z][a-z_\s]{2,24}?)\s+of\s+(-?\d+(?:\.\d+)?)\s*%?\s*(?:or\s+less|and\s+below|or\s+lower)", FilterOperator.LTE),
            (r"\b([a-z][a-z_\s]{2,24}?)\s*(>=|=>)\s*(-?\d+(?:\.\d+)?)\s*%?", FilterOperator.GTE),
            (r"\b([a-z][a-z_\s]{2,24}?)\s*(<=|=<)\s*(-?\d+(?:\.\d+)?)\s*%?", FilterOperator.LTE),
            (r"\b([a-z][a-z_\s]{2,24}?)\s*(?:above|over|greater than|more than|>)\s*(-?\d+(?:\.\d+)?)\s*%?", FilterOperator.GT),
            (r"\b([a-z][a-z_\s]{2,24}?)\s*(?:below|under|less than|<)\s*(-?\d+(?:\.\d+)?)\s*%?", FilterOperator.LT),
        ]
        for pat, op in patterns:
            for m in re.finditer(pat, t):
                phrase = m.group(1)
                raw_num = m.group(m.lastindex)
                col = _find_metric_with_synonyms(phrase)
                if col:
                    val: Any = int(raw_num) if "." not in raw_num else float(raw_num)
                    out.append(QueryFilter(column=col, operator=op, value=val))
        return out

    # 0e-1. "How many units did we sell?" -> SUM of quantity column (NOT row count!)
    if re.search(r"\bhow many\s+(?:total\s+)?(units?|items?)\b", q_lower):
        qty_col = _find_metric_with_synonyms("units")
        if qty_col:
            date_f, _ = _extract_date_filters(q_lower, date_cols)
            return StructuredQueryPlan(
                operation=AnalyticalOperation.SUM,
                target_column=qty_col,
                filters=date_f + _extract_value_filters(cleaned, schema_info),
                confidence=0.95,
            )

    # 0e-2. Multi-condition "How many ..." count (categorical/boolean/numeric threshold filters)
    if re.search(r"\bhow many\b", q_lower):
        bool_col_hit = _find_boolean_rate_column(q_lower, schema_info)
        val_f = _extract_value_filters(cleaned, schema_info)
        num_f = _extract_numeric_threshold_filters(cleaned)
        date_f, _ = _extract_date_filters(q_lower, date_cols)
        # If question specifies a boolean flag like "returned orders" without already filtering it
        if bool_col_hit and not any(f.column == bool_col_hit for f in val_f):
            # Look up the column's actual truthy literal (e.g. "Yes", "True", "1")
            b_meta = next((c for c in raw_cols if isinstance(c, dict) and c.get("name") == bool_col_hit), {})
            b_vals = b_meta.get("_local_distinct_values") or b_meta.get("sample_values") or ["Yes"]
            truthy = next((v for v in b_vals if str(v).strip().lower() in ("yes", "y", "true", "t", "1")), b_vals[0])
            val_f.append(QueryFilter(column=bool_col_hit, operator=FilterOperator.EQ, value=truthy))
        all_count_filters = date_f + val_f + num_f
        if all_count_filters:
            # Preserve THRESHOLD_COUNT for pure single-metric numeric threshold questions (no categorical/boolean filter)
            if num_f and not val_f and not date_f and len(num_f) == 1:
                return StructuredQueryPlan(
                    operation=AnalyticalOperation.THRESHOLD_COUNT,
                    target_column=num_f[0].column,
                    filters=num_f,
                    confidence=0.94,
                )
            return StructuredQueryPlan(
                operation=AnalyticalOperation.COUNT,
                filters=all_count_filters,
                confidence=0.94,
            )

    # 0e-3. Period-over-period comparisons ("Compare 2026 with 2025", "How did November 2026 compare with October 2026?")
    if date_cols and default_num:
        month_pat = "|".join(_MONTH_MAP.keys())
        my_pairs = re.findall(rf"\b({month_pat})\s+(20\d{{2}})\b", q_lower)
        yr_pairs = re.findall(r"\b(19\d{2}|20\d{2})\b", q_lower)
        if len(my_pairs) >= 2 and re.search(r"\b(compare|vs\.?|versus|against|change|difference)\b", q_lower):
            return StructuredQueryPlan(
                operation=AnalyticalOperation.PERIOD_OVER_PERIOD,
                target_column=default_num,
                time_column=date_cols[0],
                time_granularity=TimeGranularity.MONTH,
                aggregation=AggregationFunction.SUM,
                comparison_columns=[f"{my_pairs[0][1]}-{_MONTH_MAP[my_pairs[0][0]]:02d}", f"{my_pairs[1][1]}-{_MONTH_MAP[my_pairs[1][0]]:02d}"],
                confidence=0.96,
            )
        if len(yr_pairs) >= 2 and re.search(r"\b(compare|vs\.?|versus|against|change|difference)\b", q_lower):
            return StructuredQueryPlan(
                operation=AnalyticalOperation.PERIOD_OVER_PERIOD,
                target_column=default_num,
                time_column=date_cols[0],
                time_granularity=TimeGranularity.YEAR,
                aggregation=AggregationFunction.SUM,
                comparison_columns=[yr_pairs[0], yr_pairs[1]],
                confidence=0.96,
            )

    # 0e-4. "Which <category> is declining/falling/dropping?" -> YoY change per segment
    if date_cols and default_num and re.search(r"\b(declin\w*|falling|dropping|shrinking|down most|biggest drop)\b", q_lower):
        seg_col = find_matching_column(cat_cols, q_lower) or (cat_cols[0] if cat_cols else None)
        if seg_col:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.PERIOD_OVER_PERIOD,
                target_column=default_num,
                time_column=date_cols[0],
                group_by=[seg_col],
                time_granularity=TimeGranularity.YEAR,
                aggregation=AggregationFunction.SUM,
                sort_order="asc",
                confidence=0.95,
            )

    # 0e-5. "Do X affect Y?" / "Does X affect Y?" -> numeric-boolean rate breakdown OR Pearson correlation
    affect_match = re.search(r"\b(?:do|does)\s+([a-z0-9_\s]+?)\s+(?:affect|impact|drive|influence|correlate with|change)\s+([a-z0-9_\s?]+)", q_lower)
    if affect_match:
        lhs_text, rhs_text = affect_match.group(1), affect_match.group(2)
        lhs_num = _find_metric_with_synonyms(lhs_text)
        rhs_bool = _find_boolean_rate_column(rhs_text, schema_info)
        rhs_num = _find_metric_with_synonyms(rhs_text)
        if lhs_num and rhs_bool:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.GROUP_BY_AGGREGATION,
                target_column=rhs_bool,
                group_by=[lhs_num],
                aggregation=AggregationFunction.MEAN,
                sort_order="asc",
                limit=20,
                confidence=0.95,
            )
        if lhs_num and rhs_num and lhs_num != rhs_num:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CORRELATION,
                target_column=rhs_num,
                comparison_columns=[lhs_num],
                confidence=0.95,
            )

    # 0e-6. Boolean rate questions (overall vs grouped!)
    bool_rate_col = _find_boolean_rate_column(q_lower, schema_info)
    if bool_rate_col and re.search(r"\b(most|highest|lowest|least|rate|percent|percentage|pct|by|which|top|bottom|worst|best)\b", q_lower):
        has_group_intent = bool(re.search(r"\b(which|by|per|across|most|highest|lowest|least|top|bottom|worst|best)\b", q_lower))
        explicit_group_col = find_matching_column([c for c in cat_cols if c != bool_rate_col], q_lower)
        if has_group_intent and (explicit_group_col or not re.search(r"\bwhat is\b", q_lower)):
            group_col = explicit_group_col or ctx_cat or (cat_cols[0] if cat_cols else None)
            if group_col:
                return StructuredQueryPlan(
                    operation=AnalyticalOperation.HIGHEST_LOWEST_GROUPS,
                    target_column=bool_rate_col,
                    group_by=[group_col],
                    aggregation=AggregationFunction.MEAN,
                    sort_order="asc" if re.search(r"\b(lowest|least)\b", q_lower) else "desc",
                    limit=10,
                    filters=_extract_value_filters(cleaned, schema_info),
                    confidence=0.95,
                )
        # Overall rate across the dataset (or filtered subset)
        return StructuredQueryPlan(
            operation=AnalyticalOperation.MEAN,
            target_column=bool_rate_col,
            filters=_extract_value_filters(cleaned, schema_info),
            confidence=0.95,
        )

    # 0e-7. Slowest/fastest delivery or non-additive duration rankings -> MEAN (never SUM!)
    if re.search(r"\b(slowest|fastest|longest|shortest)\b", q_lower):
        dur_col = _find_metric_with_synonyms(q_lower)
        grp_col = find_matching_column(cat_cols, q_lower) or (cat_cols[0] if cat_cols else None)
        if dur_col and grp_col:
            is_slow = bool(re.search(r"\b(slowest|longest)\b", q_lower))
            return StructuredQueryPlan(
                operation=AnalyticalOperation.HIGHEST_LOWEST_GROUPS,
                target_column=dur_col,
                group_by=[grp_col],
                aggregation=AggregationFunction.MEAN,
                sort_order="desc" if is_slow else "asc",
                limit=10,
                filters=_extract_value_filters(cleaned, schema_info),
                confidence=0.95,
            )

    # 0e-8. Quarter/date direct metric lookup ("Revenue in Q1 2026")
    direct_date_f, _ = _extract_date_filters(q_lower, date_cols)
    if direct_date_f and not re.search(r"\b(compare|vs\.?|trend|monthly|which month|worst|best|highest|lowest|top|bottom)\b", q_lower):
        metric_hit = _find_metric_with_synonyms(q_lower) or default_num
        if metric_hit:
            is_avg_q = bool(re.search(r"\b(average|mean|avg)\b", q_lower))
            return StructuredQueryPlan(
                operation=AnalyticalOperation.MEAN if is_avg_q else AnalyticalOperation.SUM,
                target_column=metric_hit,
                filters=direct_date_f + _extract_value_filters(cleaned, schema_info),
                confidence=0.94,
            )

    # 0f. Explicit 'average order value' / AOV -> mean of primary additive money measure (never quantity!)
    if re.search(r"\b(average order value|avg order value|mean order value|aov)\b", q_lower) and default_num:
        date_filters, date_err = _extract_date_filters(q_lower, date_cols)
        if date_err:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.UNSUPPORTED,
                unsupported_reason=date_err,
                confidence=0.95,
            )
        val_filters = _extract_value_filters(cleaned, schema_info)
        return StructuredQueryPlan(
            operation=AnalyticalOperation.MEAN,
            target_column=default_num,
            filters=date_filters + val_filters,
            confidence=0.95,
        )

    # 1. Recommendations / Overview / Business-health summary requests
    if re.search(
        r"\b(recommend|recommendation|recommendations|suggest|suggestions|overview|summarize|summary|explore|insights)\b"
        r"|(how\s+(?:is|are)\s+(?:my|the|our)?\s*(?:business|sales|revenue|company|store|performance|data)\s+doing)"
        r"|(overall\s+(?:status|health|performance))",
        q_lower,
    ):
        if date_cols and default_num:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.TREND_SUMMARY,
                target_column=default_num,
                time_column=date_cols[0],
                group_by=[cat_cols[0]] if cat_cols else None,
                time_granularity=TimeGranularity.MONTH,
                aggregation=AggregationFunction.SUM,
                confidence=0.9,
            )
        if default_num and cat_cols:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.HIGHEST_LOWEST_GROUPS,
                target_column=default_num,
                group_by=[cat_cols[0]],
                aggregation=AggregationFunction.SUM,
                sort_order="desc",
                limit=10,
                confidence=0.85
            )
        elif cat_cols:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.TOP_N_CATEGORIES,
                target_column=cat_cols[0],
                limit=10,
                confidence=0.85
            )
        elif default_num:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.DISTRIBUTION_SUMMARY,
                target_column=default_num,
                confidence=0.85
            )
        else:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.COUNT,
                confidence=0.85
            )

    # Missing / quality checks
    if re.search(r"\b(missing|null|n\/a|blank|empty)\b", q_lower):
        target = find_matching_column(cols, q_lower)
        return StructuredQueryPlan(
            operation=AnalyticalOperation.MISSING_COUNT,
            target_column=target,
            confidence=0.8
        )

    # Duplicate check
    if re.search(r"\b(duplicate|duplicates|duplicated)\b", q_lower):
        return StructuredQueryPlan(
            operation=AnalyticalOperation.DUPLICATE_COUNT,
            confidence=0.8
        )

    # Correlation check (Universal Schema-Agnostic Resolution)
    if re.search(r"\b(correlat\w*|relationship|association)\b", q_lower):
        # 1. Match explicitly mentioned columns from the question in order of appearance
        found_matches = []
        for col in sorted(cols, key=len, reverse=True):
            col_l = col.lower()
            m = re.search(rf"\b{re.escape(col_l)}\b", q_lower)
            if m:
                found_matches.append((m.start(), col))
            elif len(col_l) > 3 and col_l in q_lower:
                found_matches.append((q_lower.find(col_l), col))

        # Sort by appearance position in user's question
        found_matches.sort(key=lambda x: x[0])
        mentioned_cols = []
        for _, col in found_matches:
            if col not in mentioned_cols:
                mentioned_cols.append(col)

        # Case A: User explicitly specified two or more columns (e.g. "correlation between salary and bonus")
        if len(mentioned_cols) >= 2:
            primary = mentioned_cols[0]
            comp = [mentioned_cols[1]]
            if len(mentioned_cols) > 2:
                comp = mentioned_cols[1:]
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CORRELATION,
                target_column=primary,
                comparison_columns=comp,
                confidence=0.9
            )

        # Case B: User specified one column (e.g. "what correlates with revenue?")
        elif len(mentioned_cols) == 1:
            primary = mentioned_cols[0]
            # Exclude identifiers from default correlation discovery!
            comp = [c for c in eligible_metrics if c != primary]
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CORRELATION,
                target_column=primary,
                comparison_columns=comp if comp else None,
                confidence=0.85
            )

        # Case C: General discovery correlation across dataset
        else:
            primary = default_num
            comp = [c for c in eligible_metrics if c != primary]
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CORRELATION,
                target_column=primary,
                comparison_columns=comp if comp else None,
                confidence=0.85
            )

    # Ambiguous comparison ("Compare these" / "Compare metrics")
    if re.search(r"\bcompare\b", q_lower):
        explicit_mentioned = [c for c in cols if c not in id_cols and (re.search(rf"\b{re.escape(c.lower())}\b", q_lower) or (len(c) > 3 and c.lower() in q_lower))]
        if len(explicit_mentioned) >= 2 and all(c in num_cols for c in explicit_mentioned[:2]):
            return StructuredQueryPlan(
                operation=AnalyticalOperation.COMPARE_METRICS,
                target_column=explicit_mentioned[0],
                comparison_columns=explicit_mentioned[1:4],
                confidence=0.85,
            )
        exp_num = find_matching_column(num_cols, q_lower) or ctx_num
        exp_cat = find_matching_column(cat_cols, q_lower) or ctx_cat
        if exp_num and exp_cat:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.COMPARE_GROUPS,
                target_column=exp_num,
                group_by=[exp_cat],
                aggregation=AggregationFunction.MEAN,
                confidence=0.85,
            )
        if len(recent_cols) >= 2 and all(c in num_cols for c in recent_cols[:2]):
            return StructuredQueryPlan(
                operation=AnalyticalOperation.COMPARE_METRICS,
                target_column=recent_cols[0],
                comparison_columns=recent_cols[1:4],
                confidence=0.85,
            )
        opts_m = ", ".join(eligible_metrics[:4]) or ", ".join(num_cols[:4]) or "none"
        opts_c = ", ".join(cat_cols[:4]) or "none"
        return StructuredQueryPlan(
            operation=AnalyticalOperation.CLARIFICATION_NEEDED,
            intent=UserIntent.CLARIFICATION,
            clarification_message=(
                f"Which columns or groups would you like to compare? "
                f"Available metrics: {opts_m}; categories: {opts_c}."
            ),
            confidence=0.9,
        )

    # Trend / Time-series ambiguity check ("Find the trend")
    if re.search(r"\b(trend|trends|over time|monthly|daily|quarterly|yearly)\b", q_lower):
        if not date_cols:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CLARIFICATION_NEEDED,
                intent=UserIntent.CLARIFICATION,
                clarification_message=(
                    "Trend analysis over time requires a date or time column, but none was detected in this dataset. "
                    f"Available columns: {', '.join([c for c in cols if c not in id_cols][:5])}."
                ),
                confidence=0.9,
            )
        t_col = find_matching_column(date_cols, q_lower) or date_cols[0]
        m_col = find_matching_column(num_cols, q_lower) or ctx_num
        if not m_col:
            if len(eligible_metrics) == 1:
                m_col = eligible_metrics[0]
            elif len(eligible_metrics) > 1:
                return StructuredQueryPlan(
                    operation=AnalyticalOperation.CLARIFICATION_NEEDED,
                    intent=UserIntent.CLARIFICATION,
                    clarification_message=(
                        f"Which metric should I track over '{t_col}'? "
                        f"Candidate metrics: {', '.join(eligible_metrics[:5])}."
                    ),
                    confidence=0.9,
                )
        if m_col:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.TIME_AGGREGATION,
                target_column=m_col,
                time_column=t_col,
                aggregation=AggregationFunction.SUM,
                confidence=0.88,
            )

    # Ambiguous "Analyze performance" without named metric
    if re.search(r"\bperformance\b", q_lower):
        perf_col = find_matching_column(num_cols, q_lower) or ctx_num
        if not perf_col:
            perf_col = next(
                (c for c in eligible_metrics if any(k in c.lower() for k in ("perf", "score", "rating", "efficiency"))),
                None,
            )
        if perf_col:
            g_col = find_matching_column(cat_cols, q_lower) or ctx_cat
            if g_col:
                return StructuredQueryPlan(
                    operation=AnalyticalOperation.GROUP_BY_AGGREGATION,
                    target_column=perf_col,
                    group_by=[g_col],
                    aggregation=AggregationFunction.MEAN,
                    confidence=0.85,
                )
            return StructuredQueryPlan(
                operation=AnalyticalOperation.DISTRIBUTION_SUMMARY,
                target_column=perf_col,
                confidence=0.82,
            )
        return StructuredQueryPlan(
            operation=AnalyticalOperation.CLARIFICATION_NEEDED,
            intent=UserIntent.CLARIFICATION,
            clarification_message=(
                "Could you clarify which metric represents performance in this dataset? "
                f"Available numeric columns: {', '.join(eligible_metrics[:5]) or 'none'}."
            ),
            confidence=0.9,
        )

    # Outliers / anomalies
    if re.search(r"\b(outlier|outliers|anomal|anomaly|anomalies|unusual|extreme)\b", q_lower):
        explicit_out = find_matching_column(num_cols, q_lower) or ctx_num
        if not explicit_out and len(eligible_metrics) > 1:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CLARIFICATION_NEEDED,
                intent=UserIntent.CLARIFICATION,
                clarification_message=(
                    "Which numeric column should I inspect for outliers and anomalies? "
                    f"Available metrics: {', '.join(eligible_metrics[:5])}."
                ),
                confidence=0.9,
            )
        target = explicit_out or default_num
        return StructuredQueryPlan(
            operation=AnalyticalOperation.OUTLIER_SUMMARY,
            target_column=target,
            confidence=0.8
        )

    # Numerical Filtering and Threshold Counts (e.g. "how many records have alcohol > 12", "records with revenue >= 5000")
    thresh_match = re.search(
        r"\b(?:how many|count|number of)\b.*?\b(?:where|with|have|having|whereby)?\s*([a-zA-Z0-9_\.\-]+)\s*(>=|<=|>|<|==|!=|greater than or equal to|less than or equal to|greater than|more than|exceeds?|less than|fewer than|above|below|over|under|equals?)\s*([0-9]+(?:\.[0-9]+)?)",
        q_lower
    )
    if not thresh_match:
        thresh_match = re.search(
            r"\b([a-zA-Z0-9_\.\-]+)\s*(>=|<=|>|<|==|!=)\s*([0-9]+(?:\.[0-9]+)?)\b",
            q_lower
        )
    if thresh_match:
        cand_col = thresh_match.group(1).strip()
        raw_op = thresh_match.group(2).strip()
        raw_val = float(thresh_match.group(3).strip())
        matched_col = None
        for col in cols:
            col_l = col.lower()
            if col_l == cand_col.lower() or cand_col.lower() in col_l or col_l in cand_col.lower():
                matched_col = col
                break
        if matched_col and matched_col in num_cols:
            op_map = {
                ">": FilterOperator.GT,
                "greater than": FilterOperator.GT,
                "more than": FilterOperator.GT,
                "exceeds": FilterOperator.GT,
                "exceed": FilterOperator.GT,
                "above": FilterOperator.GT,
                "over": FilterOperator.GT,
                ">=": FilterOperator.GTE,
                "greater than or equal to": FilterOperator.GTE,
                "<": FilterOperator.LT,
                "less than": FilterOperator.LT,
                "fewer than": FilterOperator.LT,
                "below": FilterOperator.LT,
                "under": FilterOperator.LT,
                "<=": FilterOperator.LTE,
                "less than or equal to": FilterOperator.LTE,
                "==": FilterOperator.EQ,
                "equals": FilterOperator.EQ,
                "equal": FilterOperator.EQ,
                "!=": FilterOperator.NEQ
            }
            filt_op = op_map.get(raw_op, FilterOperator.GT)
            return StructuredQueryPlan(
                operation=AnalyticalOperation.THRESHOLD_COUNT,
                target_column=matched_col,
                filters=[QueryFilter(column=matched_col, operator=filt_op, value=raw_val)],
                confidence=0.9
            )

    # Row / Record Count (checked before Sum so "Total count of records" maps to count)
    if re.search(r"\b(how many rows|record count|row count|number of rows|count of records|total rows|total records)\b", q_lower) or (
        re.search(r"\bcount\b", q_lower) and not re.search(r"\b(sum|revenue|sales|profit|price|amount|cost)\b", q_lower)
    ):
        return StructuredQueryPlan(
            operation=AnalyticalOperation.COUNT,
            confidence=0.85
        )

    # Median
    if re.search(r"\b(median|50th percentile)\b", q_lower):
        target = find_matching_column(num_cols, q_lower) or default_num
        return StructuredQueryPlan(
            operation=AnalyticalOperation.MEDIAN,
            target_column=target,
            confidence=0.85
        )

    # Min / Minimum (standalone scalar)
    if re.search(r"\b(min|minimum|lowest value|min value)\b", q_lower) and not re.search(r"\b(group|by|category|product|region|observations?|records?|rows?)\b", q_lower):
        target = find_matching_column(num_cols, q_lower) or default_num
        if target:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.MIN,
                target_column=target,
                confidence=0.85
            )

    # Max / Maximum (standalone scalar)
    if re.search(r"\b(max|maximum|highest value|max value)\b", q_lower) and not re.search(r"\b(group|by|category|product|region|performed|best|observations?|records?|rows?)\b", q_lower):
        explicit_max = find_matching_column(num_cols, q_lower) or ctx_num
        if not explicit_max and len(eligible_metrics) > 1:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CLARIFICATION_NEEDED,
                intent=UserIntent.CLARIFICATION,
                clarification_message=(
                    "Multiple numeric metrics are available. Which column should I find the highest value for? "
                    f"Options: {', '.join(eligible_metrics[:5])}."
                ),
                confidence=0.9,
            )
        target = explicit_max or default_num
        if target:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.MAX,
                target_column=target,
                confidence=0.85
            )

    # Period Peak/Bottom Ranking (e.g. "Which month had the highest revenue?", "lowest quarter by sales")
    if date_cols and re.search(r"\b(which|what)\s+(month|quarter|year|week|day)\b", q_lower) and re.search(r"\b(highest|lowest|best|worst|most|least|peak|top|bottom)\b", q_lower):
        gran_m = re.search(r"\b(month|quarter|year|week|day)\b", q_lower)
        gran = gran_m.group(1) if gran_m else "month"
        target_m = find_matching_column(num_cols, q_lower) or default_num
        is_low = bool(re.search(r"\b(lowest|worst|least|bottom)\b", q_lower))
        if target_m:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.TIME_AGGREGATION,
                target_column=target_m,
                time_column=date_cols[0],
                time_granularity=gran,
                aggregation=AggregationFunction.SUM,
                sort_order="asc" if is_low else "desc",
                limit=1,
                filters=_extract_value_filters(question, schema_info),
                confidence=0.92,
            )

    # Top-N / Bottom-N Queries (checked BEFORE standalone SUM/MEAN so "Top 5 product_id by total quantity" ranks groups!)
    is_top_query = bool(re.search(r"\b(top|highest|peak|most|leading|best)\b", q_lower))
    is_bottom_query = bool(re.search(r"\b(bottom|lowest|least|worst)\b", q_lower))

    if is_top_query or is_bottom_query:
        limit_match = re.search(r"\b(?:top|bottom|highest|lowest)\s*(\d+)\b", q_lower)
        if not limit_match:
            limit_match = re.search(r"\b(\d+)\s*(?:highest|lowest|top|bottom)\b", q_lower)
        limit_val = int(limit_match.group(1)) if limit_match else 10
        if limit_val > 50:
            limit_val = 50
        elif limit_val < 1:
            limit_val = 10

        # Allow matching any categorical column OR any ID column whose base name appears (e.g. "products" -> "product_id")
        groupable_cols = list(dict.fromkeys(
            cat_cols + [
                c for c in id_cols
                if c.lower() in q_lower
                or (c.lower().endswith("_id") and c.lower()[:-3] in q_lower)
            ]
        ))
        num_target = find_matching_column(num_cols, q_lower) or ctx_num
        # Prefer explicit group mention after "top N ..." or before "by ..."
        cat_target = find_matching_column(groupable_cols, q_lower) or ctx_cat

        if not num_target and not cat_target and len(eligible_metrics) > 1:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.CLARIFICATION_NEEDED,
                intent=UserIntent.CLARIFICATION,
                clarification_message=(
                    "Which metric or category would you like to rank? "
                    f"Metrics: {', '.join(eligible_metrics[:4])}; categories: {', '.join(cat_cols[:4]) or 'none'}."
                ),
                confidence=0.9,
            )
        num_target = num_target or default_num

        is_explicit_obs = bool(re.search(r"\b(observations?|values?|records?|rows?|drivers?|cases?|instances?)\b", q_lower))
        agg_fn = AggregationFunction.MEAN if re.search(r"\b(average|mean|avg)\b", q_lower) else AggregationFunction.SUM
        val_filters = _extract_value_filters(question, schema_info)

        if cat_target and not is_explicit_obs:
            if num_target:
                return StructuredQueryPlan(
                    operation=AnalyticalOperation.HIGHEST_LOWEST_GROUPS,
                    target_column=num_target,
                    group_by=[cat_target],
                    aggregation=agg_fn,
                    sort_order="asc" if is_bottom_query else "desc",
                    limit=limit_val,
                    filters=val_filters,
                    confidence=0.92,
                )
            return StructuredQueryPlan(
                operation=AnalyticalOperation.TOP_N_CATEGORIES,
                target_column=cat_target,
                limit=limit_val,
                filters=val_filters,
                confidence=0.88,
            )

        if num_target:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.BOTTOM_N_OBSERVATIONS if is_bottom_query else AnalyticalOperation.TOP_N_OBSERVATIONS,
                target_column=num_target,
                sort_order="asc" if is_bottom_query else "desc",
                limit=limit_val,
                filters=val_filters,
                confidence=0.9,
            )

    # Average / Mean (with value + date filter support and explicit "by <group>")
    if re.search(r"\b(average|mean|avg)\b", q_lower):
        target = find_matching_column(num_cols, q_lower) or default_num
        date_filters, date_err = _extract_date_filters(q_lower, date_cols)
        if date_err:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.UNSUPPORTED,
                unsupported_reason=date_err,
                confidence=0.95
            )
        val_filters = _extract_value_filters(question, schema_info)
        all_filters = date_filters + val_filters
        filtered_cols = {f.column for f in val_filters}

        group_col = None
        by_match = re.search(r"\bby\s+([a-zA-Z0-9_\s]+?)(?:\s+(?:in|for|where|with)\b|$)", q_lower)
        if by_match:
            group_col = find_matching_column(cat_cols + id_cols, by_match.group(1))
        if not group_col and not val_filters:
            group_col = find_matching_column([c for c in cat_cols if c not in filtered_cols], q_lower)
        group = [group_col] if group_col else None

        if group:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.GROUP_BY_AGGREGATION,
                target_column=target,
                group_by=group,
                aggregation=AggregationFunction.MEAN,
                filters=all_filters,
                confidence=0.88
            )
        return StructuredQueryPlan(
            operation=AnalyticalOperation.MEAN,
            target_column=target,
            filters=all_filters,
            confidence=0.88
        )

    # Total / Sum (with value + date filter support and explicit "by <group>")
    if re.search(r"\b(total|sum|aggregate)\b", q_lower):
        target = find_matching_column(num_cols, q_lower) or default_num
        date_filters, date_err = _extract_date_filters(q_lower, date_cols)
        if date_err:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.UNSUPPORTED,
                unsupported_reason=date_err,
                confidence=0.95
            )
        val_filters = _extract_value_filters(question, schema_info)
        all_filters = date_filters + val_filters
        filtered_cols = {f.column for f in val_filters}

        group_col = None
        by_match = re.search(r"\bby\s+([a-zA-Z0-9_\s]+?)(?:\s+(?:in|for|where|with)\b|$)", q_lower)
        if by_match:
            group_col = find_matching_column(cat_cols + id_cols, by_match.group(1))
        if not group_col and not val_filters:
            group_col = find_matching_column([c for c in cat_cols if c not in filtered_cols], q_lower)
        group = [group_col] if group_col else None

        if group:
            return StructuredQueryPlan(
                operation=AnalyticalOperation.GROUP_BY_AGGREGATION,
                target_column=target,
                group_by=group,
                aggregation=AggregationFunction.SUM,
                filters=all_filters,
                confidence=0.88
            )
        return StructuredQueryPlan(
            operation=AnalyticalOperation.SUM,
            target_column=target,
            filters=all_filters,
            confidence=0.88
        )

    # Plain filtered metric lookup (e.g. 'revenue for the north region' without explicit 'total'/'sum')
    val_filters_direct = _extract_value_filters(cleaned, schema_info)
    date_filters_direct, _ = _extract_date_filters(q_lower, date_cols)
    if (val_filters_direct or date_filters_direct) and find_matching_column(num_cols, q_lower):
        target_direct = find_matching_column(num_cols, q_lower) or default_num
        is_avg_direct = bool(re.search(r"\b(average|mean|avg)\b", q_lower))
        return StructuredQueryPlan(
            operation=AnalyticalOperation.MEAN if is_avg_direct else AnalyticalOperation.SUM,
            target_column=target_direct,
            filters=date_filters_direct + val_filters_direct,
            confidence=0.9,
        )

    # General row count fallback
    if re.search(r"\b(rows?|records?|how many)\b", q_lower):
        return StructuredQueryPlan(
            operation=AnalyticalOperation.COUNT,
            confidence=0.8
        )

    # If unanswerable directly
    return StructuredQueryPlan(
        operation=AnalyticalOperation.CLARIFICATION_NEEDED,
        clarification_message=(
            "Could you please clarify your question? "
            "You can ask me to calculate summary metrics, analyze distributions, inspect outliers, or explore correlations across your dataset."
        ),
        confidence=0.5
    )


def plan_user_query(
    question: str,
    schema_info: Dict[str, Any],
    recent_messages: Optional[List[Dict[str, str]]] = None,
    db: Optional[Session] = None
) -> StructuredQueryPlan:
    """
    Translates user's question into a StructuredQueryPlan.
    Step 0: Intent classification priority (<0.1ms).
    Non-analytical intents (greetings, platform help, general conversation, unsupported, clarification)
    return immediately with confidence=1.0 without calling the LLM planner.
    Step 1: Evaluates deterministic analytical heuristic planner (<1ms).
    Step 2: Dispatches to multi-provider AI planner for nuanced queries.
    """
    cleaned_question = disarm_prompt_injections(question)

    # 0a. Resolve short follow-ups/affirmatives BEFORE intent classification so AI=ON matches AI=OFF
    followup_resolved = _resolve_followup_question(cleaned_question, recent_messages, schema_info)
    if followup_resolved:
        cleaned_question = disarm_prompt_injections(followup_resolved)

    # 0. Intent Classification Priority Stage (<0.1ms)
    intent, immediate_response = classify_user_intent(cleaned_question, schema_info)
    if intent != UserIntent.ANALYTICAL_QUERY:
        logger.info(f"Intent classified deterministically as {intent.value} (<0.1ms). Skipping analytical query planning.")
        return StructuredQueryPlan(
            operation=AnalyticalOperation.CLARIFICATION_NEEDED,
            intent=intent,
            clarification_message=immediate_response,
            confidence=1.0
        )

    # 1. Fast-path deterministic evaluation (<1ms)
    fast_plan = generate_heuristic_plan(cleaned_question, schema_info, recent_messages=recent_messages)
    if fast_plan.intent is None:
        fast_plan.intent = UserIntent.ANALYTICAL_QUERY

    if fast_plan.confidence >= 0.8:
        logger.info(
            f"Fast-path heuristic query plan executed in <1ms: {fast_plan.operation} "
            f"(target={fast_plan.target_column}, group={fast_plan.group_by})"
        )
        return fast_plan

    # 2. Multi-provider AI planner (strictly for analytical queries)
    router = get_provider_router()
    safe_history = [
        {"role": str(m.get("role", "user")), "content": disarm_prompt_injections(str(m.get("content", "")))}
        for m in (recent_messages or [])[-4:]
        if isinstance(m, dict)
    ]

    prompt_payload = {
        "user_question": cleaned_question,
        "dataset_schema": schema_info,
        "recent_conversation_context": safe_history,
    }

    user_prompt = (
        f"Translate the following user question into a StructuredQueryPlan JSON object.\n"
        f"Context and schema:\n"
        f"```json\n{json.dumps(prompt_payload, indent=2)}\n```\n\n"
        f"Return ONLY valid JSON matching the StructuredQueryPlan schema."
    )

    id_cols = {
        c["name"] if isinstance(c, dict) else str(c)
        for c in (schema_info.get("columns") or [])
        if isinstance(c, dict) and (c.get("is_identifier") or c.get("semantic_type") == "identifier")
    }

    try:
        response = router.generate_chat_completion(
            system_prompt=PLANNER_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            json_mode=True,
            db=db
        )

        if response.status == "success" and response.text_content:
            data = extract_json_from_text(response.text_content)
            if data:
                try:
                    plan = StructuredQueryPlan.model_validate(data)
                    if plan.intent is None:
                        plan.intent = UserIntent.ANALYTICAL_QUERY
                    # Prevent AI from mistaking an identifier column for an analytical metric unless explicitly named
                    if (
                        plan.target_column in id_cols
                        and plan.target_column.lower() not in cleaned_question.lower()
                        and plan.operation not in (AnalyticalOperation.UNIQUE_COUNT, AnalyticalOperation.DISTINCT_SUMMARY, AnalyticalOperation.CLARIFICATION_NEEDED)
                    ):
                        eligible = schema_info.get("eligible_metrics") or []
                        if len(eligible) == 1:
                            plan.target_column = eligible[0]
                        else:
                            return StructuredQueryPlan(
                                operation=AnalyticalOperation.CLARIFICATION_NEEDED,
                                intent=UserIntent.CLARIFICATION,
                                clarification_message=(
                                    f"'{plan.target_column}' looks like an identifier rather than a measure. "
                                    f"Did you want to analyze one of: {', '.join(eligible[:4]) or 'count'}?"
                                ),
                                confidence=0.85,
                            )
                    return plan
                except Exception as parse_err:
                    logger.warning(f"StructuredQueryPlan validation failed: {sanitize_provider_message(str(parse_err))}")
    except Exception as exc:
        logger.error(f"AI Query Planning failed: {sanitize_provider_message(str(exc))}")

    # Deterministic fallback planner
    logger.info("Falling back to deterministic heuristic planner.")
    fallback_plan = generate_heuristic_plan(cleaned_question, schema_info, recent_messages=recent_messages)
    if fallback_plan.intent is None:
        fallback_plan.intent = UserIntent.ANALYTICAL_QUERY
    return fallback_plan
