"""Phase 4 Predictive Studio regression tests."""
from __future__ import annotations

from pathlib import Path
import pandas as pd
import pytest

from app.analytics.prediction.model_selector import (
    _normalize_feature_importances,
    rank_and_select_model,
    train_and_select_best_model,
)
from app.schemas.prediction import CandidateModelResult, FeatureImportanceItem, PredictionObjective

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def test_feature_importance_normalises_raw_900_to_100_pct():
    items = [
        FeatureImportanceItem(feature_name="discount_pct", importance_score=900.0, method="coefficient_magnitude"),
        FeatureImportanceItem(feature_name="delivery_days", importance_score=100.0, method="coefficient_magnitude"),
    ]
    norm = _normalize_feature_importances(items)
    assert len(norm) == 2
    assert norm[0].feature_name == "discount_pct"
    assert norm[0].importance_score == 90.0
    assert norm[1].importance_score == 10.0
    assert sum(x.importance_score for x in norm) == pytest.approx(100.0, abs=0.01)


def test_champion_selection_matches_displayed_primary_metric():
    base = CandidateModelResult(
        model_name="Baseline Mean",
        model_family="baseline",
        is_baseline=True,
        complexity_rank=0,
        aggregate_metrics={"rmse": 0.9000},
        primary_metric_name="rmse",
        primary_metric_value=0.9000,
    )
    ridge = CandidateModelResult(
        model_name="Ridge",
        model_family="linear",
        is_baseline=False,
        complexity_rank=1,
        aggregate_metrics={"rmse": 0.6426},
        primary_metric_name="rmse",
        primary_metric_value=0.6426,
    )
    rf = CandidateModelResult(
        model_name="Random Forest",
        model_family="ensemble",
        is_baseline=False,
        complexity_rank=3,
        aggregate_metrics={"rmse": 0.6424},
        primary_metric_name="rmse",
        primary_metric_value=0.6424,
    )
    winner, _, is_better, _ = rank_and_select_model(
        [base, ridge, rf],
        objective=PredictionObjective.REGRESSION,
        parsimony_tolerance_pct=0.01,
    )
    assert is_better is True
    assert winner.model_name == "Random Forest"


def test_noise_target_lucky_number_reports_not_better_than_baseline():
    df = pd.read_csv(FIXTURES / "sightloom_test.csv").head(600)
    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="lucky_number",
    )
    assert summary.is_selected_better_than_baseline is False


def test_rating_regression_has_normalised_importances():
    df = pd.read_csv(FIXTURES / "sightloom_test.csv").head(800)
    summary = train_and_select_best_model(
        df=df,
        objective=PredictionObjective.REGRESSION,
        target_col="rating",
    )
    assert summary.is_selected_better_than_baseline is True
    if summary.feature_importances:
        total_pct = sum(i.importance_score for i in summary.feature_importances)
        assert total_pct == pytest.approx(100.0, abs=0.2)
        assert max(i.importance_score for i in summary.feature_importances) <= 100.0
