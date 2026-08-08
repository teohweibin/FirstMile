# app/schemas/workbench.py
"""Schemas for Workbench queue + decisions."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict


Action = Literal["approve", "reject", "modify"]


class WorkbenchItem(BaseModel):
    """One row in the queue — flattened context for reviewer."""
    visitor_activity_id: int
    contact_id: str | None = None
    account_id: str | None = None
    icp_score: float | None = None
    routing_decision: str
    scored_at: datetime | None = None
    speed_to_lead_minutes: float | None = None

    # Joined context
    contact_name: str | None = None
    contact_email: str | None = None
    contact_title: str | None = None
    region: str | None = None
    consent_basis: str | None = None
    account_name: str | None = None
    industry: str | None = None
    is_strategic: bool | None = None
    page_url: str | None = None
    duration_seconds: int | None = None

    # AI-supplied recommendation for the reviewer (short human-readable text)
    ai_recommendation: str


class DecisionRequest(BaseModel):
    action: Action
    notes: str | None = None
    new_routing: str | None = None  # optional override for 'modify'


class DecisionRecord(BaseModel):
    id: UUID
    visitor_activity_id: int
    contact_id: str | None = None
    account_id: str | None = None
    previous_routing: str
    action: Action
    new_routing: str | None = None
    notes: str | None = None
    decided_by: str
    decided_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WorkbenchStats(BaseModel):
    queue_total: int
    strategic: int
    ambiguous: int
    pending_review: int
    decisions_today: int
