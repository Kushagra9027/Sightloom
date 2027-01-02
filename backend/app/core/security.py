import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

import jwt
from pwdlib import PasswordHash

from app.core.config import settings

password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(
    plain_password: str,
    hashed_password: str
) -> bool:
    return password_hash.verify(
        plain_password,
        hashed_password
    )


def create_access_token(
    user_id: int,
    token_version: int = 0,
    expires_delta: Optional[timedelta] = None
) -> str:
    if expires_delta:
        expires = datetime.now(timezone.utc) + expires_delta
    else:
        expires = datetime.now(timezone.utc) + timedelta(
            minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
        )

    payload = {
        "sub": str(user_id),
        "type": "access",
        "ver": int(token_version),
        "jti": secrets.token_hex(16),
        "exp": expires
    }

    return jwt.encode(
        payload,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )


def create_refresh_token(
    user_id: int,
    remember_me: bool = False,
    token_version: int = 0
) -> str:
    days = 30 if remember_me else 7
    expires = datetime.now(timezone.utc) + timedelta(days=days)

    payload = {
        "sub": str(user_id),
        "type": "refresh",
        "ver": int(token_version),
        "jti": secrets.token_hex(16),
        "exp": expires
    }

    return jwt.encode(
        payload,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )


def create_password_reset_token(email: str, token_version: int = 0) -> str:
    expires = datetime.now(timezone.utc) + timedelta(minutes=15)

    payload = {
        "sub": email.lower().strip(),
        "type": "password_reset",
        "ver": int(token_version),
        "jti": secrets.token_hex(16),
        "exp": expires
    }

    return jwt.encode(
        payload,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM
    )


def create_email_verification_token(user_id: int, email: str) -> str:
    expires = datetime.now(timezone.utc) + timedelta(hours=24)

    payload = {
        "sub": str(user_id),
        "email": email.lower().strip(),
        "type": "email_verify",
        "jti": secrets.token_hex(16),
        "exp": expires,
    }

    return jwt.encode(
        payload,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
