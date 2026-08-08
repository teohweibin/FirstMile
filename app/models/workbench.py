# app/models/workbench.py
"""Immutable audit trail of human decisions on Workbench exception items."""

from sqlalchemy import BigInteger, Column, DateTime, String, Text, func
from sqlalchemy.dialects.postgresql import UUID

from ..core.database import Base


class WorkbenchDecision(Base):
    __tablename__ = "workbench_decisions"

    id = Column(UUID(as_uuid=True), primary_key=True, server_default=func.gen_random_uuid())
    visitor_activity_id = Column(BigInteger, nullable=False, index=True)
    contact_id = Column(Text, nullable=True)
    account_id = Column(Text, nullable=True)
    previous_routing = Column(String(64), nullable=False)
    action = Column(String(32), nullable=False)  # 'approve' | 'reject' | 'modify'
    new_routing = Column(String(64), nullable=True)
    notes = Column(Text, nullable=True)
    decided_by = Column(String(255), nullable=False, default="Dev User")
    decided_at = Column(DateTime(timezone=True), server_default=func.now(),
                        nullable=False, index=True)
