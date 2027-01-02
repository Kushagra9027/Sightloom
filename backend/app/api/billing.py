"""Plan and usage endpoints for Sightloom SaaS billing."""
from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.core.config import settings
from app.core.database import get_db
from app.core.plans import get_plan_limits
from app.models.dataset import Dataset
from app.models.prediction import PredictionJob
from app.models.user import User

router = APIRouter(prefix="/billing", tags=["Billing & Plans"])


def _get_user_plan(user: User) -> str:
    prefs = user._parsed_preferences()
    plan = str(prefs.get("plan", "free")).lower()
    return plan if plan in ("free", "pro", "team") else "free"


@router.get("/plan", status_code=status.HTTP_200_OK, summary="Get active plan and limits")
def get_billing_plan(current_user: User = Depends(get_current_user)):
    plan = _get_user_plan(current_user)
    return {
        "plan": plan,
        "limits": get_plan_limits(plan),
    }


@router.get("/usage", status_code=status.HTTP_200_OK, summary="Get current resource usage against plan limits")
def get_billing_usage(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    plan = _get_user_plan(current_user)
    limits = get_plan_limits(plan)

    dataset_count = db.query(Dataset).filter(Dataset.owner_id == current_user.id).count()
    prediction_jobs_count = db.query(PredictionJob).filter(PredictionJob.user_id == current_user.id).count()
    storage_bytes = int(
        db.query(func.coalesce(func.sum(Dataset.size_bytes), 0)).filter(Dataset.owner_id == current_user.id).scalar() or 0
    )
    storage_limit_mb = int(limits.get("storage_mb") or getattr(settings, "MAX_USER_STORAGE_MB", 250))

    return {
        "plan": plan,
        "limits": limits,
        "usage": {
            "datasets": dataset_count,
            "prediction_jobs": prediction_jobs_count,
            "storage_bytes": storage_bytes,
            "storage_mb": round(storage_bytes / (1024 * 1024), 2),
            "storage_limit_mb": storage_limit_mb,
        },
    }
