"""add_user_logins

Revision ID: f1a2b3c4d5e6
Revises: e3f4a5b6c7d8
Create Date: 2026-11-21 02:30:00.000000

"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = 'e3f4a5b6c7d8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    existing_tables = inspector.get_table_names()

    if 'user_logins' not in existing_tables:
        op.create_table(
            'user_logins',
            sa.Column('id', sa.Integer(), nullable=False),
            sa.Column('user_id', sa.Integer(), nullable=False),
            sa.Column('logged_in_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
            sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id')
        )
        op.create_index('ix_user_logins_id', 'user_logins', ['id'], unique=False)
        op.create_index('ix_user_logins_user_id', 'user_logins', ['user_id'], unique=False)
        op.create_index('ix_user_logins_logged_in_at', 'user_logins', ['logged_in_at'], unique=False)
        op.create_index('ix_user_logins_user_time', 'user_logins', ['user_id', 'logged_in_at'], unique=False)

    # Backfill creation-date logins for existing users
    op.execute("""
        INSERT INTO user_logins (user_id, logged_in_at)
        SELECT id, created_at FROM users;
    """)


def downgrade() -> None:
    op.drop_table('user_logins')
