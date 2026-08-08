# app/models/policy.py
"""Policy + PolicyEvaluation models.

Policies are business rules editable in the Command Center. They are evaluated
by Auto Operators (via POST /api/policies/evaluate) BEFORE the Operator acts.
Every evaluation lands in policy_evaluations for audit traceability.
"""

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import ARRAY, JSONB, UUID

from ..core.database import Base


class Policy(Base):
    __tablename__ = "policies"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    natural_language = Column(Text, nullable=False)
    summary = Column(Text, nullable=True)
    policy_type = Column(String(32), nullable=False)  # 'logical' | 'natural_language'
    dsl = Column(JSONB, nullable=True)
    refined_instruction = Column(Text, nullable=True)
    ai_instruction = Column(Text, nullable=True)
    entity_name = Column(String(64), nullable=True)
    applies_to = Column(String(64), nullable=True, index=True)  # 'route' | 'consent_gate' | ...
    action_on_match = Column(String(32), nullable=False, default="require_human_review")
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    priority = Column(Integer, nullable=False, default=50, index=True)
    tags = Column(ARRAY(Text), nullable=False, default=list)
    execution_count = Column(Integer, nullable=False, default=0)
    last_executed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(),
                        onupdate=func.now(), nullable=False)


class PolicyEvaluation(Base):
    __tablename__ = "policy_evaluations"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    policy_id = Column(UUID(as_uuid=True), ForeignKey("policies.id", ondelete="CASCADE"),
                       nullable=False, index=True)
    evaluated_at = Column(DateTime(timezone=True), server_default=func.now(),
                          nullable=False, index=True)
    entity_type = Column(String(64), nullable=False)  # 'lead' etc.
    entity_id = Column(String(128), nullable=True, index=True)
    operator_source = Column(String(64), nullable=False, index=True)
    context = Column(JSONB, nullable=False)
    decision = Column(String(32), nullable=False)  # 'allow' | 'deny' | 'require_human_review'
    reason = Column(Text, nullable=True)
    matched = Column(Boolean, nullable=False, default=True)
