# app/routers/workbench.py
"""Workbench — human queue for exceptions the AI can't decide alone.

Round 2 gate condition: judge must see a real exception cleared by a human,
end to end. This router serves the queue (from Supabase scoring_results
where routing_decision needs review), captures the human decision in the
local audit table, and PATCHes Supabase to move the item off the queue.
"""

import logging
from datetime import date, datetime, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..core import supabase_client
from ..core import demo_pipeline
from ..core.database import get_db
from ..models.workbench import WorkbenchDecision
from ..schemas.workbench import (
    DecisionRecord,
    DecisionRequest,
    WorkbenchItem,
    WorkbenchStats,
)

log = logging.getLogger(__name__)
router = APIRouter(prefix="/workbench", tags=["Workbench"])

# routing_decision vocab that lands in the human queue
REVIEW_VOCAB = ("human_review_strategic", "human_review_ambiguous", "pending_sales_review")


def _ai_reason(item: dict[str, Any]) -> str:
    """Short human-readable justification for why the AI paused this item."""
    bits: list[str] = []
    decision = item.get("routing_decision", "")
    if item.get("is_strategic"):
        bits.append("Strategic account — always human-reviewed")
    if decision == "human_review_ambiguous":
        bits.append("Score in the ambiguous band — needs judgment")
    if decision == "pending_sales_review":
        bits.append("Meets multiple triggers — routing to sales for review")
    score = item.get("icp_score")
    if score is not None:
        try:
            bits.append(f"ICP score {float(score):.2f}")
        except (TypeError, ValueError):
            pass
    if not bits:
        bits.append("AI marked this for human review")
    return " · ".join(bits)


async def _fetch_queue_items(limit: int) -> list[dict[str, Any]]:
    """Pull the queue rows + join contact/account/visitor_activity context.

    PostgREST embedded-select is used to join in one request; we fall back
    to plain fields if the FK isn't declared (Round 1 tables don't have
    explicit FKs so we always resolve manually).
    """
    # Scoring results in the review vocab, top score first.
    scored = await supabase_client.select(
        table="scoring_results",
        columns="visitor_activity_id,contact_id,account_id,icp_score,routing_decision,scored_at,speed_to_lead_minutes",
        filters={"routing_decision": f"in.({','.join(REVIEW_VOCAB)})"},
        order="icp_score.desc.nullslast",
        limit=limit,
    )
    if not scored:
        return []

    contact_ids = list({r["contact_id"] for r in scored if r.get("contact_id")})
    account_ids = list({r["account_id"] for r in scored if r.get("account_id")})
    visitor_ids = list({r["visitor_activity_id"] for r in scored if r.get("visitor_activity_id")})

    contacts: list[dict[str, Any]] = []
    if contact_ids:
        contacts = await supabase_client.select(
            table="contact",
            columns='"Id","FirstName","LastName","Email","Title",region,consent_basis',
            filters={"Id": f"in.({','.join(contact_ids)})"},
            limit=len(contact_ids),
        )
    contact_by_id = {c["Id"]: c for c in contacts}

    accounts: list[dict[str, Any]] = []
    if account_ids:
        accounts = await supabase_client.select(
            table="account",
            columns='"Id","Name","Industry","Strategic__c"',
            filters={"Id": f"in.({','.join(account_ids)})"},
            limit=len(account_ids),
        )
    account_by_id = {a["Id"]: a for a in accounts}

    visitors: list[dict[str, Any]] = []
    if visitor_ids:
        visitors = await supabase_client.select(
            table="visitor_activity",
            columns="id,url,duration_seconds",
            filters={"id": f"in.({','.join(str(i) for i in visitor_ids)})"},
            limit=len(visitor_ids),
        )
    visitor_by_id = {int(v["id"]): v for v in visitors}

    out: list[dict[str, Any]] = []
    for r in scored:
        c = contact_by_id.get(r.get("contact_id") or "", {})
        a = account_by_id.get(r.get("account_id") or "", {})
        v = visitor_by_id.get(int(r["visitor_activity_id"]) if r.get("visitor_activity_id") else -1, {})
        first = c.get("FirstName") or ""
        last = c.get("LastName") or ""
        name = (first + " " + last).strip() or None
        item = {
            **r,
            "contact_name": name,
            "contact_email": c.get("Email"),
            "contact_title": c.get("Title"),
            "region": c.get("region"),
            "consent_basis": c.get("consent_basis"),
            "account_name": a.get("Name"),
            "industry": a.get("Industry"),
            "is_strategic": a.get("Strategic__c"),
            "page_url": v.get("url"),
            "duration_seconds": v.get("duration_seconds"),
        }
        item["ai_recommendation"] = _ai_reason(item)
        out.append(item)
    return out


@router.get("/queue", response_model=list[WorkbenchItem])
async def get_queue(limit: int = Query(50, le=200)):
    """Live queue of exceptions awaiting a human decision."""
    if demo_pipeline.enabled():
        return demo_pipeline.workbench_items(limit)
    try:
        return await _fetch_queue_items(limit)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to load queue: {e}")


@router.get("/stats", response_model=WorkbenchStats)
async def get_stats(db: Session = Depends(get_db)):
    """Headline counts for the top of the Workbench page."""
    try:
        strategic = await supabase_client.count(
            "scoring_results", {"routing_decision": "eq.human_review_strategic"}
        )
        ambiguous = await supabase_client.count(
            "scoring_results", {"routing_decision": "eq.human_review_ambiguous"}
        )
        pending = await supabase_client.count(
            "scoring_results", {"routing_decision": "eq.pending_sales_review"}
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Supabase count failed: {e}")

    today_utc = datetime.combine(date.today(), datetime.min.time(), tzinfo=timezone.utc)
    decisions_today = db.query(func.count(WorkbenchDecision.id)).filter(
        WorkbenchDecision.decided_at >= today_utc
    ).scalar() or 0

    return WorkbenchStats(
        queue_total=strategic + ambiguous + pending,
        strategic=strategic,
        ambiguous=ambiguous,
        pending_review=pending,
        decisions_today=decisions_today,
    )


@router.post("/decide/{visitor_activity_id}", response_model=DecisionRecord)
async def decide(
    visitor_activity_id: int,
    req: DecisionRequest,
    db: Session = Depends(get_db),
):
    """Record the human's decision, and move the item off the queue by
    updating scoring_results.routing_decision in Supabase.
    """
    # Look up current routing to record what changed
    rows = await supabase_client.select(
        table="scoring_results",
        columns="visitor_activity_id,contact_id,account_id,routing_decision",
        filters={"visitor_activity_id": f"eq.{visitor_activity_id}"},
        limit=1,
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Item not in queue")
    current = rows[0]
    previous = current.get("routing_decision", "")

    # Map the reviewer's action to the new routing_decision value in Supabase.
    if req.action == "approve":
        new_routing = "pipeline_owner_notified"
    elif req.action == "reject":
        new_routing = "no_action"
    else:  # modify
        if not req.new_routing:
            raise HTTPException(status_code=400,
                                detail="'modify' requires new_routing in body")
        new_routing = req.new_routing

    # Update Supabase so the queue reflects the human decision on next refresh.
    try:
        await supabase_client.patch(
            table="scoring_results",
            filters={"visitor_activity_id": f"eq.{visitor_activity_id}"},
            values={"routing_decision": new_routing},
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Supabase update failed: {e}")

    # Local audit record.
    rec = WorkbenchDecision(
        visitor_activity_id=visitor_activity_id,
        contact_id=current.get("contact_id"),
        account_id=current.get("account_id"),
        previous_routing=previous,
        action=req.action,
        new_routing=new_routing,
        notes=req.notes,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return rec


@router.get("/decisions", response_model=list[DecisionRecord])
def list_decisions(
    limit: int = Query(50, le=500),
    db: Session = Depends(get_db),
):
    """Recent human decisions — the audit trail judges can inspect."""
    return (
        db.query(WorkbenchDecision)
        .order_by(WorkbenchDecision.decided_at.desc())
        .limit(limit)
        .all()
    )
