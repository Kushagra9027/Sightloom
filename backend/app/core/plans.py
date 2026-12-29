"""Subscription plan definitions and limit helpers for Sightloom."""
from __future__ import annotations

from typing import Any, Dict

PLAN_LIMITS: Dict[str, Dict[str, Any]] = {
    "free": {
        "name": "Free",
        "datasets": 3,
        "upload_mb": 25,
        "rows": 50_000,
        "ai_questions_per_day": 20,
        "prediction_jobs_per_month": 5,
        "models": "basic",
        "exports": ["csv", "json", "png"],
        "shared_workspaces": False,
    },
    "pro": {
        "name": "Pro",
        "datasets": 50,
        "upload_mb": 100,
        "rows": 5_000_000,
        "ai_questions_per_day": 500,
        "prediction_jobs_per_month": 200,
        "models": "all",
        "exports": ["csv", "json", "png", "pdf"],
        "shared_workspaces": False,
    },
    "team": {
        "name": "Team",
        "datasets": 250,
        "upload_mb": 250,
        "rows": 10_000_000,
        "ai_questions_per_day": 2_000,
        "prediction_jobs_per_month": 1_000,
        "models": "all",
        "exports": ["csv", "json", "png", "pdf", "pptx"],
        "shared_workspaces": True,
    },
}


def get_plan_limits(plan: str | None) -> Dict[str, Any]:
    key = (plan or "free").lower()
    return PLAN_LIMITS.get(key, PLAN_LIMITS["free"])
