"""Add role_permissions table

Revision ID: f6g7h8i9j0k1
Revises: e5f6g7h8i9j0
Create Date: 2026-08-09 00:00:00.000000

Backs the AI Policies > Permission Matrix tab. Previously the Save button
only updated React state (lost on refresh) — this makes it persist.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "f6g7h8i9j0k1"
down_revision = "e5f6g7h8i9j0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "role_permissions",
        sa.Column("role_id", sa.String(64), primary_key=True),
        sa.Column("permissions", postgresql.ARRAY(sa.Text()), nullable=False,
                  server_default="{}"),
    )


def downgrade() -> None:
    op.drop_table("role_permissions")
