import time
from typing import Any, Dict, List, Optional
import pandas as pd

from app.analytics.profiling import profile_dataset, sanitize_for_json
from app.analytics.advanced_eda import generate_advanced_eda
from app.schemas.insights import DatasetInsightsResponse, InsightItem
from app.analytics.insights.detectors import (
    detect_quality_insights,
    detect_distribution_insights,
    detect_correlation_insights,
    detect_categorical_insights,
    detect_temporal_insights,
    detect_relationship_insights,
)
from app.analytics.insights.scoring import rank_and_deduplicate_insights


def generate_statistical_insights(
    df: pd.DataFrame,
    dataset_name: str = "Dataset",
    dataset_id: int = 1,
    max_insights: int = 25
) -> DatasetInsightsResponse:
    """
    Main entry point for the DATAVYN Statistical Insights Engine.
    Executes modular statistical detectors, calculates analytical importance scores,
    and returns a structured, ranked insights response.
    """
    start_time = time.perf_counter()
    row_count = len(df)
    col_count = len(df.columns)

    if row_count == 0 or col_count == 0:
        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        return DatasetInsightsResponse(
            dataset_id=dataset_id,
            dataset_name=dataset_name,
            row_count=row_count,
            column_count=col_count,
            execution_time_ms=elapsed_ms,
            insights_count=0,
            insights=[],
            categories_summary={},
            max_importance_score=0.0
        )

    # 1. Reuse existing profiling & advanced EDA foundations without duplicate computations
    profile = profile_dataset(df)
    advanced_eda = generate_advanced_eda(df)

    raw_candidates: List[InsightItem] = []

    # 2. Run detectors safely
    detector_pipeline = [
        ("quality", lambda: detect_quality_insights(profile, df)),
        ("distribution_and_anomaly", lambda: detect_distribution_insights(advanced_eda, profile, df)),
        ("correlation", lambda: detect_correlation_insights(df, advanced_eda, profile)),
        ("categorical", lambda: detect_categorical_insights(df, profile)),
        ("temporal", lambda: detect_temporal_insights(df, profile)),
        ("relationship", lambda: detect_relationship_insights(df, profile)),
    ]

    for name, detector_fn in detector_pipeline:
        try:
            detected = detector_fn()
            if detected:
                raw_candidates.extend(detected)
        except Exception:
            # Operational resilience: individual detector failures never fail the full insights API
            continue

    # 3. Deduplicate and rank insights
    ranked_insights = rank_and_deduplicate_insights(raw_candidates, max_insights=max_insights)

    # 4. Summarize categories
    categories_summary: Dict[str, int] = {}
    for item in ranked_insights:
        categories_summary[item.category] = categories_summary.get(item.category, 0) + 1

    max_score = max((item.importance_score for item in ranked_insights), default=0.0)
    elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    # Sanitize dictionary representation for JSON safety
    sanitized_insights = [
        InsightItem(**sanitize_for_json(item.model_dump()))
        for item in ranked_insights
    ]

    return DatasetInsightsResponse(
        dataset_id=dataset_id,
        dataset_name=dataset_name,
        row_count=row_count,
        column_count=col_count,
        execution_time_ms=elapsed_ms,
        insights_count=len(sanitized_insights),
        insights=sanitized_insights,
        categories_summary=categories_summary,
        max_importance_score=round(max_score, 1)
    )

