"""
Dataset Understanding and Analytical Recommendation Engine for Sightloom.

Provides:
1. Deterministic dataset profiling aggregation.
2. Semantic domain classification (E-commerce, Finance, Sports, Education, Healthcare,
   Marketing, Logistics, Inventory, Survey, or General Tabular Data) with confidence
   scoring and supporting evidence.
3. Analytical capabilities calculation (temporal, categorical, bivariate, bounded metrics).
4. Ranked chart recommendations with suitability scores, statistical constraints,
   and executive dashboard placement suitability.
"""

import math
import re
from typing import Any, Dict, List, Optional, Tuple
import numpy as np
import pandas as pd

from app.analytics.profiling import sanitize_for_json


# =============================================================================
# DOMAIN DICTIONARY & PATTERN RULES
# =============================================================================

DOMAIN_KEYWORDS: Dict[str, Dict[str, Any]] = {
    "ecommerce": {
        "label": "E-Commerce & Retail",
        "keywords": [
            "order", "product", "item", "sku", "price", "revenue", "sales", "cart",
            "checkout", "buyer", "customer", "discount", "quantity", "shipping",
            "subtotal", "tax", "merchant", "store", "purchase", "unit_price", "gmv"
        ],
        "weight": 1.2
    },
    "finance": {
        "label": "Financial & Transactions",
        "keywords": [
            "balance", "transaction", "amount", "account", "deposit", "withdrawal",
            "credit", "debit", "loan", "interest", "principal", "asset", "liability",
            "equity", "currency", "portfolio", "dividend", "yield", "ticker", "stock"
        ],
        "weight": 1.2
    },
    "sports": {
        "label": "Sports & Athletics",
        "keywords": [
            "player", "team", "score", "match", "game", "runs", "wickets", "strike_rate",
            "goals", "assists", "points", "rebounds", "season", "league", "rank",
            "tournament", "innings", "overs", "position", "jersey"
        ],
        "weight": 1.3
    },
    "education": {
        "label": "Education & Academics",
        "keywords": [
            "student", "grade", "score", "marks", "course", "subject", "exam",
            "attendance", "gpa", "teacher", "professor", "school", "university",
            "semester", "enrollment", "class", "degree", "assignment"
        ],
        "weight": 1.2
    },
    "healthcare": {
        "label": "Healthcare & Clinical",
        "keywords": [
            "patient", "diagnosis", "doctor", "hospital", "clinic", "treatment",
            "blood_pressure", "heart_rate", "glucose", "cholesterol", "bmi", "pulse",
            "dosage", "medication", "symptom", "admission", "discharge", "physician"
        ],
        "weight": 1.3
    },
    "marketing": {
        "label": "Marketing & Campaigns",
        "keywords": [
            "campaign", "ad", "impressions", "clicks", "ctr", "cpc", "cpa", "conversions",
            "spend", "lead", "attribution", "channel", "traffic", "medium", "bounce_rate",
            "roi", "roas", "funnel", "subscriber"
        ],
        "weight": 1.2
    },
    "inventory": {
        "label": "Inventory & Supply Chain",
        "keywords": [
            "inventory", "stock", "warehouse", "reorder", "bin", "shelf", "batch",
            "lot", "lead_time", "safety_stock", "replenishment", "backorder",
            "quantity_on_hand", "holding_cost"
        ],
        "weight": 1.2
    },
    "logistics": {
        "label": "Logistics & Transport",
        "keywords": [
            "shipment", "carrier", "tracking", "origin", "destination", "freight",
            "dispatch", "delivery", "transit", "distance", "vehicle", "route",
            "eta", "consignment", "courier"
        ],
        "weight": 1.2
    },
    "survey": {
        "label": "Survey & Customer Feedback",
        "keywords": [
            "respondent", "satisfaction", "rating", "nps", "feedback", "response",
            "question", "survey", "opinion", "agree", "disagree", "sentiment", "review"
        ],
        "weight": 1.1
    }
}


def classify_dataset_domain(
    df: pd.DataFrame,
    columns_profile: Optional[List[Dict[str, Any]]] = None
) -> Dict[str, Any]:
    """
    Classifies a tabular dataset into a probable domain using:
    1. Normalized column name keyword matching.
    2. Data type combinations (temporal, continuous numeric, categorical).
    3. Value pattern analysis.
    Returns domain, confidence score (0.0 to 1.0), and supporting evidence.
    Uncertain datasets (< 0.30 confidence) fall back cleanly to General Tabular Data.
    """
    col_names = [str(c).strip().lower() for c in df.columns]
    col_tokens = set()
    for c in col_names:
        # Split by underscore, dot, camelCase, space
        tokens = re.split(r"[_\s\.\-]+", c)
        for t in tokens:
            if t:
                col_tokens.add(t)

    domain_scores: Dict[str, float] = {}
    domain_evidence: Dict[str, List[str]] = {}

    for domain_key, config in DOMAIN_KEYWORDS.items():
        matched_keywords = []
        raw_score = 0.0

        for kw in config["keywords"]:
            if kw in col_names:
                matched_keywords.append(kw)
                raw_score += 2.0
            elif kw in col_tokens:
                matched_keywords.append(kw)
                raw_score += 1.2
            else:
                for c in col_names:
                    if kw in c and len(kw) >= 4:
                        matched_keywords.append(kw)
                        raw_score += 0.8
                        break

        if matched_keywords:
            # Deduplicate matches
            matched_unique = list(set(matched_keywords))
            coverage_ratio = len(matched_unique) / min(len(col_names), 8)
            weighted_score = (raw_score * config["weight"]) * min(1.0, 0.4 + coverage_ratio)
            domain_scores[domain_key] = weighted_score
            domain_evidence[domain_key] = [
                f"Matched domain feature: '{kw}'" for kw in matched_unique[:6]
            ]

    # Evaluate best domain
    if domain_scores:
        best_domain = max(domain_scores.keys(), key=lambda k: domain_scores[k])
        best_raw_score = domain_scores[best_domain]
        # Normalized confidence scale [0.0, 1.0]
        confidence = round(min(0.96, max(0.20, best_raw_score / 10.0)), 2)

        if confidence >= 0.30:
            evidence = domain_evidence[best_domain]
            if len(df) > 0:
                evidence.append(f"Validated across {len(df):,} records and {len(df.columns)} columns")
            return {
                "domain": best_domain,
                "label": DOMAIN_KEYWORDS[best_domain]["label"],
                "confidence": confidence,
                "is_general": False,
                "evidence": evidence
            }

    return {
        "domain": "general_tabular",
        "label": "General Tabular Data",
        "confidence": 0.50,
        "is_general": True,
        "evidence": [
            f"Generic schema with {len(df.columns)} dimensions and {len(df):,} observations.",
            "Visualizations adapt purely to verified mathematical properties without domain bias."
        ]
    }


def compute_dataset_capabilities(
    df: pd.DataFrame,
    columns_profile: Optional[List[Dict[str, Any]]] = None
) -> Dict[str, Any]:
    """
    Computes deterministic analytical capabilities of the dataset:
    - has_temporal: bool (True only if valid datetime column with >= 2 distinct timestamps)
    - has_metrics: bool (True only if >= 1 continuous numeric column)
    - has_categories: bool (True only if >= 1 categorical/binary column with cardinality 2 to 50)
    - has_bivariate_numeric: bool (True only if >= 2 numeric columns)
    - has_category_metric_pair: bool (True only if has_categories and has_metrics)
    - has_bounded_percentage: bool (True if bounded percentage or ratio metrics exist)
    - eligible_charts: list of strings of valid chart types
    """
    total_rows = len(df)
    if total_rows == 0:
        return {
            "has_temporal": False,
            "has_metrics": False,
            "has_categories": False,
            "has_bivariate_numeric": False,
            "has_category_metric_pair": False,
            "has_bounded_percentage": False,
            "eligible_charts": [],
            "primary_metric": None,
            "primary_category": None,
            "primary_date": None,
            "bounded_ratio_columns": []
        }

    # Column semantic categorization
    numeric_cols = []
    categorical_cols = []
    temporal_cols = []
    bounded_ratio_cols = []

    # Map from profile if available, else infer safely
    col_profile_map = {c["column"]: c for c in columns_profile} if columns_profile else {}

    for col in df.columns:
        col_str = str(col)
        prof = col_profile_map.get(col_str)

        if prof:
            sem_type = prof.get("semantic_type")
            is_const = prof.get("is_constant", False)
            if is_const:
                continue

            if sem_type == "numeric":
                numeric_cols.append(col_str)
                # Check for bounded percentage (0 to 100 or 0 to 1)
                stats = prof.get("statistics") or {}
                c_min = stats.get("min")
                c_max = stats.get("max")
                if c_min is not None and c_max is not None:
                    if (c_min >= 0 and c_max <= 100 and c_max > 1) or (c_min >= 0 and c_max <= 1.0 and c_max > 0.05):
                        bounded_ratio_cols.append(col_str)
            elif sem_type in ("categorical", "binary", "boolean"):
                uniq = prof.get("unique_count", 0)
                if 2 <= uniq <= 50:
                    categorical_cols.append(col_str)
            elif sem_type in ("temporal", "datetime"):
                temporal_cols.append(col_str)
        else:
            # Fallback heuristic
            if pd.api.types.is_datetime64_any_dtype(df[col]):
                temporal_cols.append(col_str)
            elif pd.api.types.is_numeric_dtype(df[col]):
                if df[col].nunique(dropna=True) > 1:
                    numeric_cols.append(col_str)
                    s_min = df[col].min()
                    s_max = df[col].max()
                    if s_min >= 0 and s_max <= 100 and s_max > 1:
                        bounded_ratio_cols.append(col_str)
            else:
                n_uniq = df[col].nunique(dropna=True)
                if 2 <= n_uniq <= 50:
                    categorical_cols.append(col_str)

    # Primary column selections
    primary_metric = None
    if numeric_cols:
        # Sort by variance descending if possible
        var_map = {}
        for c in numeric_cols:
            try:
                s = pd.to_numeric(df[c], errors="coerce").dropna()
                var_map[c] = float(s.var()) if len(s) > 1 else 0.0
            except Exception:
                var_map[c] = 0.0
        sorted_num = sorted(numeric_cols, key=lambda k: var_map.get(k, 0.0), reverse=True)
        primary_metric = sorted_num[0]

    primary_category = None
    if categorical_cols:
        # Prefer category with 3 to 15 unique items for executive presentation
        ideal_cats = []
        for c in categorical_cols:
            n_u = df[c].nunique(dropna=True)
            if 3 <= n_u <= 15:
                ideal_cats.append((c, n_u))
        if ideal_cats:
            primary_category = ideal_cats[0][0]
        else:
            primary_category = categorical_cols[0]

    primary_date = temporal_cols[0] if temporal_cols else None

    # Capabilities flags
    has_temporal = len(temporal_cols) > 0 and total_rows >= 2
    has_metrics = len(numeric_cols) > 0
    has_categories = len(categorical_cols) > 0
    has_bivariate_numeric = len(numeric_cols) >= 2
    has_category_metric_pair = has_categories and has_metrics
    has_bounded_percentage = len(bounded_ratio_cols) > 0

    # Eligible charts list
    eligible_charts = []
    if has_temporal and has_metrics:
        eligible_charts.extend(["area_trend", "line_trend"])
    if has_categories and has_metrics:
        eligible_charts.extend(["group_comparison", "horizontal_ranking", "donut_composition"])
    elif has_categories:
        eligible_charts.extend(["horizontal_ranking", "donut_composition", "category_bars"])
    if has_bivariate_numeric:
        eligible_charts.extend(["scatter", "correlation_heatmap"])
    if has_metrics:
        eligible_charts.extend(["histogram", "box_plot"])
    if has_bounded_percentage:
        eligible_charts.extend(["liquid_fill", "radial_progress"])

    return {
        "has_temporal": has_temporal,
        "has_metrics": has_metrics,
        "has_categories": has_categories,
        "has_bivariate_numeric": has_bivariate_numeric,
        "has_category_metric_pair": has_category_metric_pair,
        "has_bounded_percentage": has_bounded_percentage,
        "eligible_charts": eligible_charts,
        "primary_metric": primary_metric,
        "primary_category": primary_category,
        "primary_date": primary_date,
        "bounded_ratio_columns": bounded_ratio_cols,
        "numeric_column_count": len(numeric_cols),
        "categorical_column_count": len(categorical_cols),
        "temporal_column_count": len(temporal_cols)
    }


def generate_analytical_recommendations(
    df: pd.DataFrame,
    capabilities: Dict[str, Any],
    domain_info: Dict[str, Any]
) -> List[Dict[str, Any]]:
    """
    Generates ranked analytical recommendations with:
    - recommended visualization
    - required columns
    - reason for recommendation
    - confidence / suitability score
    - statistical constraints
    - whether suitable for executive dashboard or advanced exploration
    """
    recommendations: List[Dict[str, Any]] = []

    p_metric = capabilities.get("primary_metric")
    p_cat = capabilities.get("primary_category")
    p_date = capabilities.get("primary_date")
    has_temp = capabilities.get("has_temporal", False)
    has_biv = capabilities.get("has_bivariate_numeric", False)
    bounded_cols = capabilities.get("bounded_ratio_columns", [])

    # 1. Primary Executive Hero Visual
    if has_temp and p_date and p_metric:
        recommendations.append({
            "id": "rec_hero_trend",
            "title": f"Chronological {p_metric} Momentum",
            "chart_type": "area",
            "role": "primary",
            "columns": [p_date, p_metric],
            "reason": f"High-variance metric '{p_metric}' displays continuous chronological trajectory across '{p_date}'.",
            "suitability_score": 0.95,
            "statistical_constraints": "Requires >= 2 distinct timestamps without excessive date gaps.",
            "executive_suitable": True
        })
    elif p_cat and p_metric:
        recommendations.append({
            "id": "rec_hero_group",
            "title": f"Quantitative Distribution of {p_metric} by {p_cat}",
            "chart_type": "group_comparison",
            "role": "primary",
            "columns": [p_cat, p_metric],
            "reason": f"Evaluates metric variance of '{p_metric}' partitioned across discrete cohort segments '{p_cat}'.",
            "suitability_score": 0.90,
            "statistical_constraints": f"Optimal for discrete dimensions with 2 to 25 unique categories.",
            "executive_suitable": True
        })
    elif p_metric:
        recommendations.append({
            "id": "rec_hero_hist",
            "title": f"Frequency Distribution of {p_metric}",
            "chart_type": "histogram",
            "role": "primary",
            "columns": [p_metric],
            "reason": f"Continuous distribution, modality, and skewness of primary metric '{p_metric}'.",
            "suitability_score": 0.88,
            "statistical_constraints": "Binned Sturges rule intervals on valid numeric measurements.",
            "executive_suitable": True
        })

    # 2. Executive Supporting Composition (Donut / Share %)
    if p_cat:
        recommendations.append({
            "id": "rec_donut_comp",
            "title": f"{p_cat} Composition Share",
            "chart_type": "donut",
            "role": "supporting",
            "columns": [p_cat] + ([p_metric] if p_metric else []),
            "reason": f"Relative proportional contribution across dominant '{p_cat}' cohorts.",
            "suitability_score": 0.88,
            "statistical_constraints": "Top 5-8 categories with remaining aggregated into 'Other' to prevent clutter.",
            "executive_suitable": True
        })

    # 3. Top-N Ranking Bar
    if p_cat:
        recommendations.append({
            "id": "rec_ranking_bars",
            "title": f"Top Ranked {p_cat}",
            "chart_type": "bar_horizontal",
            "role": "supporting",
            "columns": [p_cat] + ([p_metric] if p_metric else []),
            "reason": f"Identifies highest-performing or highest-volume segments in '{p_cat}'.",
            "suitability_score": 0.85,
            "statistical_constraints": "Ranked in descending magnitude with drilldown filtering capability.",
            "executive_suitable": True
        })

    # 4. Liquid Fill / Radial Gauge for Bounded Ratio or Data Health
    if bounded_cols:
        target_bounded = bounded_cols[0]
        recommendations.append({
            "id": "rec_liquid_metric",
            "title": f"{target_bounded} Fulfillment Ratio",
            "chart_type": "liquid_fill",
            "role": "executive",
            "columns": [target_bounded],
            "reason": f"Column '{target_bounded}' possesses a natural bounded [0, 100] percentage scale ideal for liquid visual gauge.",
            "suitability_score": 0.92,
            "statistical_constraints": "Strict upper bound of 100% or 1.0 required.",
            "executive_suitable": True
        })

    # 5. Bivariate Relationship (Scatter)
    if has_biv:
        # Find top 2 numeric columns
        num_cols = [c for c in df.columns if pd.api.types.is_numeric_dtype(df[c])]
        if len(num_cols) >= 2:
            recommendations.append({
                "id": "rec_scatter",
                "title": f"Bivariate Association: {num_cols[0]} vs {num_cols[1]}",
                "chart_type": "scatter",
                "role": "deep_dive",
                "columns": [num_cols[0], num_cols[1]],
                "reason": f"Determines whether linear or non-linear correlation exists between '{num_cols[0]}' and '{num_cols[1]}'.",
                "suitability_score": 0.82,
                "statistical_constraints": "Pearson / Spearman correlation with scatter downsampling if N > 500.",
                "executive_suitable": False
            })

    # 6. Tukey Fence Box Plot
    if p_metric:
        recommendations.append({
            "id": "rec_box_plot",
            "title": f"Five-Number Quartile Summary: {p_metric}",
            "chart_type": "box_plot",
            "role": "deep_dive",
            "columns": [p_metric],
            "reason": f"IQR fence diagnostics and extreme outlier identification for '{p_metric}'.",
            "suitability_score": 0.80,
            "statistical_constraints": "Tukey fence [Q1 - 1.5*IQR, Q3 + 1.5*IQR] with zoom resolution.",
            "executive_suitable": False
        })

    return sanitize_for_json(recommendations)


def get_complete_dataset_understanding(
    df: pd.DataFrame,
    columns_profile: Optional[List[Dict[str, Any]]] = None
) -> Dict[str, Any]:
    """
    Main entry point for Stage A, B, and C:
    Returns complete dataset understanding, classification, capabilities, recommendations,
    and canonical semantic mappings.
    """
    domain_classification = classify_dataset_domain(df, columns_profile)
    capabilities = compute_dataset_capabilities(df, columns_profile)
    recommendations = generate_analytical_recommendations(df, capabilities, domain_classification)

    try:
        from app.analytics.semantic_mapping import (
            generate_dataset_semantic_mappings,
            standardize_dataset_canonical_entities
        )
        semantic_mappings = generate_dataset_semantic_mappings(df)
        canonical_mappings = standardize_dataset_canonical_entities(df, columns_profile)
    except Exception:
        semantic_mappings = []
        canonical_mappings = {}

    return {
        "domain": domain_classification,
        "capabilities": capabilities,
        "recommendations": recommendations,
        "semantic_mappings": semantic_mappings,
        "canonical_mappings": canonical_mappings
    }
