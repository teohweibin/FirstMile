# app/routers/permission_matrix.py
"""Permission Matrix — persists the role/permission grid edited in
AI Policies > Permission Matrix. Whole-matrix GET/PUT since the tab always
edits and saves the full grid at once.
"""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.database import get_db
from ..models.permission_matrix import RolePermission
from ..schemas.permission_matrix import PermissionMatrix

router = APIRouter(prefix="/permission-matrix", tags=["Permission Matrix"])


@router.get("", response_model=PermissionMatrix)
def get_matrix(db: Session = Depends(get_db)):
    rows = db.query(RolePermission).all()
    return PermissionMatrix(matrix={r.role_id: r.permissions for r in rows})


@router.put("", response_model=PermissionMatrix)
def save_matrix(body: PermissionMatrix, db: Session = Depends(get_db)):
    existing = {r.role_id: r for r in db.query(RolePermission).all()}
    for role_id, perms in body.matrix.items():
        row = existing.get(role_id)
        if row:
            row.permissions = perms
        else:
            db.add(RolePermission(role_id=role_id, permissions=perms))
    db.commit()

    rows = db.query(RolePermission).all()
    return PermissionMatrix(matrix={r.role_id: r.permissions for r in rows})
