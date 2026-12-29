import logging
from typing import Any, Dict

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.auth import get_current_user
from app.core.database import get_db
from app.models.user import User
from app.services.ai.provider_router import get_provider_router

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai", tags=["AI Infrastructure"])


@router.get("/providers/status", status_code=status.HTTP_200_OK)
def get_ai_providers_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """
    Returns the real-time operational status, circuit breaker states, and daily usage
    for all configured multi-provider AI backends (Groq, OpenRouter, Gemini).
    Confidential API secrets are strictly redacted.
    """
    router_instance = get_provider_router()
    return router_instance.get_status(db=db)
