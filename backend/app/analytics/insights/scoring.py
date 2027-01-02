import math
import re
from typing import Iterable, List, Optional, Set
from app.schemas.insights import InsightItem


_ID_LIKE_COL_RE = re.compile(
    r"(?:^|_)(?:id|uuid|guid|key|sku|code|postal|zip|serial|token|hash|ref|no|num)(?:$|_)",
    re.IGNORECASE,
)
_STRUCTURAL_ATTR_RE = re.compile(
    r"(?:^|_)(?:unit_price|list_price|base_price|retail_price|catalog_price|sku_price|msrp|"
    r"price_per_unit|cost_per_unit|weight_kg|weight_g|shipping_fee|tax_rate)(?:$|_)",
    re.IGNORECASE,
)
_TAXONOMY_DIM_RE = re.compile(
    r"(?:^|_)(?:category|sub_category|subcategory|product_type|item_type|department|"
    r"product_line|brand|tier|sku|product|item)(?:$|_)",
    re.IGNORECASE,
)
_MONEY_VOLUME_MEASURE_RE = re.compile(
    r"(?:^|_)(?:revenue|sales|amount|gmv|profit|margin|income|mrr|arr|spend|cost|budget|"
    r"payout|billing|turnover|net_sales|gross_sales|subtotal|total_price|order_value|ltv|"
    r"quantity|qty|units|volume|orders|order_count|transactions|visits|sessions|clicks|"
    r"conversions|tickets|shipments|headcount|items_sold)(?:$|_)",
    re.IGNORECASE,
)
_OUTCOME_METRIC_RE = re.compile(
    r"(?:^|_)(?:returned|return_rate|returns|refund|churn|retention|retained|"
    r"delivery_days|lead_time|delay|rating|nps|csat|discount|discount_pct|duration|latency)(?:$|_)",
    re.IGNORECASE,
)
_CORE_ANALYTICAL_DIM_RE = re.compile(
    r"(?:^|_)(?:region|country|state|city|market|territory|channel|segment|cohort|"
    r"category|returned|status|payment|date|time|month|year|week|quarter)(?:$|_)",
    re.IGNORECASE,
)


def is_identifier_like_column(col_name: str, identifier_cols: Optional[Set[str]] = None) -> bool:
    name = str(col_name or "").strip()
    if not name:
        return False
    if identifier_cols and name in identifier_cols:
        return True
    return bool(_ID_LIKE_COL_RE.search(name))


def is_structural_catalog_column(col_name: str) -> bool:
    return bool(_STRUCTURAL_ATTR_RE.search(str(col_name or "").strip()))


def is_taxonomy_dimension_column(col_name: str) -> bool:
    return bool(_TAXONOMY_DIM_RE.search(str(col_name or "").strip()))


def is_primary_value_or_volume_column(col_name: str) -> bool:
    name = str(col_name or "").strip()
    if not name or is_structural_catalog_column(name) or is_identifier_like_column(name):
        return False
    return bool(_MONEY_VOLUME_MEASURE_RE.search(name))


def is_outcome_metric_column(col_name: str) -> bool:
    name = str(col_name or "").strip()
    if not name or is_identifier_like_column(name):
        return False
    return bool(_OUTCOME_METRIC_RE.search(name))


def is_core_analytical_dimension(col_name: str) -> bool:
    name = str(col_name or "").strip()
    return bool(name and _CORE_ANALYTICAL_DIM_RE.search(name))


def is_structural_or_identifier_association(
    columns: Iterable[str],
    category: str = "",
    text_blob: str = "",
    identifier_cols: Optional[Set[str]] = None,
) -> bool:
    """
    Identifies low-utility structural/definitional pairs (e.g., unit_price by category,
    MSRP by brand) and findings dominated by identifier-like columns, unless describing
    an explicit temporal/behavioral shift.
    """
    cols = [str(c).strip() for c in (columns or []) if str(c).strip()]
    if not cols:
        return False
    cat = (category or "").lower()
    txt = (text_blob or "").lower()
    has_temporal_shift = any(
        kw in txt
        for kw in ("declin", "drop", "peak", "trend", "change", "yoy", "shift", "growth", "chronolog")
    )

    # 1. Any finding centered on identifier-like columns (non-quality)
    if cat not in ("data_quality", "data quality", "caveat") and any(
        is_identifier_like_column(c, identifier_cols) for c in cols
    ):
        return True

    # 2. Structural catalog attributes (e.g. unit_price / msrp) vs taxonomy dimensions (category / brand)
    has_structural_attr = any(is_structural_catalog_column(c) for c in cols)
    has_taxonomy_dim = any(is_taxonomy_dimension_column(c) for c in cols)
    has_money_or_volume = any(is_primary_value_or_volume_column(c) for c in cols)

    if has_structural_attr and has_taxonomy_dim and not has_money_or_volume and not has_temporal_shift:
        return True

    # Standalone structural price disparity/skew when primary money/volume columns aren't involved
    if (
        has_structural_attr
        and len(cols) >= 2
        and not has_money_or_volume
        and not any(is_outcome_metric_column(c) for c in cols)
        and not has_temporal_shift
    ):
        return True

    return False


def semantic_column_priority_delta(col_name: str, semantic_type: str = "") -> float:
    """
    Dataset-agnostic semantic preference delta for choosing hero measures and dimensions.
    Returns values roughly in [-0.18, +0.12].
    """
    if is_identifier_like_column(col_name):
        return -0.25
    if is_primary_value_or_volume_column(col_name):
        return 0.12
    if is_outcome_metric_column(col_name):
        return 0.06
    if is_structural_catalog_column(col_name):
        return -0.14
    stype = (semantic_type or "").lower()
    if stype in ("categorical", "boolean", "binary"):
        if re.search(r"(?:^|_)(?:region|country|market|channel|segment|returned|status|state)(?:$|_)", col_name, re.I):
            return 0.08
        if is_taxonomy_dimension_column(col_name):
            return 0.01
    return 0.0


def calculate_importance_score(
    category: str,
    effect_magnitude: float,
    confidence_score: float,
    sample_size: int,
    is_critical_quality: bool = False
) -> float:
    """
    Computes a deterministic, bounded analytical importance score (0.0 to 100.0).
    
    Components:
    - Effect Magnitude (40%): Severity of deviation, correlation strength, skewness, or missingness (0.0 - 1.0).
    - Statistical Confidence (30%): Sample certainty and statistical significance (0.0 - 1.0).
    - Data Relevance & Sample Weight (30%): Sample size logarithmic scaling (0.0 - 1.0).
    """
    # Sample weight factor: logarithmic scaling from 10 to 500+ rows
    if sample_size <= 0:
        sample_factor = 0.1
    elif sample_size < 10:
        sample_factor = 0.3
    elif sample_size < 30:
        sample_factor = 0.55
    elif sample_size < 100:
        sample_factor = 0.80
    elif sample_size < 500:
        sample_factor = 0.95
    else:
        sample_factor = 1.0

    # Ensure inputs are clamped
    mag = max(0.0, min(1.0, float(effect_magnitude)))
    conf = max(0.0, min(1.0, float(confidence_score)))

    # Category baseline multiplier
    cat_multipliers = {
        "Data Quality": 1.0,
        "Anomaly": 0.95,
        "Temporal": 0.92,
        "Correlation": 0.90,
        "Relationship": 0.88,
        "Distribution": 0.85,
        "Categorical": 0.80,
    }
    multiplier = cat_multipliers.get(category, 0.85)

    raw_score = (mag * 40.0) + (conf * 30.0) + (sample_factor * 30.0)
    final_score = raw_score * multiplier

    # Critical quality issues (e.g., >50% missing or severe corruption) can reach the top tier
    if is_critical_quality:
        final_score = max(final_score, 82.0)

    # Clamping between 0.0 and 100.0
    return round(max(0.0, min(100.0, final_score)), 1)


def score_to_severity(score: float, category: str = "") -> str:
    """
    Maps numeric importance score to diagnostic severity.
    """
    if score >= 80.0:
        return "critical"
    if score >= 65.0:
        return "high"
    if score >= 45.0:
        return "medium"
    if score >= 25.0:
        return "low"
    return "info"


def _semantic_insight_adjustment(item: InsightItem) -> float:
    """Applies general measure/dimension preference without altering statistical metrics."""
    cols = list(getattr(item, "affected_columns", None) or [])
    cat = str(getattr(item, "category", "") or "").lower()
    txt = f"{item.title or ''} {item.description or ''}".lower()

    if cat in ("data quality", "data_quality"):
        return 0.0

    if is_structural_or_identifier_association(cols, category=cat, text_blob=txt):
        return -24.0

    delta = 0.0
    if any(is_primary_value_or_volume_column(c) for c in cols):
        delta += 6.0
    elif any(is_outcome_metric_column(c) for c in cols):
        delta += 3.0

    if any(is_core_analytical_dimension(c) for c in cols):
        delta += 2.0
    if cat == "temporal":
        delta += 4.0

    # Mildly demote standalone structural attribute skew/kurtosis unless extreme
    if cols and all(is_structural_catalog_column(c) for c in cols):
        delta -= 12.0

    return delta


def rank_and_deduplicate_insights(
    insights: List[InsightItem],
    max_insights: int = 25
) -> List[InsightItem]:
    """
    Deduplicates insight items by deterministic ID and ranks them descending by importance_score
    after applying domain-agnostic measure/dimension prioritization.
    """
    seen_ids = set()
    adjusted: List[InsightItem] = []

    for item in insights:
        if item.id in seen_ids:
            continue
        seen_ids.add(item.id)
        adj = _semantic_insight_adjustment(item)
        if adj != 0.0:
            new_score = round(max(1.0, min(99.0, float(item.importance_score) + adj)), 1)
            item = item.model_copy(update={"importance_score": new_score})
        adjusted.append(item)

    adjusted.sort(key=lambda x: x.importance_score, reverse=True)
    return adjusted[:max_insights]
