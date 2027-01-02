import logging
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session
from sqlalchemy.sql import func

from app.analytics.advanced_eda import generate_advanced_eda
from app.analytics.dataset_understanding import get_complete_dataset_understanding
from app.analytics.analytics_cache import (
    get_cached_analytics,
    set_cached_analytics,
    invalidate_dataset_cache
)
from app.analytics.insights import generate_statistical_insights
from app.analytics.insights.evidence_sanitizer import build_compact_evidence_payload
from app.analytics.profiling import load_dataset_safe, profile_dataset, invalidate_loaded_df_cache
from app.analytics.ingestion import load_dataset_overrides, save_dataset_overrides
from app.api.auth import get_current_user
from app.api.deps import get_verified_dataset, get_verified_workspace, require_verified_email
from app.core.config import settings
from app.core.database import get_db
from app.core.rate_limit import RateLimitDependency, enforce_user_rate_limit
from app.models.ai_usage import AIUsageLog
from app.models.dataset import Dataset
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.ai_insights import (
    AIIntelligenceResponse,
    ExecutiveSummary,
    InsightExplanation,
    ActionableRecommendation,
)
from app.schemas.dataset import DatasetResponse
from app.schemas.insights import DatasetInsightsResponse
from app.schemas.exploration import ExploreQueryRequest, ExploreQueryResponse
import threading as _threading

from app.analytics.analytics_cache import (
    get_profile_job_status,
    set_profile_job_status,
)
from app.analytics.exploration_engine import execute_exploration_query, invalidate_dataset_exploration_cache
from app.services.ai_cache import (
    generate_dataset_cache_key,
    get_cached_ai_intelligence,
    set_cached_ai_intelligence,
    check_user_ai_rate_limit,
)
from app.services.ai.provider_router import get_provider_router
from app.services.gemini_service import get_gemini_service
from app.services.storage import get_storage_service
from app.models.prediction import PredictionModel, ArtifactCleanupTask
from app.services.prediction_artifact_service import PredictionArtifactService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/datasets",
    tags=["Datasets"]
)


def validate_file_signature(file_path: Path, extension: str) -> bool:
    """
    Validates file magic signatures and blocks executable/malicious binaries.
    """
    try:
        with file_path.open("rb") as f:
            header = f.read(512)

        if not header:
            return False

        # Reject executables (PE, ELF, Mach-O, Java class)
        if header.startswith(b"MZ") or header.startswith(b"\x7fELF") or header.startswith(b"\xca\xfe\xba\xbe"):
            return False

        if extension == ".xlsx":
            # XLSX files are ZIP archives (PK..)
            return header.startswith(b"PK\x03\x04") or header.startswith(b"PK\x05\x06")
        elif extension == ".xls":
            # XLS files are OLE2 compound documents
            return header.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
        elif extension in (".csv", ".tsv", ".json"):
            # Text formats should not contain binary null bytes in the header
            return b"\x00" not in header[:256]
        elif extension == ".parquet":
            # Parquet files start or end with PAR1 magic bytes
            return header.startswith(b"PAR1") or len(header) >= 4

        return False
    except Exception as e:
        logger.error(f"Error checking file signature: {e}")
        return False


_LARGE_DATASET_ROWS = 25000
_LARGE_DATASET_BYTES = 3 * 1024 * 1024
_SAMPLE_DATASET_FILE = Path(__file__).resolve().parents[1] / "analytics" / "sample_data" / "retail_orders_sample.csv"
_PROFILE_THREADS_LOCK = _threading.Lock()
_ACTIVE_PROFILE_THREADS: Dict[int, _threading.Thread] = {}


def _run_background_profile_worker(
    workspace_id: int,
    dataset_id: int,
    dataset_name: str,
    file_path: str,
    file_type: Optional[str] = None,
    df_copy: Any = None,
) -> None:
    """Computes full statistical profile in the background with staged progress updates."""
    try:
        set_profile_job_status(workspace_id, dataset_id, "running", 15, "Reading and validating dataset columns...")
        if df_copy is None:
            df_copy, _ = load_dataset_safe(Path(file_path), file_type or "csv", dataset_id=dataset_id)
        set_profile_job_status(workspace_id, dataset_id, "running", 50, "Computing distributions and column health metrics...")
        profile = profile_dataset(df_copy)
        set_profile_job_status(workspace_id, dataset_id, "running", 88, "Caching statistical profile...")
        result = {
            "dataset_id": dataset_id,
            "dataset_name": dataset_name,
            **profile,
        }
        set_cached_analytics(workspace_id, dataset_id, file_path, "profile", result)
        set_profile_job_status(workspace_id, dataset_id, "ready", 100, "Profile ready")
    except Exception as err:
        logger.debug(f"Background profile failed for dataset {dataset_id}: {err}")
        set_profile_job_status(
            workspace_id,
            dataset_id,
            "failed",
            0,
            "Profiling failed",
            error="Unable to compute statistical profile for this dataset.",
        )
    finally:
        with _PROFILE_THREADS_LOCK:
            _ACTIVE_PROFILE_THREADS.pop(dataset_id, None)


def _warm_upload_caches(
    workspace_id: int,
    dataset_id: int,
    dataset_name: str,
    file_path: str,
    df_copy: Any,
) -> None:
    """Warm core profile analytics cache asynchronously right after upload commits."""
    _run_background_profile_worker(
        workspace_id=workspace_id,
        dataset_id=dataset_id,
        dataset_name=dataset_name,
        file_path=file_path,
        df_copy=df_copy,
    )


@router.post(
    "/upload/{workspace_id}",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=settings.RATE_LIMIT_UPLOAD_MAX,
            window_seconds=settings.RATE_LIMIT_UPLOAD_WINDOW_SEC,
            key_prefix="dataset_upload"
        ))
    ]
)
def upload_dataset(
    workspace_id: int,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    replace_dataset_id: Optional[int] = Query(None, description="Optional ID of existing dataset to replace"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Production-grade dataset upload handler:
    - Enforces workspace ownership and access checks.
    - Validates extensions, magic signatures, and size boundaries.
    - Uses pluggable StorageService for isolated temporary staging.
    - Safe rollback on database or parsing failures.
    - Atomic file commitment only after database transaction succeeds.
    """
    raw_filename = Path(file.filename or "").name
    if not raw_filename or len(raw_filename.strip()) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or missing filename."
        )

    original_filename = raw_filename.strip()
    extension = Path(original_filename).suffix.lower()

    if extension not in settings.ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format. Supported formats: {', '.join(settings.ALLOWED_EXTENSIONS)}"
        )

    # Multi-tenant workspace ownership verification + verified email + per-user upload rate limit
    require_verified_email(current_user)
    enforce_user_rate_limit(
        "upload",
        settings.RATE_LIMIT_UPLOAD_MAX,
        settings.RATE_LIMIT_UPLOAD_WINDOW_SEC,
        user_id=current_user.id,
    )
    workspace = get_verified_workspace(workspace_id, current_user, db)

    # Enforce per-plan dataset count limit on new uploads (not replacements)
    if replace_dataset_id is None:
        from app.core.plans import enforce_limit
        existing_count = db.query(Dataset).filter(Dataset.owner_id == current_user.id).count()
        enforce_limit(current_user, "datasets", used=existing_count, db=db)

    target_to_replace = None
    if replace_dataset_id is not None:
        target_to_replace = db.query(Dataset).filter(
            Dataset.id == replace_dataset_id,
            Dataset.workspace_id == workspace.id,
            Dataset.owner_id == current_user.id
        ).first()
        if not target_to_replace:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Target dataset for replacement not found or access denied."
            )

    storage = get_storage_service()
    temp_key = None
    committed_key = None
    old_key_to_clean = None

    try:
        # Stream upload into temporary storage via StorageService abstraction
        try:
            temp_key, file_size = storage.store_stream(
                file_obj=file.file,
                extension=extension,
                max_bytes=settings.MAX_UPLOAD_SIZE_BYTES
            )
        except ValueError as err:
            err_msg = str(err)
            if "empty" in err_msg.lower():
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=err_msg
                )
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=err_msg
            )

        # Enforce per-user total storage limit before committing staged upload
        from app.core.plans import enforce_limit
        current_used_bytes = int(
            db.query(func.coalesce(func.sum(Dataset.size_bytes), 0)).filter(Dataset.owner_id == current_user.id).scalar() or 0
        )
        replaced_bytes = int(target_to_replace.size_bytes or 0) if target_to_replace else 0
        projected_bytes = max(0, current_used_bytes - replaced_bytes) + int(file_size or 0)
        enforce_limit(current_user, "storage_bytes", used=projected_bytes, db=db)

        staged_path = storage.get_accessible_path(temp_key)

        # Content/signature validation
        if not validate_file_signature(staged_path, extension):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File content does not match the declared file extension or contains unsupported binary data."
            )

        # Parse and profile using the safe analytics pipeline
        try:
            df, _ = load_dataset_safe(staged_path, extension)
        except ValueError as parse_err:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=str(parse_err)
            )

        if df.empty or len(df.columns) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The uploaded file contains no readable columns or rows."
            )

        column_info = [
            {
                "name": str(col),
                "dtype": str(df[col].dtype)
            }
            for col in df.columns
        ]

        # Promote temporary file to permanent storage
        committed_key = storage.commit_file(temp_key)

        if target_to_replace:
            if target_to_replace.stored_path:
                old_key_to_clean = target_to_replace.stored_path

            target_to_replace.name = Path(original_filename).stem
            target_to_replace.original_filename = original_filename
            target_to_replace.stored_path = committed_key
            target_to_replace.file_type = extension.lstrip(".")
            target_to_replace.size_bytes = file_size
            target_to_replace.row_count = len(df)
            target_to_replace.column_count = len(df.columns)
            target_to_replace.columns = column_info
            dataset = target_to_replace
        else:
            dataset = Dataset(
                name=Path(original_filename).stem,
                original_filename=original_filename,
                stored_path=committed_key,
                file_type=extension.lstrip("."),
                size_bytes=file_size,
                row_count=len(df),
                column_count=len(df.columns),
                columns=column_info,
                workspace_id=workspace.id,
                owner_id=current_user.id
            )
            db.add(dataset)

        db.commit()
        db.refresh(dataset)

        if target_to_replace:
            try:
                if old_key_to_clean:
                    old_abs = storage.get_accessible_path(old_key_to_clean)
                    invalidate_loaded_df_cache(str(old_abs))
            except Exception:
                pass
            invalidate_dataset_cache(dataset.id)
            invalidate_dataset_exploration_cache(dataset.id)

        # Clean up old file only after DB transaction is committed
        if old_key_to_clean and old_key_to_clean != committed_key:
            storage.delete_file(old_key_to_clean)

        # Warm the initial profile cache in the background for instant first open
        try:
            committed_abs = storage.get_accessible_path(committed_key)
            background_tasks.add_task(
                _warm_upload_caches,
                dataset.workspace_id,
                dataset.id,
                dataset.name,
                str(committed_abs),
                df.copy(),
            )
        except Exception:
            pass

        return dataset

    except HTTPException:
        # Cleanup on known failures
        if temp_key and storage.exists(temp_key):
            storage.delete_file(temp_key)
        if committed_key and storage.exists(committed_key):
            storage.delete_file(committed_key)
        db.rollback()
        raise

    except Exception as err:
        logger.error(f"Failed to process dataset upload: {err}", exc_info=True)
        if temp_key and storage.exists(temp_key):
            storage.delete_file(temp_key)
        if committed_key and storage.exists(committed_key):
            storage.delete_file(committed_key)
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to process the dataset. Please ensure the file is not corrupted and adheres to tabular formatting."
        )

    finally:
        file.file.close()


@router.post(
    "/sample/{workspace_id}",
    response_model=DatasetResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(RateLimitDependency(
            max_requests=settings.RATE_LIMIT_UPLOAD_MAX,
            window_seconds=settings.RATE_LIMIT_UPLOAD_WINDOW_SEC,
            key_prefix="dataset_upload"
        ))
    ],
)
def load_sample_dataset(
    workspace_id: int,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Loads the bundled Retail Orders sample dataset into the user's workspace in one click.
    Enforces verified email, workspace ownership, rate limits, and plan quotas cleanly.
    """
    require_verified_email(current_user)
    enforce_user_rate_limit(
        "upload",
        settings.RATE_LIMIT_UPLOAD_MAX,
        settings.RATE_LIMIT_UPLOAD_WINDOW_SEC,
        user_id=current_user.id,
    )
    workspace = get_verified_workspace(workspace_id, current_user, db)

    if not _SAMPLE_DATASET_FILE.is_file():
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Sample dataset bundle is unavailable on the server.",
        )

    existing_sample = (
        db.query(Dataset)
        .filter(
            Dataset.workspace_id == workspace.id,
            Dataset.owner_id == current_user.id,
            Dataset.original_filename == "retail_orders_sample.csv",
        )
        .first()
    )
    if existing_sample is not None:
        return existing_sample

    from app.core.plans import enforce_limit
    current_ds_count = int(
        db.query(Dataset).filter(Dataset.owner_id == current_user.id).count()
    )
    enforce_limit(current_user, "datasets", used=current_ds_count + 1, db=db)

    sample_size = int(_SAMPLE_DATASET_FILE.stat().st_size)
    current_used_bytes = int(
        db.query(func.coalesce(func.sum(Dataset.size_bytes), 0)).filter(Dataset.owner_id == current_user.id).scalar() or 0
    )
    enforce_limit(current_user, "storage_bytes", used=current_used_bytes + sample_size, db=db)

    storage = get_storage_service()
    temp_key = None
    committed_key = None
    try:
        with _SAMPLE_DATASET_FILE.open("rb") as src:
            temp_key, saved_size = storage.store_stream(
                file_obj=src,
                extension=".csv",
                max_bytes=max(sample_size + 1024, 1024 * 1024),
            )
        staged_path = storage.get_accessible_path(temp_key)
        df, _ = load_dataset_safe(staged_path, ".csv")
        committed_key = storage.commit_file(temp_key)

        dataset = Dataset(
            name="Retail Orders Sample",
            original_filename="retail_orders_sample.csv",
            stored_path=committed_key,
            file_type="csv",
            size_bytes=saved_size,
            row_count=len(df),
            column_count=len(df.columns),
            columns=[{"name": str(col), "dtype": str(df[col].dtype)} for col in df.columns],
            workspace_id=workspace.id,
            owner_id=current_user.id,
        )
        db.add(dataset)
        db.commit()
        db.refresh(dataset)

        try:
            committed_abs = storage.get_accessible_path(committed_key)
            background_tasks.add_task(
                _warm_upload_caches,
                dataset.workspace_id,
                dataset.id,
                dataset.name,
                str(committed_abs),
                df.copy(),
            )
        except Exception:
            pass

        return dataset
    except HTTPException:
        if temp_key and storage.exists(temp_key):
            storage.delete_file(temp_key)
        if committed_key and storage.exists(committed_key):
            storage.delete_file(committed_key)
        db.rollback()
        raise
    except Exception as err:
        logger.error(f"Failed to load sample dataset: {err}", exc_info=True)
        if temp_key and storage.exists(temp_key):
            storage.delete_file(temp_key)
        if committed_key and storage.exists(committed_key):
            storage.delete_file(committed_key)
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Unable to load the sample dataset right now.",
        )


@router.get("/", response_model=List[DatasetResponse])
def get_datasets(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns all datasets owned by the current authenticated user with stable identities.
    """
    datasets = (
        db.query(Dataset)
        .filter(Dataset.owner_id == current_user.id)
        .order_by(Dataset.id.desc())
        .all()
    )
    return datasets


@router.get("/{dataset_id}/profile")
def get_dataset_profile(
    dataset_id: int,
    refresh: bool = False,
    background: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Generates dataset profiling analytics for an authorized dataset.
    Large files (or background=true) run asynchronously and return live progress until ready.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        if refresh:
            invalidate_dataset_cache(dataset_id)
        file_path = storage.get_accessible_path(dataset.stored_path)

        cached_profile, hit_latency = get_cached_analytics(dataset.workspace_id, dataset.id, file_path, "profile")
        if cached_profile is not None:
            return {
                **cached_profile,
                "status": "ready",
                "progress": 100,
                "stage": "Profile ready",
                "_cached": True,
                "_latency_ms": hit_latency
            }

        is_large = (
            background
            or int(dataset.row_count or 0) >= _LARGE_DATASET_ROWS
            or int(dataset.size_bytes or 0) >= _LARGE_DATASET_BYTES
        )
        if is_large:
            job = get_profile_job_status(dataset.workspace_id, dataset.id)
            stale_or_missing = (
                not job
                or job.get("status") not in ("pending", "running")
                or (time.time() - float(job.get("updated_at") or 0)) > 180
            )
            if stale_or_missing:
                job = set_profile_job_status(
                    dataset.workspace_id,
                    dataset.id,
                    "running",
                    10,
                    "Queued background statistical profiling...",
                )
                with _PROFILE_THREADS_LOCK:
                    existing_t = _ACTIVE_PROFILE_THREADS.get(dataset.id)
                    if existing_t is None or not existing_t.is_alive():
                        worker = _threading.Thread(
                            target=_run_background_profile_worker,
                            args=(
                                dataset.workspace_id,
                                dataset.id,
                                dataset.name,
                                str(file_path),
                                dataset.file_type,
                            ),
                            daemon=True,
                        )
                        _ACTIVE_PROFILE_THREADS[dataset.id] = worker
                        worker.start()
            return {
                "dataset_id": dataset.id,
                "dataset_name": dataset.name,
                "status": job.get("status", "running"),
                "progress": int(job.get("progress", 10)),
                "stage": job.get("stage", "Profiling dataset..."),
                "_cached": False,
                "_background": True,
            }

        start_time = time.perf_counter()
        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id)
        profile = profile_dataset(df)

        result = {
            "dataset_id": dataset.id,
            "dataset_name": dataset.name,
            **profile
        }
        set_cached_analytics(dataset.workspace_id, dataset.id, file_path, "profile", result)
        set_profile_job_status(dataset.workspace_id, dataset.id, "ready", 100, "Profile ready")
        return {
            **result,
            "status": "ready",
            "progress": 100,
            "stage": "Profile ready",
            "_cached": False,
            "_latency_ms": round((time.perf_counter() - start_time) * 1000, 2)
        }

    except FileNotFoundError:
        logger.error(f"Stored dataset file not found for dataset ID {dataset_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage."
        )
    except Exception as err:
        logger.error(f"Error profiling dataset ID {dataset_id}: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to generate profile for this dataset."
        )


@router.get("/{dataset_id}/advanced-eda")
def get_advanced_eda(
    dataset_id: int,
    refresh: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Generates advanced exploratory data analysis for an authorized dataset.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        if refresh:
            invalidate_dataset_cache(dataset_id)
        file_path = storage.get_accessible_path(dataset.stored_path)

        # Check multi-tenant persistent analytics cache
        cached_res, hit_latency = get_cached_analytics(dataset.workspace_id, dataset.id, file_path, "advanced_eda")
        if cached_res is not None:
            return {
                **cached_res,
                "_cached": True,
                "_latency_ms": hit_latency
            }

        start_time = time.perf_counter()
        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id)
        analytics = generate_advanced_eda(df)
        understanding = get_complete_dataset_understanding(df)
        analytics["dataset_understanding"] = understanding

        result = {
            "dataset_id": dataset.id,
            "dataset_name": dataset.name,
            "advanced_eda": analytics,
            "understanding": understanding
        }
        set_cached_analytics(dataset.workspace_id, dataset.id, file_path, "advanced_eda", result)
        calc_latency = round((time.perf_counter() - start_time) * 1000, 2)

        return {
            **result,
            "_cached": False,
            "_latency_ms": calc_latency
        }

    except FileNotFoundError:
        logger.error(f"Stored dataset file not found for dataset ID {dataset_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage."
        )
    except Exception as err:
        logger.error(f"Error generating advanced EDA for dataset ID {dataset_id}: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to generate advanced exploratory analytics."
        )


@router.get("/{dataset_id}/understanding")
def get_dataset_understanding_endpoint(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns complete dataset domain classification, analytical capabilities,
    and prioritized visualization recommendations.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        file_path = storage.get_accessible_path(dataset.stored_path)
        cached_und, _ = get_cached_analytics(dataset.workspace_id, dataset.id, file_path, "understanding")
        if cached_und is not None:
            return cached_und

        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id)
        understanding = get_complete_dataset_understanding(df)
        set_cached_analytics(dataset.workspace_id, dataset.id, file_path, "understanding", understanding)
        return understanding
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage."
        )
    except Exception as err:
        logger.error(f"Error analyzing dataset understanding for ID {dataset_id}: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to generate dataset intelligence."
        )


@router.post(
    "/{dataset_id}/explore/query",
    response_model=ExploreQueryResponse,
    dependencies=[Depends(RateLimitDependency(max_requests=60, window_seconds=60))]
)
def query_dataset_exploration(
    dataset_id: int,
    request: ExploreQueryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Executes universal dataset-driven interactive queries (scatter, trend, group_comparison, cross_tab)
    using deterministic Pandas operations with strict tenant validation.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        file_path = storage.get_accessible_path(dataset.stored_path)
        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id)
        return execute_exploration_query(df, request, dataset_id=dataset_id)
    except FileNotFoundError:
        logger.error(f"Stored dataset file not found for dataset ID {dataset_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage."
        )
    except ValueError as ve:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as err:
        logger.error(f"Error querying exploration for dataset ID {dataset_id}: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="An error occurred while computing the requested exploration query."
        )


@router.get("/{dataset_id}/insights", response_model=DatasetInsightsResponse)
def get_dataset_insights(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Generates automated, dataset-agnostic statistical insights for an authorized dataset.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()

    try:
        file_path = storage.get_accessible_path(dataset.stored_path)

        cached_insights, _ = get_cached_analytics(dataset.workspace_id, dataset.id, file_path, "insights")
        if cached_insights is not None:
            return cached_insights

        df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id)
        insights_res = generate_statistical_insights(
            df=df,
            dataset_name=dataset.name,
            dataset_id=dataset.id
        )
        set_cached_analytics(
            dataset.workspace_id,
            dataset.id,
            file_path,
            "insights",
            insights_res.model_dump() if hasattr(insights_res, "model_dump") else insights_res,
        )
        return insights_res

    except FileNotFoundError:
        logger.error(f"Stored dataset file not found for dataset ID {dataset_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage."
        )
    except Exception as err:
        logger.error(f"Error generating statistical insights for dataset ID {dataset_id}: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to generate statistical insights for this dataset."
        )


def _get_dataset_ai_intelligence_core(
    dataset_id: int,
    current_user: User,
    db: Session
) -> AIIntelligenceResponse:
    require_verified_email(current_user)
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()
    start_time = time.perf_counter()

    # 1. Caching Check (workspace + schema + overrides + content signature)
    overrides = load_dataset_overrides(dataset.id)
    file_path = storage.get_accessible_path(dataset.stored_path)
    from app.analytics.intelligence.cache import _canonical_hash, _compute_file_signature
    cache_key = generate_dataset_cache_key(
        dataset_id=dataset.id,
        row_count=dataset.row_count,
        col_count=dataset.column_count,
        size_bytes=dataset.size_bytes,
        model=settings.GEMINI_MODEL,
        prompt_version="v2",
        workspace_id=int(dataset.workspace_id or 0),
        schema_sig=_canonical_hash(dataset.columns or [], 12),
        overrides_sig=_canonical_hash(overrides, 12),
        content_sig=_compute_file_signature(str(file_path), size_bytes=int(dataset.size_bytes or 0)),
    )
    cached_data = get_cached_ai_intelligence(cache_key)
    if cached_data:
        cached_resp = AIIntelligenceResponse(**cached_data)
        cached_resp.is_cached = True
        return cached_resp

    # 2. Per-User Rate Limit Check
    allowed, current_count = check_user_ai_rate_limit(current_user.id, db)
    if not allowed:
        usage_log = AIUsageLog(
            user_id=current_user.id,
            workspace_id=dataset.workspace_id,
            dataset_id=dataset.id,
            model=settings.GEMINI_MODEL,
            status="rate_limited",
            failure_category="user_rate_limit_exceeded",
            execution_time_ms=0.0
        )
        db.add(usage_log)
        db.commit()
        return AIIntelligenceResponse(
            dataset_id=dataset.id,
            dataset_name=dataset.name,
            status="rate_limited",
            model_used=settings.GEMINI_MODEL,
            is_cached=False,
            execution_time_ms=0.0,
            fallback_message=f"Hourly AI analysis quota reached ({current_count}/{settings.AI_REQUESTS_PER_USER_PER_HOUR}). Please wait before submitting more requests."
        )

    # 3. Load Dataset (with overrides) & Generate D1 Deterministic Insights
    df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id, overrides=overrides)
    insights_response = generate_statistical_insights(
        df=df,
        dataset_name=dataset.name,
        dataset_id=dataset.id
    )

    # 4. Privacy-First Evidence Preparation
    compact_evidence, valid_ids = build_compact_evidence_payload(insights_response)

    # 5. Multi-Provider AI Intelligence Routing (Groq -> OpenRouter -> Gemini)
    router_svc = get_provider_router()
    normalized_resp = router_svc.generate_ai_intelligence(
        compact_evidence=compact_evidence,
        valid_insight_ids=valid_ids,
        db=db
    )

    payload = normalized_resp.payload
    usage = normalized_resp.usage
    ai_status = normalized_resp.status
    failure_cat = normalized_resp.failure_category
    provider_used = normalized_resp.provider
    model_used = normalized_resp.model
    fallback_used = normalized_resp.fallback_used

    elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

    # 6. Usage Tracking in Database
    in_tokens = usage.get("input_tokens")
    out_tokens = usage.get("output_tokens")
    tot_tokens = usage.get("total_tokens")

    usage_log = AIUsageLog(
        user_id=current_user.id,
        workspace_id=dataset.workspace_id,
        dataset_id=dataset.id,
        provider=provider_used or "unknown",
        model=model_used or "unknown",
        fallback_used=fallback_used,
        input_tokens=in_tokens,
        output_tokens=out_tokens,
        total_tokens=tot_tokens,
        status=ai_status,
        failure_category=failure_cat,
        execution_time_ms=elapsed_ms
    )
    db.add(usage_log)
    db.commit()

    # 7. Construct Response
    if ai_status == "success" and payload is not None:
        response_obj = AIIntelligenceResponse(
            dataset_id=dataset.id,
            dataset_name=dataset.name,
            status="success",
            model_used=model_used,
            provider_used=provider_used,
            fallback_used=fallback_used,
            is_cached=False,
            execution_time_ms=elapsed_ms,
            executive_summary=payload.executive_summary,
            insight_explanations=payload.insight_explanations,
            anomaly_explanations=payload.anomaly_explanations,
            actionable_recommendations=payload.actionable_recommendations,
            usage=usage
        )
        # Store in cache
        set_cached_ai_intelligence(cache_key, response_obj.model_dump())
        return response_obj
    else:
        fallback_msg = (
            "AI intelligence service is currently unavailable or disabled. "
            "Verified Python statistical insights remain fully operational."
        )
        if failure_cat:
            fallback_msg += f" (Diagnostics: {failure_cat})"

        return AIIntelligenceResponse(
            dataset_id=dataset.id,
            dataset_name=dataset.name,
            status=ai_status or "fallback",
            model_used=model_used,
            provider_used=provider_used,
            fallback_used=fallback_used,
            is_cached=False,
            execution_time_ms=elapsed_ms,
            fallback_message=fallback_msg
        )


@router.get("/{dataset_id}/ai-insights", response_model=AIIntelligenceResponse)
def get_dataset_ai_insights(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Consolidated endpoint returning full Gemini AI intelligence (summary, explanations, anomalies, recommendations).
    """
    try:
        return _get_dataset_ai_intelligence_core(dataset_id, current_user, db)
    except FileNotFoundError:
        logger.error(f"Dataset file not found for dataset ID {dataset_id}")
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The underlying dataset file is not available on storage."
        )
    except HTTPException:
        raise
    except Exception as err:
        logger.error(f"Error generating AI intelligence for dataset ID {dataset_id}: {err}", exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unable to generate AI intelligence for this dataset."
        )


@router.get("/{dataset_id}/ai-summary", response_model=Optional[ExecutiveSummary])
def get_dataset_ai_summary(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns AI Executive Summary for an authorized dataset.
    """
    ai_resp = _get_dataset_ai_intelligence_core(dataset_id, current_user, db)
    return ai_resp.executive_summary


@router.get("/{dataset_id}/ai-explanations", response_model=List[InsightExplanation])
def get_dataset_ai_explanations(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns plain-language business explanations for verified statistical insights.
    """
    ai_resp = _get_dataset_ai_intelligence_core(dataset_id, current_user, db)
    return ai_resp.insight_explanations


@router.get("/{dataset_id}/overrides")
def get_dataset_overrides_endpoint(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """Returns persisted per-dataset overrides (headers, renames, missing tokens, roles, sheet)."""
    dataset = get_verified_dataset(dataset_id, current_user, db)
    return {
        "dataset_id": dataset.id,
        "overrides": load_dataset_overrides(dataset.id)
    }


@router.patch("/{dataset_id}/overrides")
def update_dataset_overrides_endpoint(
    dataset_id: int,
    patch: Dict[str, Any],
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Persists per-dataset overrides (use_first_row_as_header, column_renames, missing_tokens,
    role_overrides, selected_sheet, header_banner_dismissed), invalidates caches,
    and returns the freshly re-computed dataset profile.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    allowed_keys = {
        "use_first_row_as_header",
        "column_renames",
        "missing_tokens",
        "role_overrides",
        "selected_sheet",
        "header_banner_dismissed",
    }
    clean_patch = {k: v for k, v in (patch or {}).items() if k in allowed_keys}
    saved = save_dataset_overrides(dataset.id, clean_patch)

    # Invalidate all caches for this dataset
    storage = get_storage_service()
    file_path = storage.get_accessible_path(dataset.stored_path)
    invalidate_loaded_df_cache(str(file_path))
    invalidate_dataset_cache(dataset.id)
    invalidate_dataset_exploration_cache(dataset.id)

    df, _ = load_dataset_safe(file_path, dataset.file_type, dataset_id=dataset.id, overrides=saved)
    profile = profile_dataset(df)

    # Keep Dataset row/column metadata synchronized if header or sheet changed
    dataset.row_count = profile["overview"]["total_rows"]
    dataset.column_count = profile["overview"]["total_columns"]
    dataset.columns = [c["column"] for c in profile["columns"]]
    db.commit()

    return {
        "dataset_id": dataset.id,
        "dataset_name": dataset.name,
        "overrides": saved,
        **profile
    }


@router.get("/{dataset_id}/ai-recommendations", response_model=List[ActionableRecommendation])
def get_dataset_ai_recommendations(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Returns evidence-grounded analytical and operational recommendations.
    """
    ai_resp = _get_dataset_ai_intelligence_core(dataset_id, current_user, db)
    return ai_resp.actionable_recommendations


@router.delete("/{dataset_id}", status_code=status.HTTP_200_OK)
def delete_dataset(
    dataset_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Safely deletes a dataset record using a transactionally consistent outbox cleanup mechanism:
    1. Collects all associated prediction models and enqueues ArtifactCleanupTask records.
    2. Deletes the dataset record within the database transaction.
    3. Commits the transaction (if DB commit fails, no files are deleted and no tasks exist).
    4. Performs best-effort physical unlinking; any failed/delayed unlinks are retried by worker.
    """
    dataset = get_verified_dataset(dataset_id, current_user, db)
    storage = get_storage_service()
    stored_path = dataset.stored_path
    workspace_id = dataset.workspace_id

    # 1. Transactionally enqueue cleanup tasks for all associated prediction model artifacts
    models = db.query(PredictionModel).filter(PredictionModel.dataset_id == dataset.id).all()
    cleanup_tasks: List[ArtifactCleanupTask] = []
    for m in models:
        task = ArtifactCleanupTask(
            id=str(uuid.uuid4()),
            workspace_id=workspace_id,
            artifact_storage_key=m.artifact_storage_key,
            status="PENDING",
            retry_count=0
        )
        db.add(task)
        cleanup_tasks.append(task)

    # 2. Delete dataset from DB (cascades to prediction jobs and models)
    db.delete(dataset)
    db.commit()

    # Invalidate exploration query and analytics cache for this dataset
    invalidate_dataset_cache(dataset_id)

    # 3. Post-commit best-effort physical unlinking
    if stored_path:
        try:
            storage.delete_file(stored_path)
        except Exception as e:
            logger.warning(f"Failed to delete stored dataset file '{stored_path}': {e}")

    for task in cleanup_tasks:
        success = PredictionArtifactService.delete_model_artifact(
            storage_key=task.artifact_storage_key,
            expected_workspace_id=task.workspace_id
        )
        if success:
            task.status = "COMPLETED"
            task.completed_at = func.now()
        else:
            task.retry_count += 1
            task.last_error = "Initial physical unlink failed; queued for background retry."

    db.commit()

    return {"detail": f"Dataset {dataset_id} deleted successfully."}
