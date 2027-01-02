"""Phase 2b public sign-up safety, verification, limits, budget, health, and strict tenant isolation tests."""
from __future__ import annotations

import io
import uuid
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import limiter
from app.core.security import create_email_verification_token
from app.main import app
from app.models.ai_usage import AIUsageLog
from app.models.dataset import Dataset
from app.models.prediction import PredictionJob, PredictionModel
from app.models.user import User
from app.models.workspace import Workspace
from app.services.ai.provider_router import ProviderRouter
from app.services.ai_cache import check_global_ai_budget

client = TestClient(app)


def _get_active_db():
    gen = (app.dependency_overrides.get(get_db) or get_db)()
    db = next(gen)
    return db, gen


def _register_and_login(email: str, password: str = "StrongPass123!"):
    reg = client.post("/auth/register", json={"name": "Test User", "email": email, "password": password})
    assert reg.status_code == 201, reg.text
    login = client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    data = login.json()
    return data["access_token"], data["user"]


def test_email_verification_required_before_upload_or_ai():
    limiter.reset()
    email = f"verify_gate_{uuid.uuid4().hex[:8]}@sightloom.ai"
    token, user = _register_and_login(email)
    headers = {"Authorization": f"Bearer {token}"}
    assert user["email_verified"] is False

    ws_res = client.get("/workspaces", headers=headers)
    assert ws_res.status_code == 200
    ws_id = ws_res.json()[0]["id"]

    # Unverified upload must fail with 403
    csv_bytes = b"region,revenue\nNorth,100\nSouth,200\n"
    up_blocked = client.post(
        f"/datasets/upload/{ws_id}",
        headers=headers,
        files={"file": ("orders.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up_blocked.status_code == 403
    assert up_blocked.json()["detail"]["code"] == "EMAIL_VERIFICATION_REQUIRED"

    # Unverified AI chat & intelligence must fail with 403
    chat_blocked = client.post(
        "/datasets/99999/chat/ask",
        headers=headers,
        json={"question": "Total revenue?"},
    )
    assert chat_blocked.status_code == 403
    ai_blocked = client.get("/datasets/99999/intelligence?use_ai=true", headers=headers)
    assert ai_blocked.status_code == 403

    # Verify email using signed token -> now upload succeeds
    vtoken = create_email_verification_token(user["id"], email)
    ver_res = client.post(f"/auth/verify-email?token={vtoken}")
    assert ver_res.status_code == 200
    assert ver_res.json()["status"] == "verified"

    up_ok = client.post(
        f"/datasets/upload/{ws_id}",
        headers=headers,
        files={"file": ("orders.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up_ok.status_code == 201, up_ok.text
    client.delete("/auth/me", headers=headers)
    limiter.reset()


def test_allow_signups_switch_blocks_new_registrations(monkeypatch):
    limiter.reset()
    email_existing = f"existing_{uuid.uuid4().hex[:8]}@sightloom.ai"
    tok, _ = _register_and_login(email_existing)

    monkeypatch.setattr(settings, "ALLOW_SIGNUPS", False)
    blocked = client.post(
        "/auth/register",
        json={"name": "Blocked User", "email": f"blocked_{uuid.uuid4().hex[:8]}@sightloom.ai", "password": "StrongPass123!"},
    )
    assert blocked.status_code == 403
    assert "closed" in blocked.json()["detail"].lower()

    # Existing user can still log in while sign-ups are closed
    ok_login = client.post("/auth/login", json={"email": email_existing, "password": "StrongPass123!"})
    assert ok_login.status_code == 200
    client.delete("/auth/me", headers={"Authorization": f"Bearer {tok}"})
    limiter.reset()


def test_per_user_storage_limit_and_rate_limits(monkeypatch):
    limiter.reset()
    email = f"quota_{uuid.uuid4().hex[:8]}@sightloom.ai"
    tok, user = _register_and_login(email)
    vtoken = create_email_verification_token(user["id"], email)
    client.post(f"/auth/verify-email?token={vtoken}")
    headers = {"Authorization": f"Bearer {tok}"}

    ws_id = client.get("/workspaces", headers=headers).json()[0]["id"]
    from app.core import plans
    monkeypatch.setattr(settings, "ENFORCE_PLAN_LIMITS", True)
    small_free = {**plans.PLAN_LIMITS["free"], "storage_mb": 0}
    with patch.dict(plans.PLAN_LIMITS, {"free": small_free}):
        csv_bytes = b"region,revenue\nNorth,100\n"
        over_cap = client.post(
            f"/datasets/upload/{ws_id}",
            headers=headers,
            files={"file": ("small.csv", io.BytesIO(csv_bytes), "text/csv")},
        )
        assert over_cap.status_code == 402
        assert over_cap.json()["detail"]["code"] == "STORAGE_LIMIT_REACHED"

    # Per-user rate limit on chat even when IP changes via proxy
    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", ["testclient"])
    with patch("app.api.chat.ask_dataset_question", side_effect=AssertionError("should fail verify/dataset or succeed")):
        pass
    for i in range(30):
        client.post(
            "/datasets/99999/chat/ask",
            headers={**headers, "X-Forwarded-For": f"198.51.100.{i + 1}"},
            json={"question": "hi"},
        )
    blocked_user = client.post(
        "/datasets/99999/chat/ask",
        headers={**headers, "X-Forwarded-For": "198.51.100.250"},
        json={"question": "hi"},
    )
    assert blocked_user.status_code == 429

    client.delete("/auth/me", headers=headers)
    limiter.reset()


def test_global_daily_ai_spend_cap_blocks_router(monkeypatch):
    db, gen = _get_active_db()
    uid = None
    try:
        user = User(
            name="Budget Tester",
            email=f"budget_{uuid.uuid4().hex[:8]}@sightloom.ai",
            hashed_password="pw",
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        uid = user.id

        ws = Workspace(name="Budget WS", owner_id=uid)
        db.add(ws)
        db.commit()
        db.refresh(ws)

        monkeypatch.setattr(settings, "AI_GLOBAL_DAILY_SPEND_CAP_USD", 0.50)
        db.add(
            AIUsageLog(
                user_id=uid,
                workspace_id=ws.id,
                dataset_id=1,
                provider="gemini",
                model="gemini-flash",
                status="success",
                estimated_cost_usd=0.60,
            )
        )
        db.commit()

        ok, reason = check_global_ai_budget(db)
        assert not ok and "spend cap" in reason.lower()

        router = ProviderRouter()
        resp = router.generate_chat_completion("sys", "user", db=db)
        assert resp.failure_category == "global_budget_exceeded"
    finally:
        if uid is not None:
            db.query(AIUsageLog).filter(AIUsageLog.user_id == uid).delete()
            db.query(Workspace).filter(Workspace.owner_id == uid).delete()
            db.query(User).filter(User.id == uid).delete()
            db.commit()
        next(gen, None)
        db.close()


def test_strict_cross_tenant_isolation_and_readiness_health():
    limiter.reset()
    email_a = f"tenant_a_{uuid.uuid4().hex[:8]}@sightloom.ai"
    email_b = f"tenant_b_{uuid.uuid4().hex[:8]}@sightloom.ai"

    tok_a, user_a = _register_and_login(email_a)
    client.post(f"/auth/verify-email?token={create_email_verification_token(user_a['id'], email_a)}")
    tok_b, user_b = _register_and_login(email_b)
    client.post(f"/auth/verify-email?token={create_email_verification_token(user_b['id'], email_b)}")

    hdr_a = {"Authorization": f"Bearer {tok_a}"}
    hdr_b = {"Authorization": f"Bearer {tok_b}"}
    ws_a = client.get("/workspaces", headers=hdr_a).json()[0]["id"]

    csv_bytes = b"region,revenue,quantity\nNorth,100,2\nSouth,200,4\nEast,150,3\nWest,180,5\n" * 8
    up = client.post(
        f"/datasets/upload/{ws_a}",
        headers=hdr_a,
        files={"file": ("tenant_secret.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert up.status_code == 201, up.text
    ds_id = up.json()["id"]

    conv = client.post(f"/datasets/{ds_id}/chat/conversations", headers=hdr_a, json={"title": "A Private Chat"})
    assert conv.status_code == 201
    conv_id = conv.json()["id"]

    db, gen = _get_active_db()
    job_id = str(uuid.uuid4())
    model_id = str(uuid.uuid4())
    try:
        db.add(
            PredictionJob(
                id=job_id,
                user_id=user_a["id"],
                workspace_id=ws_a,
                dataset_id=ds_id,
                objective="regression",
                target_column="revenue",
                feature_config={},
                model_config_data={},
                status="SUCCEEDED",
            )
        )
        db.add(
            PredictionModel(
                id=model_id,
                job_id=job_id,
                dataset_id=ds_id,
                user_id=user_a["id"],
                workspace_id=ws_a,
                model_name="ridge",
                model_family="linear",
                objective="regression",
                target_column="revenue",
                features=["quantity"],
                primary_metric_name="r2",
                primary_metric_value=0.9,
                validation_metrics={},
                artifact_storage_key="fake.joblib",
                artifact_checksum="0" * 64,
                artifact_signature="v1:sig",
            )
        )
        db.commit()

        # User B MUST NOT read or touch any of User A's datasets, profiles, chats, jobs, models, or workspace
        assert client.get(f"/datasets/{ds_id}/overview", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/datasets/{ds_id}/profile", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/datasets/{ds_id}/intelligence?use_ai=false", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/datasets/{ds_id}/chat/conversations", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/datasets/{ds_id}/chat/conversations/{conv_id}", headers=hdr_b).status_code in (403, 404)
        assert client.post(
            f"/datasets/{ds_id}/chat/conversations/{conv_id}/messages",
            headers=hdr_b,
            json={"message": "Total revenue?"},
        ).status_code in (403, 404)
        assert client.get(f"/datasets/{ds_id}/predictions/jobs", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/predictions/jobs/{job_id}", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/predictions/models/{model_id}", headers=hdr_b).status_code in (403, 404)
        assert client.delete(f"/datasets/{ds_id}", headers=hdr_b).status_code in (403, 404)
        assert client.get(f"/workspaces/{ws_a}/datasets", headers=hdr_b).status_code in (403, 404)

        ready = client.get("/health/ready")
        assert ready.status_code == 200
        rj = ready.json()
        assert rj["database"] == "connected"
        assert "support_email" in rj and "uptime_seconds" in rj
    finally:
        next(gen, None)
        db.close()
        client.delete("/auth/me", headers=hdr_a)
        client.delete("/auth/me", headers=hdr_b)
        limiter.reset()
