"""Tests for first-time user onboarding preferences and UserResponse profile metadata."""

from fastapi.testclient import TestClient
from app.main import app


def test_onboarding_preferences_persist_and_expose_on_profile():
    client = TestClient(app)

    email = "onboard_test_user@example.com"
    password = "StrongPassword123!"
    reg = client.post("/auth/register", json={"name": "Aria Patel", "email": email, "password": password})
    assert reg.status_code in (200, 201)

    login = client.post("/auth/login", json={"email": email, "password": password, "remember_me": False})
    assert login.status_code == 200
    token = login.json()["access_token"]
    initial_user = login.json()["user"]
    assert initial_user["onboarding_completed"] is False

    headers = {"Authorization": f"Bearer {token}"}
    update_res = client.put(
        "/auth/preferences",
        headers=headers,
        json={
            "onboarding_completed": True,
            "username": "@aria.patel",
            "date_of_birth": "1998-06-15",
            "role": "analyst",
            "topics": ["Revenue & Growth", "Anomaly Detection"],
        },
    )
    assert update_res.status_code == 200
    assert update_res.json()["onboarding_completed"] is True
    assert update_res.json()["username"] == "aria.patel"

    me_res = client.get("/auth/me", headers=headers)
    assert me_res.status_code == 200
    me = me_res.json()
    assert me["onboarding_completed"] is True
    assert me["profile_meta"]["username"] == "aria.patel"
    assert me["profile_meta"]["date_of_birth"] == "1998-06-15"
    assert me["profile_meta"]["role"] == "analyst"
    assert me["profile_meta"]["topics"] == ["Revenue & Growth", "Anomaly Detection"]


def test_onboarding_rejects_malformed_date_of_birth():
    client = TestClient(app)
    email = "onboard_bad_dob@example.com"
    password = "StrongPassword123!"
    client.post("/auth/register", json={"name": "Dev User", "email": email, "password": password})
    login = client.post("/auth/login", json={"email": email, "password": password, "remember_me": False})
    token = login.json()["access_token"]

    res = client.put(
        "/auth/preferences",
        headers={"Authorization": f"Bearer {token}"},
        json={"date_of_birth": "not-a-date"},
    )
    assert res.status_code == 400
