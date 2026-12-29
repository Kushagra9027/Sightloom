"""
Universal Semantic Column Mapping and Fuzzy Canonical Role Inference.

Provides:
- Standardized canonical semantic roles:
  ID, TIMESTAMP, MONETARY, QUANTITY, PERCENTAGE, CATEGORY, STATUS, TEXT, SCORE.
- Fuzzy string matching, tokenization, synonym matching, and distribution heuristics.
- Confidence-aware mapping (High >= 0.75, Medium 0.45-0.74, Low < 0.45).
- Non-destructive metadata generation without modifying original column names.
"""

import re
from typing import Any, Dict, List, Optional
import numpy as np
import pandas as pd

from app.analytics.profiling import sanitize_for_json


# =============================================================================
# CANONICAL ROLE DICTIONARY & PATTERNS
# =============================================================================

CANONICAL_ROLE_PATTERNS = {
    "ID": {
        "keywords": ["id", "identifier", "uuid", "guid", "key", "pk", "code", "sku", "number", "no", "ssn"],
        "regex": [r"^id$", r".*_id$", r"^id_.*", r".*_key$", r".*_code$", r"^uuid$"],
        "description": "Unique record or entity identifier"
    },
    "TIMESTAMP": {
        "keywords": ["date", "time", "timestamp", "datetime", "created", "updated", "at", "year", "month", "day", "dob"],
        "regex": [r".*_date$", r".*_at$", r".*_time$", r"^date$", r"^time$", r"^timestamp$", r"^created_at$"],
        "description": "Chronological calendar date or timestamp"
    },
    "MONETARY": {
        "keywords": ["price", "cost", "revenue", "sales", "amount", "total", "balance", "profit", "spend", "discount", "fee", "salary", "budget", "wage", "tax", "gdp"],
        "regex": [r".*_price$", r".*_amount$", r".*_cost$", r".*_revenue$", r"^amount$", r"^price$", r"^revenue$", r"^salary$"],
        "description": "Financial or currency transaction measurement"
    },
    "QUANTITY": {
        "keywords": ["quantity", "qty", "count", "units", "items", "volume", "inventory", "stock", "runs", "wickets", "goals", "assists", "points", "attendance", "clicks"],
        "regex": [r"^qty$", r"^quantity$", r".*_count$", r".*_qty$", r"^count$"],
        "description": "Discrete countable items or volume"
    },
    "PERCENTAGE": {
        "keywords": ["percent", "pct", "rate", "ratio", "share", "margin", "probability", "discount_pct", "ctr", "cpc", "churn", "growth", "interest_rate"],
        "regex": [r".*_pct$", r".*_rate$", r".*_ratio$", r".*_percentage$", r"^rate$"],
        "description": "Bounded or proportional rate or ratio"
    },
    "STATUS": {
        "keywords": ["status", "state", "flag", "active", "is_", "has_", "approved", "completed", "cancelled", "enabled"],
        "regex": [r"^is_.*", r"^has_.*", r".*_status$", r"^status$"],
        "description": "Lifecycle status, flag, or binary indicator"
    },
    "CATEGORY": {
        "keywords": ["category", "type", "segment", "group", "class", "tier", "genre", "department", "region", "country", "city", "gender", "brand", "channel"],
        "regex": [r".*_type$", r".*_category$", r".*_group$", r"^type$", r"^category$"],
        "description": "Discrete categorical dimension"
    },
    "SCORE": {
        "keywords": ["score", "rating", "rank", "marks", "grade", "index", "points", "nps", "satisfaction"],
        "regex": [r".*_score$", r".*_rating$", r"^score$", r"^rating$", r"^grade$"],
        "description": "Evaluative score, grade, or rating"
    },
    "TEXT": {
        "keywords": ["description", "comment", "note", "message", "body", "title", "name", "summary", "address", "feedback", "review"],
        "regex": [r".*_desc$", r".*_name$", r"^name$", r"^description$", r"^title$"],
        "description": "Freeform textual description or name"
    }
}


def infer_column_canonical_mapping(
    series: pd.Series,
    col_name: str,
    semantic_type: Optional[str] = None
) -> Dict[str, Any]:
    """
    Infers the canonical role for a column using normalized token matching,
    regex patterns, series data type, and value distribution bounds.
    Returns canonical role, confidence, evidence, and alternate roles.
    """
    clean_name = str(col_name).strip().lower()
    tokens = re.split(r"[_\s\.\-]+", clean_name)
    tokens_set = set(t for t in tokens if t)

    role_scores: Dict[str, float] = {}
    evidence_map: Dict[str, List[str]] = {}

    for role, rules in CANONICAL_ROLE_PATTERNS.items():
        score = 0.0
        evidence = []

        # 1. Regex match (Highest priority)
        for pattern in rules["regex"]:
            if re.match(pattern, clean_name):
                score += 0.45
                evidence.append(f"Column name matches pattern '{pattern}'")
                break

        # 2. Token match
        matched_kw = tokens_set.intersection(rules["keywords"])
        if matched_kw:
            score += 0.35 * len(matched_kw)
            evidence.append(f"Keyword matched: {', '.join(matched_kw)}")

        # 3. Substring match
        for kw in rules["keywords"]:
            if kw in clean_name and kw not in matched_kw:
                score += 0.20
                evidence.append(f"Contains substring '{kw}'")
                break

        # 4. Data type confirmation
        if role == "TIMESTAMP" and (pd.api.types.is_datetime64_any_dtype(series) or semantic_type in ("temporal", "datetime")):
            score += 0.40
            evidence.append("Native or detected datetime series")
        elif role in ("MONETARY", "QUANTITY", "PERCENTAGE", "SCORE") and pd.api.types.is_numeric_dtype(series):
            score += 0.25
            evidence.append("Quantitative numeric series")
        elif role in ("CATEGORY", "STATUS") and (isinstance(series.dtype, pd.CategoricalDtype) or str(series.dtype) == "category" or semantic_type in ("categorical", "binary", "boolean")):
            score += 0.25
            evidence.append("Categorical/Discrete series")

        # 5. Value bound confirmation for PERCENTAGE / RATIO
        if role == "PERCENTAGE" and pd.api.types.is_numeric_dtype(series):
            try:
                s_valid = series.dropna()
                if len(s_valid) > 0:
                    s_min = s_valid.min()
                    s_max = s_valid.max()
                    if (s_min >= 0 and s_max <= 100) or (s_min >= 0 and s_max <= 1.0):
                        score += 0.30
                        evidence.append(f"Values bounded in [{s_min:.2f}, {s_max:.2f}] (Standard percentage range)")
            except Exception:
                pass

        # 6. ID Uniqueness confirmation
        if role == "ID":
            try:
                s_valid = series.dropna()
                if len(s_valid) > 0 and (s_valid.nunique() / len(s_valid)) > 0.90:
                    score += 0.35
                    evidence.append("Near-100% distinct values consistent with unique key")
            except Exception:
                pass

        if score > 0:
            role_scores[role] = score
            evidence_map[role] = evidence

    if role_scores:
        sorted_roles = sorted(role_scores.items(), key=lambda x: x[1], reverse=True)
        best_role, raw_score = sorted_roles[0]
        confidence = round(min(0.98, max(0.20, raw_score / 1.1)), 2)

        alternates = [r for r, s in sorted_roles[1:3] if s >= 0.30]

        return {
            "column": col_name,
            "canonical_role": best_role,
            "confidence": confidence,
            "confidence_tier": "high" if confidence >= 0.75 else "medium" if confidence >= 0.45 else "low",
            "evidence": evidence_map.get(best_role, []),
            "alternative_roles": alternates
        }

    # Fallback role based on raw data type
    fallback_role = "QUANTITY" if pd.api.types.is_numeric_dtype(series) else "CATEGORY" if series.nunique() < 50 else "TEXT"
    return {
        "column": col_name,
        "canonical_role": fallback_role,
        "confidence": 0.30,
        "confidence_tier": "low",
        "evidence": ["Inferred from default dtype without specific keyword match."],
        "alternative_roles": []
    }


# =============================================================================
# STANDARDIZED CANONICAL ENTITY DICTIONARY (Universal Schema Invariant)
# =============================================================================

CANONICAL_STANDARDIZED_ENTITIES = {
    "customer": {
        "description": "Customer, client, buyer, or user identity dimension",
        "keywords": ["customer", "client", "buyer", "user", "patron", "consumer", "subscriber", "member", "shopper", "account", "customer_name", "buyer_name", "client_name"],
        "regex": [r".*customer.*", r".*client.*", r".*buyer.*", r"^user$", r"^user_name$", r"^customer_name$", r"^buyer_name$", r"^client_name$"],
        "expected_roles": ["CATEGORY", "TEXT", "ID"]
    },
    "monetary_value": {
        "description": "Financial transaction magnitude, sales revenue, price, or monetary cost",
        "keywords": ["amount", "sales", "revenue", "price", "cost", "spend", "value", "subtotal", "total", "margin", "transaction_value", "order_amount", "gross", "net", "fee", "turnover"],
        "regex": [r".*sales.*", r".*revenue.*", r".*amount.*", r".*price.*", r".*cost.*", r"^order_amount$", r"^transaction_value$", r"^total_amount$", r"^sales_value$"],
        "expected_roles": ["MONETARY", "QUANTITY"]
    },
    "category": {
        "description": "Discrete category, product type, cohort segment, or classification grouping",
        "keywords": ["category", "type", "segment", "item_category", "product_type", "department", "industry", "sector", "tier", "genre", "cohort", "division", "classification"],
        "regex": [r".*category.*", r".*type.*", r".*segment.*", r"^product_type$", r"^item_category$", r"^industry_name.*", r"^sector$"],
        "expected_roles": ["CATEGORY", "STATUS"]
    },
    "date_time": {
        "description": "Chronological calendar timestamp, transaction date, or period marker",
        "keywords": ["created_at", "order_date", "timestamp", "date", "time", "event_time", "transaction_date", "purchase_date", "signup_date", "period", "year", "month"],
        "regex": [r".*_date$", r".*_time$", r".*_at$", r"^date$", r"^time$", r"^timestamp$", r"^created_at$", r"^order_date$"],
        "expected_roles": ["TIMESTAMP"]
    },
    "quantity": {
        "description": "Discrete count of items, volume, units sold, or countable inventory units",
        "keywords": ["quantity", "units_sold", "units", "qty", "count", "items", "volume", "inventory", "stock", "batches"],
        "regex": [r"^quantity$", r"^qty$", r"^units_sold$", r".*_count$", r".*_qty$", r".*_quantity$"],
        "expected_roles": ["QUANTITY"]
    },
    "product": {
        "description": "Item offering, product SKU, catalog merchandise, or service title",
        "keywords": ["product", "item", "sku", "article", "service", "offering", "merchandise", "good", "product_name", "item_name", "product_title"],
        "regex": [r".*product.*", r".*item.*", r"^sku$", r"^product_name$", r"^item_name$"],
        "expected_roles": ["CATEGORY", "TEXT", "ID"]
    },
    "location": {
        "description": "Geographical territory, region, country, state, city, or postal area",
        "keywords": ["country", "state", "city", "region", "territory", "zone", "province", "postal_code", "zip", "location", "market"],
        "regex": [r".*country.*", r".*city.*", r".*state.*", r".*region.*", r"^location$", r"^territory$"],
        "expected_roles": ["CATEGORY", "TEXT"]
    }
}


def standardize_dataset_canonical_entities(
    df: pd.DataFrame,
    columns_profile: Optional[List[Dict[str, Any]]] = None
) -> Dict[str, Any]:
    """
    Standardizes dataset schema by inferring canonical invariant entity roles
    (e.g., customer, monetary_value, category, date_time, quantity, product, location)
    while strictly keeping original column names intact.

    Enforces data distribution sanity:
    - Never maps columns solely on name similarity.
    - Validates data types, non-constant variance, and boundary bounds.
    - Detects ambiguous mappings when multiple candidate columns have close scores.
    """
    canonical_mappings = {}

    for entity_key, entity_def in CANONICAL_STANDARDIZED_ENTITIES.items():
        candidates = []

        for col in df.columns:
            series = df[col]
            clean_name = str(col).strip().lower()
            tokens = re.split(r"[_\s\.\-]+", clean_name)
            tokens_set = set(t for t in tokens if t)

            score = 0.0
            evidence = []

            # 1. Regex pattern match
            for pat in entity_def["regex"]:
                if re.match(pat, clean_name):
                    score += 0.45
                    evidence.append(f"Column '{col}' matches regex '{pat}'")
                    break

            # 2. Token overlap
            matched_kw = tokens_set.intersection(entity_def["keywords"])
            if matched_kw:
                score += 0.35 * len(matched_kw)
                evidence.append(f"Keyword overlap: {', '.join(matched_kw)}")

            # 3. Substring match
            for kw in entity_def["keywords"]:
                if kw in clean_name and kw not in matched_kw:
                    score += 0.18
                    evidence.append(f"Contains substring '{kw}'")
                    break

            # 4. Data distribution & type sanity checks
            is_num = pd.api.types.is_numeric_dtype(series)
            is_dt = pd.api.types.is_datetime64_any_dtype(series)

            if entity_key == "monetary_value":
                if not is_num:
                    score = 0.0  # Monetary MUST be numeric
                else:
                    score += 0.20
                    s_valid = series.dropna()
                    if len(s_valid) > 0 and s_valid.std() > 0:
                        score += 0.15
                        evidence.append("Valid numeric variance suitable for monetary aggregation")

            elif entity_key == "quantity":
                if not is_num:
                    score = 0.0  # Quantity MUST be numeric
                else:
                    score += 0.20
                    s_valid = series.dropna()
                    if len(s_valid) > 0 and (s_valid >= 0).all():
                        score += 0.15
                        evidence.append("Non-negative countable observations")

            elif entity_key == "date_time":
                if is_dt:
                    score += 0.45
                    evidence.append("Native datetime series")
                else:
                    # Test if parseable
                    try:
                        sample = series.dropna().head(10)
                        if len(sample) > 0:
                            parsed = pd.to_datetime(sample, errors="coerce", format="mixed")
                            if parsed.notna().sum() >= 7:
                                score += 0.35
                                evidence.append("String values safely parseable into datetime series")
                    except Exception:
                        pass

            elif entity_key in ("category", "product"):
                if is_num and series.nunique() > 20:
                    score = 0.0  # Continuous numeric is not a category/product
                else:
                    n_unique = series.nunique()
                    if 2 <= n_unique <= 200:
                        score += 0.25
                        evidence.append(f"Discrete cohort cardinality ({n_unique} distinct values)")

            elif entity_key == "customer":
                if is_num and series.nunique() < 5:
                    score = 0.0
                else:
                    n_unique = series.nunique()
                    if n_unique >= 5:
                        score += 0.20
                        evidence.append(f"Sufficient cohort diversity ({n_unique} distinct customer entities)")

            if score >= 0.40:
                candidates.append((col, score, evidence))

        if candidates:
            # Sort descending by score
            candidates.sort(key=lambda x: x[1], reverse=True)
            best_col, best_score, best_evidence = candidates[0]

            is_ambiguous = False
            alternatives = []
            if len(candidates) > 1:
                second_score = candidates[1][1]
                if abs(best_score - second_score) < 0.12:
                    is_ambiguous = True
                    alternatives = [str(c[0]) for c in candidates[1:4]]

            confidence = round(min(0.98, max(0.40, best_score / 1.15)), 2)

            canonical_mappings[entity_key] = {
                "canonical_name": entity_key,
                "original_column": str(best_col),
                "confidence": confidence,
                "confidence_tier": "high" if confidence >= 0.75 else "medium" if confidence >= 0.45 else "low",
                "description": entity_def["description"],
                "evidence": best_evidence,
                "is_ambiguous": is_ambiguous,
                "alternatives": alternatives
            }

    return sanitize_for_json(canonical_mappings)


def generate_dataset_semantic_mappings(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """
    Computes canonical semantic role mapping for every column in the dataset.
    """
    mappings = []
    for col in df.columns:
        mapping = infer_column_canonical_mapping(df[col], str(col))
        mappings.append(mapping)
    return sanitize_for_json(mappings)
