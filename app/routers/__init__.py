# app/routers/__init__.py
"""
API Routers - Modular endpoint organization.

Note: File endpoints are defined in main.py to maintain proper path ordering.
"""

from .admin import router as admin_router
from .agent import router as agent_router
from .audit import router as audit_router
from .auth import router as auth_router
from .chat import router as chat_router
from .data_manager import router as data_manager_router
from .examples import router as examples_router
from .health import router as health_router
from .insights import router as insights_router
from .items import router as items_router
from .permission_matrix import router as permission_matrix_router
from .policies import router as policies_router
from .workbench import router as workbench_router

__all__ = [
    "health_router",
    "auth_router",
    "admin_router",
    "audit_router",
    "items_router",
    "examples_router",
    "policies_router",
    "agent_router",
    "workbench_router",
    "insights_router",
    "data_manager_router",
    "chat_router",
    "permission_matrix_router",
]
