# app/schemas/permission_matrix.py
"""Schema for the Permission Matrix tab — role_id -> list of permission ids."""

from pydantic import BaseModel


class PermissionMatrix(BaseModel):
    matrix: dict[str, list[str]]
