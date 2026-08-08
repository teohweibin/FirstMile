# app/schemas/policy.py
"""Pydantic schemas for Policy + PolicyEvaluation.

Matches the frontend `Policy` type exported by
frontend/src/components/ai/policies/PolicyCard.tsx so the UI needs zero shape
changes when we swap DEMO_POLICIES for the API response.
"""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


PolicyType = Literal["logical", "natural_language"]
Decision = Literal["allow", "deny", "require_human_review"]


class PolicyBase(BaseModel):
    name: str
    description: str | None = None
    natural_language: str
    summary: str | None = None
    policy_type: PolicyType
    dsl: dict[str, Any] | None = None
    refined_instruction: str | None = None
    ai_instruction: str | None = None
    entity_name: str | None = None
    applies_to: str | None = None
    action_on_match: str = "require_human_review"
    is_active: bool = True
    priority: int = 50
    tags: list[str] = Field(default_factory=list)


class PolicyCreate(PolicyBase):
    pass


class PolicyUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    natural_language: str | None = None
    summary: str | None = None
    policy_type: PolicyType | None = None
    dsl: dict[str, Any] | None = None
    refined_instruction: str | None = None
    ai_instruction: str | None = None
    entity_name: str | None = None
    applies_to: str | None = None
    action_on_match: str | None = None
    is_active: bool | None = None
    priority: int | None = None
    tags: list[str] | None = None


class Policy(PolicyBase):
    id: UUID
    execution_count: int
    last_executed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class EvaluateRequest(BaseModel):
    """Body Auto Operators POST to /api/policies/evaluate."""
    entity_type: str  # 'lead', 'visitor', ...
    entity_id: str | None = None  # visitor_activity_id, contact_id, ...
    operator_source: str  # 'route' | 'consent_gate' | 'score' | ...
    context: dict[str, Any]  # everything the policy might need to decide


class MatchedPolicy(BaseModel):
    id: UUID
    name: str
    priority: int
    decision: Decision
    reason: str | None = None


class EvaluateResponse(BaseModel):
    decision: Decision  # overall decision (most restrictive wins)
    matched_policies: list[MatchedPolicy]
    evaluated_count: int  # how many active policies were checked


class PolicyEvaluationRecord(BaseModel):
    id: UUID
    policy_id: UUID
    evaluated_at: datetime
    entity_type: str
    entity_id: str | None = None
    operator_source: str
    context: dict[str, Any]
    decision: Decision
    reason: str | None = None
    matched: bool

    model_config = ConfigDict(from_attributes=True)
