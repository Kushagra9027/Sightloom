from sqlalchemy.orm import sessionmaker
import hashlib
import logging
import threading
import time
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Set, Tuple
from fastapi import HTTPException, status
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import ElasticNet, Lasso, LogisticRegression, Ridge
from sklearn.preprocessing import LabelEncoder
from sqlalchemy import text
from sqlalchemy.orm import Session
from sqlalchemy.sql import func
from statsmodels.tsa.holtwinters import ExponentialSmoothing

import lightgbm as lgb

from app.analytics.prediction.feasibility import PredictionFeasibilityEngine
from app.analytics.prediction.model_selector import train_and_select_best_model
from app.analytics.prediction.preprocessing import create_prediction_preprocessor
from app.analytics.prediction.time_series import _build_lag_and_calendar_features
from app.analytics.prediction.training_utils import (
    DEFAULT_MAX_DEPTH,
    DEFAULT_N_ESTIMATORS,
    DEFAULT_RANDOM_STATE,
)
from app.analytics.profiling import load_dataset_safe
from app.api.deps import get_verified_dataset
from app.core.database import SessionLocal
from app.models.dataset import Dataset
from app.models.prediction import (
    ArtifactCleanupTask,
    PredictionJob,
    PredictionModel,
)
from app.models.user import User
from app.schemas.prediction import (
    CreatePredictionJobRequest,
    ModelSelectionSummary,
    PredictionInferenceRequest,
    PredictionInferenceResponse,
    PredictionIntervalsResponse,
    PredictionJobResponse,
    PredictionJobResultsResponse,
    PredictionJobStatus,
    PredictionObjective,
)
from app.services.prediction_artifact_service import (
    PredictionArtifactService,
    PredictionModelContainer,
)
from app.services.storage import get_storage_service

logger = logging.getLogger(__name__)

MAX_CONCURRENT_JOBS_PER_WORKSPACE = 3
MAX_INFERENCE_ROWS = 1000
MAX_FORECAST_HORIZON = 100
DEFAULT_LEASE_DURATION_SECONDS = 300  # 5 minutes lease per heartbeat


class JobCancelledException(Exception):
    """Raised when a job is cooperatively cancelled during execution."""
    pass


def _compute_dataset_fingerprint(df: pd.DataFrame) -> str:
    fingerprint_raw = f"{len(df)}_{len(df.columns)}_{sorted(list(df.columns))}"
    return hashlib.sha256(fingerprint_raw.encode("utf-8")).hexdigest()


def fit_selected_model_on_full_data(
    objective: PredictionObjective,
    df: pd.DataFrame,
    target_column: str,
    features: List[str],
    selected_model_name: str,
    time_column: Optional[str] = None,
    seasonality: int = 1,
    random_state: int = DEFAULT_RANDOM_STATE
) -> Tuple[Any, Any, Optional[LabelEncoder], List[str], List[str], Optional[List[float]], List[str]]:
    """
    Fits the winning model and leakage-safe preprocessor on the complete bounded dataset.
    This refit is strictly for generating the production inference artifact.
    It does NOT mutate or leak into the out-of-sample validation metrics.
    """
    if objective == PredictionObjective.REGRESSION:
        clean_df = df.dropna(subset=[target_column]).copy()
        y_raw = pd.to_numeric(clean_df[target_column], errors="coerce").values
        valid_mask = np.isfinite(y_raw)
        clean_df = clean_df.iloc[valid_mask].copy()
        y = y_raw[valid_mask]

        if len(clean_df) < 5:
            raise ValueError(f"Insufficient valid observations ({len(clean_df)}) to fit final regression model.")

        numeric_features = [c for c in features if c in clean_df.columns and pd.api.types.is_numeric_dtype(clean_df[c])]
        categorical_features = [c for c in features if c in clean_df.columns and c not in numeric_features]
        final_features = numeric_features + categorical_features

        preprocessor = create_prediction_preprocessor(numeric_features, categorical_features)
        X_proc = preprocessor.fit_transform(clean_df[final_features])

        if "Ridge" in selected_model_name:
            estimator = Ridge(alpha=1.0, random_state=random_state)
        elif "Lasso" in selected_model_name:
            estimator = Lasso(alpha=0.1, random_state=random_state)
        elif "ElasticNet" in selected_model_name:
            estimator = ElasticNet(alpha=0.1, l1_ratio=0.5, random_state=random_state)
        elif "Random Forest" in selected_model_name:
            estimator = RandomForestRegressor(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                n_jobs=1
            )
        elif "LightGBM" in selected_model_name:
            estimator = lgb.LGBMRegressor(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                verbose=-1,
                n_jobs=1
            )
        else:
            estimator = DummyRegressor(strategy="median")

        estimator.fit(X_proc, y)
        return preprocessor, estimator, None, numeric_features, categorical_features, None, final_features

    elif objective == PredictionObjective.CLASSIFICATION:
        clean_df = df.dropna(subset=[target_column]).copy()
        if len(clean_df) < 5:
            raise ValueError(f"Insufficient valid observations ({len(clean_df)}) to fit final classification model.")

        y_raw = clean_df[target_column].astype(str).values
        label_encoder = LabelEncoder()
        y = label_encoder.fit_transform(y_raw)

        numeric_features = [c for c in features if c in clean_df.columns and pd.api.types.is_numeric_dtype(clean_df[c])]
        categorical_features = [c for c in features if c in clean_df.columns and c not in numeric_features]
        final_features = numeric_features + categorical_features

        preprocessor = create_prediction_preprocessor(numeric_features, categorical_features)
        X_proc = preprocessor.fit_transform(clean_df[final_features])

        if "Logistic Regression" in selected_model_name:
            estimator = LogisticRegression(max_iter=1000, random_state=random_state, class_weight="balanced")
        elif "Random Forest" in selected_model_name:
            estimator = RandomForestClassifier(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                class_weight="balanced",
                n_jobs=1
            )
        elif "LightGBM" in selected_model_name:
            estimator = lgb.LGBMClassifier(
                n_estimators=DEFAULT_N_ESTIMATORS,
                max_depth=DEFAULT_MAX_DEPTH,
                random_state=random_state,
                class_weight="balanced",
                verbose=-1,
                n_jobs=1
            )
        else:
            estimator = DummyClassifier(strategy="most_frequent", random_state=random_state)

        estimator.fit(X_proc, y)
        return preprocessor, estimator, label_encoder, numeric_features, categorical_features, None, final_features

    elif objective == PredictionObjective.TIME_SERIES:
        # Guarantee strict chronological ordering
        clean_df = df.dropna(subset=[target_column]).copy()
        if time_column and time_column in clean_df.columns:
            clean_df = clean_df.sort_values(by=time_column)

        clean_s = pd.to_numeric(clean_df[target_column], errors="coerce").dropna()
        if len(clean_s) < 10:
            raise ValueError(f"Insufficient valid observations ({len(clean_s)}) for time-series model fitting.")

        history_values = [float(v) for v in clean_s.values]

        if "Holt-Winters" in selected_model_name or "Exponential Smoothing" in selected_model_name:
            trend = "add" if len(clean_s) >= 10 else None
            seasonal = "add" if seasonality >= 2 and len(clean_s) >= 2 * seasonality else None
            try:
                estimator = ExponentialSmoothing(
                    clean_s.values,
                    trend=trend,
                    seasonal=seasonal,
                    seasonal_periods=seasonality if seasonal else None
                ).fit()
            except Exception as e:
                logger.warning(f"ExponentialSmoothing fitting failed ({e}), falling back to level-only model")
                estimator = ExponentialSmoothing(clean_s.values).fit()
            return None, estimator, None, [], [], history_values, []

        elif "Random Forest" in selected_model_name or "LightGBM" in selected_model_name:
            dt_series = None
            if time_column and time_column in clean_df.columns:
                dt_series = clean_df.loc[clean_s.index, time_column]
            df_lags, _ = _build_lag_and_calendar_features(clean_s, dt_series=dt_series, max_lags=7)
            valid_idx = df_lags.dropna().index
            X_lags = df_lags.loc[valid_idx]
            y_lags = clean_s.loc[valid_idx]

            if "LightGBM" in selected_model_name:
                estimator = lgb.LGBMRegressor(
                    n_estimators=DEFAULT_N_ESTIMATORS,
                    max_depth=DEFAULT_MAX_DEPTH,
                    random_state=random_state,
                    verbose=-1,
                    n_jobs=1
                )
            else:
                estimator = RandomForestRegressor(
                    n_estimators=DEFAULT_N_ESTIMATORS,
                    max_depth=DEFAULT_MAX_DEPTH,
                    random_state=random_state,
                    n_jobs=1
                )
            estimator.fit(X_lags, y_lags)
            return None, estimator, None, list(X_lags.columns), [], history_values, list(X_lags.columns)

        else:
            # Baseline (Last Value / Seasonal Naive)
            return None, None, None, [], [], history_values, []
    else:
        raise ValueError(f"Unsupported prediction objective: {objective}")


class HeartbeatRenewer:
    """
    Background daemon thread that periodically renews worker leases during model training.
    Prevents a healthy but slow training job from being incorrectly reclaimed.
    Automatically halts if lease ownership is lost or when training completes.
    """
    def __init__(
        self,
        job_id: str,
        worker_id: str,
        db_factory: Any,
        interval_seconds: float = 10.0,
        lease_duration_seconds: int = DEFAULT_LEASE_DURATION_SECONDS,
        execution_token: Optional[str] = None
    ):
        self.job_id = job_id
        self.worker_id = worker_id
        self.db_factory = db_factory
        self.interval = interval_seconds
        self.lease_duration = lease_duration_seconds
        self.execution_token = execution_token
        self._stop_event = threading.Event()
        self._lease_lost_event = threading.Event()
        self._thread = threading.Thread(
            target=self._run_loop,
            daemon=True,
            name=f"HeartbeatRenewer-{job_id[:8]}"
        )

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread.is_alive():
            self._thread.join(timeout=2.0)

    @property
    def has_lost_lease(self) -> bool:
        return self._lease_lost_event.is_set()

    def _run_loop(self) -> None:
        while not self._stop_event.wait(self.interval):
            db = self.db_factory()
            try:
                renewed = PredictionJobService.update_job_heartbeat(
                    job_id=self.job_id,
                    db=db,
                    worker_id=self.worker_id,
                    lease_duration_seconds=self.lease_duration,
                    execution_token=self.execution_token
                )
                if not renewed:
                    logger.warning(f"Heartbeat renewal failed for {self.job_id}. Worker {self.worker_id} lost lease or token.")
                    self._lease_lost_event.set()
                    break
            except Exception as e:
                logger.warning(f"Error during heartbeat renewal for {self.job_id}: {e}")
            finally:
                db.close()


class PredictionJobService:
    """
    Hardened orchestration service for prediction training jobs, durable queueing,
    cryptographic model persistence, lifecycle management, and secure inference.
    """

    @classmethod
    def _check_cancellation(
        cls,
        job_id: str,
        db: Session,
        worker_id: Optional[str] = None,
        execution_token: Optional[str] = None
    ) -> None:
        """
        Cooperative cancellation and lease ownership check against the database.
        Verifies active status, worker identity, and execution token fencing.
        Raises JobCancelledException if the job has been cancelled or reclaimed by another worker.
        """
        row = db.query(
            PredictionJob.status,
            PredictionJob.worker_id,
            PredictionJob.execution_token
        ).filter(PredictionJob.id == job_id).first()
        if not row:
            raise JobCancelledException(f"Job {job_id} not found in database.")
        job_status, current_worker, current_token = row
        if job_status == PredictionJobStatus.CANCELLED.value:
            raise JobCancelledException(f"Prediction job {job_id} was cancelled by user request.")
        if worker_id is not None and current_worker is not None and current_worker != worker_id:
            raise JobCancelledException(f"Prediction job {job_id} lease was reclaimed by {current_worker}.")
        if execution_token is not None and current_token is not None and current_token != execution_token:
            raise JobCancelledException(f"Prediction job {job_id} execution token changed ({current_token} != {execution_token}).")

    @classmethod
    def create_prediction_job(
        cls,
        dataset_id: int,
        user: User,
        request: CreatePredictionJobRequest,
        db: Session
    ) -> PredictionJob:
        """
        Validates dataset, verifies target column, checks concurrent quotas,
        and enqueues a persistent PredictionJob record.
        """
        # 1. Multi-tenant authorization
        dataset: Dataset = get_verified_dataset(dataset_id, user, db)

        # 2. Check column existence
        if dataset.columns:
            dataset_cols = [c.get("name") if isinstance(c, dict) else str(c) for c in dataset.columns]
            if request.target_column not in dataset_cols:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Target column '{request.target_column}' does not exist in dataset."
                )
            if request.time_column and request.time_column not in dataset_cols:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Time column '{request.time_column}' does not exist in dataset."
                )

        # 3. Check active jobs quota per workspace
        active_jobs_count = db.query(PredictionJob).filter(
            PredictionJob.workspace_id == dataset.workspace_id,
            PredictionJob.status.in_([PredictionJobStatus.QUEUED.value, PredictionJobStatus.RUNNING.value])
        ).count()

        if active_jobs_count >= MAX_CONCURRENT_JOBS_PER_WORKSPACE:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Maximum concurrent prediction jobs ({MAX_CONCURRENT_JOBS_PER_WORKSPACE}) reached for this workspace. Please wait for running jobs to finish."
            )

        # 4. Create PredictionJob record with retry configuration
        job = PredictionJob(
            id=str(uuid.uuid4()),
            user_id=user.id,
            workspace_id=dataset.workspace_id,
            dataset_id=dataset.id,
            objective=request.objective.value,
            target_column=request.target_column,
            time_column=request.time_column,
            feature_config={"features": request.features or []},
            model_config_data={
                "horizon": request.horizon,
                "seasonality": request.seasonality or 1,
                "n_splits": request.n_splits or 5
            },
            status=PredictionJobStatus.QUEUED.value,
            progress_stage="queued",
            progress_pct=0,
            retry_count=0,
            max_retries=1
        )

        db.add(job)
        db.commit()
        db.refresh(job)

        return job

    @classmethod
    def claim_next_queued_job(
        cls,
        worker_id: str,
        db: Session,
        lease_duration_seconds: int = DEFAULT_LEASE_DURATION_SECONDS
    ) -> Optional[PredictionJob]:
        """
        Atomically claims the next QUEUED job from the database-backed queue.
        Guarantees that multiple concurrent workers cannot claim the same job.
        Compatible with PostgreSQL and SQLite.
        """
        now = datetime.now(timezone.utc)
        lease_expires = datetime.fromtimestamp(now.timestamp() + lease_duration_seconds, tz=timezone.utc)

        # Database dialect check
        is_postgres = db.bind is not None and "postgresql" in str(db.bind.dialect.name).lower()

        if is_postgres:
            # PostgreSQL atomic claim with FOR UPDATE SKIP LOCKED
            token_suffix = uuid.uuid4().hex[:8]
            sql = text("""
                WITH next_job AS (
                    SELECT id FROM prediction_jobs
                    WHERE status = 'QUEUED'
                    ORDER BY created_at ASC
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED
                )
                UPDATE prediction_jobs
                SET status = 'RUNNING',
                    worker_id = :worker_id,
                    execution_token = 'att' || prediction_jobs.retry_count || '_' || :token_suffix,
                    started_at = :now,
                    heartbeat_at = :now,
                    lease_expires_at = :lease_expires,
                    progress_stage = 'validating',
                    progress_pct = 10
                FROM next_job
                WHERE prediction_jobs.id = next_job.id
                RETURNING prediction_jobs.id;
            """)
            result = db.execute(sql, {
                "worker_id": worker_id,
                "token_suffix": token_suffix,
                "now": now,
                "lease_expires": lease_expires
            }).first()
            if result:
                db.commit()
                return db.query(PredictionJob).filter(PredictionJob.id == result[0]).first()
            return None
        else:
            # SQLite / fallback atomic claim
            queued_job = db.query(PredictionJob).filter(
                PredictionJob.status == PredictionJobStatus.QUEUED.value
            ).order_by(PredictionJob.created_at.asc()).first()

            if not queued_job:
                return None

            exec_token = f"att{queued_job.retry_count}_{uuid.uuid4().hex[:8]}"

            # Atomically attempt to claim this specific job
            rows_updated = db.query(PredictionJob).filter(
                PredictionJob.id == queued_job.id,
                PredictionJob.status == PredictionJobStatus.QUEUED.value
            ).update({
                PredictionJob.status: PredictionJobStatus.RUNNING.value,
                PredictionJob.worker_id: worker_id,
                PredictionJob.execution_token: exec_token,
                PredictionJob.started_at: now,
                PredictionJob.heartbeat_at: now,
                PredictionJob.lease_expires_at: lease_expires,
                PredictionJob.progress_stage: "validating",
                PredictionJob.progress_pct: 10
            })
            db.commit()
            if rows_updated > 0:
                db.refresh(queued_job)
                return queued_job
            return None

    @classmethod
    def update_job_heartbeat(
        cls,
        job_id: str,
        db: Session,
        stage: Optional[str] = None,
        pct: Optional[int] = None,
        lease_duration_seconds: int = DEFAULT_LEASE_DURATION_SECONDS,
        worker_id: Optional[str] = None,
        execution_token: Optional[str] = None
    ) -> bool:
        """
        Extends lease and updates heartbeat. Verifies job is still in RUNNING state
        and, if worker_id / execution_token are specified, owned by the given worker and attempt.
        Returns False if job was cancelled, reclaimed, or finished.
        """
        now = datetime.now(timezone.utc)
        lease_expires = datetime.fromtimestamp(now.timestamp() + lease_duration_seconds, tz=timezone.utc)

        update_fields: Dict[Any, Any] = {
            PredictionJob.heartbeat_at: now,
            PredictionJob.lease_expires_at: lease_expires
        }
        if stage is not None:
            update_fields[PredictionJob.progress_stage] = stage
        if pct is not None:
            update_fields[PredictionJob.progress_pct] = pct

        filter_args = [
            PredictionJob.id == job_id,
            PredictionJob.status == PredictionJobStatus.RUNNING.value
        ]
        if worker_id is not None:
            filter_args.append(PredictionJob.worker_id == worker_id)
        if execution_token is not None:
            filter_args.append(PredictionJob.execution_token == execution_token)

        rows = db.query(PredictionJob).filter(*filter_args).update(update_fields)
        db.commit()
        return rows > 0

    @classmethod
    def run_prediction_job(
        cls,
        job_id: str,
        db: Session,
        worker_id: Optional[str] = None,
        session_factory: Optional[Any] = None
    ) -> PredictionJob:
        """
        Executes model feasibility verification, cross-validation, artifact fitting,
        and persistence with cooperative cancellation checkpoints throughout.
        """
        job = db.query(PredictionJob).filter(PredictionJob.id == job_id).first()
        if not job:
            raise ValueError(f"Job {job_id} not found.")

        # If job is already in a terminal state, never run it
        if job.status in [PredictionJobStatus.COMPLETED.value, PredictionJobStatus.FAILED.value, PredictionJobStatus.CANCELLED.value]:
            logger.info(f"Job {job_id} is in terminal status '{job.status}'. Skipping.")
            return job

        w_id = worker_id or job.worker_id or f"worker-{uuid.uuid4().hex[:8]}"

        # If job was QUEUED, atomically claim it to RUNNING
        if job.status == PredictionJobStatus.QUEUED.value:
            now = datetime.now(timezone.utc)
            lease_expires = datetime.fromtimestamp(now.timestamp() + DEFAULT_LEASE_DURATION_SECONDS, tz=timezone.utc)
            exec_token = f"att{job.retry_count}_{uuid.uuid4().hex[:8]}"
            rows = db.query(PredictionJob).filter(
                PredictionJob.id == job_id,
                PredictionJob.status == PredictionJobStatus.QUEUED.value
            ).update({
                PredictionJob.status: PredictionJobStatus.RUNNING.value,
                PredictionJob.worker_id: w_id,
                PredictionJob.execution_token: exec_token,
                PredictionJob.started_at: now,
                PredictionJob.heartbeat_at: now,
                PredictionJob.lease_expires_at: lease_expires,
                PredictionJob.progress_stage: "validating",
                PredictionJob.progress_pct: 10
            })
            db.commit()
            if rows == 0:
                logger.info(f"Job {job_id} was claimed or cancelled by another worker.")
                return db.query(PredictionJob).filter(PredictionJob.id == job_id).first()
            db.refresh(job)
        else:
            exec_token = job.execution_token or f"att{job.retry_count}_{uuid.uuid4().hex[:8]}"
            if not job.execution_token:
                db.query(PredictionJob).filter(
                    PredictionJob.id == job_id,
                    PredictionJob.status == PredictionJobStatus.RUNNING.value
                ).update({
                    PredictionJob.execution_token: exec_token
                })
                db.commit()
                db.refresh(job)

        start_time = time.perf_counter()
        created_artifact_key: Optional[str] = None

        # Start background heartbeat renewer to keep lease active throughout long training runs
        factory = session_factory or (lambda: sessionmaker(bind=db.get_bind())())
        renewer = HeartbeatRenewer(
            job_id=job_id,
            worker_id=w_id,
            db_factory=factory,
            interval_seconds=15.0,
            lease_duration_seconds=DEFAULT_LEASE_DURATION_SECONDS,
            execution_token=exec_token
        )
        renewer.start()

        try:
            # Helper to check cancellation & lease validity
            def check_active():
                if renewer.has_lost_lease:
                    raise JobCancelledException(f"Job {job_id} lease was lost or reclaimed by another worker.")
                cls._check_cancellation(job_id, db, worker_id=w_id, execution_token=exec_token)

            # Checkpoint 1: Initial cancellation check
            check_active()

            # 2. Safe dataset loading
            dataset = db.query(Dataset).filter(Dataset.id == job.dataset_id).first()
            if not dataset:
                raise ValueError(f"Associated dataset {job.dataset_id} not found.")

            storage = get_storage_service()
            file_path = storage.get_accessible_path(dataset.stored_path)
            df, _ = load_dataset_safe(file_path, dataset.file_type)

            if job.target_column not in df.columns:
                raise ValueError(f"Target column '{job.target_column}' not found in dataset data.")

            objective_enum = PredictionObjective(job.objective)

            # Guarantee temporal chronological ordering for time-series datasets
            if objective_enum == PredictionObjective.TIME_SERIES and job.time_column and job.time_column in df.columns:
                df = df.sort_values(by=job.time_column).reset_index(drop=True)

            # Checkpoint 2: D5.2 Authoritative Feasibility Re-verification Gate
            check_active()
            feasibility_engine = PredictionFeasibilityEngine()
            feasibility_result = feasibility_engine.evaluate_dataset(
                df=df,
                dataset_id=dataset.id,
                dataset_name=dataset.name or dataset.original_filename,
                explicit_target=job.target_column
            )

            # Check track suitability
            track_name = f"{objective_enum.value}_feasibility"
            track_feat = getattr(feasibility_result, track_name, None)
            if not feasibility_result.is_prediction_suitable or (track_feat is not None and not track_feat.is_suitable):
                all_reasons = list(feasibility_result.unsupported_reasons)
                if track_feat and track_feat.rejection_reasons:
                    all_reasons.extend(track_feat.rejection_reasons)
                if not all_reasons:
                    all_reasons = ["Dataset failed prediction feasibility evaluation."]
                raise ValueError(f"Prediction track '{objective_enum.value}' is infeasible: {'; '.join(all_reasons)}")

            fingerprint = _compute_dataset_fingerprint(df)

            # Checkpoint 3: Before Training & Validation
            check_active()
            cls.update_job_heartbeat(job_id, db, stage="training_and_validation", pct=30, worker_id=w_id, execution_token=exec_token)

            explicit_features = job.feature_config.get("features") or None
            seasonality = job.model_config_data.get("seasonality", 1)
            horizon = job.model_config_data.get("horizon", 5)

            validation_summary: ModelSelectionSummary = train_and_select_best_model(
                df=df,
                target_col=job.target_column,
                objective=objective_enum,
                features=explicit_features,
                time_col=job.time_column,
                horizon=horizon,
                seasonality=seasonality
            )

            # Checkpoint 4: Before Refitting Full Dataset
            check_active()
            cls.update_job_heartbeat(job_id, db, stage="persisting_artifacts", pct=75, worker_id=w_id, execution_token=exec_token)

            (
                preprocessor,
                estimator,
                label_encoder,
                numeric_features,
                categorical_features,
                last_history_values,
                final_features
            ) = fit_selected_model_on_full_data(
                objective=objective_enum,
                df=df,
                target_column=job.target_column,
                features=validation_summary.features_used,
                selected_model_name=validation_summary.selected_model_name,
                time_column=job.time_column,
                seasonality=seasonality
            )

            # Checkpoint 5: Before Artifact Serialization (Atomic Ownership Check)
            check_active()

            model_id = str(uuid.uuid4())
            container = PredictionModelContainer(
                model_id=model_id,
                job_id=job.id,
                dataset_id=job.dataset_id,
                user_id=job.user_id,
                workspace_id=job.workspace_id,
                objective=objective_enum,
                target_column=job.target_column,
                features=final_features,
                numeric_features=numeric_features,
                categorical_features=categorical_features,
                preprocessor=preprocessor,
                estimator=estimator,
                model_name=validation_summary.selected_model_name,
                model_family=validation_summary.selected_model_family,
                label_encoder=label_encoder,
                uncertainty_diagnostics=validation_summary.uncertainty_diagnostics.model_dump()
                if validation_summary.uncertainty_diagnostics else None,
                last_history_values=last_history_values,
                seasonality=seasonality,
                time_column=job.time_column,
                execution_token=exec_token,
                attempt=job.retry_count
            )

            storage_key, checksum, signature, size_bytes = PredictionArtifactService.save_model_artifact(container)
            created_artifact_key = storage_key

            # Checkpoint 6: Before Model DB Commit (Atomic Ownership Check)
            check_active()

            winning_candidate = next(
                (c for c in validation_summary.candidate_evaluations if c.model_name == validation_summary.selected_model_name),
                validation_summary.candidate_evaluations[0]
            )
            primary_val = winning_candidate.aggregate_metrics.get(validation_summary.primary_metric_name)

            pred_model = PredictionModel(
                id=model_id,
                job_id=job.id,
                dataset_id=job.dataset_id,
                user_id=job.user_id,
                workspace_id=job.workspace_id,
                model_name=validation_summary.selected_model_name,
                model_version="1.0.0",
                model_family=validation_summary.selected_model_family,
                objective=job.objective,
                target_column=job.target_column,
                features=final_features,
                primary_metric_name=validation_summary.primary_metric_name,
                primary_metric_value=primary_val,
                validation_metrics=winning_candidate.aggregate_metrics,
                uncertainty_diagnostics=validation_summary.uncertainty_diagnostics.model_dump()
                if validation_summary.uncertainty_diagnostics else None,
                feature_importances=[f.model_dump() for f in validation_summary.feature_importances],
                artifact_storage_key=storage_key,
                artifact_checksum=checksum,
                artifact_signature=signature,
                artifact_size_bytes=size_bytes,
                preprocessing_metadata={
                    "numeric_features": numeric_features,
                    "categorical_features": categorical_features,
                    "final_features": final_features
                },
                dataset_fingerprint=fingerprint
            )
            db.add(pred_model)

            # Atomic completion transition (Guarantees no race with cancellation or worker reclaiming)
            elapsed = round(time.perf_counter() - start_time, 4)
            now_dt = datetime.now(timezone.utc)
            completion_filters = [
                PredictionJob.id == job_id,
                PredictionJob.status == PredictionJobStatus.RUNNING.value
            ]
            if w_id is not None:
                completion_filters.append(PredictionJob.worker_id == w_id)
            if exec_token is not None:
                completion_filters.append(PredictionJob.execution_token == exec_token)

            rows_completed = db.query(PredictionJob).filter(*completion_filters).update({
                PredictionJob.status: PredictionJobStatus.COMPLETED.value,
                PredictionJob.progress_stage: "completed",
                PredictionJob.progress_pct: 100,
                PredictionJob.completed_at: now_dt,
                PredictionJob.execution_duration_seconds: elapsed,
                PredictionJob.result_summary: validation_summary.model_dump()
            })

            if rows_completed == 0:
                # The job was cancelled or reclaimed while we were finalizing! Rollback and unlink attempt artifact.
                logger.warning(f"Job {job_id} status, lease, or execution token changed during finalization. Cleaning up attempt artifact {storage_key}.")
                db.rollback()
                PredictionArtifactService.delete_model_artifact(storage_key, expected_workspace_id=job.workspace_id)
                return db.query(PredictionJob).filter(PredictionJob.id == job_id).first()

            db.commit()
            db.refresh(job)
            return job

        except JobCancelledException:
            logger.info(f"Prediction job {job_id} cancelled or reclaimed cooperatively. Cleaning up partial artifacts.")
            if created_artifact_key:
                PredictionArtifactService.delete_model_artifact(created_artifact_key, expected_workspace_id=job.workspace_id)
            db.rollback()
            return db.query(PredictionJob).filter(PredictionJob.id == job_id).first()

        except Exception as e:
            logger.exception(f"Prediction job {job_id} failed: {e}")
            # Always roll back FIRST so PostgreSQL exits any aborted transaction state
            # before querying or deleting artifacts.
            db.rollback()
            if created_artifact_key:
                try:
                    ws_id = job.__dict__.get("workspace_id")
                    PredictionArtifactService.delete_model_artifact(created_artifact_key, expected_workspace_id=ws_id)
                except Exception as cleanup_err:
                    logger.warning(f"Failed to clean up artifact {created_artifact_key}: {cleanup_err}")

            # Atomic transition to FAILED: only if still in RUNNING status and owned by worker & execution token
            now_dt = datetime.now(timezone.utc)
            fail_filters = [
                PredictionJob.id == job_id,
                PredictionJob.status == PredictionJobStatus.RUNNING.value
            ]
            if w_id is not None:
                fail_filters.append(PredictionJob.worker_id == w_id)
            if exec_token is not None:
                fail_filters.append(PredictionJob.execution_token == exec_token)

            db.query(PredictionJob).filter(*fail_filters).update({
                PredictionJob.status: PredictionJobStatus.FAILED.value,
                PredictionJob.progress_stage: "failed",
                PredictionJob.error_message: str(e),
                PredictionJob.completed_at: now_dt,
                PredictionJob.execution_duration_seconds: round(time.perf_counter() - start_time, 4)
            })
            db.commit()
            return db.query(PredictionJob).filter(PredictionJob.id == job_id).first()
        finally:
            renewer.stop()

    @classmethod
    def list_jobs(
        cls,
        dataset_id: int,
        user: User,
        db: Session
    ) -> List[PredictionJob]:
        """
        Lists prediction jobs for a verified dataset, ordered by creation date descending.
        """
        dataset = get_verified_dataset(dataset_id, user, db)
        jobs = db.query(PredictionJob).filter(
            PredictionJob.dataset_id == dataset.id,
            PredictionJob.workspace_id == dataset.workspace_id
        ).order_by(PredictionJob.created_at.desc()).all()
        return jobs

    @classmethod
    def get_job(
        cls,
        dataset_id: int,
        job_id: str,
        user: User,
        db: Session
    ) -> PredictionJob:
        """
        Retrieves a single prediction job with verified dataset ownership.
        """
        dataset = get_verified_dataset(dataset_id, user, db)
        job = db.query(PredictionJob).filter(
            PredictionJob.id == job_id,
            PredictionJob.dataset_id == dataset.id,
            PredictionJob.workspace_id == dataset.workspace_id
        ).first()

        if not job:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Prediction job '{job_id}' not found."
            )
        return job

    @classmethod
    def get_job_results(
        cls,
        dataset_id: int,
        job_id: str,
        user: User,
        db: Session
    ) -> PredictionJobResultsResponse:
        """
        Retrieves comprehensive validation and model selection evaluation results.
        """
        job = cls.get_job(dataset_id, job_id, user, db)

        if job.status == PredictionJobStatus.FAILED.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Prediction job failed: {job.error_message}"
            )
        elif job.status in [PredictionJobStatus.QUEUED.value, PredictionJobStatus.RUNNING.value]:
            return PredictionJobResultsResponse(
                job_id=job.id,
                dataset_id=job.dataset_id,
                status=job.status,
                objective=PredictionObjective(job.objective),
                target_column=job.target_column,
                created_at=job.created_at.isoformat() if job.created_at else ""
            )

        model = db.query(PredictionModel).filter(
            PredictionModel.job_id == job.id
        ).order_by(PredictionModel.created_at.desc()).first()

        summary = job.result_summary or {}

        return PredictionJobResultsResponse(
            job_id=job.id,
            dataset_id=job.dataset_id,
            status=job.status,
            objective=PredictionObjective(job.objective),
            target_column=job.target_column,
            selected_model_name=model.model_name if model else summary.get("selected_model_name"),
            selected_model_family=model.model_family if model else summary.get("selected_model_family"),
            is_selected_better_than_baseline=summary.get("is_selected_better_than_baseline"),
            primary_metric_name=model.primary_metric_name if model else summary.get("primary_metric_name"),
            baseline_model_name=summary.get("baseline_model_name"),
            baseline_primary_metric_value=summary.get("baseline_primary_metric_value"),
            selection_rationale=summary.get("selection_rationale"),
            validation_summary=summary if summary else None,
            feature_importances=model.feature_importances or [] if model else [],
            uncertainty_diagnostics=model.uncertainty_diagnostics if model else None,
            execution_duration_seconds=job.execution_duration_seconds,
            created_at=job.created_at.isoformat() if job.created_at else "",
            completed_at=job.completed_at.isoformat() if job.completed_at else None
        )

    @classmethod
    def cancel_job(
        cls,
        dataset_id: int,
        job_id: str,
        user: User,
        db: Session
    ) -> PredictionJob:
        """
        Cancels a queued or currently executing prediction job atomically and idempotently.
        Terminal states (COMPLETED, FAILED) cannot be cancelled.
        """
        job = cls.get_job(dataset_id, job_id, user, db)

        # Idempotent return if already cancelled
        if job.status == PredictionJobStatus.CANCELLED.value:
            return job

        if job.status in [PredictionJobStatus.COMPLETED.value, PredictionJobStatus.FAILED.value]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot cancel prediction job: job is already in terminal state '{job.status}'."
            )

        # Atomic transition to CANCELLED
        now_dt = datetime.now(timezone.utc)
        rows_updated = db.query(PredictionJob).filter(
            PredictionJob.id == job_id,
            PredictionJob.status.in_([PredictionJobStatus.QUEUED.value, PredictionJobStatus.RUNNING.value])
        ).update({
            PredictionJob.status: PredictionJobStatus.CANCELLED.value,
            PredictionJob.progress_stage: "cancelled",
            PredictionJob.error_message: "Job cancelled by user request.",
            PredictionJob.completed_at: now_dt
        })
        db.commit()

        if rows_updated == 0:
            # Race condition check
            db.refresh(job)
            if job.status == PredictionJobStatus.CANCELLED.value:
                return job
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot cancel prediction job: job transitioned to terminal state '{job.status}'."
            )

        db.refresh(job)
        return job

    @classmethod
    def delete_job(
        cls,
        dataset_id: int,
        job_id: str,
        user: User,
        db: Session
    ) -> None:
        """
        Safely deletes a prediction job using a two-stage outbox cleanup pattern:
        1. Prevents deletion of active RUNNING jobs.
        2. Records cleanup tasks in `artifact_cleanup_tasks`.
        3. Deletes database records.
        4. Physically unlinks artifacts (or leaves cleanup tasks for retry).
        """
        job = cls.get_job(dataset_id, job_id, user, db)

        # Guard: Cannot delete an active RUNNING job
        if job.status == PredictionJobStatus.RUNNING.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cannot delete a prediction job currently in progress. Cancel the job first."
            )

        # 1. Collect artifacts to purge
        models = db.query(PredictionModel).filter(PredictionModel.job_id == job.id).all()
        cleanup_tasks: List[ArtifactCleanupTask] = []
        for m in models:
            task = ArtifactCleanupTask(
                id=str(uuid.uuid4()),
                workspace_id=job.workspace_id,
                artifact_storage_key=m.artifact_storage_key,
                status="PENDING",
                retry_count=0
            )
            db.add(task)
            cleanup_tasks.append(task)

        # 2. Delete database record (cascades to prediction_models)
        db.delete(job)
        db.commit()

        # 3. Best-effort immediate physical cleanup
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

    @classmethod
    def run_inference(
        cls,
        dataset_id: int,
        job_id: str,
        request: PredictionInferenceRequest,
        user: User,
        db: Session
    ) -> PredictionInferenceResponse:
        """
        Runs authenticated, bounded inference using the cryptographically verified model artifact.
        """
        dataset = get_verified_dataset(dataset_id, user, db)
        job = cls.get_job(dataset_id, job_id, user, db)

        if job.status != PredictionJobStatus.COMPLETED.value:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot run inference: job status is '{job.status}'. Expected 'COMPLETED'."
            )

        model = db.query(PredictionModel).filter(
            PredictionModel.job_id == job.id
        ).order_by(PredictionModel.created_at.desc()).first()

        if not model:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Trained model record not found for this prediction job."
            )

        # Strict pre-deserialization verification:
        # Validates workspace ownership, model_id, file SHA-256, and server-held HMAC signature.
        container = PredictionArtifactService.load_model_artifact(
            storage_key=model.artifact_storage_key,
            expected_model_id=model.id,
            expected_workspace_id=dataset.workspace_id,
            expected_dataset_id=dataset.id,
            expected_checksum=model.artifact_checksum,
            expected_signature=model.artifact_signature
        )

        objective_enum = PredictionObjective(job.objective)

        if objective_enum == PredictionObjective.TIME_SERIES:
            horizon = request.horizon or 5
            if horizon < 1:
                horizon = 1
            if horizon > MAX_FORECAST_HORIZON:
                horizon = MAX_FORECAST_HORIZON

            predictions, intervals_dict = container.forecast_time_series(horizon=horizon)
            return PredictionInferenceResponse(
                job_id=job.id,
                model_id=model.id,
                model_name=model.model_name,
                model_version=model.model_version,
                objective=objective_enum,
                predictions=predictions,
                prediction_intervals=PredictionIntervalsResponse(**intervals_dict),
                total_predictions=len(predictions)
            )

        else:
            # Tabular Regression or Classification
            if not request.inputs or len(request.inputs) == 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Input records are required for tabular inference."
                )

            if len(request.inputs) > MAX_INFERENCE_ROWS:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Inference batch exceeds maximum limit of {MAX_INFERENCE_ROWS} records."
                )

            df_inputs = pd.DataFrame(request.inputs)
            try:
                preds, probs, intervals_dict = container.predict_tabular(df_inputs=df_inputs)
            except ValueError as ve:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=str(ve)
                )

            intervals_resp = PredictionIntervalsResponse(**intervals_dict) if intervals_dict else None

            return PredictionInferenceResponse(
                job_id=job.id,
                model_id=model.id,
                model_name=model.model_name,
                model_version=model.model_version,
                objective=objective_enum,
                predictions=preds,
                probabilities=probs,
                prediction_intervals=intervals_resp,
                total_predictions=len(preds)
            )

    @classmethod
    def reclaim_or_fail_stale_jobs(
        cls,
        db: Session,
        lease_timeout_seconds: int = DEFAULT_LEASE_DURATION_SECONDS
    ) -> Tuple[int, int]:
        """
        Durable crash recovery:
        Identifies orphaned/crashed jobs whose leases have expired.
        - Reclaims to QUEUED if retry_count < max_retries.
        - Fails to FAILED if retries exceeded.
        Returns (reclaimed_count, failed_count).
        """
        now = datetime.now(timezone.utc)
        reclaimed_count = 0
        failed_count = 0

        stale_jobs = db.query(PredictionJob).filter(
            PredictionJob.status == PredictionJobStatus.RUNNING.value
        ).all()

        for job in stale_jobs:
            ref_dt = job.lease_expires_at or job.heartbeat_at or job.started_at
            is_expired = False
            if job.lease_expires_at:
                lease_exp = job.lease_expires_at
                if lease_exp.tzinfo is None:
                    lease_exp = lease_exp.replace(tzinfo=timezone.utc)
                is_expired = (now > lease_exp)
            elif ref_dt:
                ref_dt_utc = ref_dt if ref_dt.tzinfo is not None else ref_dt.replace(tzinfo=timezone.utc)
                age_sec = (now - ref_dt_utc).total_seconds()
                is_expired = (age_sec > lease_timeout_seconds)

            if is_expired:
                if job.retry_count < job.max_retries:
                    job.retry_count += 1
                    job.status = PredictionJobStatus.QUEUED.value
                    job.worker_id = None
                    job.execution_token = None
                    job.lease_expires_at = None
                    job.progress_stage = "queued"
                    job.error_message = f"Worker lease expired; re-queued for execution (attempt {job.retry_count + 1})."
                    reclaimed_count += 1
                else:
                    job.status = PredictionJobStatus.FAILED.value
                    job.progress_stage = "failed"
                    job.completed_at = now
                    job.error_message = "Worker lease expired and maximum retry attempts exceeded. Job marked as failed."
                    failed_count += 1

        if reclaimed_count > 0 or failed_count > 0:
            db.commit()
            logger.warning(f"Crash recovery: reclaimed {reclaimed_count} jobs, failed {failed_count} jobs.")

        return reclaimed_count, failed_count

    @classmethod
    def process_pending_cleanup_tasks(cls, db: Session, max_batch: int = 50) -> int:
        """
        Processes pending artifact cleanup tasks from the outbox table.
        """
        tasks = db.query(ArtifactCleanupTask).filter(
            ArtifactCleanupTask.status == "PENDING"
        ).order_by(ArtifactCleanupTask.created_at.asc()).limit(max_batch).all()

        processed_count = 0
        for task in tasks:
            success = PredictionArtifactService.delete_model_artifact(
                storage_key=task.artifact_storage_key,
                expected_workspace_id=task.workspace_id
            )
            if success:
                task.status = "COMPLETED"
                task.completed_at = func.now()
            else:
                task.retry_count += 1
                if task.retry_count >= 5:
                    task.status = "FAILED"
                    task.last_error = "Exceeded maximum retry attempts for physical unlink."
            processed_count += 1

        if processed_count > 0:
            db.commit()

        return processed_count

    @classmethod
    def reconcile_workspace_orphans(cls, workspace_id: int, db: Session, max_age_seconds: float = 300.0) -> List[str]:
        """
        Scans workspace artifact directory for orphan model files (files not tracked in prediction_models
        and not belonging to active running/queued jobs) and deletes them deterministically.
        """
        active_keys = {
            row[0] for row in db.query(PredictionModel.artifact_storage_key).filter(
                PredictionModel.workspace_id == workspace_id
            ).all() if row[0]
        }
        active_job_ids = {
            row[0] for row in db.query(PredictionJob.id).filter(
                PredictionJob.workspace_id == workspace_id,
                PredictionJob.status.in_([PredictionJobStatus.QUEUED.value, PredictionJobStatus.RUNNING.value])
            ).all() if row[0]
        }
        return PredictionArtifactService.reconcile_orphan_artifacts(
            workspace_id=workspace_id,
            known_active_storage_keys=active_keys,
            active_job_ids=active_job_ids
        )
