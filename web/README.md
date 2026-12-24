# FirstMile, standalone

The FirstMile Command Center as one Next.js app that deploys to Vercel. It needs no Supervity account, no Python
service and no separate backend. The original hackathon version (`../app`, `../frontend`) is unchanged and still
depends on Supervity.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # rules, Operators and the full pipeline
```

Nothing has to be configured. Without a database the app runs on invented sample data held in memory.

## What replaced Supervity

| Before | Now |
|---|---|
| Operators as Supervity workflows | `src/server/operators.ts`: five pure functions |
| Orchestration and scheduling | `src/server/pipeline.ts`: one transaction per run, started by **Run Pipeline** or an incoming visit |
| Knowledge base rules | AI Policies, stored in Postgres and compiled to checkable conditions when saved |
| Human approval step | Workbench |
| Supervity chat | `src/server/chat.ts`: answers from the database, with an optional language model |

A run takes each unprocessed visitor through **Identify → Score → Suppress → Consent Gate → Route**. Policies can
change where a lead goes, but no policy can override missing, expired or withdrawn consent. FirstMile only notifies
the sales team. It never messages a prospect.

## Deploy to Vercel

1. Import the repository and set **Root Directory** to `web`.
2. In the project's **Storage** tab, connect a Neon Postgres database, then redeploy. This sets `DATABASE_URL`, and
   the tables are created on first use. Until then each server instance has its own temporary data.
3. Set `APP_PASSWORD` before using real leads. Without it, anyone with the link can see and change everything.

Every variable is optional and described in [`.env.example`](.env.example).

## Send real visits

Set `INGEST_TOKEN` and post from your website's server, never from the browser:

```bash
curl -X POST https://<your-app>/api/visitors \
  -H "x-ingest-token: $INGEST_TOKEN" -H "content-type: application/json" \
  -d '{"url":"/pricing/fulfilment","duration_seconds":240,"email":"buyer@brand.example","country":"MY"}'
```

Only `url` is required. `company_domain` and `user_agent` are also accepted. Set `DEMO_DATA=false` on a new database to start without
the sample companies.

## Limits

- Company identification matches visitors against the accounts and contacts in the database. No outside
  IP-to-company service is connected.
- There is no schedule. Each visit sent to `/api/visitors` starts a run, and so does the **Run Pipeline** button.
- Access is one shared password, not individual accounts.
