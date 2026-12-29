"""initial_schema

Revision ID: 708948f8d7f4
Revises: 
Create Date: 2026-11-05 16:44:08.722722

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import func


# revision identifiers, used by Alembic.
revision: str = '708948f8d7f4'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Users Table
    op.create_table(
        'users',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=False),
        sa.Column('hashed_password', sa.String(length=255), nullable=False),
        sa.Column('is_active', sa.Boolean(), nullable=False, server_default=sa.text('true')),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now()),
        if_not_exists=True
    )
    op.create_index('ix_users_email', 'users', ['email'], unique=True, if_not_exists=True)
    op.create_index('ix_users_id', 'users', ['id'], unique=False, if_not_exists=True)

    # 2. Workspaces Table
    op.create_table(
        'workspaces',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('owner_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now()),
        if_not_exists=True
    )
    op.create_index('ix_workspaces_id', 'workspaces', ['id'], unique=False, if_not_exists=True)
    op.create_index('ix_workspaces_owner_id', 'workspaces', ['owner_id'], unique=False, if_not_exists=True)

    # 3. Datasets Table
    op.create_table(
        'datasets',
        sa.Column('id', sa.Integer(), primary_key=True, index=True),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('original_filename', sa.String(length=255), nullable=False),
        sa.Column('stored_path', sa.String(length=500), nullable=False),
        sa.Column('file_type', sa.String(length=20), nullable=False),
        sa.Column('size_bytes', sa.BigInteger(), nullable=False),
        sa.Column('row_count', sa.Integer(), nullable=True),
        sa.Column('column_count', sa.Integer(), nullable=True),
        sa.Column('columns', sa.JSON(), nullable=True),
        sa.Column('workspace_id', sa.Integer(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('owner_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=func.now()),
        if_not_exists=True
    )
    op.create_index('ix_datasets_id', 'datasets', ['id'], unique=False, if_not_exists=True)
    op.create_index('ix_datasets_owner_id', 'datasets', ['owner_id'], unique=False, if_not_exists=True)
    op.create_index('ix_datasets_workspace_id', 'datasets', ['workspace_id'], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_table('datasets')
    op.drop_table('workspaces')
    op.drop_table('users')
