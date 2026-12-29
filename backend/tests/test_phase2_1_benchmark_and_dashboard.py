"""
Phase 2.1 Comprehensive Tests (Checkpoints A–F):
- Part A: 16-Scenario Reproducible Benchmark (Precision, Recall, FDR, NDCG@5, MRR, Quality Gates)
- Part B: Pipeline Reordering Regression, Dashboard Planner Validation (chart compatibility,
  adaptive count on tiny/null data, no fabricated temporal sparklines), KPI Detail Specs,
  Filter/Replacement Cache Invalidation, and /intelligence/dashboard Tenant Isolation.
"""

from types import SimpleNamespace
import numpy as np
import pandas as pd

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.analytics.intelligence.benchmark import run_quality_benchmark
from app.analytics.intelligence.cache import invalidate_intelligence_cache
from app.analytics.intelligence.dashboard_planner import (
    select_and_validate_dashboard_charts,
    validate_chart_candidate,
)
from app.analytics.intelligence.orchestrator import generate_universal_intelligence
from app.analytics.intelligence.understanding import understand_dataset
from app.analytics.intelligence.budget import compute_execution_budget
from app.api.auth import get_current_user
from app.core.database import Base, get_db
from app.main import app
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.intelligence import AdaptiveChart
from tests.benchmarks.analytical_discovery import run_analytical_discovery_benchmark


def test_full_16_scenario_analytical_benchmark_and_quality_gates():
    res = run_analytical_discovery_benchmark(seed=42)
    res_repeat = run_analytical_discovery_benchmark(seed=42)

    assert res["scenarios_total"] == 16
    assert res["scenarios_failed"] == 0
    assert res["scenarios_passed"] == 16
    assert res["precision"] == 1.0
    assert res["recall"] == 1.0
    assert res["false_discovery_rate"] == 0.0
    assert res["mean_ndcg_at_5"] >= 0.90
    assert res["mean_mrr"] >= 0.90
    assert res["all_quality_gates_passed"] is True
    assert res["mean_ndcg_at_5"] == res_repeat["mean_ndcg_at_5"]


def test_legacy_9_scenario_benchmark_smoke():
    res1 = run_quality_benchmark(seed=42)
    assert res1["scenarios_total"] == 9
    assert res1["scenarios_passed"] == 9
    assert res1["overall_quality_score"] == 100.0


def test_dashboard_planner_validation_and_adaptive_empty_small_data():
    df_tiny = pd.DataFrame({
        "record_id": [1, 2, 3, 4, 5, 6, 7, 8],
        "metric_a": [10.0, 12.0, 11.0, 13.0, 12.5, 14.0, 13.5, 15.0],
        "metric_b": [1.0, 2.0, 1.5, 2.5, 2.0, 3.0, 2.8, 3.2],
        "patient_email": [f"p{i}@x.org" for i in range(8)],
    })
    u_tiny = understand_dataset(df_tiny, "tiny", use_ai=False)
    b_tiny = compute_execution_budget(len(df_tiny), len(df_tiny.columns), 2, 0, 0)

    # Tiny table < 12 rows yields 0 forced charts instead of weak noise filler
    ch_good = AdaptiveChart(
        id="c1",
        title="metric_a vs metric_b",
        chart_type="scatter",
        columns=["metric_a", "metric_b"],
        data_points=[{"x": float(i), "y": float(i)} for i in range(8)],
        evidence_reference="ev1",
        importance_score=75.0,
    )
    ok_tiny, reason_tiny = validate_chart_candidate(ch_good, df_tiny, u_tiny)
    assert ok_tiny is False
    assert "Insufficient rows" in (reason_tiny or "")
    assert select_and_validate_dashboard_charts([ch_good], df_tiny, u_tiny, b_tiny) == []

    # Normal table rejects unsupported type, sensitive column, and fake non-temporal line chart
    df_norm = pd.DataFrame({
        "metric_a": np.linspace(1, 50, 40),
        "metric_b": np.linspace(2, 100, 40),
        "patient_email": [f"u{i}@x.org" for i in range(40)],
    })
    u_norm = understand_dataset(df_norm, "non_temp", use_ai=False)
    ch_bad_type = ch_good.model_copy(update={"chart_type": "pie_3d"})
    ch_bad_pii = ch_good.model_copy(update={"columns": ["patient_email", "metric_a"]})
    ch_fake_line = AdaptiveChart(
        id="c_line",
        title="Fake trend",
        chart_type="line",
        columns=["metric_a", "metric_b"],
        data_points=[{"date": str(i), "value": float(i)} for i in range(10)],
        evidence_reference="ev2",
    )
    assert validate_chart_candidate(ch_bad_type, df_norm, u_norm)[0] is False
    assert validate_chart_candidate(ch_bad_pii, df_norm, u_norm)[0] is False
    assert validate_chart_candidate(ch_fake_line, df_norm, u_norm)[0] is False
    # Non-temporal numeric KPI must not emit temporal "area" sparkline
    b_norm = compute_execution_budget(len(df_norm), len(df_norm.columns), 2, 0, 0)
    ds_norm = SimpleNamespace(
        id=601, workspace_id=1, name="non_temp", original_filename="non_temp.csv",
        stored_path="", file_type="csv", size_bytes=500, row_count=40, column_count=3,
    )
    pkg_nt = generate_universal_intelligence(ds_norm, df_norm, use_ai=False, force_regenerate=True)
    for kpi in pkg_nt.overview.kpis:
        assert kpi.sparkline_type != "area"


def test_adaptive_dashboard_prioritizes_important_kpis_sparklines_and_finding_charts(tmp_path):
    invalidate_intelligence_cache()
    rng = np.random.default_rng(314)
    n = 100
    noise0 = rng.normal(10.0, 1.0, n)
    dosage = np.linspace(5.0, 50.0, n)
    biomarker = 2.5 * dosage + rng.normal(0.0, 2.5, n)
    dates = pd.date_range("2024-01-01", periods=n, freq="D").astype(str)
    emails = [f"subject_{i}@clinic.example" for i in range(n)]

    df = pd.DataFrame({
        "date_recorded": dates,
        "noise_baseline": noise0,
        "dosage_level": dosage,
        "biomarker_response": biomarker,
        "cohort": ["Control"] * 50 + ["Active"] * 50,
        "subject_email": emails,
    })
    csv_path = tmp_path / "adaptive_dash.csv"
    df.to_csv(csv_path, index=False)

    ds = SimpleNamespace(
        id=501,
        workspace_id=1,
        name="clinical_adaptive_dash",
        original_filename="clinical_adaptive_dash.csv",
        stored_path=str(csv_path),
        file_type="csv",
        size_bytes=csv_path.stat().st_size,
        row_count=len(df),
        column_count=len(df.columns),
    )

    pkg = generate_universal_intelligence(ds, df, file_path=str(csv_path), use_ai=False)
    ov = pkg.overview

    assert ov.selection_strategy == "finding_and_importance_ranked"
    assert ov.hero_finding_summary
    assert len(ov.kpis) >= 3
    assert "subject_email" not in ov.priority_metrics
    assert any(k.sparkline_data and len(k.sparkline_data) >= 3 for k in ov.kpis)
    # KPIs include detail_specification for drilldown inspection
    meas_kpis = [k for k in ov.kpis if k.column and k.metric_type == "average"]
    assert meas_kpis and "sql_equivalent" in meas_kpis[0].detail_specification

    # Pipeline order verification: overview charts reference verified finding IDs and investigations
    assert len(ov.charts) >= 2
    assert ov.charts[0].role == "hero"
    assert any(ch.finding_id for ch in ov.charts)
    scores = [ch.importance_score for ch in ov.charts]
    assert scores == sorted(scores, reverse=True)
    sigs = [(ch.chart_type, tuple(sorted(ch.columns))) for ch in ov.charts]
    assert len(sigs) == len(set(sigs))

    serialized = str(ov.model_dump())
    assert "subject_0@clinic.example" not in serialized
    for banned in ("revenue", "churn", "roi", "arr"):
        assert banned not in serialized.lower()


def test_dashboard_api_endpoint_filter_replacement_invalidation_and_tenant_isolation(tmp_path):
    invalidate_intelligence_cache()
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSession()

    u1 = User(email="alice_p21@example.com", name="Alice P21", hashed_password="pw", is_active=True)
    u2 = User(email="bob_p21@example.com", name="Bob P21", hashed_password="pw", is_active=True)
    db.add_all([u1, u2])
    db.commit()
    db.refresh(u1)
    db.refresh(u2)

    ws1 = Workspace(name="Alice P21 WS", owner_id=u1.id)
    db.add(ws1)
    db.commit()
    db.refresh(ws1)

    rng = np.random.default_rng(9)
    df = pd.DataFrame({
        "recorded_day": pd.date_range("2024-02-01", periods=60, freq="D").astype(str),
        "signal_x": np.linspace(10, 80, 60),
        "signal_y": np.linspace(20, 160, 60) + rng.normal(0, 2.0, 60),
        "group_tag": ["UnitA"] * 30 + ["UnitB"] * 30,
    })
    csv_path = tmp_path / "dash_api.csv"
    df.to_csv(csv_path, index=False)

    ds = Dataset(
        workspace_id=ws1.id,
        owner_id=u1.id,
        name="dash_api",
        original_filename="dash_api.csv",
        stored_path=str(csv_path),
        file_type="csv",
        size_bytes=csv_path.stat().st_size,
        row_count=len(df),
        column_count=len(df.columns),
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    prev_overrides = dict(app.dependency_overrides)
    active = {"user": u1}
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: active["user"]

    try:
        client = TestClient(app)
        resp = client.get(f"/datasets/{ds.id}/intelligence/dashboard?use_ai=false")
        assert resp.status_code == 200
        body = resp.json()
        assert body["dataset_id"] == ds.id
        assert body["overview"]["selection_strategy"] == "finding_and_importance_ranked"
        assert len(body["overview"]["kpis"]) >= 3
        assert len(body["overview"]["charts"]) >= 2
        assert len(body["top_findings"]) >= 1

        # Second call returns cached
        resp_cached = client.get(f"/datasets/{ds.id}/intelligence/dashboard?use_ai=false")
        assert resp_cached.status_code == 200
        assert resp_cached.json()["is_cached"] is True

        # Filter invalidates/separates cache cleanly
        resp_filt = client.get(
            f'/datasets/{ds.id}/intelligence/dashboard?use_ai=false&filters={{"group_tag":["UnitA"]}}'
        )
        assert resp_filt.status_code == 200
        assert resp_filt.json()["is_cached"] is False

        # Content file replacement invalidates cache cleanly
        df_rep = df.copy()
        df_rep["signal_y"] = df_rep["signal_y"] * 3.0
        df_rep.to_csv(csv_path, index=False)
        resp_rep = client.get(f"/datasets/{ds.id}/intelligence/dashboard?use_ai=false")
        assert resp_rep.status_code == 200
        assert resp_rep.json()["is_cached"] is False

        # Unauthorized tenant isolation check
        active["user"] = u2
        assert client.get(f"/datasets/{ds.id}/intelligence/dashboard?use_ai=false").status_code == 404
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(prev_overrides)
        db.close()


def test_adaptive_donut_selection_count_measure_and_rejection_rules():
    invalidate_intelligence_cache()
    rng = np.random.default_rng(77)

    # 1. Mixed categorical + additive non-negative measure + stronger linear relationship as Hero
    n = 90
    x = np.linspace(10.0, 100.0, n)
    y = 2.0 * x + rng.normal(0, 2.0, n)
    df_mix = pd.DataFrame({
        "record_uuid": [f"id_{i:04d}" for i in range(n)],
        "signal_x": x,
        "signal_y": y,
        "ward": ["WardA"] * 40 + ["WardB"] * 30 + ["WardC"] * 20,
    })
    ds_mix = SimpleNamespace(
        id=710, workspace_id=1, name="clinical_mix", original_filename="clinical_mix.csv",
        stored_path="", file_type="csv", size_bytes=1000, row_count=n, column_count=4,
    )
    pkg_mix = generate_universal_intelligence(ds_mix, df_mix, use_ai=False, force_regenerate=True)
    donuts = [c for c in pkg_mix.overview.charts if c.chart_type == "donut"]
    assert len(donuts) == 1
    assert donuts[0].columns[0] == "ward"
    assert "record_uuid" not in donuts[0].columns
    assert 2 <= len(donuts[0].data_points) <= 7
    assert pkg_mix.overview.charts[0].role == "hero"
    assert pkg_mix.overview.charts[0].chart_type != "donut"  # Stronger finding keeps Hero

    # 2. Categorical-only dataset (no numeric measure) -> count-based composition donut
    df_cat = pd.DataFrame({
        "priority": ["High"] * 20 + ["Medium"] * 35 + ["Low"] * 25,
        "status": ["Open"] * 45 + ["Closed"] * 35,
    })
    ds_cat = SimpleNamespace(
        id=711, workspace_id=1, name="cat_only", original_filename="cat_only.csv",
        stored_path="", file_type="csv", size_bytes=500, row_count=80, column_count=2,
    )
    pkg_cat = generate_universal_intelligence(ds_cat, df_cat, use_ai=False, force_regenerate=True)
    cat_donuts = [c for c in pkg_cat.overview.charts if c.chart_type == "donut"]
    assert len(cat_donuts) == 1
    assert cat_donuts[0].summary.get("composition_mode") == "row_count"

    # 3. Identifier-heavy / high-cardinality dataset -> zero misleading donuts
    df_ids = pd.DataFrame({
        "row_code": [f"code_{i}" for i in range(50)],
        "patient_token": [f"tok_{i}" for i in range(50)],
        "val": rng.normal(10, 2, 50),
    })
    ds_ids = SimpleNamespace(
        id=712, workspace_id=1, name="id_only", original_filename="id_only.csv",
        stored_path="", file_type="csv", size_bytes=500, row_count=50, column_count=3,
    )
    pkg_ids = generate_universal_intelligence(ds_ids, df_ids, use_ai=False, force_regenerate=True)
    assert [c for c in pkg_ids.overview.charts if c.chart_type == "donut"] == []

    # 4. Planner explicitly rejects negative-value or near-constant (99.6%) donut candidates
    u_mix = understand_dataset(df_mix, "clinical_mix", use_ai=False)
    bad_neg = AdaptiveChart(
        id="d_neg", title="Neg Donut", chart_type="donut", columns=["ward"],
        data_points=[{"name": "A", "value": -5.0}, {"name": "B", "value": 10.0}],
        evidence_reference="ev1",
    )
    bad_const = AdaptiveChart(
        id="d_const", title="Const Donut", chart_type="donut", columns=["ward"],
        data_points=[{"name": "A", "value": 997.0}, {"name": "B", "value": 3.0}],
        evidence_reference="ev1",
    )
    assert validate_chart_candidate(bad_neg, df_mix, u_mix)[0] is False
    assert validate_chart_candidate(bad_const, df_mix, u_mix)[0] is False
    # Multiple valid donuts are strictly capped at 1
    good_d1 = AdaptiveChart(
        id="d1", title="Ward 1", chart_type="donut", columns=["ward"],
        data_points=[{"name": "WardA", "value": 40}, {"name": "WardB", "value": 30}],
        evidence_reference="ev1", importance_score=80.0,
    )
    good_d2 = AdaptiveChart(
        id="d2", title="Ward 2", chart_type="donut", columns=["ward"],
        data_points=[{"name": "WardA", "value": 50}, {"name": "WardB", "value": 20}],
        evidence_reference="ev1", importance_score=70.0,
    )
    b_mix = compute_execution_budget(len(df_mix), len(df_mix.columns), 2, 1, 0)
    capped = select_and_validate_dashboard_charts([good_d1, good_d2], df_mix, u_mix, b_mix)
    assert len([c for c in capped if c.chart_type == "donut"]) == 1


def test_general_exploration_and_ai_dashboard_modes_remain_independent(tmp_path):
    invalidate_intelligence_cache()
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSession()

    u = User(email="dual_mode@example.com", name="Dual Mode", hashed_password="pw", is_active=True)
    db.add(u)
    db.commit()
    db.refresh(u)
    ws = Workspace(name="Dual WS", owner_id=u.id)
    db.add(ws)
    db.commit()
    db.refresh(ws)

    rng = np.random.default_rng(14)
    df = pd.DataFrame({
        "recorded_date": pd.date_range("2024-01-01", periods=50, freq="D").astype(str),
        "signal": np.linspace(10, 90, 50) + rng.normal(0, 2, 50),
        "cohort": ["North"] * 25 + ["South"] * 25,
    })
    csv_path = tmp_path / "dual_mode.csv"
    df.to_csv(csv_path, index=False)

    ds = Dataset(
        workspace_id=ws.id,
        owner_id=u.id,
        name="dual_mode",
        original_filename="dual_mode.csv",
        stored_path=str(csv_path),
        file_type="csv",
        size_bytes=csv_path.stat().st_size,
        row_count=len(df),
        column_count=len(df.columns),
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    prev_overrides = dict(app.dependency_overrides)
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: u

    try:
        client = TestClient(app)

        # 1. General Dashboard data endpoints work BEFORE AI intelligence runs
        gen_prof = client.get(f"/datasets/{ds.id}/profile")
        assert gen_prof.status_code == 200
        gen_dist = client.post(
            f"/datasets/{ds.id}/explore/query",
            json={"query_type": "distribution", "column": "cohort"},
        )
        assert gen_dist.status_code == 200
        gen_dist_pts = gen_dist.json()["data_points"]
        assert len(gen_dist_pts) == 2

        # 2. Generate & Regenerate AI Insights + Clear AI Cache
        ai_dash = client.get(f"/datasets/{ds.id}/intelligence/dashboard?use_ai=false")
        assert ai_dash.status_code == 200
        assert len(ai_dash.json()["overview"]["kpis"]) >= 3
        ai_regen = client.post(f"/datasets/{ds.id}/intelligence/regenerate?use_ai=false")
        assert ai_regen.status_code == 200
        invalidate_intelligence_cache()

        # 3. General Dashboard endpoints return identical deterministic results afterward
        gen_dist_after = client.post(
            f"/datasets/{ds.id}/explore/query",
            json={"query_type": "distribution", "column": "cohort"},
        )
        assert gen_dist_after.status_code == 200
        assert gen_dist_after.json()["data_points"] == gen_dist_pts
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(prev_overrides)
        db.close()
