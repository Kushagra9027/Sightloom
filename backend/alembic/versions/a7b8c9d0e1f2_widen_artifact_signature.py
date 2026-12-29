"""widen_artifact_signature

Revision ID: a7b8c9d0e1f2
Revises: f1a2b3c4d5e6
Create Date: 2026-12-29 17:40:00.000000

Widens prediction_models.artifact_signature from VARCHAR(64) to VARCHAR(128)
so versioned HMAC signatures ('v1:<64 hex chars>', 67+ chars) persist cleanly
on PostgreSQL without overflowing.
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a7b8c9d0e1f2"
down_revision: Union[str, Sequence[str], None] = "f1a2b3c4d5e6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if "prediction_models" not in inspector.get_table_names():
        return
    with op.batch_alter_table("prediction_models") as batch_op:
        batch_op.alter_column(
            "artifact_signature",
            existing_type=sa.String(length=64),
            type_=sa.String(length=128),
            existing_nullable=False,
        )


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if "prediction_models" not in inspector.get_table_names():
        return
    with op.batch_alter_table("prediction_models") as batch_op:
        batch_op.alter_column(
            "artifact_signature",
            existing_type=sa.String(length=128),
            type_=sa.String(length=64),
            existing_nullable=False,
        )
