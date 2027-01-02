"""Phase 2 trust, legal, security, proxy-IP rate-limiting, docs gating, and account deletion tests."""
from __future__ import annotations

import uuid
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import SessionLocal, get_db
from app.core.rate_limit import _is_trusted_proxy, limiter
from app.core.security import create_access_token, hash_password
from app.main import app
from app.models.chat import ChatMessage, ChatSession
from app.models.dataset import Dataset
from app.models.prediction import PredictionJob, PredictionModel
from app.models.user import User
from app.models.workspace import Workspace
from app.services.storage import get_storage_service

client = TestClient(app)


def test_cidr_trusted_proxy_ip_matching():
    trusted = ["127.0.0.1", "172.16.0.0/12", "10.0.0.0/8"]
    assert _is_trusted_proxy("127.0.0.1", trusted)
    assert _is_trusted_proxy("172.18.0.5", trusted)
    assert _is_trusted_proxy("10.0.1.9", trusted)
    assert not _is_trusted_proxy("203.0.113.42", trusted)
    assert not _is_trusted_proxy("testclient", trusted)


def test_cidr_proxy_rate_limit_isolates_forwarded_clients(monkeypatch):
    limiter.reset()
    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", ["testclient", "172.16.0.0/12"])
    max_req = settings.RATE_LIMIT_LOGIN_MAX

    # Client A exhausts attempts through trusted proxy
    for i in range(max_req):
        res = client.post(
            "/auth/login",
            json={"email": "nobody-a@example.com", "password": "wrongpassword"},
            headers={"X-Forwarded-For": "198.51.100.10", "X-Real-IP": "198.51.100.10"},
        )
        assert res.status_code != 429

    blocked = client.post(
        "/auth/login",
        json={"email": "nobody-a@example.com", "password": "wrongpassword"},
        headers={"X-Forwarded-For": "198.51.100.10", "X-Real-IP": "198.51.100.10"},
    )
    assert blocked.status_code == 429

    # Client B via same proxy has an independent rate-limit bucket
    ok_other = client.post(
        "/auth/login",
        json={"email": "nobody-b@example.com", "password": "wrongpassword"},
        headers={"X-Forwarded-For": "198.51.100.20", "X-Real-IP": "198.51.100.20"},
    )
    assert ok_other.status_code != 429
    limiter.reset()


def test_delete_account_removes_user_rows_and_physical_files(tmp_path):
    db_gen = (app.dependency_overrides.get(get_db) or get_db)()
    db = next(db_gen)
    uid = None
    storage_dir_prev = settings.STORAGE_DIR
    try:
        email = f"delete_test_{uuid.uuid4().hex[:8]}@sightloom.ai"
        user = User(
            name="Delete Verification",
            email=email,
            hashed_password=hash_password("StrongPass123!"),
            is_active=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        uid = user.id

        ws = Workspace(name="Personal", owner_id=uid)
        db.add(ws)
        db.commit()
        db.refresh(ws)

        storage = get_storage_service()
        ds_file = tmp_path / "sample.csv"
        ds_file.write_text("a,b\n1,2\n", encoding="utf-8")
        with open(ds_file, "rb") as f:
            temp_ds, _ = storage.store_stream(f, ".csv", 1024 * 1024)
        stored_key = storage.commit_file(temp_ds)

        import io
        t_mdl, _ = storage.store_stream(io.BytesIO(b"model-bytes"), ".joblib", 1024 * 1024)
        stored_model = storage.commit_file(t_mdl, f"test_model_{uid}.joblib")
        t_sig, _ = storage.store_stream(io.BytesIO(b"sig-bytes"), ".sig", 1024 * 1024)
        stored_sig = storage.commit_file(t_sig, f"{stored_model}.sig")

        ds = Dataset(
            name="sample.csv",
            original_filename="sample.csv",
            stored_path=stored_key,
            file_type=".csv",
            size_bytes=8,
            row_count=1,
            column_count=2,
            columns=[{"name": "a"}, {"name": "b"}],
            workspace_id=ws.id,
            owner_id=uid,
        )
        db.add(ds)
        db.commit()
        db.refresh(ds)

        job = PredictionJob(
            user_id=uid,
            workspace_id=ws.id,
            dataset_id=ds.id,
            objective="regression",
            target_column="b",
            feature_config={},
            model_config_data={},
            status="SUCCEEDED",
        )
        db.add(job)
        db.commit()
        db.refresh(job)

        artifact = PredictionModel(
            job_id=job.id,
            dataset_id=ds.id,
            user_id=uid,
            workspace_id=ws.id,
            model_name="ridge",
            model_family="linear",
            objective="regression",
            target_column="b",
            features=["a"],
            primary_metric_name="r2",
            primary_metric_value=0.9,
            validation_metrics={},
            artifact_storage_key=stored_model,
            artifact_checksum="0" * 64,
            artifact_signature="v1:abc",
        )
        db.add(artifact)

        session = ChatSession(user_id=uid, workspace_id=ws.id, dataset_id=ds.id, title="Test")
        db.add(session)
        db.commit()
        db.refresh(session)

        msg = ChatMessage(session_id=session.id, role="user", content="hello", status="completed")
        db.add(msg)
        db.commit()

        assert storage.exists(stored_key)
        assert storage.exists(stored_model)
        assert storage.exists(stored_sig)

        token = create_access_token(uid, token_version=0)
        res = client.delete("/auth/me", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 200
        assert res.json()["status"] == "deleted"

        db.expire_all()
        assert db.query(User).filter(User.id == uid).first() is None
        assert db.query(Workspace).filter(Workspace.owner_id == uid).count() == 0
        assert db.query(Dataset).filter(Dataset.owner_id == uid).count() == 0
        assert db.query(PredictionJob).filter(PredictionJob.user_id == uid).count() == 0
        assert db.query(PredictionModel).filter(PredictionModel.user_id == uid).count() == 0
        assert db.query(ChatSession).filter(ChatSession.user_id == uid).count() == 0
        assert not storage.exists(stored_key)
        assert not storage.exists(stored_model)
        assert not storage.exists(stored_sig)
    finally:
        settings.STORAGE_DIR = storage_dir_prev
        try:
            next(db_gen, None)
        except Exception:
            pass
        db.close()


def test_production_hides_openapi_and_docs():
    import importlib
    import app.main as main_mod

    prev_env = settings.ENVIRONMENT
    try:
        settings.ENVIRONMENT = "production"
        importlib.reload(main_mod)
        assert main_mod.app.docs_url is None
        assert main_mod.app.redoc_url is None
        assert main_mod.app.openapi_url is None
    finally:
        settings.ENVIRONMENT = prev_env
        importlib.reload(main_mod)
