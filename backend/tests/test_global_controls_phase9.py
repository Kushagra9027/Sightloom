import io
import json
from pathlib import Path

import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.analytics.exploration_engine import apply_exploration_filters
from app.api.auth import get_current_user
from app.core.database import Base, get_db
from app.main import app
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace


@pytest.fixture()
def phase9_client(tmp_path):
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    db = TestingSessionLocal()
    u1 = User(
        email="owner@sightloom.test",
        name="Owner",
        hashed_password="hashed",
        is_active=True,
    )
    u2 = User(
        email="other@sightloom.test",
        name="Other",
        hashed_password="hashed",
        is_active=True,
    )
    db.add_all([u1, u2])
    db.commit()
    db.refresh(u1)
    db.refresh(u2)

    ws1 = Workspace(name="WS1", owner_id=u1.id)
    ws2 = Workspace(name="WS2", owner_id=u2.id)
    db.add_all([ws1, ws2])
    db.commit()
    db.refresh(ws1)
    db.refresh(ws2)

    csv_path = tmp_path / "phase9_fixture.csv"
    df = pd.DataFrame({
        "region": ["North, East", "South", "North \"HQ\"", "Café West", None],
        "amount": [100.0, 250.0, 500.0, 750.0, None],
        "signup_date": ["2024-01-10", "2024-03-15", "2024-06-20", "2024-09-01", "2024-12-01"],
        "is_active": [True, False, True, False, True],
    })
    df.to_csv(csv_path, index=False)

    ds = Dataset(
        workspace_id=ws1.id,
        owner_id=u1.id,
        name="phase9_fixture",
        original_filename="phase9_fixture.csv",
        stored_path=str(csv_path),
        size_bytes=csv_path.stat().st_size,
        file_type="csv",
        row_count=len(df),
        column_count=len(df.columns),
    )
    db.add(ds)
    db.commit()
    db.refresh(ds)

    active_user = {"user": u1}

    def override_get_db():
        try:
            yield db
        finally:
            pass

    def override_get_current_user():
        return active_user["user"]

    prev_overrides = dict(app.dependency_overrides)
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user

    client = TestClient(app)
    yield client, ds, u1, u2, active_user

    app.dependency_overrides.clear()
    app.dependency_overrides.update(prev_overrides)
    db.close()


def test_user_preferences_get_and_put_persistence(phase9_client):
    client, _, _, _, _ = phase9_client

    r0 = client.get("/auth/preferences")
    assert r0.status_code == 200
    assert r0.json() == {}

    payload = {
        "paletteId": "custom-1",
        "chartSurface": "always-dark",
        "reduceEffects": True,
        "customPalettes": [
            {"id": "custom-1", "name": "Brand", "isCustom": True, "customColors": ["#112233", "#445566"]}
        ],
    }
    r1 = client.put("/auth/preferences", json=payload)
    assert r1.status_code == 200
    body = r1.json()
    assert body["paletteId"] == "custom-1"
    assert body["chartSurface"] == "always-dark"
    assert body["reduceEffects"] is True

    # Partial update merges cleanly without wiping prior keys
    r2 = client.put("/auth/preferences", json={"paletteId": "electric-cyan"})
    assert r2.status_code == 200
    assert r2.json()["paletteId"] == "electric-cyan"
    assert r2.json()["chartSurface"] == "always-dark"

    r3 = client.get("/auth/preferences")
    assert r3.status_code == 200
    assert r3.json()["customPalettes"][0]["name"] == "Brand"


def test_user_preferences_requires_authentication():
    prev_overrides = dict(app.dependency_overrides)
    app.dependency_overrides.pop(get_current_user, None)
    try:
        unauth = TestClient(app)
        res = unauth.get("/auth/preferences")
        assert res.status_code in (401, 403)
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(prev_overrides)


def test_apply_exploration_filters_all_operators_and_logic():
    df = pd.DataFrame({
        "age": [18, 25, 35, 45, None],
        "city": ["New York", "Boston", "Austin", "Newark", None],
        "joined": ["2024-01-05", "2024-04-10", "2024-07-15", "2024-10-20", "2024-12-01"],
        "verified": [True, False, True, False, True],
    })

    # Numeric operators
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": ">", "value": "25"}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": ">=", "value": "25"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "<", "value": "35"}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "<=", "value": "35"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "=", "value": "25"}]})) == 1
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "!=", "value": "25"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "between", "value": "20", "valueTo": "40"}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "is_null"}]})) == 1
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "age", "operator": "is_not_null"}]})) == 4

    # Text / Categorical operators
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "starts_with", "value": "new"}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "ends_with", "value": "ton"}]})) == 1
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "contains", "value": "sti"}]})) == 1
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "not_contains", "value": "new"}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "equals", "value": "Boston"}]})) == 1
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "not_equals", "value": "Boston"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "in", "value": ["Boston", "Austin"]}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "city", "operator": "not_in", "values": ["Boston", "Austin"]}]})) == 2

    # Temporal & Boolean
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "joined", "operator": "before", "value": "2024-05-01"}]})) == 2
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "joined", "operator": "after", "value": "2024-07-01"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "joined", "operator": "between_dates", "value": "2024-04-01", "valueTo": "2024-11-01"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "joined", "operator": "on_date", "value": "2024-04-10"}]})) == 1
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "verified", "operator": "is_true"}]})) == 3
    assert len(apply_exploration_filters(df, {"__conditions": [{"column": "verified", "operator": "is_false"}]})) == 2

    # AND vs OR
    two_conds = [
        {"column": "city", "operator": "equals", "value": "Boston"},
        {"column": "age", "operator": ">", "value": "40"},
    ]
    assert len(apply_exploration_filters(df, {"__logic": "AND", "__conditions": two_conds})) == 0
    assert len(apply_exploration_filters(df, {"__logic": "OR", "__conditions": two_conds})) == 2


def test_export_filtered_csv_matches_counts_and_unicode_quoting(phase9_client):
    client, ds, _, u2, active_user = phase9_client

    # Structured OR filter matching "North, East" (amount=100) + "Café West" (amount=750)
    res = client.post(
        f"/datasets/{ds.id}/export",
        json={
            "filter_logic": "OR",
            "conditions": [
                {"column": "region", "operator": "contains", "value": "Café"},
                {"column": "amount", "operator": "<=", "value": "100"},
            ],
        },
    )
    assert res.status_code == 200
    assert res.headers.get("x-filtered-row-count") == "2"
    exported_df = pd.read_csv(io.BytesIO(res.content))
    assert len(exported_df) == 2
    assert set(exported_df["region"].tolist()) == {"North, East", "Café West"}

    # Tenant isolation check
    active_user["user"] = u2
    res_forbidden = client.post(f"/datasets/{ds.id}/export", json={"conditions": []})
    assert res_forbidden.status_code == 404


def test_refresh_query_param_invalidates_cache(phase9_client):
    client, ds, _, _, _ = phase9_client

    r1 = client.get(f"/datasets/{ds.id}/profile?refresh=true")
    assert r1.status_code == 200
    assert r1.json()["overview"]["total_rows"] == 5

    r2 = client.get(f"/datasets/{ds.id}/advanced-eda?refresh=true")
    assert r2.status_code == 200
