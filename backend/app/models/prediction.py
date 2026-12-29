import uuid
from typing import Any, Dict, List, Optional
from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func

from app.core.database import Base


class PredictionJob(Base):
    """
    Persistent prediction job record tracking lifecycle, parameters, progress,
    leases, and execution results for asynchronous model training.
    """
    __tablename__ = "prediction_jobs"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4())
    )

    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    workspace_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    dataset_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("datasets.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    objective: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        index=True
    )

    target_column: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    time_column: Mapped[Optional[str]] = mapped_column(
        String(255),
        nullable=True
    )

    feature_config: Mapped[Dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict
    )

    model_config_data: Mapped[Dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict
    )

    status: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="QUEUED",
        index=True
    )

    progress_stage: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
        default="queued"
    )

    progress_pct: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    result_summary: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSON,
        nullable=True
    )

    error_message: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True
    )

    worker_id: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True
    )

    execution_token: Mapped[Optional[str]] = mapped_column(
        String(100),
        nullable=True,
        index=True
    )

    heartbeat_at: Mapped[Optional[Any]] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    lease_expires_at: Mapped[Optional[Any]] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
        index=True
    )

    retry_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    max_retries: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=1
    )

    created_at: Mapped[Any] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True
    )

    started_at: Mapped[Optional[Any]] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    completed_at: Mapped[Optional[Any]] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )

    execution_duration_seconds: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    # Relationships
    user = relationship("User")
    workspace = relationship("Workspace")
    dataset = relationship("Dataset")
    models = relationship(
        "PredictionModel",
        back_populates="job",
        cascade="all, delete-orphan",
        order_by="PredictionModel.created_at.desc()"
    )

    __table_args__ = (
        Index("ix_prediction_jobs_dataset_status", "dataset_id", "status"),
        Index("ix_prediction_jobs_workspace_created", "workspace_id", "created_at"),
        Index("ix_prediction_jobs_status_created", "status", "created_at"),
    )


class PredictionModel(Base):
    """
    Persisted metadata, cryptographic authenticity signature, and secure storage
    pointer for a trained, validated predictive model artifact.
    """
    __tablename__ = "prediction_models"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4())
    )

    job_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("prediction_jobs.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    dataset_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("datasets.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    workspace_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("workspaces.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    model_name: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    model_version: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="1.0.0"
    )

    model_family: Mapped[str] = mapped_column(
        String(100),
        nullable=False
    )

    objective: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        index=True
    )

    target_column: Mapped[str] = mapped_column(
        String(255),
        nullable=False
    )

    features: Mapped[List[str]] = mapped_column(
        JSON,
        nullable=False,
        default=list
    )

    primary_metric_name: Mapped[str] = mapped_column(
        String(50),
        nullable=False
    )

    primary_metric_value: Mapped[Optional[float]] = mapped_column(
        Float,
        nullable=True
    )

    validation_metrics: Mapped[Dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict
    )

    uncertainty_diagnostics: Mapped[Optional[Dict[str, Any]]] = mapped_column(
        JSON,
        nullable=True
    )

    feature_importances: Mapped[Optional[List[Dict[str, Any]]]] = mapped_column(
        JSON,
        nullable=True
    )

    artifact_storage_key: Mapped[str] = mapped_column(
        String(500),
        nullable=False
    )

    artifact_checksum: Mapped[str] = mapped_column(
        String(64),
        nullable=False  # SHA-256 hex digest of file
    )

    artifact_signature: Mapped[str] = mapped_column(
        String(128),
        nullable=False,
        default=""  # Server-held HMAC-SHA256 signature (e.g. 'v1:' + 64 hex chars)
    )

    artifact_size_bytes: Mapped[int] = mapped_column(
        BigInteger,
        nullable=False,
        default=0
    )

    preprocessing_metadata: Mapped[Dict[str, Any]] = mapped_column(
        JSON,
        nullable=False,
        default=dict
    )

    dataset_fingerprint: Mapped[Optional[str]] = mapped_column(
        String(64),
        nullable=True
    )

    created_at: Mapped[Any] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True
    )

    # Relationships
    job = relationship("PredictionJob", back_populates="models")
    dataset = relationship("Dataset")
    user = relationship("User")
    workspace = relationship("Workspace")

    __table_args__ = (
        Index("ix_prediction_models_dataset_created", "dataset_id", "created_at"),
        Index("ix_prediction_models_workspace_created", "workspace_id", "created_at"),
    )


class ArtifactCleanupTask(Base):
    """
    Durable, retryable outbox table for physical artifact cleanup.
    Guarantees physical files are eventually unlinked even across database crashes,
    file locks, or cascade deletions.
    """
    __tablename__ = "artifact_cleanup_tasks"

    id: Mapped[str] = mapped_column(
        String(36),
        primary_key=True,
        default=lambda: str(uuid.uuid4())
    )

    workspace_id: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        index=True
    )

    artifact_storage_key: Mapped[str] = mapped_column(
        String(500),
        nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(50),
        nullable=False,
        default="PENDING",
        index=True
    )  # PENDING, COMPLETED, FAILED

    retry_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0
    )

    last_error: Mapped[Optional[str]] = mapped_column(
        Text,
        nullable=True
    )

    created_at: Mapped[Any] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )

    completed_at: Mapped[Optional[Any]] = mapped_column(
        DateTime(timezone=True),
        nullable=True
    )
