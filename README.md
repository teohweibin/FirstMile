# FirstMile — SEA First-Mile Peak-Season Revenue Capture AI

**An AI Employee that catches every e-commerce seller researching peak-season logistics capacity — and puts them in front of a human specialist within 8 minutes, before a rival 3PL signs them the same afternoon.**

Built for **first-mile logistics companies** (Ninja Van, GDEX, J&T, Lalamove, DHL eCommerce–style 3PLs) selling into SEA e-commerce brands during 11.11 / 12.12 / Raya / Christmas peak windows.

Two layers:
1. **Supervity Auto** — 5 autonomous Operators (Identify → Score → Suppress → Consent Gate → Route) that watch inbound signals and act.
2. **This repo — the Command Center** — 6 human surfaces (Dashboard, Workbench, AI Policies, AI Insights, AI Manager, Data Manager) to steer, audit, and course-correct those Operators. Every AI decision here is recorded, reversible, and explainable.

Full product context: **[`docs/PRD.md`](docs/PRD.md)**.

**🔴 Live demo:** _link updated shortly before the live demo — check back if this looks stale._

---

## The problem

In first-mile logistics, the biggest revenue opportunity isn't optimizing existing clients — it's catching B2B brands who are planning for peak season but haven't committed to a 3PL yet. A mid-size DTC brand visits a pricing page in September, spends 8 minutes reading about 11.11 capacity, and leaves without filling a form. Two days later an SDR finally notices — but the brand already signed with whichever rival called them that same afternoon. Speed-to-lead determines the win, and no one is watching the dashboard at 3pm on a Tuesday.

## How it works

**Layer 1 — Supervity Auto** runs 5 autonomous Operators against live visitor/CRM data: **Identify** (resolve a visitor to a company), **Score** (weighted ICP fit), **Suppress** (filter out rival 3PLs and bots), **Consent Gate** (block cross-border outreach until PDPA/GDPR/DPDP compliance is confirmed), **Route** (notify a specialist or auto-nurture, based on the policies below). Every run — and every field it processed — lands in Supabase, which this repo only ever reads.

**Layer 2 — the Command Center** (this repo) is where a human steers, audits, and overrides that pipeline:

- **Dashboard** — the peak-season countdown, live pipeline KPIs pulled straight from Supabase (not fixtures), and a one-click **Run Pipeline** that fires a real Orchestrator run and reflects the result within seconds.
- **AI Policies** — routing rules a RevOps user edits live, no redeploy, in either a structured condition/action builder or plain English. These aren't cosmetic: `POST /api/policies/evaluate` is called *by* the Consent Gate and Route Operators before they act, and every match is written to an audit log.
- **Workbench** — the human queue for exactly the cases the AI shouldn't decide alone: strategic accounts, ambiguous scores, cross-border consent conflicts. Approve / modify / reject, and the decision is recorded.
- **AI Insights** — four analyses (buying-group research bursts, rival 3PL scanning, consent-region mismatches, sales-desk overcapacity) recomputed from live Supabase data on every request, each with a severity and a real deep link into the surface that fixes it.
- **AI Manager** — a chat assistant (Groq/Gemini function-calling) that answers only from live tool calls against the pipeline — pipeline state, top leads, recent runs — and can trigger a real run on request. It never invents a number it can't back with a tool result.
- **Data Manager** — live health for every connected system. An integration only shows healthy when there's real evidence it's working; if the Route Operator hasn't actually sent a Slack message yet, it says so instead of a hardcoded green light.

## What's next

Every human decision made in the Workbench is already captured and audited — that's the foundation for a closed feedback loop where a specialist's correction reshapes future scoring, but that loop isn't wired up yet. Same for forecasting: the data to support it (historical scores, decisions, outcomes) is being collected, just not modeled yet.

---

## Prerequisites

| Tool | macOS | Windows | Why |
|------|-------|---------|-----|
| **Docker Desktop** | [Download](https://www.docker.com/products/docker-desktop/) | [Download](https://www.docker.com/products/docker-desktop/) | Runs backend, frontend, and Postgres in containers |
| **Git** | Pre-installed / `brew install git` | [Download](https://git-scm.com/download/win) | Clone the repo |

> **Windows:** WSL 2 must be enabled (Docker Desktop will prompt you).

---

## Getting Started

### 1. Clone and configure
```bash
git clone <this-repo-url>
cd FirstMile   # or whatever you named the folder
cp .env.example .env    # Windows: Copy-Item .env.example .env
```
The default `.env` runs the app with `AUTH_BYPASS=true` (auto-logs in as "Dev User") and no external services — good enough to click through the UI. For **live data, real Orchestrator triggers, and a grounded AI Manager**, fill in:

| Section | Where to get it |
|---|---|
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Your Supabase project settings |
| `SUPERVITY_API_KEY` | https://auto.supervity.ai/u/api-keys |
| `SUPERVITY_TRIGGER_URL` / `SUPERVITY_WORKFLOW_ID` / `SUPERVITY_ACTIVE_ORG` | The workflow's own **"Operator Info → API Details"** modal in Supervity — copy exactly, these are workflow-specific and won't work guessed |
| `SUPERVITY_NOTIFICATION_TARGET` / `SUPERVITY_SALES_TEAM_EMAIL` | Whatever Slack channel / inbox the Route Operator should notify |
| `GROQ_API_KEY` | https://console.groq.com/keys (free, ~30s signup) — powers AI Manager |

### 2. Start everything
```bash
# macOS / Linux
make up

# Windows (PowerShell) — handles a WSL2 port-conflict issue automatically
.\scripts\start.ps1
```
First run takes 2–5 min (image build). Subsequent runs ~15s.

### 3. Verify
```bash
docker compose ps
```
All three services (`postgres`, `backend`, `frontend`) should show `running`/`healthy`.

### 4. Open it

| Surface | URL |
|---|---|
| 🖥️ Command Center | http://localhost:3001 |
| ⚙️ API docs (Swagger) | http://localhost:8001/api/docs |
| 🗄️ Postgres | `localhost:5432` (`user` / `password`) |

---

## The 6 Command Center surfaces

| Surface | For | What it does |
|---|---|---|
| **Dashboard** (`/`) | All roles | Peak-season countdown, live KPIs, recent runs, one-click "Run Pipeline" |
| **Workbench** (`/workbench`) | Specialist / SDR | Human queue for leads the AI can't decide alone — approve / modify / reject, every decision audited |
| **AI Policies** (`/ai/policies`) | RevOps | Structured + natural-language rules, live-editable, evaluated by the Consent Gate & Route Operators before they act |
| **AI Insights** (`/ai/insights`) | VP Sales / RevOps | Real anomalies computed from live data, each with a suggested action |
| **AI Manager** (chat, any page) | All roles | Grounded Q&A + can trigger a real pipeline run — never fabricates numbers |
| **Data Manager** (`/data-manager`) | RevOps | Live health of every connected system — honest status, not hardcoded green |

---

## Stopping & Restarting

```bash
docker compose down                    # stop everything
docker compose restart backend         # restart one service (picks up code changes)
docker compose up -d --force-recreate backend   # restart AND reload .env changes (plain restart does NOT reload env vars)
docker compose up --build -d           # full rebuild after dependency changes
```

> **Windows:** double-click `restart-frontend.bat` if the UI feels sluggish (~10-15s fix, common on 8GB-RAM machines in dev mode).

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Port 3001/5432 already in use | Stop whatever's on that port, or change it in `docker-compose.yml` |
| `ERR_CONNECTION_RESET` on localhost (Windows) | WSL2 relay issue — use `.\scripts\start.ps1`, or `wsl --shutdown` then `docker compose up --build -d` |
| Containers crash-looping | `docker compose logs backend` — usually a missing env var |
| Changed `.env` but nothing happened | `docker compose restart` does **not** reload env vars — use `docker compose up -d --force-recreate <service>` |
| `/api/agent/trigger` returns 501 | Missing Supervity env vars — the error message lists exactly which ones |
| Data Manager shows a service as `not_configured` | Honest, not a bug — means there's no real evidence that integration has worked yet (e.g. Slack hasn't sent a message) |

---

## Project Structure

```
├── app/                    # Backend (FastAPI)
│   ├── main.py
│   ├── models/ schemas/ routers/     # policies, workbench, insights, agent, chat, data_manager, permission_matrix
│   └── core/                # database, storage, supabase_client
├── frontend/src/
│   ├── app/                 # Pages: dashboard, workbench, ai/policies, ai/insights, data-manager, settings
│   ├── components/          # ai/, layout/, ui/, brand/
│   └── context/              # AIContext (chat state)
├── alembic/versions/        # DB migrations
├── docs/
│   ├── PRD.md                # ⭐ full product spec — problem, personas, USPs, roadmap
│   ├── USER_FLOW.html
│   ├── command-center-guide.md
│   └── Audit System Guide.md
├── docker-compose.yml
└── .env.example              # every env var this app reads, documented
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.11 + FastAPI |
| Frontend | Next.js 15 + React 19 + Tailwind + Framer Motion |
| Database | PostgreSQL 15 (local) + Supabase (system of record) |
| ORM | SQLAlchemy 2 + Alembic |
| AI | Groq (Llama 3.3 70B, function-calling) → Gemini → Claude → keyword fallback |
| Orchestration | Supervity Auto — 5 Operators |
| Containers | Docker Compose |
