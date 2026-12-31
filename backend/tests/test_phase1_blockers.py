"""Phase 1 blocker tests: rate limiting, proxy IP spoofing, and all plan limits."""
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.plans import PLAN_LIMITS, enforce_limit
from app.core.rate_limit import limiter
from app.main import app


class _DummyUser:
    def __init__(self, plan: str = "free"):
        self._plan = plan

    def _parsed_preferences(self):
        return {"plan": self._plan}


def test_login_rate_limit_blocks_after_max_attempts():
    limiter.reset()
    client = TestClient(app)
    max_req = settings.RATE_LIMIT_LOGIN_MAX

    statuses = []
    for _ in range(max_req + 3):
        r = client.post("/auth/login", json={"email": "nobody@example.com", "password": "wrongpassword"})
        statuses.append(r.status_code)

    assert statuses[:max_req].count(429) == 0, f"Expected first {max_req} not rate-limited: {statuses}"
    assert statuses[max_req] == 429, f"Expected attempt {max_req + 1} to return 429: {statuses}"
    assert statuses[-1] == 429


def test_spoofed_x_forwarded_for_does_not_bypass_rate_limit(monkeypatch):
    limiter.reset()
    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", [])
    client = TestClient(app)
    max_req = settings.RATE_LIMIT_LOGIN_MAX

    statuses = []
    for i in range(max_req + 2):
        r = client.post(
            "/auth/login",
            json={"email": "nobody@example.com", "password": "wrongpassword"},
            headers={"X-Forwarded-For": f"203.0.113.{i + 1}"},
        )
        statuses.append(r.status_code)

    assert statuses[max_req] == 429, f"Spoofed X-Forwarded-For bypassed limit: {statuses}"


def test_trusted_proxy_separates_two_client_ips(monkeypatch):
    limiter.reset()
    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", ["testclient"])
    client = TestClient(app)
    max_req = settings.RATE_LIMIT_LOGIN_MAX

    # Exhaust client A
    for _ in range(max_req):
        r = client.post(
            "/auth/login",
            json={"email": "a@example.com", "password": "wrongpassword"},
            headers={"X-Forwarded-For": "198.51.100.10"},
        )
        assert r.status_code != 429

    blocked_a = client.post(
        "/auth/login",
        json={"email": "a@example.com", "password": "wrongpassword"},
        headers={"X-Forwarded-For": "198.51.100.10"},
    )
    assert blocked_a.status_code == 429

    # Client B behind the same trusted proxy must still be allowed
    allowed_b = client.post(
        "/auth/login",
        json={"email": "b@example.com", "password": "wrongpassword"},
        headers={"X-Forwarded-For": "198.51.100.20"},
    )
    assert allowed_b.status_code != 429


def test_all_plan_limits_enforced(monkeypatch):
    monkeypatch.setattr(settings, "ENFORCE_PLAN_LIMITS", True)
    user = _DummyUser("free")
    free = PLAN_LIMITS["free"]

    for key in ("datasets", "upload_mb", "rows", "ai_questions_per_day", "prediction_jobs_per_month", "models"):
        limit_val = free[key]
        # Below limit passes
        enforce_limit(user, key, used=limit_val - 1)
        # At limit raises HTTP 402
        try:
            enforce_limit(user, key, used=limit_val)
            raise AssertionError(f"Expected 402 for {key}={limit_val}")
        except HTTPException as exc:
            assert exc.status_code == 402
            assert exc.detail["code"] == f"PLAN_LIMIT_{key.upper()}"
            assert exc.detail["limit"] == limit_val
            assert exc.detail["used"] == limit_val

    # Export formats
    enforce_limit(user, "exports", used=0, export_format="csv")
    try:
        enforce_limit(user, "exports", used=0, export_format="pdf")
        raise AssertionError("Expected 402 for pdf export on free plan")
    except HTTPException as exc:
        assert exc.status_code == 402
        assert exc.detail["code"] == "EXPORT_FORMAT_NOT_INCLUDED"
