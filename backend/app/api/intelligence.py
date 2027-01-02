"""
Universal AI Analytics Intelligence API Router (Phase 9 & Hardening Phases 2, 7).
Provides dataset-scoped, tenant-isolated, filter-aware, correlation-tracked endpoints:
- GET  /datasets/{dataset_id}/intelligence
- GET  /datasets/{dataset_id}/intelligence/overview
- GET  /datasets/{dataset_id}/intelligence/findings
- GET  /datasets/{dataset_id}/intelligence/recommendations
- POST /datasets/{dataset_id}/intelligence/regenerate
"""

import json
import logging
import uuid
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.analytics.analytics_cache import get_cached_analytics, set_cached_analytics
from app.analytics.exploration_engine import apply_exploration_filters
from app.analytics.ingestion import load_dataset_overrides
from app.analytics.intelligence.orchestrator import generate_universal_intelligence
from app.analytics.profiling import load_dataset_safe
from app.api.auth import get_current_user
from app.api.datasets import get_verified_dataset
from app.api.deps import require_verified_email
from app.core.database import get_db
from app.core.rate_limit import enforce_user_rate_limit
from app.models.user import User
from app.schemas.intelligence import (
    IntelligenceFindingsResponse,
    IntelligenceOverviewResponse,
    IntelligenceRecommendationsResponse,
    UniversalIntelligencePackage,
)
from app.services.ai.provider_router import sanitize_provider_message
from app.services.ai_cache import check_user_ai_rate_limit
from app.services.storage import get_storage_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/datasets", tags=["Universal Intelligence"])


def _parse_filters_param(filters: Optional[str]) -> Optional[Dict[str, Any]]:
    if not filters or not filters.strip():
        return None
    try:
        parsed = json.loads(filters)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filter payload format.",
        )
    if not isinstance(parsed, dict):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filter specification must be a JSON object.",
        )
    return parsed


def _load_and_run_intelligence(
    dataset_id: int,
    current_user: User,
    db: Session,
    response: Optional[Response] = None,
    use_ai: bool = True,
    force_regenerate: bool = False,
    filters: Optional[str] = None,
) -> UniversalIntelligencePackage:
    cid = uuid.uuid4().hex[:12]
    if response is not None:
        response.headers["X-Correlation-ID"] = cid

    if use_ai:
        require_verified_email(current_user)
        enforce_user_rate_limit("intelligence_ai", 60, 60, user_id=current_user.id)
    dataset = get_verified_dataset(dataset_id, current_user, db)
    parsed_filters = _parse_filters_param(filters)
    storage = get_storage_service()
    try:
        file_path = storage.get_accessible_path(dataset.stored_path)
        cache_bucket = "universal_intel_ai" if use_ai else "universal_intel_det"

        # Fast-path: serve straight from multi-tenant disk/memory cache BEFORE loading CSV
        if not parsed_filters and not force_regenerate:
            cached_pkg, hit_ms = get_cached_analytics(dataset.workspace_id, dataset.id, str(file_path), cache_bucket)
            if cached_pkg is not None:
                try:
                    pkg = UniversalIntelligencePackage.model_validate(cached_pkg)
                    pkg.is_cached = True
                    pkg.execution_time_ms = round(float(hit_ms), 2)
                    return pkg
                except Exception:
                    pass

        overrides = load_dataset_overrides(dataset.id)
        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id, overrides=overrides)
        if parsed_filters:
            df = apply_exploration_filters(df, parsed_filters)

        pkg = generate_universal_intelligence(
            dataset=dataset,
            df=df,
            file_path=str(file_path),
            overrides=overrides,
            use_ai=use_ai,
            force_regenerate=force_regenerate,
            db=db,
            user_id=current_user.id,
            filters=parsed_filters,
            correlation_id=cid,
        )
        if not parsed_filters:
            set_cached_analytics(
                dataset.workspace_id,
                dataset.id,
                str(file_path),
                cache_bucket,
                pkg.model_dump(mode="json") if hasattr(pkg, "model_dump") else pkg,
            )
        return pkg
    except FileNotFoundError:
        logger.warning(f"[intel:{cid}] Dataset file unavailable ds={dataset_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage.",
        )
    except HTTPException:
        raise
    except Exception as exc:
        safe_err = sanitize_provider_message(str(exc))
        logger.error(f"[intel:{cid}] Intelligence generation failed ds={dataset_id}: {safe_err}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to generate dataset intelligence at this time.",
        )


@router.get("/{dataset_id}/intelligence", response_model=UniversalIntelligencePackage)
def get_dataset_universal_intelligence(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns the complete adaptive dataset understanding, plan, overview, findings, narrative, and evidence."""
    return _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=False, filters=filters
    )


@router.get("/{dataset_id}/intelligence/overview", response_model=IntelligenceOverviewResponse)
def get_dataset_intelligence_overview(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns the AI-driven adaptive overview configuration (KPIs, chart specs with data, prioritized sections)."""
    pkg = _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=False, filters=filters
    )
    return IntelligenceOverviewResponse(
        dataset_id=pkg.dataset_id,
        dataset_name=pkg.dataset_name,
        status=pkg.status,
        is_cached=pkg.is_cached,
        content_fingerprint=pkg.content_fingerprint,
        understanding=pkg.understanding,
        overview=pkg.overview,
        budget=pkg.budget,
        execution_time_ms=pkg.execution_time_ms,
    )


@router.get("/{dataset_id}/intelligence/findings", response_model=IntelligenceFindingsResponse)
def get_dataset_intelligence_findings(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns evidence-verified prioritized findings and dataset-specific narrative."""
    pkg = _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=False, filters=filters
    )
    return IntelligenceFindingsResponse(
        dataset_id=pkg.dataset_id,
        dataset_name=pkg.dataset_name,
        status=pkg.status,
        is_cached=pkg.is_cached,
        findings_count=len(pkg.findings),
        findings=pkg.findings,
        narrative=pkg.narrative,
    )


@router.get("/{dataset_id}/intelligence/recommendations", response_model=IntelligenceRecommendationsResponse)
def get_dataset_intelligence_recommendations(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns deep-dive analytical recommendations and suggested follow-up questions."""
    pkg = _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=False, filters=filters
    )
    return IntelligenceRecommendationsResponse(
        dataset_id=pkg.dataset_id,
        dataset_name=pkg.dataset_name,
        status=pkg.status,
        is_cached=pkg.is_cached,
        recommendations=pkg.recommendations,
        suggested_next_questions=pkg.suggested_next_questions,
        recommended_deep_dives=pkg.plan.recommended_deep_dives,
    )


@router.get("/{dataset_id}/intelligence/investigations")
def get_dataset_intelligence_investigations(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns bounded analytical investigations, detected analytical caveats, and discovery diagnostics."""
    pkg = _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=False, filters=filters
    )
    return {
        "dataset_id": pkg.dataset_id,
        "dataset_name": pkg.dataset_name,
        "status": pkg.status,
        "is_cached": pkg.is_cached,
        "investigations": [inv.model_dump() for inv in pkg.investigations],
        "caveats": [c.model_dump() for c in pkg.caveats],
        "discovery_summary": pkg.discovery_summary,
    }


@router.get("/{dataset_id}/intelligence/dashboard")
def get_dataset_intelligence_dashboard(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns finding-driven, importance-ranked adaptive dashboard KPIs, mini-charts, and drilldown visuals."""
    pkg = _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=False, filters=filters
    )
    return {
        "dataset_id": pkg.dataset_id,
        "dataset_name": pkg.dataset_name,
        "status": pkg.status,
        "is_cached": pkg.is_cached,
        "overview": pkg.overview.model_dump(),
        "top_findings": [f.model_dump() for f in pkg.findings[:5]],
        "caveats": [c.model_dump() for c in pkg.caveats],
        "investigations": [inv.model_dump() for inv in pkg.investigations],
    }


@router.post("/{dataset_id}/intelligence/regenerate", response_model=UniversalIntelligencePackage)
def regenerate_dataset_intelligence(
    dataset_id: int,
    response: Response,
    use_ai: bool = Query(True),
    filters: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Invalidates cached intelligence layers for `dataset_id` (tenant-scoped) and recomputes cleanly.
    Enforces hourly AI quota when `use_ai=true`.
    """
    if use_ai:
        allowed, _ = check_user_ai_rate_limit(current_user.id, db)
        if not allowed:
            get_verified_dataset(dataset_id, current_user, db)
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Hourly AI intelligence regeneration limit exceeded. Deterministic analytics remain available.",
            )
    return _load_and_run_intelligence(
        dataset_id, current_user, db, response=response, use_ai=use_ai, force_regenerate=True, filters=filters
    )
