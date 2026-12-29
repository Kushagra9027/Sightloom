"""add_prediction_jobs_and_models

Revision ID: c1d2e3f4a5b6
Revises: b1c2d3e4f5a6
Create Date: 2026-11-06 22:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import func


# revision identifiers, used by Alembic.
revision: str = 'c1d2e3f4a5b6'
down_revision: Union[str, Sequence[str], None] = 'b1c2d3e4f5a6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Create prediction_jobs table
    op.create_table(
        'prediction_jobs',
        sa.Column('id', sa.String(length=36), primary_key=True, nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('workspace_id', sa.Integer(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('dataset_id', sa.Integer(), sa.ForeignKey('datasets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('objective', sa.String(length=50), nullable=False),
        sa.Column('target_column', sa.String(length=255), nullable=False),
        sa.Column('time_column', sa.String(length=255), nullable=True),
        sa.Column('feature_config', sa.JSON(), nullable=False),
        sa.Column('model_config_data', sa.JSON(), nullable=False),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='QUEUED'),
        sa.Column('progress_stage', sa.String(length=100), nullable=False, server_default='queued'),
        sa.Column('progress_pct', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('result_summary', sa.JSON(), nullable=True),
        sa.Column('error_message', sa.Text(), nullable=True),
        sa.Column('worker_id', sa.String(length=100), nullable=True),
        sa.Column('heartbeat_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('execution_duration_seconds', sa.Float(), nullable=True),
    )

    op.create_index('ix_prediction_jobs_user_id', 'prediction_jobs', ['user_id'])
    op.create_index('ix_prediction_jobs_workspace_id', 'prediction_jobs', ['workspace_id'])
    op.create_index('ix_prediction_jobs_dataset_id', 'prediction_jobs', ['dataset_id'])
    op.create_index('ix_prediction_jobs_objective', 'prediction_jobs', ['objective'])
    op.create_index('ix_prediction_jobs_status', 'prediction_jobs', ['status'])
    op.create_index('ix_prediction_jobs_created_at', 'prediction_jobs', ['created_at'])
    op.create_index('ix_prediction_jobs_dataset_status', 'prediction_jobs', ['dataset_id', 'status'])
    op.create_index('ix_prediction_jobs_workspace_created', 'prediction_jobs', ['workspace_id', 'created_at'])

    # 2. Create prediction_models table
    op.create_table(
        'prediction_models',
        sa.Column('id', sa.String(length=36), primary_key=True, nullable=False),
        sa.Column('job_id', sa.String(length=36), sa.ForeignKey('prediction_jobs.id', ondelete='CASCADE'), nullable=False),
        sa.Column('dataset_id', sa.Integer(), sa.ForeignKey('datasets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('workspace_id', sa.Integer(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('model_name', sa.String(length=255), nullable=False),
        sa.Column('model_version', sa.String(length=50), nullable=False, server_default='1.0.0'),
        sa.Column('model_family', sa.String(length=100), nullable=False),
        sa.Column('objective', sa.String(length=50), nullable=False),
        sa.Column('target_column', sa.String(length=255), nullable=False),
        sa.Column('features', sa.JSON(), nullable=False),
        sa.Column('primary_metric_name', sa.String(length=50), nullable=False),
        sa.Column('primary_metric_value', sa.Float(), nullable=True),
        sa.Column('validation_metrics', sa.JSON(), nullable=False),
        sa.Column('uncertainty_diagnostics', sa.JSON(), nullable=True),
        sa.Column('feature_importances', sa.JSON(), nullable=True),
        sa.Column('artifact_storage_key', sa.String(length=500), nullable=False),
        sa.Column('artifact_checksum', sa.String(length=64), nullable=False),
        sa.Column('artifact_size_bytes', sa.BigInteger(), nullable=False, server_default='0'),
        sa.Column('preprocessing_metadata', sa.JSON(), nullable=False),
        sa.Column('dataset_fingerprint', sa.String(length=64), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
    )

    op.create_index('ix_prediction_models_job_id', 'prediction_models', ['job_id'])
    op.create_index('ix_prediction_models_dataset_id', 'prediction_models', ['dataset_id'])
    op.create_index('ix_prediction_models_user_id', 'prediction_models', ['user_id'])
    op.create_index('ix_prediction_models_workspace_id', 'prediction_models', ['workspace_id'])
    op.create_index('ix_prediction_models_objective', 'prediction_models', ['objective'])
    op.create_index('ix_prediction_models_created_at', 'prediction_models', ['created_at'])
    op.create_index('ix_prediction_models_dataset_created', 'prediction_models', ['dataset_id', 'created_at'])
    op.create_index('ix_prediction_models_workspace_created', 'prediction_models', ['workspace_id', 'created_at'])


def downgrade() -> None:
    op.drop_table('prediction_models')
    op.drop_table('prediction_jobs')

