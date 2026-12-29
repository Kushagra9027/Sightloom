"""Email service abstraction for Sightloom.

Supports:
- Real SMTP delivery when ``SMTP_HOST`` is configured.
- Console/logger fallback in development when ``SMTP_HOST`` is unset.
"""
from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


def _send_via_smtp(to_email: str, subject: str, body: str) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = settings.SMTP_FROM_EMAIL or settings.SMTP_USER or "noreply@sightloom.app"
    msg["To"] = to_email
    msg.set_content(body)

    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=10) as smtp:
        if settings.SMTP_USE_TLS:
            smtp.starttls()
        if settings.SMTP_USER and settings.SMTP_PASSWORD:
            smtp.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
        smtp.send_message(msg)


def send_email(to_email: str, subject: str, body: str) -> bool:
    """Send an email via SMTP, or log it to console in non-production dev mode.

    Returns ``True`` if dispatched via SMTP or logged in dev, ``False`` otherwise.
    """
    if settings.SMTP_HOST:
        _send_via_smtp(to_email, subject, body)
        return True

    if settings.ENVIRONMENT != "production":
        logger.info(
            "[DEV EMAIL] To: %s | Subject: %s\n%s",
            to_email,
            subject,
            body,
        )
        return True

    return False


def send_password_reset_email(to_email: str, reset_url: str) -> bool:
    subject = "Reset your Sightloom password"
    body = (
        "We received a request to reset your Sightloom password.\n\n"
        f"Click this single-use link to choose a new password:\n{reset_url}\n\n"
        "If you did not request this, you can safely ignore this email."
    )
    return send_email(to_email, subject, body)


def send_verification_email(to_email: str, verify_url: str) -> bool:
    subject = "Verify your Sightloom email"
    body = (
        "Welcome to Sightloom!\n\n"
        f"Please verify your email address by clicking this link:\n{verify_url}\n"
    )
    return send_email(to_email, subject, body)


def send_welcome_email(to_email: str, name: str) -> bool:
    subject = "Welcome to Sightloom"
    greeting = name or "there"
    body = (
        f"Hi {greeting},\n\n"
        "Your Sightloom workspace is ready. Upload a CSV or Excel dataset to start exploring.\n"
    )
    return send_email(to_email, subject, body)
