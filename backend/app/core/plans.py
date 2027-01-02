"""Subscription plan definitions and server-side limit enforcement for Sightloom."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

PLAN_LIMITS: Dict[str, Dict[str, Any]] = {
    "free": {
        "name": "Free",
        "datasets": 3,
        "upload_mb": 100,
        "storage_mb": 250,
        "rows": 50_000,
        "ai_questions_per_day": 20,
        "prediction_jobs_per_month": 5,
        "models": 10,
        "exports": ["csv", "json", "png"],
        "shared_workspaces": False,
    },
    "pro": {
        "name": "Pro",
        "datasets": 50,
        "upload_mb": 250,
        "storage_mb": 2_000,
        "rows": 5_000_000,
        "ai_questions_per_day": 500,
        "prediction_jobs_per_month": 200,
        "models": 200,
        "exports": ["csv", "json", "png", "pdf"],
        "shared_workspaces": False,
    },
    "team": {
        "name": "Team",
        "datasets": 250,
        "upload_mb": 500,
        "storage_mb": 10_000,
        "rows": 10_000_000,
        "ai_questions_per_day": 2_000,
        "prediction_jobs_per_month": 1_000,
        "models": 1_000,
        "exports": ["csv", "json", "png", "pdf", "pptx"],
        "shared_workspaces": True,
    },
}


def get_user_plan(user: Any) -> str:
    """Resolve the active plan key for a user (defaults to 'free')."""
    prefs = user._parsed_preferences() if hasattr(user, "_parsed_preferences") else {}
    plan = str(prefs.get("plan", "free")).lower()
    return plan if plan in PLAN_LIMITS else "free"


def get_plan_limits(plan: Optional[str]) -> Dict[str, Any]:
    key = (plan or "free").lower()
    return PLAN_LIMITS.get(key, PLAN_LIMITS["free"])


def enforce_limit(
    user: Any,
    limit_key: str,
    used: int,
    db: Optional[Session] = None,
    export_format: Optional[str] = None,
) -> None:
    """Raise HTTP 402 with structured JSON when a user exceeds their plan limit."""
    from app.core.config import settings

    if not getattr(settings, "ENFORCE_PLAN_LIMITS", True):
        return

    plan = get_user_plan(user)
    limits = get_plan_limits(plan)

    if limit_key == "exports" and export_format is not None:
        allowed = limits.get("exports", [])
        if export_format.lower() not in allowed:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail={
                    "code": "EXPORT_FORMAT_NOT_INCLUDED",
                    "plan": plan,
                    "format": export_format.lower(),
                    "allowed_formats": allowed,
                    "upgrade_url": "/pricing",
                    "message": (
                        f"{export_format.upper()} export isn't included on the {limits['name']} plan "
                        f"(available: {', '.join(fmt.upper() for fmt in allowed)}). Upgrade to unlock it."
                    ),
                },
            )
        return

    if limit_key == "storage_bytes":
        raw_mb = limits.get("storage_mb")
        cfg_mb = getattr(settings, "MAX_USER_STORAGE_MB", 250)
        cap_mb = min(float(raw_mb), float(cfg_mb)) if raw_mb is not None else float(cfg_mb)
        cap_bytes = int(cap_mb * 1024 * 1024)
        if used > cap_bytes:
            used_mb = round(used / (1024 * 1024), 2)
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail={
                    "code": "STORAGE_LIMIT_REACHED",
                    "plan": plan,
                    "limit_mb": cap_mb,
                    "used_mb": used_mb,
                    "message": (
                        f"Per-user storage cap reached ({used_mb} MB / {cap_mb} MB). "
                        f"Delete an unused dataset to free space."
                    ),
                },
            )
        return

    limit_val = limits.get(limit_key)
    if limit_val is None or not isinstance(limit_val, (int, float)):
        return

    if used >= limit_val:
        label = limit_key.replace("_", " ")
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "code": f"PLAN_LIMIT_{limit_key.upper()}",
                "plan": plan,
                "limit": limit_val,
                "used": used,
                "message": (
                    f"{limits['name']} plan limit reached ({used}/{limit_val} {label}). "
                    f"Delete an existing dataset or job to free capacity."
                ),
            },
        )
