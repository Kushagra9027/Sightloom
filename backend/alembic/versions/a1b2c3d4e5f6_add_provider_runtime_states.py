"""add_provider_runtime_states

Revision ID: a1b2c3d4e5f6
Revises: 9a1b2c3d4e5f
Create Date: 2026-11-05 22:35:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.sql import func


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '9a1b2c3d4e5f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'provider_runtime_states',
        sa.Column('provider', sa.String(length=32), primary_key=True, nullable=False),
        sa.Column('date_utc', sa.String(length=10), nullable=False, server_default=''),
        sa.Column('daily_requests', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('daily_budget', sa.Integer(), nullable=False, server_default='200'),
        sa.Column('circuit_state', sa.String(length=16), nullable=False, server_default='CLOSED'),
        sa.Column('consecutive_failures', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('last_failure_reason', sa.String(length=255), nullable=True),
        sa.Column('last_state_change', sa.Float(), nullable=True),
        sa.Column('last_attempt_time', sa.Float(), nullable=True),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=func.now(), nullable=False),
        if_not_exists=True
    )
    op.create_index('ix_provider_runtime_states_provider', 'provider_runtime_states', ['provider'], unique=True, if_not_exists=True)


def downgrade() -> None:
    op.drop_index('ix_provider_runtime_states_provider', table_name='provider_runtime_states', if_exists=True)
    op.drop_table('provider_runtime_states', if_exists=True)

