"""Add policies and policy_evaluations tables

Revision ID: d4e5f6g7h8i9
Revises: c3d4e5f6g7h8
Create Date: 2026-08-08 12:00:00.000000

Round 2 AI Policies engine. Two tables:
- policies: business rules editable in Command Center UI, evaluated before agent acts
- policy_evaluations: append-only audit log of every evaluation for judge traceability
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "d4e5f6g7h8i9"
down_revision = "c3d4e5f6g7h8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "policies",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text("gen_random_uuid()")),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("natural_language", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("policy_type", sa.String(32), nullable=False),  # 'logical' | 'natural_language'
        sa.Column("dsl", postgresql.JSONB(), nullable=True),
        sa.Column("refined_instruction", sa.Text(), nullable=True),
        sa.Column("ai_instruction", sa.Text(), nullable=True),
        sa.Column("entity_name", sa.String(64), nullable=True),
        sa.Column("applies_to", sa.String(64), nullable=True),  # operator: 'route', 'consent_gate', ...
        sa.Column("action_on_match", sa.String(32), nullable=False, server_default="require_human_review"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="50"),
        sa.Column("tags", postgresql.ARRAY(sa.Text()), nullable=False, server_default="{}"),
        sa.Column("execution_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_executed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(),
                  onupdate=sa.func.now(), nullable=False),
    )
    op.create_index("ix_policies_is_active", "policies", ["is_active"])
    op.create_index("ix_policies_applies_to", "policies", ["applies_to"])
    op.create_index("ix_policies_priority", "policies", ["priority"])

    op.create_table(
        "policy_evaluations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True,
                  server_default=sa.text("gen_random_uuid()")),
        sa.Column("policy_id", postgresql.UUID(as_uuid=True),
                  sa.ForeignKey("policies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("evaluated_at", sa.DateTime(timezone=True),
                  server_default=sa.func.now(), nullable=False),
        sa.Column("entity_type", sa.String(64), nullable=False),  # 'lead' | 'visitor' | ...
        sa.Column("entity_id", sa.String(128), nullable=True),  # e.g., visitor_activity_id as text
        sa.Column("operator_source", sa.String(64), nullable=False),  # 'route' | 'consent_gate' | ...
        sa.Column("context", postgresql.JSONB(), nullable=False),
        sa.Column("decision", sa.String(32), nullable=False),  # 'allow' | 'deny' | 'require_human_review'
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("matched", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.create_index("ix_policy_evaluations_policy_id", "policy_evaluations", ["policy_id"])
    op.create_index("ix_policy_evaluations_evaluated_at", "policy_evaluations", ["evaluated_at"])
    op.create_index("ix_policy_evaluations_operator_source", "policy_evaluations", ["operator_source"])
    op.create_index("ix_policy_evaluations_entity_id", "policy_evaluations", ["entity_id"])


def downgrade() -> None:
    op.drop_index("ix_policy_evaluations_entity_id", table_name="policy_evaluations")
    op.drop_index("ix_policy_evaluations_operator_source", table_name="policy_evaluations")
    op.drop_index("ix_policy_evaluations_evaluated_at", table_name="policy_evaluations")
    op.drop_index("ix_policy_evaluations_policy_id", table_name="policy_evaluations")
    op.drop_table("policy_evaluations")

    op.drop_index("ix_policies_priority", table_name="policies")
    op.drop_index("ix_policies_applies_to", table_name="policies")
    op.drop_index("ix_policies_is_active", table_name="policies")
    op.drop_table("policies")
