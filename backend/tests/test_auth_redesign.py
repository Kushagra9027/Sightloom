from unittest.mock import MagicMock, patch
from datetime import datetime, timezone, timedelta
import jwt
import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.rate_limit import limiter
from app.core.security import create_password_reset_token, hash_password
from app.main import app
from app.models.user import User
from app.models.workspace import Workspace
from tests.test_api_security_and_auth import TestingSessionLocal


@pytest.fixture(autouse=True)
def reset_in_memory_rate_limiter():
    limiter.reset()
    yield
    limiter.reset()


@pytest.fixture
def auth_test_user():
    db = TestingSessionLocal()
    email = "auth_redesign_user@datavyn.com"
    # Clean previous
    u = db.query(User).filter(User.email == email).first()
    if u:
        db.query(Workspace).filter(Workspace.owner_id == u.id).delete()
        db.delete(u)
        db.commit()

    user = User(
        name="Redesign User",
        email=email,
        hashed_password=hash_password("ValidPassword123!"),
        is_active=True
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    ws = Workspace(name="Redesign User's Workspace", owner_id=user.id)
    db.add(ws)
    db.commit()

    yield user

    db.close()


def test_auth_login_sets_refresh_cookie_and_returns_user(auth_test_user):
    client = TestClient(app)

    payload = {
        "email": auth_test_user.email,
        "password": "ValidPassword123!",
        "remember_me": True
    }
    res = client.post("/auth/login", json=payload)
    assert res.status_code == 200
    data = res.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == auth_test_user.email

    # Verify HttpOnly cookie was set
    assert "datavyn_refresh_token" in res.cookies


def test_auth_refresh_endpoint(auth_test_user):
    client = TestClient(app)

    # 1. Login to get cookie
    res_login = client.post("/auth/login", json={
        "email": auth_test_user.email,
        "password": "ValidPassword123!"
    })
    assert res_login.status_code == 200
    refresh_cookie = res_login.cookies.get("datavyn_refresh_token")
    assert refresh_cookie is not None

    # 2. Call /auth/refresh with the cookie
    client.cookies.set("datavyn_refresh_token", refresh_cookie)
    res_refresh = client.post("/auth/refresh")
    assert res_refresh.status_code == 200
    data = res_refresh.json()
    assert "access_token" in data
    assert data["user"]["email"] == auth_test_user.email


def test_auth_logout_clears_cookie():
    client = TestClient(app)
    client.cookies.set("datavyn_refresh_token", "dummy_token")

    res_logout = client.post("/auth/logout")
    assert res_logout.status_code == 200

    # Verify cookie has been deleted or expired
    cookie_val = res_logout.cookies.get("datavyn_refresh_token")
    assert cookie_val is None or cookie_val == '""' or cookie_val == ""


def test_auth_forgot_and_reset_password(auth_test_user):
    client = TestClient(app)

    # 1. Without SMTP configured, forgot-password honestly reports 503
    with patch.object(settings, "SMTP_HOST", ""):
        res_no_smtp = client.post("/auth/forgot-password", json={"email": auth_test_user.email})
        assert res_no_smtp.status_code == 503

    # 2. With SMTP configured, forgot-password dispatches email and returns 200
    with patch.object(settings, "SMTP_HOST", "smtp.example.com"), \
         patch("app.api.auth._send_password_reset_email") as mock_send:
        res_forgot = client.post("/auth/forgot-password", json={"email": auth_test_user.email})
        assert res_forgot.status_code == 200
        assert "dispatched" in res_forgot.json()["status"]
        mock_send.assert_called_once()

    # 3. Reset password using generated token
    token = create_password_reset_token(auth_test_user.email)
    res_reset = client.post("/auth/reset-password", json={
        "token": token,
        "new_password": "NewUpdatedPassword123!"
    })
    assert res_reset.status_code == 200
    assert res_reset.json()["status"] == "success"

    # 4. Reusing the same reset token must be rejected (single-use)
    res_reuse = client.post("/auth/reset-password", json={
        "token": token,
        "new_password": "AnotherPassword123!"
    })
    assert res_reuse.status_code == 400

    # 5. Verify user can log in with new password
    res_login_new = client.post("/auth/login", json={
        "email": auth_test_user.email,
        "password": "NewUpdatedPassword123!"
    })
    assert res_login_new.status_code == 200


def test_oauth_providers_endpoint():
    client = TestClient(app)

    res = client.get("/auth/oauth/providers")
    assert res.status_code == 200
    providers = res.json()
    assert "google" in providers
    assert "github" in providers
    assert "configured" in providers["google"]
    assert "configured" in providers["github"]


def test_oauth_authorization_url_missing_credentials_raises_400():
    client = TestClient(app)
    with patch.object(settings, "GOOGLE_CLIENT_ID", None), patch.object(settings, "GOOGLE_CLIENT_SECRET", None):
        res = client.get("/auth/oauth/google/authorize")
        assert res.status_code == 400
        assert "Google OAuth is not configured" in res.json()["detail"]


def test_oauth_authorization_url_unsupported_provider():
    client = TestClient(app)
    res = client.get("/auth/oauth/unsupported_provider/authorize")
    assert res.status_code == 400
    assert "Unsupported OAuth provider" in res.json()["detail"]


def test_oauth_authorization_url_google_success():
    client = TestClient(app)
    with patch.object(settings, "GOOGLE_CLIENT_ID", "mock_google_id"), \
         patch.object(settings, "GOOGLE_CLIENT_SECRET", "mock_google_secret"), \
         patch.object(settings, "GOOGLE_REDIRECT_URI", "http://localhost:5173/oauth/callback/google"):
        res = client.get("/auth/oauth/google/authorize")
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "google"
        assert "accounts.google.com/o/oauth2/v2/auth" in data["authorization_url"]
        assert "openid%20email%20profile" in data["authorization_url"] or "openid+email+profile" in data["authorization_url"]
        assert "mock_google_id" in data["authorization_url"]
        assert "state" in data


def test_oauth_callback_invalid_state():
    client = TestClient(app)
    res = client.post("/auth/oauth/google/callback", json={
        "code": "test_code",
        "state": "invalid.jwt.state"
    })
    assert res.status_code == 400
    assert "OAuth state token is invalid" in res.json()["detail"]


def test_oauth_callback_user_cancellation():
    client = TestClient(app)
    res = client.post("/auth/oauth/google/callback", json={
        "error": "access_denied",
        "error_description": "User denied access"
    })
    assert res.status_code == 400
    assert "access_denied" in res.json()["detail"] or "User denied access" in res.json()["detail"]


def test_oauth_callback_google_success_new_user():
    client = TestClient(app)
    # 1. Create a valid state JWT
    state_payload = {
        "provider": "google",
        "nonce": "test_nonce_123",
        "type": "oauth_state",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
    }
    state = jwt.encode(state_payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    client.cookies.set("sightloom_oauth_state", "test_nonce_123")

    mock_token_resp = MagicMock()
    mock_token_resp.status_code = 200
    mock_token_resp.json.return_value = {
        "access_token": "mock_google_access_token",
        "id_token": "mock_id_token",
        "expires_in": 3600
    }

    test_oauth_email = f"google_user_{datetime.now().timestamp()}@example.com"
    mock_userinfo_resp = MagicMock()
    mock_userinfo_resp.status_code = 200
    mock_userinfo_resp.json.return_value = {
        "email": test_oauth_email,
        "email_verified": True,
        "name": "Google Test User"
    }

    # Mock httpx.AsyncClient post and get
    async def mock_post(*args, **kwargs):
        return mock_token_resp

    async def mock_get(*args, **kwargs):
        return mock_userinfo_resp

    with patch.object(settings, "GOOGLE_CLIENT_ID", "mock_id"), \
         patch.object(settings, "GOOGLE_CLIENT_SECRET", "mock_secret"), \
         patch("httpx.AsyncClient.post", side_effect=mock_post), \
         patch("httpx.AsyncClient.get", side_effect=mock_get):

        res = client.post("/auth/oauth/google/callback", json={
            "code": "valid_google_code",
            "state": state
        })
        assert res.status_code == 200
        data = res.json()
        assert "access_token" in data
        assert data["token_type"] == "bearer"
        assert data["user"]["email"] == test_oauth_email
        assert data["user"]["name"] == "Google Test User"

        # Verify HttpOnly cookies were set for both keys
        assert "sightloom_refresh_token" in res.cookies
        assert "datavyn_refresh_token" in res.cookies


def test_oauth_callback_google_unverified_email_rejected():
    client = TestClient(app)
    state_payload = {
        "provider": "google",
        "nonce": "test_nonce_unverified",
        "type": "oauth_state",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
    }
    state = jwt.encode(state_payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    client.cookies.set("sightloom_oauth_state", "test_nonce_unverified")

    mock_token_resp = MagicMock()
    mock_token_resp.status_code = 200
    mock_token_resp.json.return_value = {"access_token": "tok"}

    mock_userinfo_resp = MagicMock()
    mock_userinfo_resp.status_code = 200
    mock_userinfo_resp.json.return_value = {
        "email": "unverified@example.com",
        "email_verified": False,
        "name": "Unverified User"
    }

    async def mock_post(*args, **kwargs):
        return mock_token_resp

    async def mock_get(*args, **kwargs):
        return mock_userinfo_resp

    with patch.object(settings, "GOOGLE_CLIENT_ID", "mock_id"), \
         patch.object(settings, "GOOGLE_CLIENT_SECRET", "mock_secret"), \
         patch("httpx.AsyncClient.post", side_effect=mock_post), \
         patch("httpx.AsyncClient.get", side_effect=mock_get):

        res = client.post("/auth/oauth/google/callback", json={
            "code": "valid_google_code",
            "state": state
        })
        assert res.status_code == 400
        assert "not verified" in res.json()["detail"]


def test_oauth_callback_github_success_with_private_email():
    client = TestClient(app)
    state_payload = {
        "provider": "github",
        "nonce": "test_nonce_gh",
        "type": "oauth_state",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
    }
    state = jwt.encode(state_payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    client.cookies.set("sightloom_oauth_state", "test_nonce_gh")

    mock_token_resp = MagicMock()
    mock_token_resp.status_code = 200
    mock_token_resp.json.return_value = {"access_token": "mock_gh_tok"}

    gh_email = f"github_private_{datetime.now().timestamp()}@example.com"

    mock_user_resp = MagicMock()
    mock_user_resp.status_code = 200
    # User's primary email is hidden/null in profile
    mock_user_resp.json.return_value = {
        "id": 999123,
        "login": "octocat",
        "name": "Mona Lisa Octocat",
        "email": None
    }

    mock_emails_resp = MagicMock()
    mock_emails_resp.status_code = 200
    mock_emails_resp.json.return_value = [
        {"email": "unverified_backup@example.com", "primary": False, "verified": False},
        {"email": gh_email, "primary": True, "verified": True}
    ]

    async def mock_post(*args, **kwargs):
        return mock_token_resp

    async def mock_get(url, *args, **kwargs):
        if "user/emails" in str(url):
            return mock_emails_resp
        return mock_user_resp

    with patch.object(settings, "GITHUB_CLIENT_ID", "gh_id"), \
         patch.object(settings, "GITHUB_CLIENT_SECRET", "gh_secret"), \
         patch("httpx.AsyncClient.post", side_effect=mock_post), \
         patch("httpx.AsyncClient.get", side_effect=mock_get):

        res = client.post("/auth/oauth/github/callback", json={
            "code": "valid_gh_code",
            "state": state
        })
        assert res.status_code == 200
        data = res.json()
        assert data["user"]["email"] == gh_email
        assert data["user"]["name"] == "Mona Lisa Octocat"
        assert "sightloom_refresh_token" in res.cookies


def test_oauth_callback_github_via_google_redirect_path():
    """Ensures signed state provider ('github') overrides callback URL path segment (/google)."""
    client = TestClient(app)
    state_payload = {
        "provider": "github",
        "nonce": "test_nonce_gh_mismatch",
        "type": "oauth_state",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
    }
    state = jwt.encode(state_payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    client.cookies.set("sightloom_oauth_state", "test_nonce_gh_mismatch")

    gh_email = f"github_cross_cb_{datetime.now().timestamp()}@example.com"
    mock_token_resp = MagicMock()
    mock_token_resp.status_code = 200
    mock_token_resp.json.return_value = {"access_token": "mock_gh_tok_2"}

    mock_user_resp = MagicMock()
    mock_user_resp.status_code = 200
    mock_user_resp.json.return_value = {"id": 4242, "login": "gh-user", "name": "GitHub Cross", "email": gh_email}

    async def mock_post(*args, **kwargs):
        return mock_token_resp

    async def mock_get(*args, **kwargs):
        return mock_user_resp

    with patch.object(settings, "GITHUB_CLIENT_ID", "gh_id"), \
         patch.object(settings, "GITHUB_CLIENT_SECRET", "gh_secret"), \
         patch("httpx.AsyncClient.post", side_effect=mock_post), \
         patch("httpx.AsyncClient.get", side_effect=mock_get):

        res = client.post("/auth/oauth/google/callback", json={
            "code": "valid_gh_code_cross",
            "state": state
        })
        assert res.status_code == 200
        assert res.json()["user"]["email"] == gh_email


def test_github_authorize_includes_select_account_prompt():
    client = TestClient(app)
    with patch.object(settings, "GITHUB_CLIENT_ID", "mock_gh_id"), \
         patch.object(settings, "GITHUB_CLIENT_SECRET", "mock_gh_secret"):
        res = client.get("/auth/oauth/github/authorize")
        assert res.status_code == 200
        auth_url = res.json()["authorization_url"]
        assert "github.com/login/oauth/authorize" in auth_url
        assert "prompt=select_account" in auth_url


def test_oauth_provider_email_collision_rejected_cleanly():
    """
    If an account was registered via Google, trying GitHub with that same email
    must return HTTP 409 instructing the user to sign in with Google instead
    (and vice versa for GitHub -> Google or Password -> GitHub).
    """
    client = TestClient(app)
    shared_email = f"collision_{datetime.now().timestamp()}@gmail.com"

    # 1. Create account via Google OAuth
    g_state = jwt.encode(
        {
            "provider": "google",
            "nonce": "nonce_g_1",
            "type": "oauth_state",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )
    client.cookies.set("sightloom_oauth_state", "nonce_g_1")

    g_token_resp = MagicMock(status_code=200)
    g_token_resp.json.return_value = {"access_token": "g_tok"}
    g_info_resp = MagicMock(status_code=200)
    g_info_resp.json.return_value = {
        "email": shared_email,
        "email_verified": True,
        "name": "Google User",
        "picture": "https://lh3.googleusercontent.com/a/avatar"
    }

    async def mock_g_post(*args, **kwargs):
        return g_token_resp

    async def mock_g_get(*args, **kwargs):
        return g_info_resp

    with patch.object(settings, "GOOGLE_CLIENT_ID", "gid"), \
         patch.object(settings, "GOOGLE_CLIENT_SECRET", "gsec"), \
         patch("httpx.AsyncClient.post", side_effect=mock_g_post), \
         patch("httpx.AsyncClient.get", side_effect=mock_g_get):
        res1 = client.post("/auth/oauth/google/callback", json={"code": "c1", "state": g_state})
        assert res1.status_code == 200

    # 2. Now attempt GitHub OAuth with the SAME Gmail -> must return 409 Conflict
    gh_state = jwt.encode(
        {
            "provider": "github",
            "nonce": "nonce_gh_2",
            "type": "oauth_state",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
        },
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )
    client.cookies.set("sightloom_oauth_state", "nonce_gh_2")

    gh_token_resp = MagicMock(status_code=200)
    gh_token_resp.json.return_value = {"access_token": "gh_tok"}
    gh_user_resp = MagicMock(status_code=200)
    gh_user_resp.json.return_value = {
        "id": 888,
        "login": "shareduser",
        "name": "GH User",
        "email": shared_email
    }

    async def mock_gh_post(*args, **kwargs):
        return gh_token_resp

    async def mock_gh_get(*args, **kwargs):
        return gh_user_resp

    with patch.object(settings, "GITHUB_CLIENT_ID", "ghid"), \
         patch.object(settings, "GITHUB_CLIENT_SECRET", "ghsec"), \
         patch("httpx.AsyncClient.post", side_effect=mock_gh_post), \
         patch("httpx.AsyncClient.get", side_effect=mock_gh_get):
        res2 = client.post("/auth/oauth/github/callback", json={"code": "c2", "state": gh_state})
        assert res2.status_code == 409
        assert "already exists" in res2.json()["detail"].lower()
        assert "google" in res2.json()["detail"].lower()


