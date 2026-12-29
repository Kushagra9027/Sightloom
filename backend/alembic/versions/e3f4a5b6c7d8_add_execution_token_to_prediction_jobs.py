"""add_execution_token_to_prediction_jobs

Revision ID: e3f4a5b6c7d8
Revises: d2e3f4a5b6c7
Create Date: 2026-11-07 16:35:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e3f4a5b6c7d8'
down_revision: Union[str, Sequence[str], None] = 'd2e3f4a5b6c7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('prediction_jobs', sa.Column('execution_token', sa.String(length=100), nullable=True))
    op.create_index('ix_prediction_jobs_execution_token', 'prediction_jobs', ['execution_token'])


def downgrade() -> None:
    op.drop_index('ix_prediction_jobs_execution_token', table_name='prediction_jobs')
    op.drop_column('prediction_jobs', 'execution_token')

