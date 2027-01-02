import logging
from typing import Dict, List, Optional
from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from sqlalchemy.orm import Session

from app.analytics.prediction.feasibility import PredictionFeasibilityEngine
from app.analytics.profiling import load_dataset_safe
from app.api.auth import get_current_user
from app.api.deps import get_verified_dataset, require_verified_email
from app.core.database import get_db
from app.core.rate_limit import RateLimitDependency, enforce_user_rate_limit
from app.models.dataset import Dataset
from app.models.prediction import PredictionJob, PredictionModel
from app.models.user import User
from app.schemas.prediction import (
    CreatePredictionJobRequest,
    PredictionFeasibilityResponse,
    PredictionInferenceRequest,
    PredictionInferenceResponse,
    PredictionJobResponse,
    PredictionJobResultsResponse,
    PredictionObjective,
)
from app.services.prediction_job_service import PredictionJobService
from app.services.prediction_worker import dispatch_prediction_job_async
from app.services.storage import get_storage_service

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Predictive Intelligence"])


@router.get(
    "/predictions/jobs",
    response_model=List[PredictionJobResponse],
    status_code=status.HTTP_200_OK,
    summary="List All Prediction Jobs Across User Datasets",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def list_all_user_prediction_jobs(
    workspace_id: Optional[int] = Query(None, description="Optional workspace filter"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Returns recent prediction training jobs across all datasets owned by the current user."""
    query = db.query(PredictionJob).filter(PredictionJob.user_id == current_user.id)
    if workspace_id is not None:
        query = query.filter(PredictionJob.workspace_id == workspace_id)
    jobs = query.order_by(PredictionJob.created_at.desc()).limit(100).all()
    return [_format_job_response(j) for j in jobs]


def _format_job_response(job: PredictionJob) -> PredictionJobResponse:
    features_list = []
    if job.feature_config and isinstance(job.feature_config, dict):
        features_list = job.feature_config.get("features", [])

    return PredictionJobResponse(
        id=job.id,
        dataset_id=job.dataset_id,
        workspace_id=job.workspace_id,
        objective=PredictionObjective(job.objective),
        target_column=job.target_column,
        time_column=job.time_column,
        features=features_list,
        status=job.status,
        progress_stage=job.progress_stage,
        progress_pct=job.progress_pct,
        error_message=job.error_message,
        created_at=job.created_at.isoformat() if hasattr(job.created_at, "isoformat") else str(job.created_at),
        started_at=job.started_at.isoformat() if job.started_at and hasattr(job.started_at, "isoformat") else None,
        completed_at=job.completed_at.isoformat() if job.completed_at and hasattr(job.completed_at, "isoformat") else None,
        execution_duration_seconds=job.execution_duration_seconds,
    )


# -------------------------------------------------------------------------
# Feasibility Evaluation (D5.2)
# -------------------------------------------------------------------------
@router.get(
    "/datasets/{dataset_id}/predictions/feasibility",
    response_model=PredictionFeasibilityResponse,
    status_code=status.HTTP_200_OK,
    summary="Evaluate Universal Prediction Feasibility",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.get(
    "/api/v1/datasets/{dataset_id}/predictions/feasibility",
    response_model=PredictionFeasibilityResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def get_prediction_feasibility(
    dataset_id: int,
    target_column: Optional[str] = Query(None, description="Optional user-specified target column to evaluate explicitly"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Evaluates dataset suitability across Time-Series Forecasting, Tabular Regression,
    and Tabular Classification tracks.
    """
    dataset: Dataset = get_verified_dataset(dataset_id, current_user, db)

    storage = get_storage_service()
    file_path = storage.get_accessible_path(dataset.stored_path)
    df, _ = load_dataset_safe(file_path, dataset.file_type)

    engine = PredictionFeasibilityEngine()
    response = engine.evaluate_dataset(
        df=df,
        dataset_id=dataset.id,
        dataset_name=dataset.name or dataset.original_filename,
        schema_info={"columns": dataset.columns} if dataset.columns else None,
        explicit_target=target_column
    )
    try:
        from app.analytics.semantic_layer import detect_derived_columns
        response.derived_columns = detect_derived_columns(df)
    except Exception:
        response.derived_columns = []

    return response


# -------------------------------------------------------------------------
# Prediction Job Creation (D5.4)
# -------------------------------------------------------------------------
@router.post(
    "/datasets/{dataset_id}/predictions/jobs",
    response_model=PredictionJobResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create & Enqueue Prediction Training Job",
    dependencies=[Depends(RateLimitDependency(max_requests=20, window_seconds=60))]
)
@router.post(
    "/api/v1/datasets/{dataset_id}/predictions/jobs",
    response_model=PredictionJobResponse,
    status_code=status.HTTP_201_CREATED,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=20, window_seconds=60))]
)
def create_prediction_job(
    dataset_id: int,
    request: CreatePredictionJobRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Validates dataset authorization and queues an asynchronous prediction training job.
    """
    require_verified_email(current_user)
    enforce_user_rate_limit("training", 15, 60, user_id=current_user.id)
    job = PredictionJobService.create_prediction_job(
        dataset_id=dataset_id,
        user=current_user,
        request=request,
        db=db
    )

    # Dispatch to background executor
    dispatch_prediction_job_async(job_id=job.id, background_tasks=background_tasks)

    return _format_job_response(job)


# -------------------------------------------------------------------------
# Prediction Job Listing (D5.4)
# -------------------------------------------------------------------------
@router.get(
    "/datasets/{dataset_id}/predictions/jobs",
    response_model=List[PredictionJobResponse],
    status_code=status.HTTP_200_OK,
    summary="List Prediction Jobs for Dataset",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.get(
    "/api/v1/datasets/{dataset_id}/predictions/jobs",
    response_model=List[PredictionJobResponse],
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def list_prediction_jobs(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Lists prediction training jobs for a given dataset in reverse chronological order.
    """
    jobs = PredictionJobService.list_jobs(
        dataset_id=dataset_id,
        user=current_user,
        db=db
    )
    return [_format_job_response(j) for j in jobs]


# -------------------------------------------------------------------------
# Persisted Models Registry
# -------------------------------------------------------------------------
@router.get(
    "/datasets/{dataset_id}/predictions/models",
    status_code=status.HTTP_200_OK,
    summary="List Persisted Trained Models for Dataset",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.get(
    "/api/v1/datasets/{dataset_id}/predictions/models",
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def list_dataset_models(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lists persisted trained model artifacts for a verified dataset."""
    dataset: Dataset = get_verified_dataset(dataset_id, current_user, db)
    models = (
        db.query(PredictionModel)
        .filter(
            PredictionModel.dataset_id == dataset.id,
            PredictionModel.user_id == current_user.id,
        )
        .order_by(PredictionModel.created_at.desc())
        .all()
    )
    items = []
    for m in models:
        items.append({
            "id": m.id,
            "job_id": m.job_id,
            "dataset_id": m.dataset_id,
            "workspace_id": m.workspace_id,
            "objective": m.objective,
            "target_column": m.target_column,
            "features": m.features or [],
            "model_name": m.model_name,
            "model_family": m.model_family,
            "model_version": m.model_version,
            "primary_metric_name": m.primary_metric_name,
            "primary_metric_value": m.primary_metric_value,
            "validation_metrics": m.validation_metrics or {},
            "feature_importances": m.feature_importances or [],
            "uncertainty_diagnostics": m.uncertainty_diagnostics,
            "artifact_checksum": m.artifact_checksum,
            "artifact_size_bytes": m.artifact_size_bytes,
            "created_at": m.created_at.isoformat() if hasattr(m.created_at, "isoformat") else str(m.created_at),
        })
    return items


# -------------------------------------------------------------------------
# Prediction Job Detail (D5.4)
# -------------------------------------------------------------------------
@router.get(
    "/datasets/{dataset_id}/predictions/jobs/{job_id}",
    response_model=PredictionJobResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Prediction Job Status & Progress",
    dependencies=[Depends(RateLimitDependency(max_requests=120, window_seconds=60))]
)
@router.get(
    "/api/v1/datasets/{dataset_id}/predictions/jobs/{job_id}",
    response_model=PredictionJobResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=120, window_seconds=60))]
)
def get_prediction_job(
    dataset_id: int,
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Retrieves execution status, stage, and progress percentage for a prediction training job.
    """
    job = PredictionJobService.get_job(
        dataset_id=dataset_id,
        job_id=job_id,
        user=current_user,
        db=db
    )
    return _format_job_response(job)


# -------------------------------------------------------------------------
# Prediction Job Evaluation Results (D5.4)
# -------------------------------------------------------------------------
@router.get(
    "/datasets/{dataset_id}/predictions/jobs/{job_id}/results",
    response_model=PredictionJobResultsResponse,
    status_code=status.HTTP_200_OK,
    summary="Get Prediction Job Model Selection Results",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.get(
    "/api/v1/datasets/{dataset_id}/predictions/jobs/{job_id}/results",
    response_model=PredictionJobResultsResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def get_prediction_job_results(
    dataset_id: int,
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns full model validation results, selected winner, baseline comparison,
    feature importances, and uncertainty diagnostics for a completed job.
    """
    return PredictionJobService.get_job_results(
        dataset_id=dataset_id,
        job_id=job_id,
        user=current_user,
        db=db
    )


# -------------------------------------------------------------------------
# Model Inference (D5.4)
# -------------------------------------------------------------------------
@router.post(
    "/datasets/{dataset_id}/predictions/jobs/{job_id}/predict",
    response_model=PredictionInferenceResponse,
    status_code=status.HTTP_200_OK,
    summary="Generate Predictions using Trained Model",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.post(
    "/api/v1/datasets/{dataset_id}/predictions/jobs/{job_id}/predict",
    response_model=PredictionInferenceResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def predict_with_model(
    dataset_id: int,
    job_id: str,
    request: PredictionInferenceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generates predictions with uncertainty intervals using the verified, persisted model artifact.
    """
    return PredictionJobService.run_inference(
        dataset_id=dataset_id,
        job_id=job_id,
        request=request,
        user=current_user,
        db=db
    )


# -------------------------------------------------------------------------
# Prediction Job Cancellation (D5.4.1)
# -------------------------------------------------------------------------
@router.post(
    "/datasets/{dataset_id}/predictions/jobs/{job_id}/cancel",
    response_model=PredictionJobResponse,
    status_code=status.HTTP_200_OK,
    summary="Cancel Prediction Training Job",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.post(
    "/api/v1/datasets/{dataset_id}/predictions/jobs/{job_id}/cancel",
    response_model=PredictionJobResponse,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def cancel_prediction_job(
    dataset_id: int,
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Cooperatively and atomically cancels a queued or running prediction job.
    """
    job = PredictionJobService.cancel_job(
        dataset_id=dataset_id,
        job_id=job_id,
        user=current_user,
        db=db
    )
    return _format_job_response(job)


# -------------------------------------------------------------------------
# Prediction Job Deletion & Artifact Cleanup (D5.4)
# -------------------------------------------------------------------------
@router.delete(
    "/datasets/{dataset_id}/predictions/jobs/{job_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete Prediction Job & Purge Artifacts",
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
@router.delete(
    "/api/v1/datasets/{dataset_id}/predictions/jobs/{job_id}",
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def delete_prediction_job(
    dataset_id: int,
    job_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, str]:
    """
    Cancels any running task, purges stored model artifacts from disk,
    and removes the job record.
    """
    PredictionJobService.delete_job(
        dataset_id=dataset_id,
        job_id=job_id,
        user=current_user,
        db=db
    )
    return {"message": "Prediction job and associated model artifacts deleted successfully."}
