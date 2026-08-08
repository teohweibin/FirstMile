# FirstMile — SEA First-Mile Peak-Season Revenue Capture AI

**An AI Employee that catches every e-commerce seller researching peak-season logistics capacity — and puts them in front of a human specialist within 8 minutes, before a rival 3PL signs them the same afternoon.**

Built for **first-mile logistics companies** (Ninja Van, GDEX, J&T, Lalamove, DHL eCommerce–style 3PLs) selling into SEA e-commerce brands during 11.11 / 12.12 / Raya / Christmas peak windows.

Two layers:
1. **Supervity Auto** — 5 autonomous Operators (Identify → Score → Suppress → Consent Gate → Route) that watch inbound signals and act.
2. **This repo — the Command Center** — 6 human surfaces (Dashboard, Workbench, AI Policies, AI Insights, AI Manager, Data Manager) to steer, audit, and course-correct those Operators. Every AI decision here is recorded, reversible, and explainable.

Full product context: **[`docs/PRD.md`](docs/PRD.md)**.

---

## Judging criteria coverage

Mapped directly against the rubric, with where to actually verify each claim — not just where it's mentioned in copy.

| Criterion | Wt | Point split | Where it's real |
|---|---|---|---|
| **Business output** | 30 | Core problem 15 · quantified metric movement 10 · exception handling 5 | Catches sellers researching capacity *before* they fill a form, routes to a specialist inside an 8-min SLA (Dashboard urgent-alert bar + Workbench). KPIs on `/` are live counts from Supabase (ARR potential, enterprise-brand count, pipeline health %), not fixtures. Strategic accounts / ambiguous scores / consent conflicts are held for a human instead of auto-acting (Workbench + Consent Gate). |
| **Architecture on Auto** (agent + integrations) | 20 | 5+ real Operators 8 · orchestration depth 7 · integration realism + Data Manager 5 | 5 Operators confirmed live in `operator_run_log`: Identify, Score, Suppress, Consent Gate, Route. Full pipeline is triggerable end-to-end from the Command Center (`POST /api/agent/trigger`, or say "run the pipeline" to AI Manager). `/data-manager` live-pings 5 integrations (Supabase, local Postgres, Supervity, Slack, Outlook) — Slack/Outlook report an honest `not_configured` when there's no real send evidence yet, instead of a hardcoded green light. |
| **Customizability and Policies** | 20 | Applied before agent acts 8 · live no-code config 7 · auditability + breadth 5 | `POST /api/policies/evaluate` is called *by* the Consent Gate and Route Operators before they act — it's not UI decoration. `/ai/policies` supports structured (condition/action builder) and natural-language (AI-refined) policies, editable live, no redeploy. Every match writes to `policy_evaluations` for a full audit trail. |
| **AI Insights** | 15 | Real processed data 6 · non-trivial + correct severity 5 · actionable next step 4 | `/ai/insights` recomputes 4 insight types on every request directly from Supabase (buying-group clusters, competitor visitor scans, cross-region consent conflicts, SDR capacity) — critical/warning/info severity from real thresholds. Each card carries a real deep link (e.g. `/workbench?account=X`), not a generic redirect. |
| **Command Center and live demo** | 15 | Live dashboard 6 · grounded AI Manager 4 · coherent end-to-end run 5 | Dashboard auto-refreshes every 15s. AI Manager (Groq/Gemini function-calling) answers only from live tool output — pipeline summary, top leads, recent runs, and can trigger a real run — never fabricates numbers. "Run Pipeline" → real Supervity Orchestrator run → new `operator_run_log` rows → Dashboard/Data Manager reflect it within seconds. |
| **Total** | **100** | | |

**Bonus (+10, additive) — what's real vs. not claimed:**
- ✅ 5th Operator (Consent Gate) beyond the core 4, with cross-border PDPA/GDPR/DPDP policies.
- ✅ Deeper auditability/governance: `policy_evaluations` + `workbench_decisions` let a RevOps user trace *every* AI decision — who/what/why — without an engineer, straight from the UI.
- ⚠️ Honest gap: Workbench decisions are captured and audited today, but don't yet feed back automatically into future scoring — no closed-loop self-learning or forecasting yet. That's the natural next step on top of the existing audit trail, not something we're claiming is done.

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
