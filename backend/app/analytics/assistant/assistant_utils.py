import logging
import math
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

from app.analytics.insights.evidence_sanitizer import is_sensitive_column_name, sanitize_untrusted_text, scrub_pii
from app.analytics.profiling import classify_column_semantics

logger = logging.getLogger(__name__)


def infer_semantic_type(series: pd.Series) -> str:
    """
    Infers the canonical semantic type of a Pandas Series using the unified profiling engine:
    numeric, categorical, binary, boolean, datetime, temporal, identifier, text, empty, or mixed.
    """
    classification = classify_column_semantics(series)
    return classification["semantic_type"]


def is_eligible_analytical_metric(series: pd.Series) -> bool:
    """
    Universal check whether a column is eligible for default statistical analysis
    and correlation rankings.
    Excludes identifiers, booleans, datetime, temporal, text, empty, and zero-variance columns.
    Legitimate numeric measures (continuous floats, non-identifier integers with variance) pass.
    """
    if pd.api.types.is_bool_dtype(series):
        return False

    sem_info = classify_column_semantics(series)
    sem_type = sem_info["semantic_type"]

    # Exclude non-analytical types from default metric rankings
    if sem_type in ("identifier", "boolean", "datetime", "temporal", "text", "empty", "mixed"):
        return False

    # Check numeric feasibility
    valid = pd.to_numeric(series, errors="coerce").dropna()
    valid = valid[~np.isinf(valid)]
    if len(valid) < 3 or valid.nunique() <= 1:
        return False

    # Exclude pure binary indicator flags from continuous correlation discovery
    if set(valid.unique()).issubset({0, 1, 0.0, 1.0}):
        return False

    return True


def extract_compact_dataset_schema(df: pd.DataFrame) -> Dict[str, Any]:
    """
    Extracts a privacy-first, compact schema description of the dataset
    to provide context to the LLM query planner.
    Guarantees that raw user data is never leaked.
    Explicitly tags identifiers and eligible analytical metrics.
    """
    total_rows = len(df)
    columns_info: List[Dict[str, Any]] = []
    eligible_metrics: List[str] = []
    identifier_columns: List[str] = []

    for col in df.columns:
        series = df[col]
        col_str = str(col)
        sanitized_col_name = sanitize_untrusted_text(col_str, max_length=64)
        classification = classify_column_semantics(series)
        semantic_type = classification["semantic_type"]
        confidence = classification["confidence"]
        is_id = (semantic_type == "identifier")
        is_eligible = is_eligible_analytical_metric(series)
        null_count = int(series.isna().sum())
        unique_count = int(series.nunique(dropna=True))

        if is_id:
            identifier_columns.append(sanitized_col_name)
        elif is_eligible:
            eligible_metrics.append(sanitized_col_name)

        info: Dict[str, Any] = {
            "name": sanitized_col_name,
            "semantic_type": semantic_type,
            "semantic_confidence": confidence,
            "is_identifier": is_id,
            "is_eligible_metric": is_eligible,
            "null_count": null_count,
            "unique_count": unique_count,
        }

        if semantic_type in ("numeric", "binary"):
            valid = series.dropna()
            valid = valid[~np.isinf(valid)]
            if len(valid) > 0:
                try:
                    c_min = float(valid.min())
                    c_max = float(valid.max())
                    c_mean = float(valid.mean())
                    info["min"] = round(c_min, 2) if not math.isnan(c_min) else None
                    info["max"] = round(c_max, 2) if not math.isnan(c_max) else None
                    info["mean"] = round(c_mean, 2) if not math.isnan(c_mean) else None
                except Exception:
                    pass

        elif semantic_type in ("categorical", "boolean", "identifier"):
            if not is_id and not is_sensitive_column_name(col_str):
                # Provide at most 5 sanitized representative category values for LLM prompts
                sample_cats = series.dropna().unique()[:5]
                clean_samples = [
                    sanitize_untrusted_text(str(val), max_length=40)
                    for val in sample_cats
                    if str(val).strip()
                ]
                info["sample_values"] = clean_samples
            # Attach local-only exact value lookup for deterministic filter matching (never sent to LLM)
            if not is_sensitive_column_name(col_str) and 0 < unique_count <= 250:
                info["_local_distinct_values"] = [
                    str(val).strip()
                    for val in series.dropna().unique()[:250]
                    if str(val).strip()
                ]

        elif semantic_type in ("datetime", "temporal"):
            try:
                dt_series = pd.to_datetime(series, errors="coerce").dropna()
                if len(dt_series) > 0:
                    info["min_date"] = dt_series.min().strftime("%Y-%m-%d")
                    info["max_date"] = dt_series.max().strftime("%Y-%m-%d")
            except Exception:
                pass

        columns_info.append(info)

    return {
        "total_rows": total_rows,
        "total_columns": len(df.columns),
        "columns": columns_info,
        "eligible_metrics": eligible_metrics,
        "identifier_columns": identifier_columns
    }


def resolve_column_name(target: Optional[str], valid_columns: List[str]) -> Optional[str]:
    """
    Robustly resolves a requested column name to an actual column present in the dataset.
    Handles case-insensitivity, whitespace, underscores, and unambiguous partial matches.
    """
    if not target or not isinstance(target, str):
        return None

    norm_target = target.strip()
    if not norm_target:
        return None

    # 1. Exact match
    if norm_target in valid_columns:
        return norm_target

    # 2. Case-insensitive match
    lower_target = norm_target.lower()
    for col in valid_columns:
        if str(col).lower() == lower_target:
            return col

    # 3. Normalized whitespace / underscore / hyphen match
    slug_target = lower_target.replace("_", "").replace("-", "").replace(" ", "").replace(".", "")
    for col in valid_columns:
        slug_col = str(col).lower().replace("_", "").replace("-", "").replace(" ", "").replace(".", "")
        if slug_target == slug_col:
            return col

    # 4. Target is substring of column or vice versa (unambiguous only)
    candidate_matches = [
        col for col in valid_columns
        if slug_target in str(col).lower().replace("_", "").replace("-", "").replace(" ", "")
        or str(col).lower().replace("_", "").replace("-", "").replace(" ", "") in slug_target
    ]
    if len(candidate_matches) == 1:
        return candidate_matches[0]

    return None


def disarm_prompt_injections(text: str) -> str:
    """Redacts potential injection payloads and PII from natural language questions."""
    return sanitize_untrusted_text(text, max_length=500)


def generate_suggested_questions(
    schema_info: Dict[str, Any],
    plan: Optional[Any] = None,
    asked_questions: Optional[List[str]] = None
) -> List[str]:
    """
    Generates 3 to 4 context-aware, clickable follow-up analytical questions
    tailored to the dataset schema and the immediate analytical context.
    Strictly excludes questions that have already been asked in the conversation history.
    """
    import re

    def normalize_q(text: str) -> str:
        return re.sub(r"[^a-z0-9]", "", str(text or "").lower())

    asked_set = {normalize_q(q) for q in (asked_questions or []) if q and isinstance(q, str)}

    cols_meta = schema_info.get("columns", [])
    num_cols = []
    cat_cols = []
    date_cols = []

    for c in cols_meta:
        if isinstance(c, dict):
            name = c.get("name")
            stype = c.get("semantic_type")
            is_id = c.get("is_identifier", False)
            is_eligible = c.get("is_eligible_metric", False)
        else:
            name = str(c)
            stype = "numeric"
            is_id = False
            is_eligible = True

        if not name or is_id:
            continue

        if (stype == "numeric" or is_eligible) and not is_id:
            num_cols.append(name)
        elif stype in ("categorical", "text") and not is_id:
            cat_cols.append(name)
        elif stype in ("datetime", "temporal"):
            date_cols.append(name)

    # Fallbacks from schema_info keys if present
    if not num_cols and "eligible_metrics" in schema_info:
        num_cols = [str(c) for c in schema_info["eligible_metrics"]]
    elif not num_cols and "numerical_columns" in schema_info:
        num_cols = [str(c) for c in schema_info["numerical_columns"] if not str(c).lower().endswith("id")]

    if not cat_cols and "categorical_columns" in schema_info:
        cat_cols = [str(c) for c in schema_info["categorical_columns"] if not str(c).lower().endswith("id")]
    if not date_cols and "datetime_columns" in schema_info:
        date_cols = [str(c) for c in schema_info["datetime_columns"]]

    target_col = None
    op = None
    intent_val = None
    if plan:
        target_col = getattr(plan, "target_column", None) if not isinstance(plan, dict) else plan.get("target_column")
        raw_op = getattr(plan, "operation", None) if not isinstance(plan, dict) else plan.get("operation")
        op = raw_op.value if hasattr(raw_op, "value") else str(raw_op or "").lower()
        raw_intent = getattr(plan, "intent", None) if not isinstance(plan, dict) else plan.get("intent")
        intent_val = raw_intent.value if hasattr(raw_intent, "value") else str(raw_intent or "").lower()

    # For conversational turns, greetings, help, and unsupported operations:
    # Strictly return genuinely generic platform-use suggestions without injecting dataset columns.
    is_non_analytical = (
        op in ("clarification_needed", "unsupported") or
        intent_val in ("greeting", "platform_help", "general_conversation", "clarification", "unsupported")
    )
    if is_non_analytical:
        generic_candidates = [
            "What can Sightloom help me analyze?",
            "What are the key statistical metrics for this dataset?",
            "Are there any outliers or unusual values?",
            "What is the distribution of key variables?",
            "Are there any missing or null records in this dataset?",
            "Are there any duplicate rows in this dataset?",
            "What types of analysis can I run?"
        ]
        fresh = [q for q in generic_candidates if normalize_q(q) not in asked_set]
        return fresh[:4]

    # Reorder num_cols to focus on the active target column first if present, then secondary metrics
    active_num = target_col if (target_col and target_col in num_cols) else (num_cols[0] if num_cols else None)
    other_nums = [c for c in num_cols if c != active_num]

    candidates: List[str] = []

    # 1. Contextual follow-ups based on the immediate analytical operation and column
    if active_num:
        if op in ("mean", "average", "sum", "median", "count"):
            if cat_cols:
                candidates.append(f"Which {cat_cols[0]} has the highest {active_num}?")
            candidates.append(f"Are there any outliers in {active_num}?")
            if date_cols:
                candidates.append(f"Show monthly trend for {active_num}")
            if other_nums:
                candidates.append(f"What is the correlation between {active_num} and {other_nums[0]}?")
            candidates.append(f"What is the distribution of {active_num}?")

        elif op == "correlation":
            candidates.append(f"What is the distribution of {active_num}?")
            if other_nums:
                candidates.append(f"Are there any outliers in {other_nums[0]}?")
                candidates.append(f"What is the average {other_nums[0]}?")
            if cat_cols:
                candidates.append(f"Which {cat_cols[0]} has the highest {active_num}?")

        elif op == "outlier_summary":
            candidates.append(f"What is the distribution of {active_num}?")
            candidates.append(f"What is the average {active_num}?")
            if cat_cols:
                candidates.append(f"Which {cat_cols[0]} has the highest {active_num}?")
            if date_cols:
                candidates.append(f"Show monthly trend for {active_num}")

        elif op in ("group_by_aggregation", "highest_lowest_groups", "compare_groups"):
            if len(cat_cols) > 1:
                candidates.append(f"Compare {active_num} across {cat_cols[1]}")
            candidates.append(f"What is the average {active_num}?")
            candidates.append(f"Are there any outliers in {active_num}?")
            if other_nums:
                candidates.append(f"What is the correlation between {active_num} and {other_nums[0]}?")

        elif op in ("time_aggregation", "trend_summary"):
            if cat_cols:
                candidates.append(f"Which {cat_cols[0]} has the highest {active_num}?")
            candidates.append(f"Are there any outliers in {active_num}?")
            candidates.append(f"What is the distribution of {active_num}?")

        elif op in ("top_n_observations", "bottom_n_observations", "threshold_count"):
            candidates.append(f"What is the distribution of {active_num}?")
            candidates.append(f"What is the average {active_num}?")
            candidates.append(f"Are there any outliers in {active_num}?")
            if cat_cols:
                candidates.append(f"Which {cat_cols[0]} has the highest {active_num}?")
            if other_nums:
                candidates.append(f"What is the correlation between {active_num} and {other_nums[0]}?")

    # 2. General cross-feature exploratory candidate pool (rotational diversity)
    for num in num_cols[:4]:
        candidates.append(f"What is the average {num}?")
        candidates.append(f"Are there any outliers in {num}?")
        candidates.append(f"What is the distribution of {num}?")
        if cat_cols:
            candidates.append(f"Which {cat_cols[0]} has the highest {num}?")

    if len(num_cols) >= 2:
        candidates.append(f"What is the correlation between {num_cols[0]} and {num_cols[1]}?")
    if len(num_cols) >= 3:
        candidates.append(f"What is the correlation between {num_cols[0]} and {num_cols[2]}?")
    if len(cat_cols) >= 2 and num_cols:
        candidates.append(f"Compare {num_cols[0]} across {cat_cols[1]}")
    if date_cols and num_cols:
        candidates.append(f"Show monthly trend for {num_cols[0]}")

    # Data quality follow-ups
    candidates.append("Are there any missing or null records in this dataset?")
    candidates.append("Are there any duplicate rows in this dataset?")
    candidates.append("How many total records and columns are in this dataset?")

    # Deduplicate candidate pool while preserving order
    seen_norm = set()
    deduped_candidates = []
    for q in candidates:
        norm = normalize_q(q)
        if norm and norm not in seen_norm:
            seen_norm.add(norm)
            deduped_candidates.append(q)

    # Filter out any question that has already been asked by the user in this session!
    fresh_suggestions = [
        q for q in deduped_candidates
        if normalize_q(q) not in asked_set
    ]

    return fresh_suggestions[:4]

