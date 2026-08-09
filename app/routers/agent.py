# app/routers/agent.py
"""Agent bridge — CC backend talks to Supervity Auto here.

Two responsibilities:
1. TRIGGER the Auto Orchestrator programmatically so judges only touch the
   Command Center (never see Supervity's UI).
2. SURFACE what the agent produced (recent runs, KPI counts, pipeline state)
   by reading directly from Supabase.

Env vars:
  SUPERVITY_API_KEY               — API key from auto.supervity.ai/u/api-keys
                                     (must be bound to the same org as
                                     SUPERVITY_ACTIVE_ORG below)
  SUPERVITY_TRIGGER_URL           — the endpoint URL from the workflow's
                                     "Operator Info - API Details" modal
  SUPERVITY_WORKFLOW_ID           — the workflowId shown in that same modal
                                     (identifies *which* workflow/version to
                                     run — the URL alone does not say this)
  SUPERVITY_ACTIVE_ORG            — x-active-org header value (e.g. "NEWBIE").
                                     Required — without it the API key can't
                                     be verified against the right workspace.
  SUPERVITY_TIMEZONE              — x-user-timezone header (e.g. "Asia/Singapore")
  SUPERVITY_NOTIFICATION_CHANNEL  — inputs[notification_channel], e.g. "slack"
  SUPERVITY_NOTIFICATION_TARGET   — inputs[notification_target] (channel/email)
  SUPERVITY_SALES_TEAM_EMAIL      — inputs[sales_team_email]
  SUPABASE_URL                    — used by supabase_client for reads
  SUPABASE_ANON_KEY               — used by supabase_client for reads

The trigger endpoint only accepts multipart/form-data (not JSON) and
requires workflowId + x-active-org — see trigger_orchestrator() below.
"""

import logging
import os
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..core import supabase_client
from ..core import demo_pipeline

log = logging.getLogger(__name__)
router = APIRouter(prefix="/agent", tags=["Agent"])


class TriggerRequest(BaseModel):
    """Optional per-run overrides. Sensible defaults if empty."""
    high_score_threshold: float | None = None
    low_score_threshold: float | None = None
    max_records_per_run: int | None = None
    suppression_period_days: int | None = None
    notification_channel: str | None = None
    notification_target: str | None = None
    sales_team_email: str | None = None


class TriggerResponse(BaseModel):
    ok: bool
    run_id: str | None = None
    status: str
    detail: str | None = None


# inputs[...] form fields — see the workflow's "Operator Info - API Details"
# modal in Supervity for the authoritative field list. Values with no
# sensible generic default read from env; anything still missing at request
# time raises a clear 501 instead of silently sending an empty field.
DEFAULT_INPUTS: dict[str, Any] = {
    "high_score_threshold": 0.7,
    "low_score_threshold": 0.3,
    "max_records_per_run": 100,
    "suppression_period_days": 30,
    "email_template": ".",
}


async def trigger_supervity(overrides: dict[str, Any] | None = None) -> TriggerResponse:
    """Core trigger logic — shared by the /agent/trigger REST endpoint and
    the AI Manager chat's trigger_pipeline tool (app/routers/chat.py).

    This endpoint is multipart/form-data (NOT JSON) and requires:
      - a top-level `workflowId` field (identifies which workflow to run)
      - x-active-org / x-source / x-user-timezone headers alongside the
        Authorization bearer token, or the token fails verification
      - every `inputs[...]` field the workflow declares
    (all confirmed against the workflow's own "API Details" modal in
    Supervity — this is not guessed.)
    """
    if demo_pipeline.enabled():
        run = demo_pipeline.trigger()
        return TriggerResponse(ok=True, run_id=run["run_id"], status="demo_completed", detail="Demo run completed — no Supervity workflow or notifications were invoked.")

    overrides = overrides or {}
    api_key = os.getenv("SUPERVITY_API_KEY", "")
    trigger_url = os.getenv("SUPERVITY_TRIGGER_URL", "")
    workflow_id = os.getenv("SUPERVITY_WORKFLOW_ID", "")
    active_org = os.getenv("SUPERVITY_ACTIVE_ORG", "")
    timezone = os.getenv("SUPERVITY_TIMEZONE", "Asia/Singapore")

    missing = [
        name for name, val in [
            ("SUPERVITY_API_KEY", api_key),
            ("SUPERVITY_TRIGGER_URL", trigger_url),
            ("SUPERVITY_WORKFLOW_ID", workflow_id),
            ("SUPERVITY_ACTIVE_ORG", active_org),
        ] if not val
    ]
    if missing:
        # Deliberate 501 (not 500) so the UI can render a helpful setup hint.
        raise HTTPException(
            status_code=501,
            detail=(
                f"Agent trigger not configured — missing: {', '.join(missing)}. "
                "Set these in the backend .env (get workflowId / x-active-org "
                "from the workflow's 'API Details' modal in Supervity), then "
                "restart backend."
            ),
        )

    inputs = {**DEFAULT_INPUTS, **overrides}
    inputs.setdefault("notification_channel", os.getenv("SUPERVITY_NOTIFICATION_CHANNEL", ""))
    inputs.setdefault("notification_target", os.getenv("SUPERVITY_NOTIFICATION_TARGET", ""))
    inputs.setdefault("sales_team_email", os.getenv("SUPERVITY_SALES_TEAM_EMAIL", ""))

    missing_inputs = [k for k in ("notification_channel", "notification_target", "sales_team_email")
                       if not inputs.get(k)]
    if missing_inputs:
        raise HTTPException(
            status_code=501,
            detail=(
                f"Agent trigger not configured — missing inputs: {', '.join(missing_inputs)}. "
                "Set SUPERVITY_NOTIFICATION_CHANNEL / SUPERVITY_NOTIFICATION_TARGET / "
                "SUPERVITY_SALES_TEAM_EMAIL in the backend .env, then restart backend."
            ),
        )

    # httpx only sends real multipart/form-data (not urlencoded) when a
    # `files` payload is present — the (None, value) trick sends plain
    # string fields as multipart parts without an actual file upload.
    form_fields: dict[str, str] = {"workflowId": workflow_id}
    for key, value in inputs.items():
        form_fields[f"inputs[{key}]"] = str(value)
    multipart_files = {k: (None, v) for k, v in form_fields.items()}

    headers = {
        "Authorization": f"Bearer {api_key}",
        "x-source": "external",
        "x-active-org": active_org,
        "x-user-timezone": timezone,
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            r = await client.post(trigger_url, headers=headers, files=multipart_files)
            r.raise_for_status()
            data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
            return TriggerResponse(
                ok=True,
                run_id=str(data.get("run_id") or data.get("id") or ""),
                status=str(data.get("status") or "triggered"),
                detail=None,
            )
    except httpx.HTTPStatusError as e:
        log.exception("Auto trigger failed")
        return TriggerResponse(ok=False, status="error",
                               detail=f"HTTP {e.response.status_code}: {e.response.text[:200]}")
    except Exception as e:
        log.exception("Auto trigger crashed")
        return TriggerResponse(ok=False, status="error", detail=str(e))


@router.post("/trigger", response_model=TriggerResponse)
async def trigger_orchestrator(req: TriggerRequest = TriggerRequest()):
    """POST to Supervity Auto's workflow trigger endpoint.

    Also reachable by typing "run the pipeline" in the AI Manager chat
    (trigger_pipeline tool in app/routers/chat.py) or the Dashboard's
    "Run Pipeline" button — all three call trigger_supervity() above.
    """
    return await trigger_supervity(req.model_dump(exclude_none=True))


@router.get("/summary")
async def pipeline_summary():
    """Live KPI numbers for the Dashboard. Reads Supabase directly."""
    if demo_pipeline.enabled():
        return demo_pipeline.summary()
    try:
        totals = {
            "visitors_total": await supabase_client.count("visitor_activity"),
            "visitors_processed": await supabase_client.count(
                "visitor_activity", {"processed": "eq.true"}
            ),
            "identifications": await supabase_client.count("identification_results"),
            "scored": await supabase_client.count("scoring_results"),
            "suppressed_cleared": await supabase_client.count(
                "suppression_results", {"status": "eq.Cleared"}
            ),
            "suppressed_out": await supabase_client.count(
                "suppression_results", {"status": "eq.Suppressed"}
            ),
            "routing_notifications_sent": await supabase_client.count(
                "scoring_results", {"routing_decision": "eq.pipeline_owner_notified"}
            ),
            "routing_needs_human": await supabase_client.count(
                "scoring_results",
                {"routing_decision": "in.(human_review_strategic,human_review_ambiguous,pending_sales_review)"},
            ),
        }
        return totals
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Supabase read failed: {e}")


@router.get("/recent-runs")
async def recent_runs(limit: int = 20):
    """Recent Orchestrator/Operator run entries from operator_run_log."""
    if demo_pipeline.enabled():
        rows = demo_pipeline.recent_runs(limit)
        return {"runs": rows, "count": len(rows)}
    try:
        rows = await supabase_client.select(
            "operator_run_log",
            columns="id,operator_name,run_at,fetched_count,processed_count,match_count,failure_count,records_processed,avg_score,max_score",
            order="run_at.desc",
            limit=limit,
        )
        return {"runs": rows, "count": len(rows)}
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Supabase read failed: {e}")
