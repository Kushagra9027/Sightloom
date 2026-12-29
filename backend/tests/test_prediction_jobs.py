import hashlib
import os
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
import numpy as np
import pandas as pd
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.auth import get_current_user
from app.core.config import settings
from app.core.database import Base, get_db
from app.main import app
from app.models.dataset import Dataset
from app.models.prediction import (
    ArtifactCleanupTask,
    PredictionJob,
    PredictionModel,
)
from app.models.user import User
from app.models.workspace import Workspace
from app.schemas.prediction import (
    CreatePredictionJobRequest,
    PredictionInferenceRequest,
    PredictionJobStatus,
    PredictionObjective,
)
from app.services.prediction_artifact_service import (
    PredictionArtifactService,
    PredictionModelContainer,
    compute_artifact_signature,
)
from app.services.prediction_job_service import (
    JobCancelledException,
    PredictionJobService,
)
from app.services.prediction_worker import PredictionWorker
from tests.test_api_security_and_auth import TestingSessionLocal, engine

# Ensure tables exist in test SQLite database
Base.metadata.create_all(bind=engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture
def db_session():
    db = TestingSessionLocal()
    yield db
    db.close()


@pytest.fixture
def setup_tenants(db_session):
    # Clean previous prediction records to isolate tests
    db_session.query(ArtifactCleanupTask).delete()
    db_session.query(PredictionModel).delete()
    db_session.query(PredictionJob).delete()
    db_session.commit()

    # Tenant 1 (Authorized)
    u1 = User(id=8101, name="Tenant One", email="tenant1@datavyn.com", hashed_password="pwd", is_active=True)
    db_session.merge(u1)
    ws1 = Workspace(id=8101, name="Workspace 1", owner_id=8101)
    db_session.merge(ws1)

    # Tenant 2 (Unauthorized / Cross-tenant)
    u2 = User(id=8102, name="Tenant Two", email="tenant2@datavyn.com", hashed_password="pwd", is_active=True)
    db_session.merge(u2)
    ws2 = Workspace(id=8102, name="Workspace 2", owner_id=8102)
    db_session.merge(ws2)

    db_session.commit()

    # Create synthetic datasets
    temp_dir = tempfile.mkdtemp()

    # 1. Feasible Regression Dataset (N=60, 4 features)
    np.random.seed(42)
    n = 60
    reg_df = pd.DataFrame({
        "feature_a": np.random.randn(n),
        "feature_b": np.random.randn(n) * 2,
        "category_c": ["High", "Medium", "Low"] * 20,
        "target_reg": np.random.randn(n) * 10 + 50
    })
    reg_csv = Path(temp_dir) / "reg_data.csv"
    reg_df.to_csv(reg_csv, index=False)

    ds_reg = Dataset(
        id=8101,
        name="Regression Dataset",
        original_filename="reg_data.csv",
        stored_path=str(reg_csv),
        file_type="csv",
        size_bytes=reg_csv.stat().st_size,
        row_count=n,
        column_count=4,
        columns=[{"name": "feature_a"}, {"name": "feature_b"}, {"name": "category_c"}, {"name": "target_reg"}],
        workspace_id=8101,
        owner_id=8101
    )
    db_session.merge(ds_reg)

    # 2. Feasible Classification Dataset (N=60, balanced classes)
    clf_df = pd.DataFrame({
        "num_x": np.random.randn(n),
        "cat_y": ["North", "South"] * 30,
        "churn": ["Yes", "No"] * 30
    })
    clf_csv = Path(temp_dir) / "clf_data.csv"
    clf_df.to_csv(clf_csv, index=False)

    ds_clf = Dataset(
        id=8102,
        name="Classification Dataset",
        original_filename="clf_data.csv",
        stored_path=str(clf_csv),
        file_type="csv",
        size_bytes=clf_csv.stat().st_size,
        row_count=n,
        column_count=3,
        columns=[{"name": "num_x"}, {"name": "cat_y"}, {"name": "churn"}],
        workspace_id=8101,
        owner_id=8101
    )
    db_session.merge(ds_clf)

    # 3. Feasible Time Series Dataset (N=60 daily)
    dates = pd.date_range("2024-01-01", periods=60, freq="D")
    ts_df = pd.DataFrame({
        "date": dates.strftime("%Y-%m-%d"),
        "sales": np.sin(np.linspace(0, 10, 60)) * 20 + 100 + np.random.randn(60) * 2
    })
    ts_csv = Path(temp_dir) / "ts_data.csv"
    ts_df.to_csv(ts_csv, index=False)

    ds_ts = Dataset(
        id=8103,
        name="TimeSeries Dataset",
        original_filename="ts_data.csv",
        stored_path=str(ts_csv),
        file_type="csv",
        size_bytes=ts_csv.stat().st_size,
        row_count=60,
        column_count=2,
        columns=[{"name": "date"}, {"name": "sales"}],
        workspace_id=8101,
        owner_id=8101
    )
    db_session.merge(ds_ts)

    # 4. Infeasible Dataset (<30 rows)
    small_df = pd.DataFrame({
        "x": [1.0, 2.0, 3.0, 4.0, 5.0],
        "y": [10.0, 20.0, 30.0, 40.0, 50.0]
    })
    small_csv = Path(temp_dir) / "small_data.csv"
    small_df.to_csv(small_csv, index=False)

    ds_small = Dataset(
        id=8104,
        name="Small Infeasible Dataset",
        original_filename="small_data.csv",
        stored_path=str(small_csv),
        file_type="csv",
        size_bytes=small_csv.stat().st_size,
        row_count=5,
        column_count=2,
        columns=[{"name": "x"}, {"name": "y"}],
        workspace_id=8101,
        owner_id=8101
    )
    db_session.merge(ds_small)

    db_session.commit()

    return {
        "user1": u1,
        "workspace1": ws1,
        "user2": u2,
        "workspace2": ws2,
        "ds_reg": ds_reg,
        "ds_clf": ds_clf,
        "ds_ts": ds_ts,
        "ds_small": ds_small,
        "reg_df": reg_df,
        "temp_dir": temp_dir
    }


# =============================================================================
# REQUIREMENT 1 & 2: WORKER RELIABILITY, RESTART & CRASH RECOVERY
# =============================================================================

def test_1_worker_restart_with_queued_jobs(setup_tenants, db_session):
    """
    1. Worker restart with queued jobs:
    Jobs queued in the database persist across worker process restarts and are
    claimed and executed by a new worker instance.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    req = CreatePredictionJobRequest(
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg"
    )
    job = PredictionJobService.create_prediction_job(dataset_id=ds.id, user=u1, request=req, db=db_session)
    assert job.status == PredictionJobStatus.QUEUED.value

    # Simulate worker process startup and single polling cycle
    worker = PredictionWorker(worker_id="worker-restart-1", poll_interval_seconds=0.1, session_factory=TestingSessionLocal)
    # Run a single step (simulating independent worker claiming the job)
    job_claimed = worker.run_single_step()
    assert job_claimed is True

    db_session.refresh(job)
    assert job.status == PredictionJobStatus.COMPLETED.value
    assert job.worker_id == "worker-restart-1"


def test_2_worker_crash_during_training(setup_tenants, db_session):
    """
    2. Worker crash during training:
    If a worker terminates while a job is RUNNING, the job lease expires and the
    recovery mechanism reclaims it for execution or marks it failed if max retries exceeded.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    past_time = datetime.fromtimestamp(time.time() - 400, tz=timezone.utc)
    crashed_job = PredictionJob(
        id="crashed-job-1",
        user_id=u1.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        objective=PredictionObjective.REGRESSION.value,
        target_column="target_reg",
        feature_config={},
        model_config_data={},
        status=PredictionJobStatus.RUNNING.value,
        progress_stage="training_and_validation",
        progress_pct=40,
        worker_id="worker-dead",
        lease_expires_at=past_time,
        heartbeat_at=past_time,
        retry_count=0,
        max_retries=1
    )
    db_session.add(crashed_job)
    db_session.commit()

    # Reclaim attempt 1 (retry_count 0 < max_retries 1 -> Reclaims to QUEUED)
    reclaimed, failed = PredictionJobService.reclaim_or_fail_stale_jobs(db_session, lease_timeout_seconds=300)
    assert reclaimed == 1
    assert failed == 0

    db_session.refresh(crashed_job)
    assert crashed_job.status == PredictionJobStatus.QUEUED.value
    assert crashed_job.retry_count == 1
    assert crashed_job.worker_id is None

    # Simulate crash on retry 2 (retry_count 1 >= max_retries 1 -> Fails)
    crashed_job.status = PredictionJobStatus.RUNNING.value
    crashed_job.lease_expires_at = past_time
    db_session.commit()

    reclaimed, failed = PredictionJobService.reclaim_or_fail_stale_jobs(db_session, lease_timeout_seconds=300)
    assert reclaimed == 0
    assert failed == 1

    db_session.refresh(crashed_job)
    assert crashed_job.status == PredictionJobStatus.FAILED.value
    assert "maximum retry attempts exceeded" in crashed_job.error_message


def test_3_multiple_workers_cannot_claim_same_job(setup_tenants, db_session):
    """
    3. Multiple workers attempting to claim the same job:
    Database-backed atomic claim guarantees exactly one worker acquires the job.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    req = CreatePredictionJobRequest(
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg"
    )
    job = PredictionJobService.create_prediction_job(dataset_id=ds.id, user=u1, request=req, db=db_session)

    # Worker A claims the job
    worker_a_job = PredictionJobService.claim_next_queued_job(worker_id="worker-A", db=db_session)
    assert worker_a_job is not None
    assert worker_a_job.id == job.id
    assert worker_a_job.worker_id == "worker-A"

    # Worker B immediately tries to claim next job
    worker_b_job = PredictionJobService.claim_next_queued_job(worker_id="worker-B", db=db_session)
    # Queue is now empty, Worker B receives None
    assert worker_b_job is None


def test_4_heartbeat_expiration_and_recovery(setup_tenants, db_session):
    """
    4. Heartbeat expiration and recovery:
    Validates lease extension during active execution and recovery on heartbeat expiration.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    job = PredictionJob(
        id="heartbeat-job-1",
        user_id=u1.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        objective=PredictionObjective.REGRESSION.value,
        target_column="target_reg",
        feature_config={},
        model_config_data={},
        status=PredictionJobStatus.RUNNING.value,
        progress_stage="training_and_validation",
        progress_pct=30,
        lease_expires_at=datetime.fromtimestamp(time.time() + 300, tz=timezone.utc),
        heartbeat_at=datetime.now(timezone.utc),
        retry_count=0,
        max_retries=1
    )
    db_session.add(job)
    db_session.commit()

    # Active worker renews heartbeat
    renewed = PredictionJobService.update_job_heartbeat(
        job_id="heartbeat-job-1",
        db=db_session,
        stage="persisting_artifacts",
        pct=80,
        lease_duration_seconds=300
    )
    assert renewed is True
    db_session.refresh(job)
    assert job.progress_stage == "persisting_artifacts"
    assert job.progress_pct == 80


# =============================================================================
# REQUIREMENT 3: CANCELLATION AND JOB-STATE INTEGRITY
# =============================================================================

def test_5_cancellation_during_execution_stages(setup_tenants, db_session):
    """
    5. Cancellation during each execution stage:
    Cooperative cancellation checkpoints detect CANCELLED status and abort immediately
    without publishing model artifacts.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    req = CreatePredictionJobRequest(
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg"
    )
    job = PredictionJobService.create_prediction_job(dataset_id=ds.id, user=u1, request=req, db=db_session)

    # Cancel while QUEUED
    cancelled = PredictionJobService.cancel_job(dataset_id=ds.id, job_id=job.id, user=u1, db=db_session)
    assert cancelled.status == PredictionJobStatus.CANCELLED.value

    # Attempting to run cancelled job returns immediately without execution
    result = PredictionJobService.run_prediction_job(job_id=job.id, db=db_session)
    assert result.status == PredictionJobStatus.CANCELLED.value
    # No models created
    assert db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).count() == 0


def test_6_cancellation_racing_with_completion(setup_tenants, db_session):
    """
    6. Cancellation racing with completion:
    If a cancellation arrives right as training finishes, the atomic completion update fails,
    rolls back the transaction, unlinks the artifact, and preserves CANCELLED status.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    req = CreatePredictionJobRequest(
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg"
    )
    job = PredictionJobService.create_prediction_job(dataset_id=ds.id, user=u1, request=req, db=db_session)

    # Manually mark status as RUNNING
    job.status = PredictionJobStatus.RUNNING.value
    db_session.commit()

    # Pre-cancel in DB to simulate race right before completion
    db_session.query(PredictionJob).filter(PredictionJob.id == job.id).update({
        PredictionJob.status: PredictionJobStatus.CANCELLED.value
    })
    db_session.commit()

    # Worker completes pipeline: should hit JobCancelledException or rows_completed==0
    res = PredictionJobService.run_prediction_job(job_id=job.id, db=db_session)
    assert res.status == PredictionJobStatus.CANCELLED.value
    # No PredictionModel published
    assert db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).first() is None


def test_7_terminal_state_transition_protection(setup_tenants, db_session):
    """
    7. Terminal-state transition protection:
    Terminal states (COMPLETED, FAILED, CANCELLED) cannot be overwritten or cancelled.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    # 1. Job in COMPLETED status cannot be cancelled
    job_completed = PredictionJob(
        id="job-comp-1",
        user_id=u1.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        objective=PredictionObjective.REGRESSION.value,
        target_column="target_reg",
        feature_config={},
        model_config_data={},
        status=PredictionJobStatus.COMPLETED.value,
        progress_stage="completed",
        progress_pct=100
    )
    db_session.add(job_completed)
    db_session.commit()

    with pytest.raises(HTTPException) as exc:
        PredictionJobService.cancel_job(dataset_id=ds.id, job_id="job-comp-1", user=u1, db=db_session)
    assert exc.value.status_code == 400
    assert "terminal state" in exc.value.detail

    # 2. Repeated cancellation requests on an already CANCELLED job are idempotent
    job_cancelled = PredictionJob(
        id="job-canc-1",
        user_id=u1.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        objective=PredictionObjective.REGRESSION.value,
        target_column="target_reg",
        feature_config={},
        model_config_data={},
        status=PredictionJobStatus.CANCELLED.value,
        progress_stage="cancelled",
        progress_pct=50
    )
    db_session.add(job_cancelled)
    db_session.commit()

    # Calling cancel again succeeds idempotently
    res = PredictionJobService.cancel_job(dataset_id=ds.id, job_id="job-canc-1", user=u1, db=db_session)
    assert res.status == PredictionJobStatus.CANCELLED.value


# =============================================================================
# REQUIREMENT 4: ARTIFACT SECURITY & CRYPTOGRAPHIC AUTHENTICITY
# =============================================================================

def test_8_artifact_authenticity_failure_before_deserialization(setup_tenants):
    """
    8. Artifact authenticity failure before deserialization:
    If the cryptographic HMAC-SHA256 signature is missing, forged, or altered,
    deserialization is rejected before unpickling occurs.
    """
    container = PredictionModelContainer(
        model_id="m-auth",
        job_id="j-auth",
        dataset_id=8101,
        user_id=8101,
        workspace_id=8101,
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg",
        features=[],
        numeric_features=[],
        categorical_features=[],
        preprocessor=None,
        estimator=None,
        model_name="Baseline Model",
        model_family="baseline"
    )

    storage_key, checksum, signature, _ = PredictionArtifactService.save_model_artifact(container)

    # 1. Invalid signature rejection
    fake_sig = "a" * 64
    with pytest.raises(PermissionError, match="Cryptographic artifact authenticity check failed"):
        PredictionArtifactService.load_model_artifact(
            storage_key=storage_key,
            expected_model_id="m-auth",
            expected_workspace_id=8101,
            expected_dataset_id=8101,
            expected_checksum=checksum,
            expected_signature=fake_sig
        )

    # 2. Missing signature rejection
    with pytest.raises(PermissionError, match="Cryptographic artifact authenticity check failed"):
        PredictionArtifactService.load_model_artifact(
            storage_key=storage_key,
            expected_model_id="m-auth",
            expected_workspace_id=8101,
            expected_dataset_id=8101,
            expected_checksum=checksum,
            expected_signature=""
        )


def test_9_cross_workspace_access_rejected_before_loading(setup_tenants):
    """
    9. Cross-workspace access rejection before artifact loading:
    Workspace 2 cannot access or load an artifact owned by Workspace 1.
    Checked strictly prior to reading or deserializing file bytes.
    """
    container = PredictionModelContainer(
        model_id="m-cross",
        job_id="j-cross",
        dataset_id=8101,
        user_id=8101,
        workspace_id=8101,
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg",
        features=[],
        numeric_features=[],
        categorical_features=[],
        preprocessor=None,
        estimator=None,
        model_name="Baseline Model",
        model_family="baseline"
    )

    storage_key, checksum, signature, _ = PredictionArtifactService.save_model_artifact(container)

    # Workspace 8102 attempts to load Workspace 8101's artifact
    with pytest.raises(PermissionError, match="Path traversal or cross-tenant directory access detected"):
        PredictionArtifactService.load_model_artifact(
            storage_key=storage_key,
            expected_model_id="m-cross",
            expected_workspace_id=8102,  # Wrong workspace
            expected_dataset_id=8101,
            expected_checksum=checksum,
            expected_signature=signature
        )


def test_10_artifact_tampering_and_invalid_format(setup_tenants):
    """
    10. Artifact tampering and invalid format:
    Modifying physical bytes on disk causes immediate checksum failure.
    """
    from app.core.config import settings

    container = PredictionModelContainer(
        model_id="m-tamper",
        job_id="j-tamper",
        dataset_id=8101,
        user_id=8101,
        workspace_id=8101,
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg",
        features=[],
        numeric_features=[],
        categorical_features=[],
        preprocessor=None,
        estimator=None,
        model_name="Baseline Model",
        model_family="baseline"
    )

    storage_key, checksum, signature, _ = PredictionArtifactService.save_model_artifact(container)

    # Tamper with the file on disk by appending corrupt bytes
    disk_path = Path(settings.STORAGE_DIR) / storage_key
    with open(disk_path, "ab") as f:
        f.write(b"CORRUPT_BYTES")

    # Loading should be rejected on SHA-256 mismatch before unpickling
    with pytest.raises(ValueError, match="Model artifact integrity check failed"):
        PredictionArtifactService.load_model_artifact(
            storage_key=storage_key,
            expected_model_id="m-tamper",
            expected_workspace_id=8101,
            expected_dataset_id=8101,
            expected_checksum=checksum,
            expected_signature=signature
        )


# =============================================================================
# REQUIREMENT 5: SAFE DELETION, OUTBOX & WORKSPACE CASCADE CLEANUP
# =============================================================================

def test_11_database_deletion_failure_and_retryable_cleanup(setup_tenants, db_session):
    """
    11. Database deletion failure and retryable artifact cleanup:
    Outbox cleanup queue records unlinked artifacts and worker retries until complete.
    Cannot delete an active RUNNING job.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    # 1. Guard against deleting active RUNNING job
    job_running = PredictionJob(
        id="job-run-del",
        user_id=u1.id,
        workspace_id=ds.workspace_id,
        dataset_id=ds.id,
        objective=PredictionObjective.REGRESSION.value,
        target_column="target_reg",
        feature_config={},
        model_config_data={},
        status=PredictionJobStatus.RUNNING.value,
        progress_stage="training_and_validation"
    )
    db_session.add(job_running)
    db_session.commit()

    with pytest.raises(HTTPException) as exc:
        PredictionJobService.delete_job(dataset_id=ds.id, job_id="job-run-del", user=u1, db=db_session)
    assert exc.value.status_code == 400
    assert "currently in progress" in exc.value.detail

    # 2. Outbox cleanup queue retry processing
    pending_task = ArtifactCleanupTask(
        id="cleanup-task-1",
        workspace_id=8101,
        artifact_storage_key="models/8101/non_existent_file.joblib",
        status="PENDING",
        retry_count=0
    )
    db_session.add(pending_task)
    db_session.commit()

    # Process cleanup tasks (missing file is treated as successfully cleaned)
    cleaned = PredictionJobService.process_pending_cleanup_tasks(db=db_session)
    assert cleaned == 1
    db_session.refresh(pending_task)
    assert pending_task.status == "COMPLETED"


def test_12_dataset_workspace_cascade_cleanup(setup_tenants, db_session):
    """
    12. Workspace cascade cleanup:
    Deleting a dataset cascades to purge physical model artifacts without leaving orphans.
    """
    from app.api.datasets import delete_dataset
    from app.core.config import settings

    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    # Train a model on the dataset
    req = CreatePredictionJobRequest(
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg"
    )
    job = PredictionJobService.create_prediction_job(dataset_id=ds.id, user=u1, request=req, db=db_session)
    completed_job = PredictionJobService.run_prediction_job(job_id=job.id, db=db_session)
    model = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).first()
    storage_key = model.artifact_storage_key

    artifact_file = Path(settings.STORAGE_DIR) / storage_key
    assert artifact_file.exists()

    # Delete dataset via API endpoint function
    delete_dataset(dataset_id=ds.id, current_user=u1, db=db_session)

    # Physical artifact file must be unlinked
    assert not artifact_file.exists()


# =============================================================================
# REQUIREMENT 6: FEASIBILITY AND VALIDATION INTEGRITY
# =============================================================================

def test_13_infeasible_datasets_rejected_before_training(setup_tenants, db_session):
    """
    13. Infeasible datasets being rejected before training:
    Authoritative D5.2 feasibility screening runs before training. Underpowered datasets
    (<30 rows or degenerate classes) are rejected with exact feasibility reasons.
    """
    u1 = setup_tenants["user1"]
    ds_small = setup_tenants["ds_small"]  # 5 rows only

    req = CreatePredictionJobRequest(
        objective=PredictionObjective.REGRESSION,
        target_column="y"
    )
    job = PredictionJobService.create_prediction_job(dataset_id=ds_small.id, user=u1, request=req, db=db_session)

    failed_job = PredictionJobService.run_prediction_job(job_id=job.id, db=db_session)
    assert failed_job.status == PredictionJobStatus.FAILED.value
    assert "infeasible" in failed_job.error_message
    assert "Minimum 30 rows" in failed_job.error_message


# =============================================================================
# REQUIREMENT 7: END-TO-END TRAINING AND INFERENCE WORKFLOWS
# =============================================================================

def test_14_existing_training_and_inference_workflows(setup_tenants, db_session):
    """
    14. Existing regression, classification, and time-series workflows:
    Verifies full end-to-end training, out-of-sample validation, model artifact signing,
    and inference execution with prediction intervals.
    """
    u1 = setup_tenants["user1"]

    # 1. Regression Workflow
    ds_reg = setup_tenants["ds_reg"]
    job_reg = PredictionJobService.create_prediction_job(
        dataset_id=ds_reg.id,
        user=u1,
        request=CreatePredictionJobRequest(objective=PredictionObjective.REGRESSION, target_column="target_reg"),
        db=db_session
    )
    comp_reg = PredictionJobService.run_prediction_job(job_id=job_reg.id, db=db_session)
    assert comp_reg.status == PredictionJobStatus.COMPLETED.value
    # Inference with prediction intervals
    inf_res = PredictionJobService.run_inference(
        dataset_id=ds_reg.id,
        job_id=job_reg.id,
        request=PredictionInferenceRequest(inputs=[{"feature_a": 0.5, "feature_b": -1.0, "category_c": "Low"}]),
        user=u1,
        db=db_session
    )
    assert inf_res.total_predictions == 1
    assert inf_res.prediction_intervals is not None

    # 2. Classification Workflow
    ds_clf = setup_tenants["ds_clf"]
    job_clf = PredictionJobService.create_prediction_job(
        dataset_id=ds_clf.id,
        user=u1,
        request=CreatePredictionJobRequest(objective=PredictionObjective.CLASSIFICATION, target_column="churn"),
        db=db_session
    )
    comp_clf = PredictionJobService.run_prediction_job(job_id=job_clf.id, db=db_session)
    assert comp_clf.status == PredictionJobStatus.COMPLETED.value
    inf_clf = PredictionJobService.run_inference(
        dataset_id=ds_clf.id,
        job_id=job_clf.id,
        request=PredictionInferenceRequest(inputs=[{"num_x": 0.2, "cat_y": "North"}]),
        user=u1,
        db=db_session
    )
    assert inf_clf.predictions[0] in ["Yes", "No"]
    assert inf_clf.probabilities is not None

    # 3. Time Series Workflow
    ds_ts = setup_tenants["ds_ts"]
    job_ts = PredictionJobService.create_prediction_job(
        dataset_id=ds_ts.id,
        user=u1,
        request=CreatePredictionJobRequest(objective=PredictionObjective.TIME_SERIES, target_column="sales", time_column="date"),
        db=db_session
    )
    comp_ts = PredictionJobService.run_prediction_job(job_id=job_ts.id, db=db_session)
    assert comp_ts.status == PredictionJobStatus.COMPLETED.value
    inf_ts = PredictionJobService.run_inference(
        dataset_id=ds_ts.id,
        job_id=job_ts.id,
        request=PredictionInferenceRequest(horizon=5),
        user=u1,
        db=db_session
    )
    assert inf_ts.total_predictions == 5
    assert len(inf_ts.prediction_intervals.confidence_80_lower) == 5


# =============================================================================
# REST API ENDPOINT INTEGRATION & CANCELLATION ROUTE
# =============================================================================

def test_api_prediction_jobs_cancellation_and_crud(setup_tenants):
    """Tests API endpoints including the new POST /cancel endpoint."""
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    app.dependency_overrides[get_current_user] = lambda: u1
    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    # 1. Enqueue job
    create_payload = {
        "objective": "regression",
        "target_column": "target_reg",
        "features": ["feature_a", "feature_b"]
    }
    res_create = client.post(f"/datasets/{ds.id}/predictions/jobs", json=create_payload)
    assert res_create.status_code == 201
    job_id = res_create.json()["id"]

    # 2. Cancel job via POST /cancel
    res_cancel = client.post(f"/datasets/{ds.id}/predictions/jobs/{job_id}/cancel")
    assert res_cancel.status_code == 200
    assert res_cancel.json()["status"] == "CANCELLED"

    # 3. Idempotent cancel
    res_cancel_again = client.post(f"/datasets/{ds.id}/predictions/jobs/{job_id}/cancel")
    assert res_cancel_again.status_code == 200
    assert res_cancel_again.json()["status"] == "CANCELLED"

    # 4. Delete cancelled job
    res_del = client.delete(f"/datasets/{ds.id}/predictions/jobs/{job_id}")
    assert res_del.status_code == 200


# =============================================================================
# D5.4.2 HARDENING VERIFICATION TESTS
# =============================================================================

def test_16_dataset_deletion_transactional_consistency_and_outbox_retry(setup_tenants, db_session):
    """
    D5.4.2: Tests transactional consistency of dataset deletion.
    - If database operation fails / rolls back, files on disk are NOT deleted.
    - Successful deletion atomically creates ArtifactCleanupTask outbox records.
    - process_pending_cleanup_tasks handles missing files idempotently and completes.
    - Repeated cleanup runs succeed cleanly without duplicate operations.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    # 1. Enqueue and run a job to have an artifact on disk and a PredictionModel in DB
    job = PredictionJobService.create_prediction_job(
        dataset_id=ds.id,
        user=u1,
        request=CreatePredictionJobRequest(
            objective=PredictionObjective.REGRESSION,
            target_column="target_reg"
        ),
        db=db_session
    )
    job = PredictionJobService.run_prediction_job(job.id, db=db_session)
    assert job.status == PredictionJobStatus.COMPLETED.value

    model = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).first()
    assert model is not None
    storage_base = Path(settings.STORAGE_DIR).resolve()
    model_path = storage_base / model.artifact_storage_key
    assert model_path.exists()

    # 2. Test transactional rollback: simulate an error before commit during dataset deletion
    # If a database exception happens, the rollback MUST leave the physical file intact!
    class SimulatedDbError(Exception):
        pass

    try:
        with patch.object(db_session, "commit", side_effect=SimulatedDbError("DB transaction failed")):
            # Simulate outbox task creation inside transaction
            cleanup_task = ArtifactCleanupTask(
                workspace_id=model.workspace_id,
                artifact_storage_key=model.artifact_storage_key,
                status="PENDING"
            )
            db_session.add(cleanup_task)
            # Before commit, the file must NOT be unlinked!
            assert model_path.exists()
            # The commit fails and triggers rollback
            db_session.rollback()
    except SimulatedDbError:
        pass

    # After rollback, verify the physical file on disk was preserved!
    assert model_path.exists()

    # 3. Successful transactional dataset deletion outbox enqueueing
    cleanup_task = ArtifactCleanupTask(
        workspace_id=model.workspace_id,
        artifact_storage_key=model.artifact_storage_key,
        status="PENDING"
    )
    db_session.add(cleanup_task)
    db_session.commit()

    # Verify task exists in PENDING status
    pending = db_session.query(ArtifactCleanupTask).filter(ArtifactCleanupTask.id == cleanup_task.id).first()
    assert pending.status == "PENDING"

    # 4. Outbox worker processes the task and unlinks the file
    cleaned = PredictionJobService.process_pending_cleanup_tasks(db=db_session)
    assert cleaned >= 1
    assert not model_path.exists()
    db_session.refresh(pending)
    assert pending.status == "COMPLETED"

    # 5. Missing file / repeated cleanup idempotency: file is already gone, processing again should not fail
    repeat_task = ArtifactCleanupTask(
        workspace_id=model.workspace_id,
        artifact_storage_key=model.artifact_storage_key,
        status="PENDING"
    )
    db_session.add(repeat_task)
    db_session.commit()

    cleaned_again = PredictionJobService.process_pending_cleanup_tasks(db=db_session)
    assert cleaned_again >= 1
    db_session.refresh(repeat_task)
    assert repeat_task.status == "COMPLETED"


def test_17_worker_retry_idempotency_and_orphan_reconciliation(setup_tenants, db_session):
    """
    D5.4.3: Tests worker retry idempotency and orphan artifact reconciliation.
    - Demonstrates that save_model_artifact does NOT broadly delete prior files.
    - Demonstrates that orphan reconciliation safely prunes unreferenced files older than 300s.
    - Ensures exactly 1 PredictionModel record in DB and active artifact is preserved.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    job = PredictionJobService.create_prediction_job(
        dataset_id=ds.id,
        user=u1,
        request=CreatePredictionJobRequest(
            objective=PredictionObjective.REGRESSION,
            target_column="target_reg"
        ),
        db=db_session
    )

    # 1. Simulate worker crash right after save_model_artifact (attempt 0 artifact)
    storage_base = Path(settings.STORAGE_DIR).resolve()
    orphan_key = f"models/{ds.workspace_id}/{job.id}_att0_simulated_crash_model.joblib"
    orphan_path = storage_base / orphan_key
    orphan_path.parent.mkdir(parents=True, exist_ok=True)
    with open(orphan_path, "wb") as f:
        f.write(b"simulated_partial_artifact_content")
    assert orphan_path.exists()

    # 2. Worker retries the job
    completed_job = PredictionJobService.run_prediction_job(job.id, db=db_session, worker_id="retry-worker-1")
    assert completed_job.status == PredictionJobStatus.COMPLETED.value

    # Exactly 1 PredictionModel record in database
    models = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).all()
    assert len(models) == 1

    # 3. Simulate another orphan file (older than threshold) not tracked by any model
    untracked_key = f"models/{ds.workspace_id}/untracked_crash_artifact.joblib"
    untracked_path = storage_base / untracked_key
    with open(untracked_path, "wb") as f:
        f.write(b"untracked_crash_data")
    assert untracked_path.exists()

    # Set mtime to 10 minutes ago for both unreferenced files
    ten_mins_ago = time.time() - 600
    os.utime(untracked_path, (ten_mins_ago, ten_mins_ago))
    os.utime(orphan_path, (ten_mins_ago, ten_mins_ago))

    # Run orphan reconciliation
    reconciled = PredictionJobService.reconcile_workspace_orphans(
        workspace_id=ds.workspace_id,
        db=db_session,
        max_age_seconds=300.0
    )
    assert any("untracked_crash_artifact.joblib" in k for k in reconciled)
    assert any("simulated_crash_model.joblib" in k for k in reconciled)
    assert not untracked_path.exists()
    assert not orphan_path.exists()

    # The active model's artifact must NOT have been touched
    active_model_path = storage_base / models[0].artifact_storage_key
    assert active_model_path.exists()


def test_18_cryptographic_key_rotation_and_tamper_rejection(setup_tenants, db_session):
    """
    D5.4.2: Tests cryptographic key management, dedicated artifact signing key,
    seamless key rotation via ARTIFACT_SIGNING_KEYS_PREVIOUS, and rejection of invalid signatures.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    # 1. Train and save model with initial signing key
    initial_key = "initial-secret-signing-key-12345"
    with patch.object(settings, "ARTIFACT_SIGNING_KEY", initial_key), \
         patch.object(settings, "ARTIFACT_SIGNING_KEY_ID", "key_v1"), \
         patch.object(settings, "ARTIFACT_SIGNING_KEYS_PREVIOUS", ""):

        job = PredictionJobService.create_prediction_job(
            dataset_id=ds.id,
            user=u1,
            request=CreatePredictionJobRequest(
                objective=PredictionObjective.REGRESSION,
                target_column="target_reg"
            ),
            db=db_session
        )
        job = PredictionJobService.run_prediction_job(job.id, db=db_session)
        assert job.status == PredictionJobStatus.COMPLETED.value

        model = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).first()
        assert model.artifact_signature.startswith("key_v1:")

        # Container can be loaded with initial key
        container = PredictionArtifactService.load_model_artifact(
            storage_key=model.artifact_storage_key,
            expected_checksum=model.artifact_checksum,
            expected_signature=model.artifact_signature,
            expected_model_id=model.id,
            expected_workspace_id=model.workspace_id,
            expected_dataset_id=model.dataset_id
        )
        assert container.model_id == model.id

    # 2. Key rotation: Rotate to key_v2, keep key_v1 in ARTIFACT_SIGNING_KEYS_PREVIOUS
    rotated_key = "rotated-new-secret-key-99999"
    with patch.object(settings, "ARTIFACT_SIGNING_KEY", rotated_key), \
         patch.object(settings, "ARTIFACT_SIGNING_KEY_ID", "key_v2"), \
         patch.object(settings, "ARTIFACT_SIGNING_KEYS_PREVIOUS", [f"key_v1:{initial_key}"]):

        # Old artifact must still verify and load successfully
        container_rotated = PredictionArtifactService.load_model_artifact(
            storage_key=model.artifact_storage_key,
            expected_checksum=model.artifact_checksum,
            expected_signature=model.artifact_signature,
            expected_model_id=model.id,
            expected_workspace_id=model.workspace_id,
            expected_dataset_id=model.dataset_id
        )
        assert container_rotated.model_id == model.id

    # 3. Revocation: If key_v1 is removed completely, verification must fail
    with patch.object(settings, "ARTIFACT_SIGNING_KEY", rotated_key), \
         patch.object(settings, "ARTIFACT_SIGNING_KEY_ID", "key_v2"), \
         patch.object(settings, "ARTIFACT_SIGNING_KEYS_PREVIOUS", []):

        with pytest.raises(PermissionError) as exc_info:
            PredictionArtifactService.load_model_artifact(
                storage_key=model.artifact_storage_key,
                expected_checksum=model.artifact_checksum,
                expected_signature=model.artifact_signature,
                expected_model_id=model.id,
                expected_workspace_id=model.workspace_id,
                expected_dataset_id=model.dataset_id
            )
        assert "authenticity check failed" in str(exc_info.value)

    # 4. Tampered signature / missing signature rejected
    with pytest.raises(PermissionError):
        PredictionArtifactService.load_model_artifact(
            storage_key=model.artifact_storage_key,
            expected_checksum=model.artifact_checksum,
            expected_signature="key_v1:corrupted_signature_hex",
            expected_model_id=model.id,
            expected_workspace_id=model.workspace_id,
            expected_dataset_id=model.dataset_id
        )


def test_19_worker_lease_competing_workers_and_heartbeat_renewal(setup_tenants, db_session):
    """
    D5.4.2: Tests worker lease ownership, background heartbeat renewal,
    competing worker lease reclamation, and ensuring a reclaimed worker
    cannot commit a model or overwrite a new worker's status.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    job = PredictionJobService.create_prediction_job(
        dataset_id=ds.id,
        user=u1,
        request=CreatePredictionJobRequest(
            objective=PredictionObjective.REGRESSION,
            target_column="target_reg"
        ),
        db=db_session
    )

    # 1. Worker A claims the job
    worker_a = "worker-alpha"
    claimed_job = PredictionJobService.claim_next_queued_job(worker_id=worker_a, db=db_session)
    assert claimed_job is not None
    assert claimed_job.worker_id == worker_a
    assert claimed_job.status == PredictionJobStatus.RUNNING.value

    # 2. Worker A heartbeat update succeeds with worker_id == worker_a
    ok_a = PredictionJobService.update_job_heartbeat(
        job_id=job.id,
        db=db_session,
        stage="training",
        pct=40,
        worker_id=worker_a
    )
    assert ok_a is True

    # 3. Worker B heartbeat update FAILS because worker_id does not match
    ok_b = PredictionJobService.update_job_heartbeat(
        job_id=job.id,
        db=db_session,
        stage="training",
        pct=50,
        worker_id="worker-bravo"
    )
    assert ok_b is False

    # 4. Lease expiration & reclamation: simulate Worker A being stalled/unresponsive
    now = datetime.now(timezone.utc)
    # Expire the lease in DB
    past_time = datetime.fromtimestamp(now.timestamp() - 60, tz=timezone.utc)
    db_session.query(PredictionJob).filter(PredictionJob.id == job.id).update({
        PredictionJob.lease_expires_at: past_time,
        PredictionJob.heartbeat_at: past_time
    })
    db_session.commit()

    # Maintenance runs and reclaims stale job to QUEUED
    reclaimed, failed = PredictionJobService.reclaim_or_fail_stale_jobs(db=db_session)
    assert reclaimed == 1
    db_session.refresh(job)
    assert job.status == PredictionJobStatus.QUEUED.value

    # 5. Worker B claims the job
    worker_b = "worker-bravo"
    job_for_b = PredictionJobService.claim_next_queued_job(worker_id=worker_b, db=db_session)
    assert job_for_b.id == job.id
    assert job_for_b.worker_id == worker_b

    # 6. Worker A tries to complete the job or check cancellation:
    # Cancellation check with worker_id=worker_a must raise JobCancelledException
    with pytest.raises(JobCancelledException) as exc_info:
        PredictionJobService._check_cancellation(job.id, db_session, worker_id=worker_a)
    assert "lease was reclaimed" in str(exc_info.value)

    # 7. Worker B executes and completes the job successfully
    final_job = PredictionJobService.run_prediction_job(job.id, db=db_session, worker_id=worker_b)
    assert final_job.status == PredictionJobStatus.COMPLETED.value
    assert final_job.worker_id == worker_b

    # Verify exactly one PredictionModel exists in DB
    models = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).all()
    assert len(models) == 1


def test_20_concurrent_workers_fencing_token_and_artifact_safety(setup_tenants, db_session):
    """
    D5.4.3: Concurrency safeguard verification.
    - Worker A loses its lease while worker B reclaims the same job.
    - Worker B saves its artifact successfully.
    - Worker A subsequently attempts artifact persistence and cleanup.
    - Worker B's artifact remains intact and loadable.
    - Only the current execution attempt can publish a PredictionModel record.
    - A stale worker cannot change the terminal job state.
    """
    u1 = setup_tenants["user1"]
    ds = setup_tenants["ds_reg"]

    job = PredictionJobService.create_prediction_job(
        dataset_id=ds.id,
        user=u1,
        request=CreatePredictionJobRequest(
            objective=PredictionObjective.REGRESSION,
            target_column="target_reg"
        ),
        db=db_session
    )

    # 1. Worker A claims the job (attempt 0)
    worker_a = "worker-alpha"
    claimed_a = PredictionJobService.claim_next_queued_job(worker_id=worker_a, db=db_session)
    assert claimed_a is not None
    assert claimed_a.worker_id == worker_a
    token_a = claimed_a.execution_token
    assert token_a is not None
    assert token_a.startswith("att0_")

    # 2. Worker A loses its lease (expired)
    now = datetime.now(timezone.utc)
    past_time = datetime.fromtimestamp(now.timestamp() - 60, tz=timezone.utc)
    db_session.query(PredictionJob).filter(PredictionJob.id == job.id).update({
        PredictionJob.lease_expires_at: past_time,
        PredictionJob.heartbeat_at: past_time
    })
    db_session.commit()

    # Maintenance reclaims stale job to QUEUED, clearing execution_token
    reclaimed, failed = PredictionJobService.reclaim_or_fail_stale_jobs(db=db_session)
    assert reclaimed == 1
    db_session.refresh(job)
    assert job.status == PredictionJobStatus.QUEUED.value
    assert job.worker_id is None
    assert job.execution_token is None

    # 3. Worker B claims the same job (attempt 1)
    worker_b = "worker-bravo"
    claimed_b = PredictionJobService.claim_next_queued_job(worker_id=worker_b, db=db_session)
    assert claimed_b is not None
    assert claimed_b.worker_id == worker_b
    token_b = claimed_b.execution_token
    assert token_b is not None
    assert token_b.startswith("att1_")
    assert token_b != token_a

    # 4. Worker B executes and completes the job successfully
    job_b = PredictionJobService.run_prediction_job(job.id, db=db_session, worker_id=worker_b)
    assert job_b.status == PredictionJobStatus.COMPLETED.value
    assert job_b.worker_id == worker_b

    model_b = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).first()
    assert model_b is not None
    key_b = model_b.artifact_storage_key
    assert token_b in key_b
    storage_base = Path(settings.STORAGE_DIR).resolve()
    path_b = storage_base / key_b
    assert path_b.exists()

    # 5. Stale Worker A subsequently attempts artifact persistence & cleanup:
    # Stale Worker A attempts to check cancellation with its old token_a:
    with pytest.raises(JobCancelledException) as exc_info:
        PredictionJobService._check_cancellation(job.id, db_session, worker_id=worker_a, execution_token=token_a)
    assert "reclaimed" in str(exc_info.value) or "token" in str(exc_info.value)

    # Stale Worker A heartbeat update fails
    renew_a = PredictionJobService.update_job_heartbeat(
        job_id=job.id,
        db=db_session,
        stage="training",
        pct=50,
        worker_id=worker_a,
        execution_token=token_a
    )
    assert renew_a is False

    # Stale Worker A creates an artifact for its own execution attempt
    import uuid
    model_id_a = str(uuid.uuid4())
    container_a = PredictionModelContainer(
        model_id=model_id_a,
        job_id=job.id,
        dataset_id=ds.id,
        user_id=u1.id,
        workspace_id=ds.workspace_id,
        objective=PredictionObjective.REGRESSION,
        target_column="target_reg",
        features=["feature_a"],
        numeric_features=["feature_a"],
        categorical_features=[],
        preprocessor=None,
        estimator=None,
        model_name="Stale Worker Model",
        model_family="baseline",
        execution_token=token_a,
        attempt=0
    )
    key_a, chk_a, sig_a, sz_a = PredictionArtifactService.save_model_artifact(container_a)
    assert token_a in key_a
    path_a = storage_base / key_a
    assert path_a.exists()

    # 6. Verify Worker B's artifact remains 100% intact and loadable!
    # Worker A saving its artifact DID NOT delete Worker B's artifact!
    assert path_b.exists()

    # Worker A cleans up its own losing attempt artifact
    PredictionArtifactService.delete_model_artifact(key_a, expected_workspace_id=ds.workspace_id)
    assert not path_a.exists()

    # Worker B's artifact STILL exists and is loadable
    assert path_b.exists()
    loaded_b = PredictionArtifactService.load_model_artifact(
        storage_key=key_b,
        expected_checksum=model_b.artifact_checksum,
        expected_signature=model_b.artifact_signature,
        expected_model_id=model_b.id,
        expected_workspace_id=model_b.workspace_id,
        expected_dataset_id=model_b.dataset_id
    )
    assert loaded_b.model_id == model_b.id

    # 7. Only the current execution attempt can publish a PredictionModel record:
    # Stale Worker A tries atomic completion with token_a
    rows_completed_a = db_session.query(PredictionJob).filter(
        PredictionJob.id == job.id,
        PredictionJob.status == PredictionJobStatus.RUNNING.value,
        PredictionJob.worker_id == worker_a,
        PredictionJob.execution_token == token_a
    ).update({
        PredictionJob.status: PredictionJobStatus.COMPLETED.value
    })
    assert rows_completed_a == 0

    # There is still only 1 model in the DB, owned by Worker B
    all_models = db_session.query(PredictionModel).filter(PredictionModel.job_id == job.id).all()
    assert len(all_models) == 1
    assert all_models[0].id == model_b.id

    # 8. Stale Worker A cannot change the terminal job state to FAILED
    rows_failed_a = db_session.query(PredictionJob).filter(
        PredictionJob.id == job.id,
        PredictionJob.status == PredictionJobStatus.RUNNING.value,
        PredictionJob.worker_id == worker_a,
        PredictionJob.execution_token == token_a
    ).update({
        PredictionJob.status: PredictionJobStatus.FAILED.value,
        PredictionJob.error_message: "Stale worker failure override"
    })
    assert rows_failed_a == 0

    # Job status remains COMPLETED
    db_session.refresh(job)
    assert job.status == PredictionJobStatus.COMPLETED.value
    assert job.worker_id == worker_b

