"""add_chat_tables

Revision ID: b1c2d3e4f5a6
Revises: a1b2c3d4e5f6
Create Date: 2026-11-05 22:55:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import func


# revision identifiers, used by Alembic.
revision: str = 'b1c2d3e4f5a6'
down_revision: Union[str, Sequence[str], None] = 'a1b2c3d4e5f6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Create chat_sessions table
    op.create_table(
        'chat_sessions',
        sa.Column('id', sa.String(length=36), primary_key=True, nullable=False),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('workspace_id', sa.Integer(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('dataset_id', sa.Integer(), sa.ForeignKey('datasets.id', ondelete='CASCADE'), nullable=False),
        sa.Column('title', sa.String(length=255), nullable=False, server_default='New Analysis'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        if_not_exists=True
    )
    op.create_index('ix_chat_sessions_user_id', 'chat_sessions', ['user_id'], unique=False, if_not_exists=True)
    op.create_index('ix_chat_sessions_workspace_id', 'chat_sessions', ['workspace_id'], unique=False, if_not_exists=True)
    op.create_index('ix_chat_sessions_dataset_id', 'chat_sessions', ['dataset_id'], unique=False, if_not_exists=True)

    # 2. Create chat_messages table
    op.create_table(
        'chat_messages',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True, nullable=False),
        sa.Column('session_id', sa.String(length=36), sa.ForeignKey('chat_sessions.id', ondelete='CASCADE'), nullable=False),
        sa.Column('role', sa.String(length=16), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('query_plan', sa.JSON(), nullable=True),
        sa.Column('execution_result', sa.JSON(), nullable=True),
        sa.Column('status', sa.String(length=32), nullable=False, server_default='success'),
        sa.Column('provider_used', sa.String(length=32), nullable=True),
        sa.Column('model_used', sa.String(length=64), nullable=True),
        sa.Column('execution_time_ms', sa.Float(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        if_not_exists=True
    )
    op.create_index('ix_chat_messages_id', 'chat_messages', ['id'], unique=False, if_not_exists=True)
    op.create_index('ix_chat_messages_session_id', 'chat_messages', ['session_id'], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_index('ix_chat_messages_session_id', table_name='chat_messages', if_exists=True)
    op.drop_index('ix_chat_messages_id', table_name='chat_messages', if_exists=True)
    op.drop_table('chat_messages', if_exists=True)

    op.drop_index('ix_chat_sessions_dataset_id', table_name='chat_sessions', if_exists=True)
    op.drop_index('ix_chat_sessions_workspace_id', table_name='chat_sessions', if_exists=True)
    op.drop_index('ix_chat_sessions_user_id', table_name='chat_sessions', if_exists=True)
    op.drop_table('chat_sessions', if_exists=True)
