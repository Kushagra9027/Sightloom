"""
Comprehensive Phase 2 Test Suite:
Universal Analytical Discovery, 9-Factor Ranking, Bounded Investigations,
Caveat Detection, Grounding/Causal Guardrails, Graceful Degradation, and API Tenant Isolation.
"""

from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
import pandas as pd
import pytest

from app.analytics.intelligence.budget import compute_execution_budget
from app.analytics.intelligence.cache import invalidate_intelligence_cache
from app.analytics.intelligence.discovery import run_universal_discovery
from app.analytics.intelligence.evidence_verifier import verify_synthesized_findings
from app.analytics.intelligence.investigator import run_bounded_investigations
from app.analytics.intelligence.orchestrator import generate_universal_intelligence
from app.analytics.intelligence.ranking import rank_and_deduplicate_findings, score_and_classify_finding
from app.analytics.intelligence.understanding import understand_dataset
from app.schemas.intelligence import (
    EvidenceItem,
    EvidenceRegistry,
    SynthesizedFinding,
)


def _ds_obj(tmp_path, name: str, df: pd.DataFrame, ds_id: int = 101, ws_id: int = 1):
    p = tmp_path / f"{name}.csv"
    df.to_csv(p, index=False)
    ds = SimpleNamespace(
        id=ds_id,
        workspace_id=ws_id,
        name=name,
        original_filename=f"{name}.csv",
        stored_path=str(p),
        file_type="csv",
        size_bytes=p.stat().st_size,
        row_count=len(df),
        column_count=len(df.columns),
    )
    return ds, str(p)


# ---------------------------------------------------------------------------
# 1. Statistical Correctness across Discovery Modules
# ---------------------------------------------------------------------------

def test_relationship_discovery_nonlinear_categorical_and_anova():
    rng = np.random.default_rng(42)
    n = 120
    x = np.linspace(1.0, 20.0, n)
    # Strongly monotonic but nonlinear exponential growth -> Spearman > Pearson
    y_exp = np.exp(0.32 * x) + rng.normal(0, 1.5, n)

    ward = np.array(["North"] * 40 + ["South"] * 40 + ["West"] * 40)
    acuity = np.where(ward == "North", rng.normal(85, 5, n), rng.normal(25, 5, n))
    triage = np.array(["Critical"] * 38 + ["Low"] * 2 + ["Low"] * 38 + ["Medium"] * 2 + ["Medium"] * 36 + ["Low"] * 4)

    df = pd.DataFrame({
        "dosage": x,
        "response": y_exp,
        "ward": ward,
        "acuity_score": acuity,
        "triage_level": triage,
    })
    u = understand_dataset(df, "clinical_study", use_ai=False)
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))
    out = run_universal_discovery(df, u, budget)

    findings = out["findings"]
    assert len(findings) >= 3
    metric_keys = {k for f in findings for k in (f.verified_metrics or {}).keys()}
    assert "spearman_rho" in metric_keys or "pearson_r" in metric_keys
    assert "cramers_v" in metric_keys or "eta_squared" in metric_keys

    # Verify structured Phase 4 explanation fields exist
    for f in findings:
        assert f.what_happened
        assert f.why_interesting
        assert f.reliability_summary
        assert f.recommended_investigation
        assert len(f.evidence_references) >= 1


def test_patterns_and_multivariate_anomalies_without_pii_leakage():
    rng = np.random.default_rng(7)
    n = 100
    base_a = rng.normal(50.0, 4.0, n)
    base_b = base_a * 2.0 + rng.normal(0.0, 2.0, n)
    # Inject 4 clear multivariate anomalies breaking bivariate structure
    base_a[:4] = [140.0, 145.0, -30.0, -35.0]
    base_b[:4] = [-120.0, -130.0, 260.0, 270.0]

    # Concentrated category (>= 75%) + discretized repeated numeric values
    cats = ["PrimaryMode"] * 80 + ["SecondaryMode"] * 12 + ["RareMode"] * 8
    repeated_tier = [10] * 55 + [20] * 30 + [30] * 15
    emails = [f"patient_{i}@hospital.example" for i in range(n)]

    df = pd.DataFrame({
        "sensor_a": base_a,
        "sensor_b": base_b,
        "operating_mode": cats,
        "discrete_tier": repeated_tier,
        "contact_email": emails,
    })
    u = understand_dataset(df, "telemetry", use_ai=False)
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))
    out = run_universal_discovery(df, u, budget)

    categories = {f.category for f in out["findings"]}
    assert "anomaly" in categories or "pattern" in categories

    # Ensure sensitive email strings are NEVER placed inside evidence or narratives
    serialized = " ".join(
        f"{f.title} {f.what_happened} {f.explanation}" for f in out["findings"]
    )
    assert "patient_0@hospital.example" not in serialized


def test_temporal_discovery_trend_break_and_seasonality():
    n = 48
    dates = pd.date_range("2023-01-01", periods=n, freq="W").astype(str)
    # Periodic seasonality + upward regime step + spike at index 30
    seasonal = 12.0 * np.sin(2.0 * np.pi * np.arange(n) / 12.0)
    step = np.where(np.arange(n) >= 24, 55.0, 0.0)
    values = 100.0 + np.arange(n) * 1.1 + seasonal + step
    values[30] += 95.0

    df = pd.DataFrame({
        "observed_at": dates,
        "load_mw": values,
        "substation": (["East"] * 24) + (["West"] * 24),
    })
    u = understand_dataset(df, "grid_series", use_ai=False)
    assert u.capabilities["has_temporal"] is True
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))
    out = run_universal_discovery(df, u, budget)

    temp_findings = [f for f in out["findings"] if f.category in ("trend", "structural_change", "relationship")]
    assert len(temp_findings) >= 1


def test_segments_and_structural_drift():
    rng = np.random.default_rng(19)
    n = 120
    # First half vs second half shift + reversed correlation regime
    x1 = rng.normal(10, 2, 60)
    y1 = 3.0 * x1 + rng.normal(0, 1, 60)
    x2 = rng.normal(40, 2, 60)
    y2 = -3.0 * x2 + rng.normal(0, 1, 60) + 200.0
    seg = np.array(["Alpha"] * 60 + ["Beta"] * 60)

    df = pd.DataFrame({
        "metric_x": np.concatenate([x1, x2]),
        "metric_y": np.concatenate([y1, y2]),
        "cohort": seg,
    })
    u = understand_dataset(df, "no_date_process", use_ai=False)
    assert u.capabilities["has_temporal"] is False
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))
    out = run_universal_discovery(df, u, budget)

    cats = {f.category for f in out["findings"]}
    # Non-temporal dataset MUST NEVER produce temporal trends
    assert "trend" not in cats
    assert "segment_difference" in cats or "structural_change" in cats


# ---------------------------------------------------------------------------
# 2. Caveats, Small-N Guardrails, Identifier Exclusion & Simpson's Paradox
# ---------------------------------------------------------------------------

def test_caveat_detection_simpson_paradox_and_outlier_leverage():
    rng = np.random.default_rng(123)
    # Construct classic Simpson's Paradox across two subgroups:
    # Within Subgroup A: y = -2*x + 20 (negative slope)
    # Within Subgroup B: y = -2*x + 90 (negative slope, shifted much higher x and y)
    # Pooled across A + B: positive correlation!
    xa = rng.uniform(1, 5, 45)
    ya = -2.0 * xa + 20.0 + rng.normal(0, 0.5, 45)
    xb = rng.uniform(15, 20, 45)
    yb = -2.0 * xb + 90.0 + rng.normal(0, 0.5, 45)
    aux_metric = np.concatenate([np.array([np.nan] * 18 + list(rng.normal(10, 1, 27))), rng.normal(10, 1, 45)])

    df = pd.DataFrame({
        "record_id": np.arange(1, 91),
        "effort": np.concatenate([xa, xb]),
        "score": np.concatenate([ya, yb]),
        "aux_measure": aux_metric,
        "department": ["A"] * 45 + ["B"] * 45,
    })
    u = understand_dataset(df, "simpson_case", use_ai=False)
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))
    out = run_universal_discovery(df, u, budget)

    caveat_types = {c.caveat_type for c in out["caveats"]}
    assert "simpsons_paradox" in caveat_types
    assert "missing_data_bias" in caveat_types

    # Identifier column `record_id` should be skipped from relationship discovery
    rel_cols = [
        col
        for f in out["findings"]
        if f.category == "relationship"
        for col in f.relevant_columns
    ]
    assert "record_id" not in rel_cols


def test_small_dataset_skips_heavy_ml_and_emits_small_sample_caveat():
    df = pd.DataFrame({
        "a": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0],
        "b": [2.0, 4.1, 6.0, 7.9, 10.2, 11.8, 14.1, 16.0],
        "grp": ["X", "X", "X", "X", "Y", "Y", "Y", "Y"],
    })
    u = understand_dataset(df, "tiny_lab", use_ai=False)
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))
    out = run_universal_discovery(df, u, budget)

    caveat_types = {c.caveat_type for c in out["caveats"]}
    assert "small_sample_size" in caveat_types
    # Isolation Forest requires n >= 40 so no multivariate IF finding on 8 rows
    assert all(
        (f.verified_metrics or {}).get("method") != "isolation_forest"
        for f in out["findings"]
    )


# ---------------------------------------------------------------------------
# 3. Ranking, Bounded Investigations & Fault Isolation
# ---------------------------------------------------------------------------

def test_nine_factor_ranking_bounded_investigations_and_fault_isolation():
    rng = np.random.default_rng(5)
    df = pd.DataFrame({
        "x": np.linspace(1, 50, 60),
        "y": np.linspace(2, 100, 60) + rng.normal(0, 1.5, 60),
        "z": rng.normal(10, 2, 60),
        "region": ["North"] * 30 + ["South"] * 30,
    })
    u = understand_dataset(df, "rank_test", use_ai=False)
    budget = compute_execution_budget(len(df), len(df.columns), len(u.structural.numeric_columns), len(u.structural.categorical_columns), len(u.structural.date_columns))

    # Simulate one failing discovery detector -> runner must degrade gracefully without crashing
    with patch("app.analytics.intelligence.discovery.runner.discover_patterns", side_effect=RuntimeError("boom")):
        out = run_universal_discovery(df, u, budget)

    assert out["summary"]["modules"]["patterns"] == "degraded"
    assert out["summary"]["modules"]["relationships"].startswith("ok:")

    reg = EvidenceRegistry(items=out["evidence_items"])
    ranked = rank_and_deduplicate_findings(
        out["findings"],
        understanding=u,
        registry=reg,
        caveats=out["caveats"],
    )
    assert len(ranked) >= 1
    top = ranked[0]
    assert top.quality_tier in ("strong", "moderate", "exploratory", "low_confidence")
    assert top.ranking_factors is not None
    assert 0.0 <= top.ranking_factors.novelty <= 1.0
    assert 0.0 <= top.ranking_factors.interpretability <= 1.0

    # Score single finding explicitly
    scored = score_and_classify_finding(top, u, reg, out["caveats"])
    assert 0.0 <= float(scored.importance_score or 0.0) <= 100.0
    assert scored.quality_tier == top.quality_tier

    # Bounded investigations obey max_steps & max_targets
    invs = run_bounded_investigations(df, ranked, u, reg, budget)
    assert 1 <= len(invs) <= 3
    for inv in invs:
        assert inv.steps_executed <= inv.budget_limit
        assert len(inv.steps) <= inv.budget_limit
        assert inv.robustness_verdict


# ---------------------------------------------------------------------------
# 4. Grounding, Causal Claim Rejection & Investigations API Endpoint
# ---------------------------------------------------------------------------

def test_verifier_rejects_causal_overclaims_and_ungrounded_what_happened():
    df_ref = pd.DataFrame({
        "hours": np.linspace(1, 10, 80),
        "grade": np.linspace(50, 95, 80),
    })
    u_ref = understand_dataset(df_ref, "study_habits", use_ai=False)
    ev = EvidenceItem(
        evidence_id="ev_obs",
        operation="correlation",
        columns=["hours", "grade"],
        sample_size=80,
        metrics={"pearson_r": 0.72, "p_value": 0.0001},
        summary="Strong positive correlation (r = 0.72) between hours and grade.",
    )
    reg = EvidenceRegistry(items=[ev], valid_ids=["ev_obs"])

    f_causal = SynthesizedFinding(
        finding_id="f_bad_causal",
        category="relationship",
        title="Hours directly causes higher grades",
        explanation="Observed link (r=0.72) between hours and grade.",
        what_happened="More hours proven to cause grade improvements (r=0.72).",
        confidence="high",
        evidence_references=["ev_obs"],
        verified_metrics={"pearson_r": 0.72},
    )
    f_ungrounded = SynthesizedFinding(
        finding_id="f_bad_num",
        category="relationship",
        title="Observed link between hours and grade",
        explanation="Observed correlation r=0.72.",
        what_happened="Average gain was 999.42 points across 80 rows.",
        confidence="medium",
        evidence_references=["ev_obs"],
        verified_metrics={"pearson_r": 0.72},
    )
    f_good = SynthesizedFinding(
        finding_id="f_good",
        category="relationship",
        title="Strong association between hours and grade",
        explanation="Hours and grade exhibit a clear positive correlation (r=0.72 across 80 observations).",
        what_happened="Hours and grade move together strongly (r=0.72, n=80).",
        confidence="high",
        evidence_references=["ev_obs"],
        verified_metrics={"pearson_r": 0.72},
    )

    verified = verify_synthesized_findings([f_causal, f_ungrounded, f_good], reg, u_ref)
    assert [f.finding_id for f in verified] == ["f_good"]


def test_orchestrator_and_investigations_api_endpoint_tenant_isolation(tmp_path):
    invalidate_intelligence_cache()
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool
    from fastapi.testclient import TestClient

    from app.api.auth import get_current_user
    from app.core.database import Base, get_db
    from app.main import app
    from app.models.dataset import Dataset
    from app.models.user import User
    from app.models.workspace import Workspace

    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)
    db = TestingSession()

    u1 = User(email="alice_p2@example.com", name="Alice P2", hashed_password="pw", is_active=True)
    u2 = User(email="bob_p2@example.com", name="Bob P2", hashed_password="pw", is_active=True)
    db.add_all([u1, u2])
    db.commit()
    db.refresh(u1)
    db.refresh(u2)

    ws1 = Workspace(name="Alice P2 WS", owner_id=u1.id)
    db.add(ws1)
    db.commit()
    db.refresh(ws1)

    rng = np.random.default_rng(101)
    df = pd.DataFrame({
        "study_date": pd.date_range("2024-01-01", periods=50, freq="D").astype(str),
        "dosage_mg": np.linspace(5, 50, 50),
        "recovery_index": np.linspace(15, 85, 50) + rng.normal(0, 2.0, 50),
        "clinic": (["North"] * 25) + (["South"] * 25),
        "ssn_token": [f"999-00-{1000 + i}" for i in range(50)],
    })
    csv_path = tmp_path / "phase2_api.csv"
    df.to_csv(csv_path, index=False)

    ds = Dataset(
        workspace_id=ws1.id,
        owner_id=u1.id,
        name="phase2_api",
        original_filename="phase2_api.csv",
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
        resp = client.get(f"/datasets/{ds.id}/intelligence/investigations?use_ai=false")
        assert resp.status_code == 200
        body = resp.json()
        assert body["dataset_id"] == ds.id
        assert isinstance(body["investigations"], list)
        assert len(body["investigations"]) >= 1
        assert "discovery_summary" in body
        assert "caveats" in body

        # Full package also carries Phase 2 fields and excludes PII column ssn_token
        pkg_resp = client.get(f"/datasets/{ds.id}/intelligence?use_ai=false")
        assert pkg_resp.status_code == 200
        pkg = pkg_resp.json()
        assert len(pkg["investigations"]) >= 1
        assert "ssn_token" not in str(pkg["overview"])

        # Tenant isolation: Bob gets 404
        active["user"] = u2
        assert client.get(f"/datasets/{ds.id}/intelligence/investigations?use_ai=false").status_code == 404
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(prev_overrides)
        db.close()
