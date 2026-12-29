"""hardening_worker_durability_and_security

Revision ID: d2e3f4a5b6c7
Revises: c1d2e3f4a5b6
Create Date: 2026-11-07 16:00:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import func


# revision identifiers, used by Alembic.
revision: str = 'd2e3f4a5b6c7'
down_revision: Union[str, Sequence[str], None] = 'c1d2e3f4a5b6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Add durability columns to prediction_jobs
    op.add_column('prediction_jobs', sa.Column('lease_expires_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('prediction_jobs', sa.Column('retry_count', sa.Integer(), nullable=False, server_default='0'))
    op.add_column('prediction_jobs', sa.Column('max_retries', sa.Integer(), nullable=False, server_default='1'))

    op.create_index('ix_prediction_jobs_lease_expires_at', 'prediction_jobs', ['lease_expires_at'])
    op.create_index('ix_prediction_jobs_status_created', 'prediction_jobs', ['status', 'created_at'])

    # 2. Add cryptographic signature column to prediction_models
    op.add_column('prediction_models', sa.Column('artifact_signature', sa.String(length=64), nullable=False, server_default=''))

    # 3. Create artifact_cleanup_tasks table
    op.create_table(
        'artifact_cleanup_tasks',
        sa.Column('id', sa.String(length=36), primary_key=True, nullable=False),
        sa.Column('workspace_id', sa.Integer(), nullable=False),
        sa.Column('artifact_storage_key', sa.String(length=500), nullable=False),
        sa.Column('status', sa.String(length=50), nullable=False, server_default='PENDING'),
        sa.Column('retry_count', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('last_error', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), nullable=True),
    )

    op.create_index('ix_artifact_cleanup_tasks_workspace_id', 'artifact_cleanup_tasks', ['workspace_id'])
    op.create_index('ix_artifact_cleanup_tasks_status', 'artifact_cleanup_tasks', ['status'])


def downgrade() -> None:
    op.drop_table('artifact_cleanup_tasks')
    op.drop_column('prediction_models', 'artifact_signature')
    op.drop_index('ix_prediction_jobs_status_created', table_name='prediction_jobs')
    op.drop_index('ix_prediction_jobs_lease_expires_at', table_name='prediction_jobs')
    op.drop_column('prediction_jobs', 'max_retries')
    op.drop_column('prediction_jobs', 'retry_count')
    op.drop_column('prediction_jobs', 'lease_expires_at')

