# app/models/permission_matrix.py
"""Role -> permission-id list, edited from the AI Policies > Permission Matrix tab."""

from sqlalchemy import Column, String
from sqlalchemy.dialects.postgresql import ARRAY, TEXT

from ..core.database import Base


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role_id = Column(String(64), primary_key=True)
    permissions = Column(ARRAY(TEXT), nullable=False, default=list)
