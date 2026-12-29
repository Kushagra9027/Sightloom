"""
DATAVYN Statistical Insights Engine
Automated, dataset-agnostic detection of statistically significant patterns and data health diagnostics.
"""

from app.analytics.insights.engine import generate_statistical_insights
from app.analytics.insights.scoring import calculate_importance_score, rank_and_deduplicate_insights

__all__ = [
    "generate_statistical_insights",
    "calculate_importance_score",
    "rank_and_deduplicate_insights",
]

