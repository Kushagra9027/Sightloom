"""add_ai_usage_logs

Revision ID: 8f2c3d4e5a6b
Revises: 708948f8d7f4
Create Date: 2026-11-05 17:18:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import func


# revision identifiers, used by Alembic.
revision: str = '8f2c3d4e5a6b'
down_revision: Union[str, Sequence[str], None] = '708948f8d7f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'ai_usage_logs',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, index=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('workspace_id', sa.Integer(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('dataset_id', sa.Integer(), nullable=False),
        sa.Column('model', sa.String(length=64), nullable=False),
        sa.Column('input_tokens', sa.Integer(), nullable=True),
        sa.Column('output_tokens', sa.Integer(), nullable=True),
        sa.Column('total_tokens', sa.Integer(), nullable=True),
        sa.Column('estimated_cost_usd', sa.Float(), nullable=True),
        sa.Column('status', sa.String(length=32), nullable=False, server_default='success'),
        sa.Column('failure_category', sa.String(length=64), nullable=True),
        sa.Column('execution_time_ms', sa.Float(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        if_not_exists=True
    )
    op.create_index('ix_ai_usage_logs_id', 'ai_usage_logs', ['id'], unique=False, if_not_exists=True)
    op.create_index('ix_ai_usage_logs_user_id', 'ai_usage_logs', ['user_id'], unique=False, if_not_exists=True)
    op.create_index('ix_ai_usage_logs_workspace_id', 'ai_usage_logs', ['workspace_id'], unique=False, if_not_exists=True)
    op.create_index('ix_ai_usage_logs_dataset_id', 'ai_usage_logs', ['dataset_id'], unique=False, if_not_exists=True)
    op.create_index('ix_ai_usage_logs_created_at', 'ai_usage_logs', ['created_at'], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_table('ai_usage_logs', if_exists=True)

