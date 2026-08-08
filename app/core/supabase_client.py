# app/core/supabase_client.py
"""Thin wrapper around Supabase PostgREST for read-only ops.

CC backend uses this to fetch operator run results, identification/scoring
results etc. so the Dashboard / Insights / Workbench show real agent output.

Env vars required:
  SUPABASE_URL         e.g. https://imgqralovkfqzgoupyzi.supabase.co
  SUPABASE_ANON_KEY    the anon/publishable key for read access
"""

import os
from typing import Any

import httpx


def _config() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_ANON_KEY", "")
    if not url or not key:
        raise RuntimeError(
            "SUPABASE_URL and SUPABASE_ANON_KEY must be set in the backend .env"
        )
    return url, key


def _headers() -> dict[str, str]:
    _, key = _config()
    return {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    }


async def select(
    table: str,
    columns: str = "*",
    filters: dict[str, str] | None = None,
    order: str | None = None,
    limit: int | None = None,
) -> list[dict[str, Any]]:
    """PostgREST GET /rest/v1/{table}?select=... — returns list of rows."""
    url, _ = _config()
    params: dict[str, str] = {"select": columns}
    if filters:
        params.update(filters)  # e.g. {"processed": "eq.true"}
    if order:
        params["order"] = order
    if limit:
        params["limit"] = str(limit)

    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{url}/rest/v1/{table}", params=params, headers=_headers())
        r.raise_for_status()
        return r.json()


async def rpc_query(sql: str) -> list[dict[str, Any]]:
    """Execute raw SQL via a hypothetical RPC. Not used yet — kept for future.

    Supabase REST does not accept arbitrary SQL from the anon key; complex
    joins are done in the SQL Editor or via a defined RPC function. For now
    we join in application code from the tables select() returns.
    """
    raise NotImplementedError("Use select() and join in application code")


async def patch(table: str, filters: dict[str, str], values: dict[str, Any]) -> list[dict[str, Any]]:
    """PostgREST PATCH — update rows matching filters."""
    url, _ = _config()
    headers = {**_headers(), "Content-Type": "application/json", "Prefer": "return=representation"}
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.patch(f"{url}/rest/v1/{table}", params=filters,
                               headers=headers, json=values)
        r.raise_for_status()
        return r.json() if r.content else []


async def count(
    table: str,
    filters: dict[str, str] | None = None,
    select_col: str = "*",
) -> int:
    """Return row count using PostgREST's HEAD + Content-Range header.

    Some tables have no `id` PK (e.g. identification_results uses
    visitor_activity_id). Default select is '*' which counts all rows.
    """
    url, _ = _config()
    params = dict(filters or {})
    params["select"] = select_col
    headers = {**_headers(), "Prefer": "count=exact", "Range-Unit": "items", "Range": "0-0"}
    async with httpx.AsyncClient(timeout=15.0) as client:
        r = await client.get(f"{url}/rest/v1/{table}", params=params, headers=headers)
        if r.status_code not in (200, 206):
            r.raise_for_status()
        # Content-Range: '0-0/233'  or  '*/233'
        cr = r.headers.get("Content-Range", "")
        try:
            return int(cr.split("/")[-1])
        except (ValueError, IndexError):
            return 0
