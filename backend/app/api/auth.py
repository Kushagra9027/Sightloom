import json
import logging
import re
import secrets
import zoneinfo
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Optional
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from jwt.exceptions import InvalidTokenError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import RateLimitDependency, enforce_user_rate_limit
from app.core.security import (
    create_access_token,
    create_email_verification_token,
    create_password_reset_token,
    create_refresh_token,
    hash_password,
    verify_password,
)
from app.models.user import User
from app.models.user_activity import UserLogin as UserLoginRecord
from app.models.dataset import Dataset
from app.models.prediction import PredictionJob
from app.models.workspace import Workspace
from app.schemas.auth import (
    AvatarUpdateRequest,
    ForgotPasswordRequest,
    OAuthCallbackRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserActivitySummaryResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)

logger = logging.getLogger("sightloom.auth")

router = APIRouter(
    prefix="/auth",
    tags=["Authentication"]
)

# JWT Bearer authentication
oauth2_scheme = HTTPBearer()


def _get_token_version(user: User) -> int:
    prefs = user._parsed_preferences()
    try:
        return int(prefs.get("token_version", 0))
    except (TypeError, ValueError):
        return 0


def _bump_token_version(user: User, db: Session) -> int:
    prefs = user._parsed_preferences()
    new_ver = _get_token_version(user) + 1
    prefs["token_version"] = new_ver
    user.preferences_json = json.dumps(prefs)
    db.add(user)
    return new_ver


def _is_jti_revoked(user: User, bucket: str, jti: Optional[str]) -> bool:
    if not jti:
        return False
    prefs = user._parsed_preferences()
    items = prefs.get(bucket, [])
    return isinstance(items, list) and jti in items


def _revoke_jti(user: User, bucket: str, jti: Optional[str], db: Session, max_keep: int = 50) -> None:
    if not jti:
        return
    prefs = user._parsed_preferences()
    items = list(prefs.get(bucket, [])) if isinstance(prefs.get(bucket), list) else []
    if jti not in items:
        items.append(jti)
    prefs[bucket] = items[-max_keep:]
    user.preferences_json = json.dumps(prefs)
    db.add(user)


def _send_password_reset_email(to_email: str, reset_token: str) -> None:
    import smtplib
    from email.message import EmailMessage

    reset_url = f"{(settings.FRONTEND_BASE_URL or settings.OAUTH_REDIRECT_BASE_URL).rstrip('/')}/reset-password?token={reset_token}"
    msg = EmailMessage()
    msg["Subject"] = "Reset your Sightloom password"
    msg["From"] = settings.SMTP_FROM_EMAIL or settings.SMTP_USER or "noreply@sightloom.app"
    msg["To"] = to_email
    msg.set_content(
        f"Use the link below to reset your Sightloom password (valid for 15 minutes):\n\n{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
        if settings.SMTP_USE_TLS:
            smtp.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        smtp.send_message(msg)


def _send_verification_email(to_email: str, verify_token: str) -> None:
    if not settings.SMTP_HOST:
        return
    import smtplib
    from email.message import EmailMessage

    verify_url = f"{(settings.FRONTEND_BASE_URL or settings.OAUTH_REDIRECT_BASE_URL).rstrip('/')}/verify-email?token={verify_token}"
    msg = EmailMessage()
    msg["Subject"] = "Verify your Sightloom email address"
    msg["From"] = settings.SMTP_FROM_EMAIL or settings.SMTP_USER or "noreply@sightloom.app"
    msg["To"] = to_email
    msg.set_content(
        f"Welcome to Sightloom!\n\nClick the link below to verify your email address (valid for 24 hours):\n\n{verify_url}\n\n"
        f"Need help? Contact {settings.SUPPORT_EMAIL}"
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
        if settings.SMTP_USE_TLS:
            smtp.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        smtp.send_message(msg)


def record_user_login(user_id: int, db: Session):
    """
    Records an authentic login event timestamp for the user in the database.
    Catches errors as non-blocking so authentication remains 100% resilient.
    """
    try:
        login_record = UserLoginRecord(user_id=user_id)
        db.add(login_record)
        db.commit()
    except Exception as e:
        db.rollback()
        logger.warning(f"Non-blocking user login recording failed: {e}")



def _resolve_user_auth_provider(user: User) -> str:
    """Resolves the primary authentication method ('google', 'github', 'password', or '') for a user."""
    prefs = user._parsed_preferences()
    explicit = str(prefs.get("auth_provider") or "").lower().strip()
    if explicit in ("google", "github", "password"):
        return explicit
    oauth_avatar = str(prefs.get("oauthAvatarUrl") or "").lower()
    if "googleusercontent.com" in oauth_avatar:
        return "google"
    if "githubusercontent.com" in oauth_avatar:
        return "github"
    return ""


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=settings.RATE_LIMIT_REGISTER_MAX,
            window_seconds=settings.RATE_LIMIT_REGISTER_WINDOW_SEC,
            key_prefix="auth_register"
        ))
    ]
)
def register_user(
    user_data: UserRegister,
    response: Response,
    db: Session = Depends(get_db)
):
    if not getattr(settings, "ALLOW_SIGNUPS", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="New account sign-ups are temporarily closed.",
        )

    email = str(user_data.email).lower().strip()
    enforce_user_rate_limit("register", settings.RATE_LIMIT_REGISTER_MAX, settings.RATE_LIMIT_REGISTER_WINDOW_SEC, identifier=email)

    existing_user = db.scalar(
        select(User).where(User.email == email)
    )

    if existing_user:
        existing_provider = _resolve_user_auth_provider(existing_user)
        if existing_provider in ("google", "github"):
            provider_label = "Google" if existing_provider == "google" else "GitHub"
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Email already registered via {provider_label}. Please sign in with {provider_label} instead."
            )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )

    new_user = User(
        name=user_data.name.strip(),
        email=email,
        hashed_password=hash_password(user_data.password),
        preferences_json=json.dumps({"email_verified": False, "auth_provider": "password", "token_version": 0})
    )

    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    # Automatically provision default workspace for new user
    existing_ws = db.scalar(select(Workspace).where(Workspace.owner_id == new_user.id))
    if not existing_ws:
        user_workspace = Workspace(
            name=f"{new_user.name}'s Workspace",
            owner_id=new_user.id
        )
        db.add(user_workspace)
        db.commit()

    # Record day 1 registration/login event
    record_user_login(new_user.id, db)

    # Dispatch email verification link if SMTP is configured
    verify_token = create_email_verification_token(new_user.id, new_user.email)
    try:
        _send_verification_email(new_user.email, verify_token)
    except Exception as mail_err:
        logger.warning(f"Verification email dispatch skipped/failed for [{email}]: {mail_err}")

    # Issue refresh session cookie
    refresh_token = create_refresh_token(new_user.id, remember_me=False, token_version=0)
    for cookie_name in ("sightloom_refresh_token", "datavyn_refresh_token"):
        response.set_cookie(
            key=cookie_name,
            value=refresh_token,
            httponly=True,
            secure=(settings.ENVIRONMENT.lower() == "production"),
            samesite="lax",
            max_age=7 * 24 * 3600,
            path="/"
        )

    return new_user


@router.post(
    "/login",
    response_model=TokenResponse,
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=settings.RATE_LIMIT_LOGIN_MAX,
            window_seconds=settings.RATE_LIMIT_LOGIN_WINDOW_SEC,
            key_prefix="auth_login"
        ))
    ]
)
def login_user(
    login_data: UserLogin,
    response: Response,
    db: Session = Depends(get_db)
):
    email = str(login_data.email).lower().strip()

    user = db.scalar(
        select(User).where(User.email == email)
    )

    if not user or not verify_password(
        login_data.password,
        user.hashed_password
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password"
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive"
        )

    prefs = user._parsed_preferences()
    if not prefs.get("auth_provider"):
        prefs["auth_provider"] = "password"
        user.preferences_json = json.dumps(prefs)
        db.add(user)
        db.commit()
        db.refresh(user)

    token_ver = _get_token_version(user)
    access_token = create_access_token(user.id, token_version=token_ver)
    refresh_token = create_refresh_token(user.id, remember_me=login_data.remember_me, token_version=token_ver)

    # Record login event for streak tracking
    record_user_login(user.id, db)

    max_age = (30 * 24 * 3600) if login_data.remember_me else (7 * 24 * 3600)
    for cookie_name in ("sightloom_refresh_token", "datavyn_refresh_token"):
        response.set_cookie(
            key=cookie_name,
            value=refresh_token,
            httponly=True,
            secure=(settings.ENVIRONMENT.lower() == "production"),
            samesite="lax",
            max_age=max_age,
            path="/"
        )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }


@router.post("/refresh", response_model=TokenResponse)
def refresh_access_token(
    request: Request,
    response: Response,
    db: Session = Depends(get_db)
):
    """
    Refreshes access token using the HttpOnly sightloom_refresh_token (or fallback datavyn_refresh_token) cookie.
    Allows continuous session restoration on browser refresh without storing long-lived tokens in localStorage.
    """
    refresh_token = request.cookies.get("sightloom_refresh_token") or request.cookies.get("datavyn_refresh_token")
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="No refresh session cookie present."
        )

    try:
        payload = jwt.decode(
            refresh_token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type.")

        user_id = int(payload.get("sub"))
        token_ver = int(payload.get("ver", 0))
        token_jti = payload.get("jti")
    except (InvalidTokenError, ValueError, TypeError) as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Refresh token invalid or expired: {e}"
        )

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account inactive or not found."
        )

    current_ver = _get_token_version(user)
    if token_ver != current_ver:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session has been revoked."
        )

    # Check revocation with a short 15-second grace window for concurrent multi-tab refreshes
    if _is_jti_revoked(user, "revoked_refresh_jtis", token_jti):
        prefs = user._parsed_preferences()
        grace_map = prefs.get("refresh_grace_ts", {}) if isinstance(prefs.get("refresh_grace_ts"), dict) else {}
        rotated_at = grace_map.get(token_jti)
        now_ts = datetime.now(timezone.utc).timestamp()
        if not rotated_at or (now_ts - float(rotated_at)) > 15.0:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Refresh session has been revoked."
            )
    else:
        # Rotate & revoke previous refresh token JTI with a 15-second grace timestamp
        _revoke_jti(user, "revoked_refresh_jtis", token_jti, db)
        if token_jti:
            prefs = user._parsed_preferences()
            grace_map = dict(prefs.get("refresh_grace_ts", {})) if isinstance(prefs.get("refresh_grace_ts"), dict) else {}
            grace_map[token_jti] = datetime.now(timezone.utc).timestamp()
            # Prune entries older than 60s
            cutoff = datetime.now(timezone.utc).timestamp() - 60.0
            grace_map = {k: v for k, v in grace_map.items() if isinstance(v, (int, float)) and v >= cutoff}
            prefs["refresh_grace_ts"] = grace_map
            user.preferences_json = json.dumps(prefs)
            db.add(user)
        db.commit()

    new_access_token = create_access_token(user.id, token_version=current_ver)
    # Record active session login event
    record_user_login(user.id, db)
    new_refresh_token = create_refresh_token(user.id, remember_me=False, token_version=current_ver)
    for cookie_name in ("sightloom_refresh_token", "datavyn_refresh_token"):
        response.set_cookie(
            key=cookie_name,
            value=new_refresh_token,
            httponly=True,
            secure=(settings.ENVIRONMENT.lower() == "production"),
            samesite="lax",
            max_age=7 * 24 * 3600,
            path="/"
        )

    return {
        "access_token": new_access_token,
        "token_type": "bearer",
        "user": user
    }


@router.post("/logout")
def logout_user(
    request: Request,
    response: Response,
    db: Session = Depends(get_db)
):
    """Revokes the refresh token JTI server-side and clears session cookies."""
    refresh_token = request.cookies.get("sightloom_refresh_token") or request.cookies.get("datavyn_refresh_token")
    if refresh_token:
        try:
            payload = jwt.decode(
                refresh_token,
                settings.SECRET_KEY,
                algorithms=[settings.ALGORITHM]
            )
            if payload.get("type") == "refresh":
                uid = int(payload.get("sub"))
                jti = payload.get("jti")
                user = db.get(User, uid)
                if user and jti:
                    _revoke_jti(user, "revoked_refresh_jtis", jti, db)
                    db.commit()
        except Exception:
            db.rollback()

    response.delete_cookie(key="sightloom_refresh_token", path="/")
    response.delete_cookie(key="datavyn_refresh_token", path="/")
    response.delete_cookie(key="sightloom_refresh_token", path="/auth")
    response.delete_cookie(key="datavyn_refresh_token", path="/auth")
    return {"message": "Session terminated successfully."}


@router.post(
    "/forgot-password",
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=5,
            window_seconds=60,
            key_prefix="auth_forgot_pwd"
        ))
    ]
)
def forgot_password(
    req: ForgotPasswordRequest,
    db: Session = Depends(get_db)
):
    """
    Initiates safe password reset workflow.
    Guarantees no user enumeration leak by returning identical success confirmation.
    """
    email = str(req.email).lower().strip()
    enforce_user_rate_limit("forgot_password", 5, 60, identifier=email)
    if not settings.SMTP_HOST:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Password reset email delivery is not configured on this server."
        )

    user = db.scalar(select(User).where(User.email == email))

    if user and user.is_active:
        token = create_password_reset_token(user.email, token_version=_get_token_version(user))
        try:
            _send_password_reset_email(user.email, token)
            logger.info(f"Password reset email sent for account [{email}].")
        except Exception as exc:
            logger.error(f"Failed to send password reset email: {exc}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to send password reset email right now."
            )

    return {
        "message": "If an account exists with this email address, password reset instructions have been dispatched.",
        "status": "dispatched"
    }


@router.post(
    "/reset-password",
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=5,
            window_seconds=60,
            key_prefix="auth_reset_pwd"
        ))
    ]
)
def reset_password(
    req: ResetPasswordRequest,
    db: Session = Depends(get_db)
):
    """Verifies timed password reset token and safely updates user password."""
    try:
        payload = jwt.decode(
            req.token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        if payload.get("type") != "password_reset":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid token type for password reset.")

        email = payload.get("sub")
        reset_jti = payload.get("jti")
        token_ver = int(payload.get("ver", 0))
        if not email:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid reset payload.")
    except (InvalidTokenError, ValueError, TypeError) as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Password reset token has expired or is invalid: {e}"
        )

    user = db.scalar(select(User).where(User.email == str(email).lower().strip()))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account associated with reset token no longer exists."
        )
    enforce_user_rate_limit("reset_password", 5, 60, user_id=user.id)

    if token_ver != _get_token_version(user) or _is_jti_revoked(user, "used_reset_jtis", reset_jti):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Password reset token has already been used or invalidated."
        )

    user.hashed_password = hash_password(req.new_password)
    _revoke_jti(user, "used_reset_jtis", reset_jti, db)
    _bump_token_version(user, db)
    db.commit()
    logger.info(f"Password successfully reset for user [{user.email}].")

    return {
        "message": "Password successfully updated. You may now sign in with your new credentials.",
        "status": "success"
    }


@router.get("/oauth/providers")
def get_oauth_providers():
    """
    Returns public OAuth availability status and client IDs.
    Never exposes OAuth client secrets.
    """
    return {
        "google": {
            "configured": bool(settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET),
            "client_id": settings.GOOGLE_CLIENT_ID
        },
        "github": {
            "configured": bool(settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET),
            "client_id": settings.GITHUB_CLIENT_ID
        }
    }


@router.get("/oauth/{provider}/authorize")
def get_oauth_authorization_url(provider: str, response: Response):
    """
    Generates OAuth authorization URL with cryptographically signed state token.
    Validates provider configuration upfront.
    """
    provider_clean = provider.lower().strip()
    if provider_clean not in ["google", "github"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported OAuth provider: {provider}")

    if provider_clean == "google" and not (settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Google OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend .env to enable one-click sign-in."
        )

    if provider_clean == "github" and not (settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="GitHub OAuth is not configured. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in backend .env to enable one-click sign-in."
        )

    redirect_uri = settings.get_google_redirect_uri() if provider_clean == "google" else settings.get_github_redirect_uri()

    # Generate state token valid for 10 minutes embedding provider and redirect URI
    nonce = secrets.token_urlsafe(16)
    state_payload = {
        "provider": provider_clean,
        "nonce": nonce,
        "redirect_uri": redirect_uri,
        "type": "oauth_state",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=10)
    }
    state = jwt.encode(state_payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)
    response.set_cookie(
        key="sightloom_oauth_state",
        value=nonce,
        httponly=True,
        secure=(settings.ENVIRONMENT.lower() == "production"),
        samesite="lax",
        max_age=600,
        path="/"
    )

    if provider_clean == "google":
        params = {
            "client_id": settings.GOOGLE_CLIENT_ID,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "state": state,
            "access_type": "offline",
            "prompt": "select_account"
        }
        auth_url = f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"
    else:
        # For GitHub OAuth: omitting redirect_uri in the authorization URL allows GitHub
        # to automatically use the exact callback URL configured in GitHub Developer settings,
        # while prompt=select_account ensures GitHub always displays the account chooser
        # instead of silently signing straight into a cached GitHub session.
        params = {
            "client_id": settings.GITHUB_CLIENT_ID,
            "scope": "read:user user:email",
            "state": state,
            "prompt": "select_account"
        }
        auth_url = f"https://github.com/login/oauth/authorize?{urlencode(params)}"

    return {
        "provider": provider_clean,
        "authorization_url": auth_url,
        "state": state
    }


@router.post(
    "/oauth/{provider}/callback",
    response_model=TokenResponse,
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=settings.RATE_LIMIT_LOGIN_MAX,
            window_seconds=settings.RATE_LIMIT_LOGIN_WINDOW_SEC,
            key_prefix="auth_oauth_callback"
        ))
    ]
)
async def oauth_callback(
    provider: str,
    callback_data: OAuthCallbackRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db)
):
    """
    Exchanges authorization code from Google or GitHub for access token,
    authenticates/registers user, provisions default workspace if new,
    and issues Sightloom JWT session with HttpOnly refresh cookies.
    """
    provider_clean = provider.lower().strip()
    if provider_clean not in ["google", "github"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported OAuth provider: {provider}"
        )

    if callback_data.error:
        err_desc = callback_data.error_description or callback_data.error or "Authentication cancelled by user."
        logger.warning(f"OAuth error returned by {provider_clean}: {callback_data.error} - {err_desc}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{provider.capitalize()} authentication cancelled or failed: {err_desc}"
        )

    if not callback_data.code or not callback_data.state:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing authorization code or state token in OAuth callback request."
        )

    # 1. Cryptographic validation of OAuth state token + browser cookie binding
    try:
        state_payload = jwt.decode(
            callback_data.state,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )
        token_provider = str(state_payload.get("provider") or "").lower().strip()
        if (
            state_payload.get("type") != "oauth_state"
            or token_provider not in ("google", "github")
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid OAuth state parameter or provider mismatch."
            )
        if token_provider != provider_clean:
            logger.warning(
                f"OAuth callback route provider [{provider_clean}] differed from signed state provider [{token_provider}]; "
                f"routing to signed provider [{token_provider}]."
            )
            provider_clean = token_provider
        expected_nonce = state_payload.get("nonce") or ""
        cookie_nonce = request.cookies.get("sightloom_oauth_state") or ""
        response.delete_cookie(key="sightloom_oauth_state", path="/")
        response.delete_cookie(key="sightloom_oauth_state", path="/auth")
        if not expected_nonce or not cookie_nonce or not secrets.compare_digest(expected_nonce, cookie_nonce):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="OAuth state does not match this browser session. Please try signing in again."
            )
    except HTTPException:
        raise
    except (InvalidTokenError, ValueError, TypeError) as err:
        logger.warning(f"OAuth state parameter validation failed for {provider_clean}: {err}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="OAuth state token is invalid or has expired. Please try signing in again."
        )

    # 2. Exchange authorization code for access tokens
    email = None
    name = None
    oauth_avatar = None

    if provider_clean == "google":
        if not (settings.GOOGLE_CLIENT_ID and settings.GOOGLE_CLIENT_SECRET):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Google OAuth is not configured on the server. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend .env."
            )

        redirect_uri = state_payload.get("redirect_uri") or settings.get_google_redirect_uri()
        token_url = "https://oauth2.googleapis.com/token"
        token_payload = {
            "code": callback_data.code,
            "client_id": settings.GOOGLE_CLIENT_ID,
            "client_secret": settings.GOOGLE_CLIENT_SECRET,
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code"
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as http_client:
                token_res = await http_client.post(token_url, data=token_payload)

            if token_res.status_code != 200:
                logger.error(f"Google token exchange failed: status={token_res.status_code}, body={token_res.text}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Google authorization code could not be verified. It may be expired or already used."
                )

            token_data = token_res.json()
            google_access_token = token_data.get("access_token")

            async with httpx.AsyncClient(timeout=10.0) as http_client:
                userinfo_res = await http_client.get(
                    "https://www.googleapis.com/oauth2/v3/userinfo",
                    headers={"Authorization": f"Bearer {google_access_token}"}
                )

            if userinfo_res.status_code != 200:
                logger.error(f"Failed to fetch Google userinfo: status={userinfo_res.status_code}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to retrieve Google user profile."
                )

            google_profile = userinfo_res.json()
            email = google_profile.get("email")
            email_verified = google_profile.get("email_verified", False)
            name = google_profile.get("name") or (email.split("@")[0] if email else "Google User")
            oauth_avatar = google_profile.get("picture")

            if not email or not email_verified:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Google account email is not verified. Sightloom requires a verified email address to authenticate."
                )

        except httpx.RequestError as exc:
            logger.error(f"Network error connecting to Google OAuth servers: {type(exc).__name__}: {exc!r}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to connect to Google OAuth service. Please check your network connection and try again."
            )

    elif provider_clean == "github":
        if not (settings.GITHUB_CLIENT_ID and settings.GITHUB_CLIENT_SECRET):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="GitHub OAuth is not configured on the server. Please set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in backend .env."
            )

        token_url = "https://github.com/login/oauth/access_token"
        token_payload = {
            "code": callback_data.code,
            "client_id": settings.GITHUB_CLIENT_ID,
            "client_secret": settings.GITHUB_CLIENT_SECRET
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as http_client:
                token_res = await http_client.post(
                    token_url,
                    data=token_payload,
                    headers={"Accept": "application/json"}
                )

            if token_res.status_code != 200:
                logger.error(f"GitHub token exchange failed: status={token_res.status_code}, body={token_res.text}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to exchange authorization code with GitHub."
                )

            token_data = token_res.json()
            if "error" in token_data:
                err_msg = token_data.get("error_description", token_data.get("error", "Unknown error"))
                logger.error(f"GitHub OAuth error response: {token_data}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"GitHub OAuth error: {err_msg}"
                )

            github_access_token = token_data.get("access_token")
            gh_headers = {
                "Authorization": f"Bearer {github_access_token}",
                "Accept": "application/vnd.github.v3+json",
                "User-Agent": "Sightloom-BI"
            }

            async with httpx.AsyncClient(timeout=10.0) as http_client:
                user_res = await http_client.get("https://api.github.com/user", headers=gh_headers)

            if user_res.status_code != 200:
                logger.error(f"Failed to fetch GitHub user: status={user_res.status_code}")
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Failed to retrieve GitHub user profile."
                )

            gh_user = user_res.json()
            name = gh_user.get("name") or gh_user.get("login") or f"GitHub User {gh_user.get('id', '')}"
            email = gh_user.get("email")
            oauth_avatar = gh_user.get("avatar_url")

            # If primary email is null/private, retrieve from /user/emails
            if not email:
                async with httpx.AsyncClient(timeout=10.0) as http_client:
                    emails_res = await http_client.get("https://api.github.com/user/emails", headers=gh_headers)

                if emails_res.status_code == 200:
                    emails_list = emails_res.json()
                    # Prefer primary + verified email
                    for em in emails_list:
                        if isinstance(em, dict) and em.get("primary") and em.get("verified"):
                            email = em.get("email")
                            break
                    # Fallback to any verified email
                    if not email:
                        for em in emails_list:
                            if isinstance(em, dict) and em.get("verified"):
                                email = em.get("email")
                                break

            if not email:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No verified email address found for your GitHub account. Sightloom requires a verified email address."
                )

        except httpx.RequestError as exc:
            logger.error(f"Network error connecting to GitHub OAuth servers: {type(exc).__name__}: {exc!r}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Unable to connect to GitHub OAuth service. Please check your network connection and try again."
            )

    # 3. User resolution / Account provisioning
    clean_email = str(email).lower().strip()
    user = db.scalar(
        select(User).where(User.email == clean_email)
    )

    if user:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive."
            )
        # Prevent pre-registration capture: refuse automatic OAuth link to unverified password accounts
        prefs = user._parsed_preferences()
        if prefs.get("email_verified") is False:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An unverified password account already exists for this email. Verify your email or sign in with your password."
            )
        # Keep Google, GitHub, and Email/Password accounts strictly distinct when sharing an email address
        existing_provider = _resolve_user_auth_provider(user)
        if existing_provider and existing_provider != provider_clean:
            if existing_provider == "password":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"An account already exists with {clean_email} using email and password. Please sign in with your password instead."
                )
            existing_label = "Google" if existing_provider == "google" else "GitHub"
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"An account already exists with {clean_email} via {existing_label}. Please sign in with {existing_label} instead."
            )
        if not prefs.get("auth_provider"):
            prefs["auth_provider"] = provider_clean
            user.preferences_json = json.dumps(prefs)
            db.add(user)
            db.commit()
            db.refresh(user)
        logger.info(f"OAuth sign-in successful for existing user [{clean_email}] via [{provider_clean}].")
    else:
        if not getattr(settings, "ALLOW_SIGNUPS", True):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="New account sign-ups are temporarily closed.",
            )
        # Safely create new user with secure unguessable random password
        user = User(
            name=str(name).strip()[:100] or "User",
            email=clean_email,
            hashed_password=hash_password(secrets.token_urlsafe(32)),
            is_active=True,
            preferences_json=json.dumps({
                "email_verified": True,
                "auth_provider": provider_clean,
                "token_version": 0
            })
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        # Provision workspace
        existing_ws = db.scalar(select(Workspace).where(Workspace.owner_id == user.id))
        if not existing_ws:
            user_ws = Workspace(
                name=f"{user.name}'s Workspace",
                owner_id=user.id
            )
            db.add(user_ws)
            db.commit()

        logger.info(f"Provisioned new user account [{clean_email}] via OAuth provider [{provider_clean}].")

    # Persist OAuth profile picture as fallback avatar when available
    if isinstance(oauth_avatar, str) and oauth_avatar.startswith("https://"):
        prefs = user._parsed_preferences()
        if prefs.get("oauthAvatarUrl") != oauth_avatar:
            prefs["oauthAvatarUrl"] = oauth_avatar
            user.preferences_json = json.dumps(prefs)
            db.add(user)
            db.commit()
            db.refresh(user)

    # 4. Issue Sightloom JWT and HttpOnly refresh cookies
    token_ver = _get_token_version(user)
    access_token = create_access_token(user.id, token_version=token_ver)
    refresh_token = create_refresh_token(user.id, remember_me=True, token_version=token_ver)
    # Record OAuth login event
    record_user_login(user.id, db)

    max_age = 30 * 24 * 3600
    for cookie_name in ("sightloom_refresh_token", "datavyn_refresh_token"):
        response.set_cookie(
            key=cookie_name,
            value=refresh_token,
            httponly=True,
            secure=(settings.ENVIRONMENT.lower() == "production"),
            samesite="lax",
            max_age=max_age,
            path="/"
        )

    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user": user
    }


def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"}
    )

    token = credentials.credentials

    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM]
        )

        # Strictly require access tokens (never accept refresh or password_reset tokens)
        if payload.get("type") != "access":
            raise credentials_exception

        user_id = payload.get("sub")
        if user_id is None:
            raise credentials_exception

        user_id = int(user_id)
        token_ver = int(payload.get("ver", 0))

    except (InvalidTokenError, ValueError, TypeError):
        raise credentials_exception

    user = db.get(User, user_id)

    if user is None or not user.is_active:
        raise credentials_exception

    if token_ver != _get_token_version(user):
        raise credentials_exception

    return user


@router.get(
    "/me",
    response_model=UserResponse
)
def get_my_profile(
    current_user: User = Depends(get_current_user)
):
    return current_user


@router.get(
    "/activity/summary",
    response_model=UserActivitySummaryResponse
)
def get_user_activity_summary(
    tz: Optional[str] = "UTC",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Computes authentic login streak, weekly activity indicator, and
    365-day contribution calendar from real database records.
    Never fabricates streaks or activity.
    """
    try:
        user_tz = zoneinfo.ZoneInfo(tz) if tz else zoneinfo.ZoneInfo("UTC")
    except Exception:
        user_tz = zoneinfo.ZoneInfo("UTC")

    now_local = datetime.now(user_tz).date()
    yesterday_local = now_local - timedelta(days=1)
    one_year_ago = now_local - timedelta(days=365)

    # 1. Fetch real user logins
    logins = db.scalars(
        select(UserLoginRecord)
        .where(UserLoginRecord.user_id == current_user.id)
        .order_by(UserLoginRecord.logged_in_at.asc())
    ).all()

    login_dates = set()
    for log in logins:
        dt = log.logged_in_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        login_dates.add(dt.astimezone(user_tz).date())

    # Fallback to user creation date if no explicit login records exist yet
    if not login_dates and current_user.created_at:
        dt = current_user.created_at
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        login_dates.add(dt.astimezone(user_tz).date())

    # 2. Compute Current Consecutive Streak
    current_streak = 0
    if now_local in login_dates:
        check = now_local
        while check in login_dates:
            current_streak += 1
            check -= timedelta(days=1)
    elif yesterday_local in login_dates:
        check = yesterday_local
        while check in login_dates:
            current_streak += 1
            check -= timedelta(days=1)
    else:
        current_streak = 0

    # 3. Compute Longest Streak
    longest_streak = 0
    if login_dates:
        sorted_dates = sorted(login_dates)
        curr_run = 1
        longest_streak = 1
        for i in range(1, len(sorted_dates)):
            if sorted_dates[i] == sorted_dates[i - 1] + timedelta(days=1):
                curr_run += 1
            elif sorted_dates[i] > sorted_dates[i - 1] + timedelta(days=1):
                curr_run = 1
            longest_streak = max(longest_streak, curr_run)

    # 4. Weekly Activity Indicator (last 7 days ending now_local)
    weekly_activity = []
    day_initials = {"Mon": "M", "Tue": "T", "Wed": "W", "Thu": "T", "Fri": "F", "Sat": "S", "Sun": "S"}
    for i in range(6, -1, -1):
        d = now_local - timedelta(days=i)
        day_name = d.strftime("%a")
        weekly_activity.append({
            "date": d.isoformat(),
            "day": day_initials.get(day_name, day_name[0]),
            "day_name": day_name,
            "active": d in login_dates,
            "is_today": d == now_local
        })

    # 5. Public Activity Contributions (Logins, Uploads, Analyses, Predictions)
    contributions_by_date = defaultdict(int)
    breakdown_by_date = defaultdict(lambda: {"uploads": 0, "analyses": 0, "predictions": 0, "logins": 0})

    # Real Logins
    for d in login_dates:
        if d >= one_year_ago:
            iso_d = d.isoformat()
            contributions_by_date[iso_d] += 1
            breakdown_by_date[iso_d]["logins"] += 1

    # Real Datasets
    datasets = db.scalars(
        select(Dataset).where(Dataset.owner_id == current_user.id)
    ).all()
    for ds in datasets:
        if ds.created_at:
            dt = ds.created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            local_d = dt.astimezone(user_tz).date()
            if local_d >= one_year_ago:
                iso_d = local_d.isoformat()
                contributions_by_date[iso_d] += 1
                breakdown_by_date[iso_d]["uploads"] += 1
                if ds.row_count is not None and ds.row_count > 0:
                    contributions_by_date[iso_d] += 1
                    breakdown_by_date[iso_d]["analyses"] += 1

    # Real Prediction Jobs
    pred_jobs = db.scalars(
        select(PredictionJob).where(PredictionJob.user_id == current_user.id)
    ).all()
    for job in pred_jobs:
        if job.created_at:
            dt = job.created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            local_d = dt.astimezone(user_tz).date()
            if local_d >= one_year_ago:
                iso_d = local_d.isoformat()
                contributions_by_date[iso_d] += 1
                breakdown_by_date[iso_d]["predictions"] += 1

    return {
        "streak": {
            "current_streak": current_streak,
            "longest_streak": longest_streak,
            "weekly_activity": weekly_activity,
            "total_active_days": len(login_dates)
        },
        "activity_calendar": dict(contributions_by_date),
        "activity_breakdown": dict(breakdown_by_date),
        "total_contributions": sum(contributions_by_date.values())
    }


@router.get("/preferences")
def get_user_preferences(
    current_user: User = Depends(get_current_user),
):
    """Returns persisted UI / palette / chart surface preferences for the authenticated user."""
    import json
    try:
        data = json.loads(current_user.preferences_json or "{}")
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


@router.put("/preferences")
def update_user_preferences(
    payload: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Merges and persists UI, visualization, and first-time onboarding preferences for the authenticated user."""
    import json
    if not isinstance(payload, dict):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Preferences payload must be an object.")
    allowed_keys = {
        "paletteId",
        "customPalettes",
        "chartSurface",
        "reduceEffects",
        "themeMode",
        "cardPalettes",
        "onboarding_completed",
        "username",
        "date_of_birth",
        "role",
        "topics",
    }
    sanitized: dict = {}
    for k, v in payload.items():
        if k not in allowed_keys:
            continue
        if k == "onboarding_completed":
            sanitized[k] = bool(v)
        elif k == "username":
            clean_u = re.sub(r"[^a-zA-Z0-9._-]", "", str(v or "").strip().lstrip("@"))[:40]
            sanitized[k] = clean_u
        elif k == "date_of_birth":
            dob = str(v or "").strip()[:20]
            if dob and not re.match(r"^\d{4}-\d{2}-\d{2}$", dob):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Date of birth must use YYYY-MM-DD format.")
            sanitized[k] = dob
        elif k == "role":
            sanitized[k] = str(v or "").strip()[:48]
        elif k == "topics":
            if not isinstance(v, list):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Topics must be a list of strings.")
            sanitized[k] = [str(item).strip()[:40] for item in v if str(item).strip()][:12]
        else:
            sanitized[k] = v

    existing = current_user._parsed_preferences()
    merged = {**existing, **sanitized}
    current_user.preferences_json = json.dumps(merged)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return merged


_DATA_IMAGE_RE = re.compile(r"^data:image/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$")


@router.put("/avatar", response_model=UserResponse)
def update_my_avatar(
    payload: AvatarUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Stores a validated base64 image data URL as the user's custom profile avatar."""
    raw = payload.avatar_data_url.strip()
    if not _DATA_IMAGE_RE.match(raw):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Avatar must be a valid PNG, JPEG, WebP, or GIF image."
        )
    prefs = current_user._parsed_preferences()
    prefs["avatarDataUrl"] = raw
    current_user.preferences_json = json.dumps(prefs)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.delete("/avatar", response_model=UserResponse)
def delete_my_avatar(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Removes the custom profile avatar so the account falls back to its mail/OAuth photo."""
    prefs = current_user._parsed_preferences()
    if "avatarDataUrl" in prefs:
        prefs.pop("avatarDataUrl", None)
        current_user.preferences_json = json.dumps(prefs)
        db.add(current_user)
        db.commit()
        db.refresh(current_user)
    return current_user


@router.put("/profile", response_model=UserResponse, summary="Update user display name")
def update_my_profile(
    payload: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    name = str(payload.get("name") or "").strip()
    if not name or len(name) > 120:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Display name must be between 1 and 120 characters."
        )
    current_user.name = name
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/change-password", status_code=status.HTTP_200_OK, summary="Change current password and invalidate old sessions")
def change_my_password(
    payload: dict,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_pw = str(payload.get("current_password") or "")
    new_pw = str(payload.get("new_password") or "")
    if not current_user.password_hash or not verify_password(current_pw, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect."
        )
    if len(new_pw) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be at least 8 characters long."
        )
    current_user.password_hash = hash_password(new_pw)
    _bump_token_version(current_user, db)
    db.add(current_user)
    db.commit()
    return {"status": "success", "message": "Password updated. Other sessions have been signed out."}


@router.post(
    "/request-verification",
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(RateLimitDependency(max_requests=5, window_seconds=60, key_prefix="auth_req_verify"))]
)
def request_email_verification(
    current_user: User = Depends(get_current_user),
):
    enforce_user_rate_limit("request_verification", 5, 300, user_id=current_user.id)
    prefs = current_user._parsed_preferences()
    if prefs.get("email_verified") is True:
        return {"status": "already_verified", "message": "Your email address is already verified."}
    token = create_email_verification_token(current_user.id, current_user.email)
    try:
        _send_verification_email(current_user.email, token)
    except Exception as exc:
        logger.warning(f"Failed sending verification email for [{current_user.email}]: {exc}")
    return {
        "status": "dispatched",
        "message": "Verification instructions have been sent if SMTP is configured on this server.",
    }


def _complete_email_verification(token: str, db: Session) -> dict:
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        if payload.get("type") != "email_verify":
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid verification token type.")
        user_id = int(payload.get("sub"))
        email = str(payload.get("email") or "").lower().strip()
    except (InvalidTokenError, ValueError, TypeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid or expired verification token: {exc}")

    user = db.get(User, user_id)
    if not user or user.email.lower().strip() != email:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    prefs = user._parsed_preferences()
    prefs["email_verified"] = True
    user.preferences_json = json.dumps(prefs)
    db.add(user)
    db.commit()
    return {"status": "verified", "email": user.email}


@router.get("/verify-email", status_code=status.HTTP_200_OK)
def verify_email_get(token: str, db: Session = Depends(get_db)):
    return _complete_email_verification(token, db)


@router.post("/verify-email", status_code=status.HTTP_200_OK)
def verify_email_post(token: str, db: Session = Depends(get_db)):
    return _complete_email_verification(token, db)


@router.delete("/me", status_code=status.HTTP_200_OK, summary="Delete current user account")
def delete_my_account(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from pathlib import Path
    from app.models.ai_usage import AIUsageLog
    from app.models.chat import ChatMessage, ChatSession
    from app.models.prediction import PredictionModel
    from app.services.storage import get_storage_service

    storage = get_storage_service()
    uid = current_user.id

    # Collect physical files (datasets, trained models + HMAC signatures, analytics cache)
    user_datasets = db.query(Dataset).filter(Dataset.owner_id == uid).all()
    user_models = db.query(PredictionModel).filter(PredictionModel.user_id == uid).all()
    dataset_ids = [d.id for d in user_datasets]

    for ds in user_datasets:
        if ds.stored_path:
            try:
                storage.delete_file(ds.stored_path)
            except Exception as exc:
                logger.warning(f"Failed deleting dataset file '{ds.stored_path}': {exc}")

    for mdl in user_models:
        if mdl.artifact_storage_key:
            try:
                storage.delete_file(mdl.artifact_storage_key)
                storage.delete_file(f"{mdl.artifact_storage_key}.sig")
            except Exception as exc:
                logger.warning(f"Failed deleting model artifact '{mdl.artifact_storage_key}': {exc}")

    # Purge cached analytics parquet/json files for user's datasets
    cache_dir = Path("/app/storage/analytics_cache")
    if cache_dir.exists() and dataset_ids:
        for ds_id in dataset_ids:
            for cached_file in cache_dir.glob(f"*{ds_id}*"):
                try:
                    cached_file.unlink(missing_ok=True)
                except Exception:
                    pass

    # Explicit relational cascade (guaranteed on both SQLite and PostgreSQL)
    session_ids = [
        s.id for s in db.query(ChatSession).filter(ChatSession.user_id == uid).all()
    ]
    if session_ids:
        db.query(ChatMessage).filter(ChatMessage.session_id.in_(session_ids)).delete(synchronize_session=False)
    db.query(ChatSession).filter(ChatSession.user_id == uid).delete(synchronize_session=False)
    db.query(AIUsageLog).filter(AIUsageLog.user_id == uid).delete(synchronize_session=False)
    db.query(PredictionModel).filter(PredictionModel.user_id == uid).delete(synchronize_session=False)
    db.query(PredictionJob).filter(PredictionJob.user_id == uid).delete(synchronize_session=False)
    db.query(Dataset).filter(Dataset.owner_id == uid).delete(synchronize_session=False)
    db.query(Workspace).filter(Workspace.owner_id == uid).delete(synchronize_session=False)
    db.query(UserLoginRecord).filter(UserLoginRecord.user_id == uid).delete(synchronize_session=False)

    db.delete(current_user)
    db.commit()
    response.delete_cookie("sightloom_refresh_token", path="/")
    response.delete_cookie("datavyn_refresh_token", path="/")
    return {"status": "deleted"}

