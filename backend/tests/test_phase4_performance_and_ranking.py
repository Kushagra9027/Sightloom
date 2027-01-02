from pathlib import Path
from types import SimpleNamespace
import uuid
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.analytics.insights import generate_statistical_insights
from app.analytics.intelligence.orchestrator import generate_universal_intelligence
from app.analytics.analytics_cache import invalidate_dataset_cache, set_profile_job_status
from app.core.database import SessionLocal
from app.core.rate_limit import limiter
from app.core.security import create_email_verification_token
from app.models.dataset import Dataset


def _register_and_verify_user(client: TestClient, email: str, password: str = "LaunchPass2027!"):
    limiter.reset()
    r = client.post(
        "/auth/register",
        json={"name": "Phase4 Tester", "email": email, "password": password},
    )
    assert r.status_code == 201, r.text
    login = client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    user_id = login.json()["user"]["id"]
    verify_tok = create_email_verification_token(user_id, email)
    vr = client.post("/auth/verify-email", params={"token": verify_tok})
    assert vr.status_code == 200, vr.text

    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    ws = client.get("/workspaces/", headers=headers)
    assert ws.status_code == 200
    ws_id = ws.json()[0]["id"]
    return headers, ws_id


def test_sightloom_test_csv_insights_lead_with_money_volume_not_unit_price_category():
    fixture_path = Path(__file__).resolve().parent / "fixtures" / "sightloom_test.csv"
    df = pd.read_csv(fixture_path)

    # 1. D1 Statistical Insights
    d1 = generate_statistical_insights(df, dataset_id=9991, dataset_name="sightloom_test.csv")
    assert len(d1.insights) >= 3
    for ins in d1.insights[:3]:
        cols = {c.lower() for c in (ins.affected_columns or [])}
        assert not ({"unit_price", "category"} <= cols), (
            f"D1 top-3 should not feature unit_price by category: {ins.title}"
        )

    # 2. Universal Intelligence Pipeline (AI off deterministic ranking)
    ds = SimpleNamespace(
        id=9991,
        workspace_id=1,
        name="sightloom_test.csv",
        file_path=str(fixture_path),
        size_bytes=fixture_path.stat().st_size,
        updated_at=None,
        column_overrides_json="{}",
    )
    pkg = generate_universal_intelligence(
        dataset=ds,
        df=df,
        file_path=str(fixture_path),
        use_ai=False,
        force_regenerate=True,
    )
    assert len(pkg.findings) >= 4
    top_findings = pkg.findings[:5]
    for f in top_findings:
        cols = {c.lower() for c in (f.relevant_columns or [])}
        assert not ({"unit_price", "category"} <= cols), (
            f"Top AI Insights finding should not open with structural unit_price/category: {f.title}"
        )

    top_cols = set().union(*[{c.lower() for c in (f.relevant_columns or [])} for f in top_findings[:3]])
    assert top_cols & {"revenue", "quantity", "order_date", "region", "returned"}, (
        f"Expected money/volume/time/region/returns to lead insights, got {top_cols}"
    )


def test_structural_and_identifier_pairs_demoted_generically():
    # Construct synthetic dataset where catalog MSRP tracks brand cleanly (eta ~ 0.99)
    # and SKU ID correlates accidentally, while sales_amount trends smoothly with volume/date
    rows = []
    brands = {"Alpha": 10.0, "Beta": 100.0, "Gamma": 500.0}
    for i in range(180):
        b = ["Alpha", "Beta", "Gamma"][i % 3]
        vol = 5 + (i % 15) + (i // 12)
        rows.append({
            "sku_id": f"SKU-{1000 + i}",
            "transaction_date": f"2025-0{(i % 6) + 1}-15",
            "country": ["US", "UK", "DE"][i % 3],
            "brand": b,
            "msrp": brands[b] + (i % 2) * 0.25,
            "volume": vol,
            "sales_amount": round(vol * (120.0 if (i % 3) == 0 else 40.0), 2),
        })
    df = pd.DataFrame(rows)
    ds = SimpleNamespace(
        id=9992,
        workspace_id=1,
        name="generic_catalog_sales.csv",
        file_path="memory_generic.csv",
        size_bytes=8192,
        updated_at=None,
        column_overrides_json="{}",
    )
    pkg = generate_universal_intelligence(
        dataset=ds,
        df=df,
        file_path="memory_generic.csv",
        use_ai=False,
        force_regenerate=True,
    )
    assert len(pkg.findings) >= 2
    first_cols = {c.lower() for c in (pkg.findings[0].relevant_columns or [])}
    assert not ({"msrp", "brand"} <= first_cols), f"Catalog pair led unfairly: {pkg.findings[0].title}"
    assert "sku_id" not in first_cols, f"Identifier leaked to #1: {pkg.findings[0].title}"


def test_sample_dataset_endpoint_verified_and_idempotent():
    limiter.reset()
    with TestClient(app) as client:
        # Register unverified user first -> sample endpoint must enforce email verification
        email = f"sample_gate_p4_{uuid.uuid4().hex[:8]}@example.com"
        r = client.post(
            "/auth/register",
            json={"name": "Sample Gate", "email": email, "password": "LaunchPass2027!"},
        )
        assert r.status_code == 201
        login = client.post(
            "/auth/login",
            json={"email": email, "password": "LaunchPass2027!"},
        )
        assert login.status_code == 200
        user_id = login.json()["user"]["id"]
        tok = create_email_verification_token(user_id, email)
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        ws_id = client.get("/workspaces/", headers=headers).json()[0]["id"]

        blocked = client.post(f"/datasets/sample/{ws_id}", headers=headers)
        assert blocked.status_code == 403

        assert client.post("/auth/verify-email", params={"token": tok}).status_code == 200
        first = client.post(f"/datasets/sample/{ws_id}", headers=headers)
        assert first.status_code == 201, first.text
        data1 = first.json()
        assert data1["original_filename"] == "retail_orders_sample.csv"
        assert data1["row_count"] == 6000

        second = client.post(f"/datasets/sample/{ws_id}", headers=headers)
        assert second.status_code == 201, second.text
        assert second.json()["id"] == data1["id"]


def test_background_profiling_reports_progress_then_completes():
    with TestClient(app) as client:
        headers, ws_id = _register_and_verify_user(client, f"bg_profile_p4_{uuid.uuid4().hex[:8]}@example.com")
        sample = client.post(f"/datasets/sample/{ws_id}", headers=headers)
        assert sample.status_code == 201
        ds_id = sample.json()["id"]

        # Seed an explicit in-progress status check + trigger background profiling via ?refresh=true&background=true
        invalidate_dataset_cache(ds_id)
        db = SessionLocal()
        try:
            ds_obj = db.query(Dataset).filter(Dataset.id == ds_id).first()
            assert ds_obj is not None
            set_profile_job_status(ds_obj.workspace_id, ds_id, "running", 40, "Computing distributions...")
        finally:
            db.close()

        prog = client.get(f"/datasets/{ds_id}/profile?background=true", headers=headers)
        assert prog.status_code == 200, prog.text
        body = prog.json()
        assert body["status"] in ("running", "pending", "ready")
        assert 0 <= int(body.get("progress", 0)) <= 100

        # Trigger explicit background worker end-to-end and poll to ready
        start_bg = client.get(f"/datasets/{ds_id}/profile?refresh=true&background=true", headers=headers)
        assert start_bg.status_code == 200
        ready_body = start_bg.json()
        import time
        for _ in range(40):
            if ready_body.get("status") == "ready" and ready_body.get("overview"):
                break
            time.sleep(0.15)
            poll = client.get(f"/datasets/{ds_id}/profile?background=true", headers=headers)
            assert poll.status_code == 200
            ready_body = poll.json()

        assert ready_body.get("status") == "ready"
        assert ready_body.get("progress") == 100
        assert ready_body["overview"]["total_rows"] == 6000
