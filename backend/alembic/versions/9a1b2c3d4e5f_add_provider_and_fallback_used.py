"""add_provider_and_fallback_used_to_ai_usage

Revision ID: 9a1b2c3d4e5f
Revises: 8f2c3d4e5a6b
Create Date: 2026-11-05 22:15:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9a1b2c3d4e5f'
down_revision: Union[str, Sequence[str], None] = '8f2c3d4e5a6b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add provider and fallback_used columns to ai_usage_logs
    op.add_column(
        'ai_usage_logs',
        sa.Column('provider', sa.String(length=32), nullable=False, server_default='gemini')
    )
    op.add_column(
        'ai_usage_logs',
        sa.Column('fallback_used', sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.create_index('ix_ai_usage_logs_provider', 'ai_usage_logs', ['provider'], unique=False, if_not_exists=True)


def downgrade() -> None:
    op.drop_index('ix_ai_usage_logs_provider', table_name='ai_usage_logs', if_exists=True)
    op.drop_column('ai_usage_logs', 'fallback_used')
    op.drop_column('ai_usage_logs', 'provider')

