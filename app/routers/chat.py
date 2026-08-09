# app/routers/chat.py
"""AI Manager chat — grounded Q&A over live pipeline state.

Round 2 requires answers grounded in actual records, never fabricated.

LLM selection (in order):
1. GEMINI_API_KEY set → Google Gemini with function-calling tools
2. ANTHROPIC_API_KEY set → Claude with tool-use
3. neither → keyword-matched replies over the same real data functions

Endpoint mounts at /api/ai/chat to match the frontend AIManager component's
contract: request {message, history, context:{page}}, response {response,
tool_calls, model_used}.
"""

import json
import logging
import os
from typing import Any

import httpx
from fastapi import APIRouter
from pydantic import BaseModel

from ..core import supabase_client
from ..core import demo_pipeline

log = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["AI Manager"])


class ChatMessage(BaseModel):
    role: str  # 'user' | 'assistant'
    content: str


class ChatContext(BaseModel):
    page: str | None = None


class ChatRequest(BaseModel):
    message: str
    history: list[ChatMessage] = []
    context: ChatContext = ChatContext()


class ToolCall(BaseModel):
    id: str
    name: str
    args: dict[str, Any]
    result: Any | None = None


class ChatResponse(BaseModel):
    response: str
    tool_calls: list[ToolCall] = []
    model_used: str
    suggested_followups: list[str] = []


# ---------------------------------------------------------------------------
# Grounded data functions
# ---------------------------------------------------------------------------


async def _pipeline_summary() -> dict[str, int]:
    if demo_pipeline.enabled():
        demo = demo_pipeline.summary()
        return {"visitors_total": demo["visitors_total"], "visitors_processed": demo["visitors_processed"], "identifications": demo["identifications"], "scored": demo["scored"], "cleared": demo["suppressed_cleared"], "suppressed": demo["suppressed_out"], "human_review_queue": demo["routing_needs_human"]}
    return {
        "visitors_total": await supabase_client.count("visitor_activity"),
        "visitors_processed": await supabase_client.count("visitor_activity", {"processed": "eq.true"}),
        "identifications": await supabase_client.count("identification_results"),
        "scored": await supabase_client.count("scoring_results"),
        "cleared": await supabase_client.count("suppression_results", {"status": "eq.Cleared"}),
        "suppressed": await supabase_client.count("suppression_results", {"status": "eq.Suppressed"}),
        "human_review_queue": await supabase_client.count(
            "scoring_results",
            {"routing_decision": "in.(human_review_strategic,human_review_ambiguous,pending_sales_review)"},
        ),
    }


async def _top_leads(limit: int = 5) -> list[dict[str, Any]]:
    if demo_pipeline.enabled():
        return demo_pipeline.top_leads(limit)
    rows = await supabase_client.select(
        "scoring_results",
        columns="visitor_activity_id,contact_id,account_id,icp_score,routing_decision",
        order="icp_score.desc.nullslast",
        limit=limit,
    )
    account_ids = {r["account_id"] for r in rows if r.get("account_id")}
    if not account_ids:
        return rows
    accounts = await supabase_client.select(
        "account", columns='"Id","Name","Industry"',
        filters={"Id": f"in.({','.join(account_ids)})"}, limit=len(account_ids),
    )
    by_id = {a["Id"]: a for a in accounts}
    for r in rows:
        acct = by_id.get(r.get("account_id"))
        r["account_name"] = acct["Name"] if acct else None
        r["industry"] = acct.get("Industry") if acct else None
    return rows


async def _recent_runs(limit: int = 5) -> list[dict[str, Any]]:
    if demo_pipeline.enabled():
        return demo_pipeline.recent_runs(limit)
    return await supabase_client.select(
        "operator_run_log",
        columns="operator_name,run_at,records_processed,failure_count",
        order="run_at.desc",
        limit=limit,
    )


# Tool registry — name → (executor, description, args-schema)
TOOL_SCHEMAS = [
    {
        "name": "get_pipeline_summary",
        "description": "Current pipeline counters: visitors seen/processed, identifications, scoring, human queue, cleared/suppressed.",
        "parameters": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "get_top_leads",
        "description": "Top-scored leads (all statuses). Returns visitor_activity_id, contact_id, account_id, icp_score, routing_decision.",
        "parameters": {"type": "object", "properties": {
            "limit": {"type": ["integer", "string"], "description": "How many rows to return (default 5). Pass as a number, e.g. 5."}
        }, "required": []},
    },
    {
        "name": "get_recent_runs",
        "description": "Recent Operator run entries from operator_run_log.",
        "parameters": {"type": "object", "properties": {
            "limit": {"type": ["integer", "string"], "description": "How many rows to return (default 5). Pass as a number, e.g. 5."}
        }, "required": []},
    },
    {
        "name": "trigger_pipeline",
        "description": (
            "Trigger a real run of the Supervity Auto Orchestrator (Identify/Score/Suppress/"
            "Route/Consent Gate) against live data. This has REAL side effects — if new leads "
            "are found it will actually notify the sales team via Slack and email. Only call "
            "this when the user explicitly asks to run/trigger/kick off/start the pipeline — "
            "never call it just to check status."
        ),
        "parameters": {"type": "object", "properties": {}, "required": []},
    },
]


def _suggest_followups(tool_calls: list[ToolCall], message: str) -> list[str]:
    """Deterministic, fast follow-up suggestions based on what was just discussed.

    No extra LLM round-trip — keeps AI Manager replies snappy.
    """
    tool_names = {t.name for t in tool_calls}
    text = message.lower()

    if "get_top_leads" in tool_names or "top" in text or "seller" in text:
        return [
            "How many are in the sales desk queue?",
            "Any rival 3PLs rate-scanning right now?",
            "Show recent operator runs",
        ]
    if "get_recent_runs" in tool_names or "recent" in text or "operator" in text:
        return [
            "What's the current pipeline state?",
            "Show me the top-scored sellers",
            "Which enterprise brands are researching peak season?",
        ]
    if "get_pipeline_summary" in tool_names or "pipeline" in text or "state" in text:
        return [
            "Show me the top peak-season sellers",
            "How many enterprise brands are in the queue?",
            "Any rival 3PL activity to worry about?",
        ]
    if "policy" in text or "polic" in text:
        return [
            "What's the current pipeline state?",
            "Show recent operator runs",
            "How many sellers are waiting for review?",
        ]
    if "insight" in text or "anomaly" in text or "pattern" in text:
        return [
            "Show me the top peak-season sellers",
            "How many are in the sales desk queue?",
            "Any consent / compliance flags right now?",
        ]
    # default
    return [
        "What's the current pipeline state?",
        "Show me the top peak-season sellers",
        "How many days until 11.11?",
    ]


async def _run_tool(name: str, args: dict[str, Any]) -> Any:
    try:
        if name == "get_pipeline_summary":
            return await _pipeline_summary()
        if name == "get_top_leads":
            return await _top_leads(int(args.get("limit", 5)))
        if name == "get_recent_runs":
            return await _recent_runs(int(args.get("limit", 5)))
        if name == "trigger_pipeline":
            from .agent import trigger_supervity
            result = await trigger_supervity()
            return result.model_dump()
        return {"error": f"unknown tool {name}"}
    except Exception as e:
        return {"error": str(e)}


# ---------------------------------------------------------------------------
# Groq path (fastest — preferred if key present)
# Llama 3.3 70B / Llama 4 Scout via OpenAI-compatible endpoint.
# ~5-10x faster than Gemini flash, generous free tier (14,400 req/day).
# ---------------------------------------------------------------------------

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"


async def _groq_reply(req: ChatRequest) -> ChatResponse:
    api_key = os.getenv("GROQ_API_KEY", "")
    model = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile")

    system = (
        "You are the AI Manager for the Inbound Revenue Capture AI Employee — "
        "a Southeast Asian E-commerce First-Mile Logistics sales-intelligence pipeline built on Supervity Auto. "
        "Customers are DTC brands / marketplace sellers (Shopify, Lazada, Shopee, TikTok Shop, WooCommerce) "
        "planning for peak-season events (11.11, 12.12, Raya, Christmas, Chinese New Year). "
        "The pipeline captures inbound signals from sellers researching capacity + pricing pages months ahead of peak, "
        "identifies the brand from company domain, scores by peak-season fit, and routes to a specialist "
        "within an 8-minute speed-to-lead SLA. "
        "Domain vocabulary: sellers / DTC brands / merchants (not 'shippers'), peak-season specialists (not 'SDRs'), "
        "3PL, first-mile, fulfillment, SKUs, monthly order volume, marketplace, peak season windows, "
        "SLA / speed-to-lead / capacity planning, buying teams (ops + fulfillment lead + finance). "
        "Answer questions strictly from tool output — never invent numbers. "
        "If tools return nothing, say so plainly. Keep answers concise and e-commerce-first-mile aware. "
        f"The user is currently viewing: {req.context.page or 'the Dashboard'}."
    )

    messages: list[dict[str, Any]] = [{"role": "system", "content": system}]
    for m in req.history:
        messages.append({"role": m.role, "content": m.content})
    messages.append({"role": "user", "content": req.message})

    tools = [
        {
            "type": "function",
            "function": {
                "name": t["name"],
                "description": t["description"],
                "parameters": t["parameters"],
            },
        }
        for t in TOOL_SCHEMAS
    ]

    executed_calls: list[ToolCall] = []
    async with httpx.AsyncClient(timeout=30.0) as client:
        for _hop in range(4):
            r = await client.post(
                GROQ_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": messages,
                    "tools": tools,
                    "tool_choice": "auto",
                    "temperature": 0.2,
                    "max_tokens": 1024,
                },
            )
            if r.status_code != 200:
                log.warning("Groq API error %s: %s", r.status_code, r.text[:500])
                fb = await _keyword_reply(req)
                fb.response = f"(Groq unavailable — HTTP {r.status_code}) " + fb.response
                return fb

            data = r.json()
            choices = data.get("choices") or []
            if not choices:
                return ChatResponse(response="(no response from Groq)", model_used=model)

            msg = choices[0].get("message", {})
            tool_calls = msg.get("tool_calls") or []
            content = msg.get("content") or ""

            if not tool_calls:
                return ChatResponse(
                    response=content or "(no text response)",
                    tool_calls=executed_calls,
                    model_used=model,
                    suggested_followups=_suggest_followups(executed_calls, req.message),
                )

            # Add assistant response (with tool_calls) to history
            messages.append({
                "role": "assistant",
                "content": content,
                "tool_calls": tool_calls,
            })

            # Execute each tool and append tool result messages
            for tc in tool_calls:
                func = tc.get("function", {})
                func_name = func.get("name", "")
                try:
                    args = json.loads(func.get("arguments") or "{}")
                    if not isinstance(args, dict):
                        args = {}
                except json.JSONDecodeError:
                    args = {}
                result = await _run_tool(func_name, args)
                executed_calls.append(ToolCall(
                    id=tc.get("id", f"call-{len(executed_calls)}"),
                    name=func_name,
                    args=args,
                    result=result,
                ))
                messages.append({
                    "role": "tool",
                    "tool_call_id": tc.get("id", ""),
                    "content": json.dumps(result, default=str),
                })

    return ChatResponse(
        response="Ran out of tool-hop budget.",
        tool_calls=executed_calls,
        model_used=model,
    )


# ---------------------------------------------------------------------------
# Gemini path (fallback)
# ---------------------------------------------------------------------------

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


async def _gemini_reply(req: ChatRequest) -> ChatResponse:
    api_key = os.getenv("GEMINI_API_KEY", "")
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    system = (
        "You are the AI Manager for the Inbound Revenue Capture AI Employee — "
        "a Southeast Asian E-commerce First-Mile Logistics sales-intelligence pipeline built on Supervity Auto. "
        "Customers are DTC brands / marketplace sellers (Shopify, Lazada, Shopee, TikTok Shop, WooCommerce) "
        "planning for peak-season events (11.11, 12.12, Raya, Christmas, Chinese New Year). "
        "The pipeline captures inbound signals from sellers researching capacity + pricing pages months ahead of peak, "
        "identifies the brand from company domain, scores by peak-season fit, and routes to a specialist "
        "within an 8-minute speed-to-lead SLA. "
        "Domain vocabulary: sellers / DTC brands / merchants (not 'shippers'), peak-season specialists (not 'SDRs'), "
        "3PL, first-mile, fulfillment, SKUs, monthly order volume, marketplace, peak season windows, "
        "SLA / speed-to-lead / capacity planning, buying teams (ops + fulfillment lead + finance). "
        "Answer questions strictly from tool output — never invent numbers. "
        "If tools return nothing, say so plainly. Keep answers concise and e-commerce-first-mile aware. "
        f"The user is currently viewing: {req.context.page or 'the Dashboard'}."
    )

    # Build history in Gemini contents format
    contents: list[dict[str, Any]] = []
    for m in req.history:
        role = "model" if m.role == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": m.content}]})
    contents.append({"role": "user", "parts": [{"text": req.message}]})

    tools_declaration = [{
        "function_declarations": [
            {"name": t["name"], "description": t["description"], "parameters": t["parameters"]}
            for t in TOOL_SCHEMAS
        ]
    }]

    executed_calls: list[ToolCall] = []
    async with httpx.AsyncClient(timeout=30.0) as client:
        for _hop in range(4):
            r = await client.post(
                GEMINI_URL.format(model=model),
                params={"key": api_key},
                headers={"Content-Type": "application/json"},
                json={
                    "systemInstruction": {"parts": [{"text": system}]},
                    "contents": contents,
                    "tools": tools_declaration,
                    "generationConfig": {"temperature": 0.2, "maxOutputTokens": 1024},
                },
            )
            if r.status_code != 200:
                fb = await _keyword_reply(req)
                fb.response = f"(Gemini unavailable — HTTP {r.status_code}) " + fb.response
                return fb

            data = r.json()
            candidates = data.get("candidates", [])
            if not candidates:
                return ChatResponse(response="(no response from Gemini)", model_used=model)
            parts = candidates[0].get("content", {}).get("parts", []) or []
            function_calls = [p["functionCall"] for p in parts if "functionCall" in p]
            text_bits = [p["text"] for p in parts if "text" in p]

            if not function_calls:
                answer = "\n".join(t for t in text_bits if t).strip() or "(no text response)"
                return ChatResponse(
                    response=answer, tool_calls=executed_calls, model_used=model,
                    suggested_followups=_suggest_followups(executed_calls, req.message),
                )

            # Feed model's function_call round back, then send tool results
            contents.append({"role": "model", "parts": parts})
            fr_parts = []
            for i, fc in enumerate(function_calls):
                result = await _run_tool(fc["name"], fc.get("args", {}) or {})
                executed_calls.append(ToolCall(
                    id=f"call-{len(executed_calls)}",
                    name=fc["name"],
                    args=fc.get("args", {}) or {},
                    result=result,
                ))
                fr_parts.append({"functionResponse": {"name": fc["name"], "response": {"result": result}}})
            contents.append({"role": "user", "parts": fr_parts})

    return ChatResponse(response="Ran out of tool-hop budget.",
                        tool_calls=executed_calls, model_used=model)


# ---------------------------------------------------------------------------
# Claude path (fallback if Anthropic key set instead)
# ---------------------------------------------------------------------------


async def _claude_reply(req: ChatRequest) -> ChatResponse:
    api_key = os.getenv("ANTHROPIC_API_KEY", "")
    model = "claude-opus-4-7"

    tools = [
        {"name": t["name"], "description": t["description"], "input_schema": t["parameters"]}
        for t in TOOL_SCHEMAS
    ]
    system = (
        "You are the AI Manager for an SEA E-commerce First-Mile Logistics Inbound Revenue Capture AI Employee "
        "(sellers on Shopify / Lazada / Shopee / TikTok Shop preparing for 11.11 / 12.12 / Raya / Christmas peak seasons). "
        "Domain vocab: sellers, DTC brands, peak-season specialists, 3PL, first-mile, fulfillment, SKUs, "
        "monthly order volume, 8-minute speed-to-lead SLA. "
        "Answer only from tool output — never invent numbers. Keep it concise."
        f" User viewing: {req.context.page or 'Dashboard'}."
    )
    messages: list[dict[str, Any]] = [
        *({"role": m.role, "content": m.content} for m in req.history),
        {"role": "user", "content": req.message},
    ]
    executed_calls: list[ToolCall] = []

    async with httpx.AsyncClient(timeout=30.0) as client:
        for _hop in range(4):
            r = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": api_key, "anthropic-version": "2023-06-01",
                         "content-type": "application/json"},
                json={"model": model, "max_tokens": 1024, "system": system,
                      "tools": tools, "messages": messages},
            )
            if r.status_code != 200:
                fb = await _keyword_reply(req)
                fb.response = f"(Claude unavailable — HTTP {r.status_code}) " + fb.response
                return fb
            data = r.json()
            tool_uses = [c for c in data.get("content", []) if c.get("type") == "tool_use"]
            texts = [c.get("text", "") for c in data.get("content", []) if c.get("type") == "text"]
            if not tool_uses:
                return ChatResponse(
                    response="\n".join(t for t in texts if t) or "(no response)",
                    tool_calls=executed_calls, model_used=model,
                    suggested_followups=_suggest_followups(executed_calls, req.message),
                )
            messages.append({"role": "assistant", "content": data["content"]})
            tool_results = []
            for tu in tool_uses:
                result = await _run_tool(tu["name"], tu.get("input", {}) or {})
                executed_calls.append(ToolCall(id=tu["id"], name=tu["name"],
                                                args=tu.get("input", {}) or {}, result=result))
                tool_results.append({"type": "tool_result", "tool_use_id": tu["id"],
                                     "content": str(result)})
            messages.append({"role": "user", "content": tool_results})

    return ChatResponse(response="Ran out of tool-hop budget.",
                        tool_calls=executed_calls, model_used=model)


# ---------------------------------------------------------------------------
# Keyword fallback (no LLM key)
# ---------------------------------------------------------------------------


async def _keyword_reply(req: ChatRequest) -> ChatResponse:
    m = req.message.lower().strip()
    if "trigger" in m or "kick off" in m or "kickoff" in m or ("run" in m and "pipeline" in m):
        from .agent import trigger_supervity
        result = await trigger_supervity()
        return ChatResponse(
            response=(
                f"Triggered — status: {result.status}." if result.ok
                else f"Trigger failed: {result.detail}"
            ),
            tool_calls=[ToolCall(id="k-0", name="trigger_pipeline", args={}, result=result.model_dump())],
            model_used="keyword-matcher",
            suggested_followups=["What's the current pipeline state?", "Show recent operator runs"],
        )
    if any(k in m for k in ("summary", "pipeline", "overall", "state", "how are we")):
        s = await _pipeline_summary()
        return ChatResponse(
            response=(
                f"Pipeline state: {s['visitors_total']} visitors, {s['visitors_processed']} processed. "
                f"{s['identifications']} matched to CRM, {s['scored']} scored, "
                f"{s['cleared']} cleared / {s['suppressed']} suppressed. "
                f"{s['human_review_queue']} waiting in Workbench."
            ),
            tool_calls=[ToolCall(id="k-1", name="get_pipeline_summary", args={}, result=s)],
            model_used="keyword-matcher",
            suggested_followups=_suggest_followups(
                [ToolCall(id="k-1", name="get_pipeline_summary", args={}, result=s)], req.message
            ),
        )
    if any(k in m for k in ("workbench", "queue", "review", "waiting", "exception")):
        top = await _top_leads(3)
        count = await supabase_client.count(
            "scoring_results",
            {"routing_decision": "in.(human_review_strategic,human_review_ambiguous,pending_sales_review)"},
        )
        preview = ", ".join(f"visitor {r['visitor_activity_id']} (score {r.get('icp_score')})" for r in top)
        return ChatResponse(
            response=f"{count} leads awaiting review. Top: {preview}. Open the Workbench to decide.",
            tool_calls=[ToolCall(id="k-2", name="get_top_leads", args={"limit": 3}, result=top)],
            model_used="keyword-matcher",
            suggested_followups=_suggest_followups(
                [ToolCall(id="k-2", name="get_top_leads", args={}, result=top)], req.message
            ),
        )
    if any(k in m for k in ("recent", "history", "log", "when did", "last run")):
        runs = await _recent_runs(5)
        lines = [f"{r['operator_name']} at {r['run_at']} — {r.get('records_processed', 0)} records"
                 for r in runs]
        return ChatResponse(
            response="Recent runs:\n" + "\n".join(f"• {ln}" for ln in lines) if lines else "No runs yet.",
            tool_calls=[ToolCall(id="k-3", name="get_recent_runs", args={"limit": 5}, result=runs)],
            model_used="keyword-matcher",
            suggested_followups=_suggest_followups(
                [ToolCall(id="k-3", name="get_recent_runs", args={}, result=runs)], req.message
            ),
        )
    if any(k in m for k in ("policy", "policies", "rule")):
        return ChatResponse(
            response="Policies are managed on the AI Policies page. Editable thresholds, and every evaluation is logged.",
            model_used="keyword-matcher",
            suggested_followups=_suggest_followups([], "policy"),
        )
    if any(k in m for k in ("insight", "pattern", "anomaly")):
        return ChatResponse(
            response="See the AI Insights page — patterns/anomalies from real agent output (buying groups, competitor visits, consent conflicts, capacity).",
            model_used="keyword-matcher",
            suggested_followups=_suggest_followups([], "insight"),
        )
    return ChatResponse(
        response=(
            "I answer from live pipeline data. Try:\n"
            "• 'What's the pipeline state?'\n"
            "• 'How many leads are waiting for review?'\n"
            "• 'Show recent operator runs'"
        ),
        model_used="keyword-matcher",
        suggested_followups=_suggest_followups([], ""),
    )


# ---------------------------------------------------------------------------
# Endpoint
# ---------------------------------------------------------------------------


@router.post("/chat", response_model=ChatResponse)
async def chat(req: ChatRequest):
    """Grounded answer from live pipeline data. Falls back gracefully.

    Priority: Groq (fastest, most generous free tier) → Gemini → Claude → keyword.
    """
    if os.getenv("GROQ_API_KEY"):
        return await _groq_reply(req)
    if os.getenv("GEMINI_API_KEY"):
        return await _gemini_reply(req)
    if os.getenv("ANTHROPIC_API_KEY"):
        return await _claude_reply(req)
    return await _keyword_reply(req)
