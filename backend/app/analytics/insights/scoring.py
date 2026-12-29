import math
from typing import List
from app.schemas.insights import InsightItem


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


def rank_and_deduplicate_insights(
    insights: List[InsightItem],
    max_insights: int = 25
) -> List[InsightItem]:
    """
    Deduplicates insight items by deterministic ID and ranks them descending by importance_score.
    """
    seen_ids = set()
    unique_insights: List[InsightItem] = []

    for item in sorted(insights, key=lambda x: x.importance_score, reverse=True):
        if item.id in seen_ids:
            continue
        seen_ids.add(item.id)
        unique_insights.append(item)

    return unique_insights[:max_insights]
