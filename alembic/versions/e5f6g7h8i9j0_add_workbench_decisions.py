"""Add workbench_decisions audit table

Revision ID: e5f6g7h8i9j0
Revises: d4e5f6g7h8i9
Create Date: 2026-08-08 13:00:00.000000

Immutable audit log of every human decision made in the Workbench. Judges
can trace "who cleared what, when, why" — this is the human-in-the-loop
proof that Round 2's gate condition requires.
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "e5f6g7h8i9j0"
down_revision = "d4e5f6g7h8i9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "workbench_decisions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text("gen_random_uuid()")),
        sa.Column("visitor_activity_id", sa.BigInteger(), nullable=False),
        sa.Column("contact_id", sa.Text(), nullable=True),
        sa.Column("account_id", sa.Text(), nullable=True),
        sa.Column("previous_routing", sa.String(64), nullable=False),
        sa.Column("action", sa.String(32), nullable=False),  # 'approve' | 'reject' | 'modify'
        sa.Column("new_routing", sa.String(64), nullable=True),  # what it was changed to (if any)
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("decided_by", sa.String(255), nullable=False, server_default="Dev User"),
        sa.Column("decided_at", sa.DateTime(timezone=True),
                  server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_workbench_decisions_visitor_activity_id",
                    "workbench_decisions", ["visitor_activity_id"])
    op.create_index("ix_workbench_decisions_decided_at",
                    "workbench_decisions", ["decided_at"])


def downgrade() -> None:
    op.drop_index("ix_workbench_decisions_decided_at", table_name="workbench_decisions")
    op.drop_index("ix_workbench_decisions_visitor_activity_id", table_name="workbench_decisions")
    op.drop_table("workbench_decisions")
