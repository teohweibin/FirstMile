"""Safe in-memory pipeline data for public portfolio demonstrations.

No external workflow, notification channel, or Supabase write is invoked when
DEMO_MODE=true. The state intentionally resets whenever the service restarts.
"""

from __future__ import annotations

import os
from copy import deepcopy
from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4


_lock = Lock()
_summary = {"visitors_total": 184, "visitors_processed": 181, "identifications": 126, "scored": 119, "suppressed_cleared": 92, "suppressed_out": 27, "routing_notifications_sent": 18, "routing_needs_human": 7}
_runs = [
    {"id": "demo-seed-route", "operator_name": "Route Operator", "run_at": "2026-08-09T09:00:00Z", "fetched_count": 22, "processed_count": 22, "match_count": 8, "failure_count": 0, "records_processed": 22, "avg_score": 0.74, "max_score": 0.94},
    {"id": "demo-seed-score", "operator_name": "Score Operator", "run_at": "2026-08-09T08:59:00Z", "fetched_count": 22, "processed_count": 22, "match_count": 14, "failure_count": 0, "records_processed": 22, "avg_score": 0.71, "max_score": 0.94},
]


def enabled() -> bool:
    return os.getenv("DEMO_MODE", "false").lower() == "true"


def summary() -> dict[str, int]:
    with _lock:
        return deepcopy(_summary)


def recent_runs(limit: int) -> list[dict]:
    with _lock:
        return deepcopy(_runs[:limit])


def trigger() -> dict[str, str]:
    """Simulate a completed run and update portfolio counters."""
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    run_id = f"demo-{uuid4().hex[:8]}"
    with _lock:
        for key, increment in {"visitors_total": 12, "visitors_processed": 12, "identifications": 8, "scored": 8, "suppressed_cleared": 5, "suppressed_out": 2, "routing_notifications_sent": 1, "routing_needs_human": 1}.items():
            _summary[key] += increment
        _runs.insert(0, {"id": run_id, "operator_name": "Demo Orchestrator", "run_at": now, "fetched_count": 12, "processed_count": 12, "match_count": 8, "failure_count": 0, "records_processed": 12, "avg_score": 0.76, "max_score": 0.93})
    return {"run_id": run_id, "run_at": now}


def top_leads(limit: int) -> list[dict]:
    leads = [
        {"visitor_activity_id": 101, "contact_id": "demo-contact-101", "account_id": "demo-acct-aurora", "account_name": "Aurora Commerce", "industry": "Beauty & Personal Care", "icp_score": 0.93, "routing_decision": "human_review_strategic"},
        {"visitor_activity_id": 102, "contact_id": "demo-contact-102", "account_id": "demo-acct-pasar", "account_name": "Pasar Goods", "industry": "Marketplace Retail", "icp_score": 0.88, "routing_decision": "pipeline_owner_notified"},
        {"visitor_activity_id": 103, "contact_id": "demo-contact-103", "account_id": "demo-acct-tide", "account_name": "Tide & Trail", "industry": "Apparel", "icp_score": 0.81, "routing_decision": "human_review_ambiguous"},
    ]
    return deepcopy(leads[:limit])


def workbench_items(limit: int) -> list[dict]:
    items = [
        {"visitor_activity_id": 101, "contact_id": "demo-contact-101", "account_id": "demo-acct-aurora", "icp_score": 0.93, "routing_decision": "human_review_strategic", "scored_at": "2026-08-09T09:00:00Z", "speed_to_lead_minutes": 4.0, "contact_name": "Aisha Rahman", "contact_email": "aisha@aurora-commerce.example", "contact_title": "Head of Operations", "region": "MY", "consent_basis": "legitimate_interest", "account_name": "Aurora Commerce", "industry": "Beauty & Personal Care", "is_strategic": True, "page_url": "/peak-season/11-11-capacity", "duration_seconds": 542, "ai_recommendation": "Strategic account — assign a senior peak-season specialist within the 8-minute SLA."},
        {"visitor_activity_id": 103, "contact_id": "demo-contact-103", "account_id": "demo-acct-tide", "icp_score": 0.81, "routing_decision": "human_review_ambiguous", "scored_at": "2026-08-09T08:53:00Z", "speed_to_lead_minutes": 7.0, "contact_name": "Minh Tran", "contact_email": "minh@tide-trail.example", "contact_title": "E-commerce Manager", "region": "VN", "consent_basis": "consent", "account_name": "Tide & Trail", "industry": "Apparel", "is_strategic": False, "page_url": "/pricing/fulfillment", "duration_seconds": 386, "ai_recommendation": "Score is in the ambiguous band — review fulfilment volume before routing."},
    ]
    return deepcopy(items[:limit])
