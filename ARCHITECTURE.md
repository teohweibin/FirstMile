# Architecture

FirstMile is two layers with a hard boundary between them.

**Layer 1 (Supervity Auto)** decides and acts. It is the only layer that writes.
**Layer 2 (this repo)** steers, audits and overrides. It only ever reads the pipeline's output.

Supabase is the system of record sitting between them. The Command Center never writes to it — every number on screen is something an Operator actually produced.

---

## System overview

```mermaid
flowchart TB
    V["Visitor / inbound signal"] --> O["Orchestrator<br/>(Supervity Auto)"]

    O --> ID["Identify<br/>resolve visitor to company"]
    ID --> SC["Score<br/>weighted ICP fit"]
    SC --> SU["Suppress<br/>filter rival 3PLs and bots"]
    SU --> CG["Consent Gate<br/>PDPA / GDPR / DPDP check"]
    CG --> RT["Route<br/>notify specialist or nurture"]

    CG -.->|"evaluate"| POL["AI Policies engine<br/>POST /api/policies/evaluate"]
    RT -.->|"evaluate"| POL

    RT --> OUT["Specialist notified<br/>(Slack / email)"]
    RT --> WB["Workbench queue<br/>(human decides)"]

    ID & SC & SU & CG & RT --> SB[("Supabase<br/>system of record")]

    SB --> API["Backend API<br/>FastAPI"]
    POL --> API
    API --> CC["Command Center<br/>Next.js"]

    WB --> API

    style O fill:#1e293b,color:#fff
    style SB fill:#334155,color:#fff
    style POL fill:#7c3aed,color:#fff
    style CC fill:#0369a1,color:#fff
    style WB fill:#b45309,color:#fff
```

**Reading the diagram:** solid arrows are data flow, dotted arrows are policy evaluation. Note that policies are consulted *before* the Consent Gate and Route Operators act — not reported on afterwards.

---

## Layer 1 — the agent (Supervity Auto)

One Orchestrator coordinating five Operators. Each does one job end to end and returns a result; the Orchestrator passes context between them, retries on failure, and escalates to a human when a decision shouldn't be made alone.

| Operator | Question it answers | Writes to Supabase |
| --- | --- | --- |
| **Identify** | Which company is this visitor? | Identification result, match type |
| **Score** | How good a fit is this lead? | Weighted ICP score |
| **Suppress** | Should we contact them at all? | Suppression status, duplicate links |
| **Consent Gate** | Are we legally allowed to reach out? | Consent decision, region basis |
| **Route** | Who handles this, and how? | Routing decision, notification sent |

Delete any one and a specific capability disappears — which is the test for whether the decomposition is real rather than cosmetic.

### Why this order

The chain is a genuine hard dependency: you cannot score a lead you haven't identified, cannot suppress what you haven't scored, and must not route anything the Consent Gate hasn't cleared. Suppression runs **before** any outreach, and consent is checked **before** routing, so no message can leave ahead of its compliance check.

---

## Layer 2 — the Command Center (this repo)

Six surfaces over the same data, each for a different decision.

```mermaid
flowchart LR
    SB[("Supabase")] --> API["FastAPI backend"]
    PG[("Postgres<br/>local: policies,<br/>audit, workbench")] --> API

    API --> D["Dashboard<br/>live KPIs, run pipeline"]
    API --> W["Workbench<br/>human queue"]
    API --> P["AI Policies<br/>live-editable rules"]
    API --> I["AI Insights<br/>computed anomalies"]
    API --> M["AI Manager<br/>grounded chat"]
    API --> DM["Data Manager<br/>integration health"]

    style SB fill:#334155,color:#fff
    style PG fill:#334155,color:#fff
    style API fill:#0369a1,color:#fff
```

| Surface | Reads | Writes |
| --- | --- | --- |
| Dashboard | Supabase runs, scores, decisions | Triggers an Orchestrator run |
| Workbench | Escalated cases + full context | Human decision, audited |
| AI Policies | Policy store | Rule edits, evaluation log |
| AI Insights | Live Supabase data, recomputed per request | — |
| AI Manager | Tool calls against the pipeline | Can trigger a run |
| Data Manager | Evidence of real integration activity | — |

---

## The policy path

This is the part that matters most for governance, so it's worth being explicit.

```mermaid
sequenceDiagram
    participant Op as Consent Gate / Route
    participant API as Backend
    participant Pol as Policy engine
    participant Log as Audit log

    Op->>API: POST /api/policies/evaluate
    API->>Pol: match conditions against lead
    Pol-->>API: allow / block / escalate
    API->>Log: record evaluation + matched rule
    API-->>Op: decision
    Op->>Op: act on the decision
```

Three properties follow from this:

1. **Applied before the action.** The Operator asks, then acts. It does not act and get graded afterwards.
2. **Editable without code.** A RevOps user changes a rule in the UI; the next run behaves differently. No redeploy.
3. **Every evaluation logged.** Which rule matched, what it decided, when — so any decision can be traced back later.

---

## Data boundary

| | Supabase | Local Postgres |
| --- | --- | --- |
| **Holds** | Everything the Operators produced: runs, identifications, scores, suppressions, consent decisions, routing outcomes | Command Center's own state: policies, audit log, workbench decisions |
| **Written by** | Supervity Auto Operators only | The Command Center |
| **Read by** | Command Center (read-only) | Command Center |

The Command Center having **no write access to Supabase** is deliberate. It means no number on the dashboard can originate anywhere except a real Operator run.

---

## Honest status reporting

Two places where the system reports what is actually true rather than what looks good:

- **Data Manager** marks an integration healthy only when there is evidence it has worked — if the Route Operator has never sent a Slack message, it says `not_configured` rather than showing green.
- **AI Manager** answers only from live tool calls. If a tool returns nothing, it says so instead of producing a plausible number.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Orchestration | Supervity Auto — 1 Orchestrator, 5 Operators |
| Backend | Python 3.11 + FastAPI |
| Frontend | Next.js 15 + React 19 + Tailwind + Framer Motion |
| System of record | Supabase |
| Local DB | PostgreSQL 15 |
| ORM / migrations | SQLAlchemy 2 + Alembic |
| AI (Manager) | Groq (Llama 3.3 70B, function-calling) → Gemini → Claude → keyword fallback |
| Containers | Docker Compose |

---

## Not yet built

- **Closed feedback loop.** Workbench decisions are captured and audited, but a specialist's correction does not yet reshape future scoring.
- **Forecasting.** Historical scores, decisions and outcomes are being collected; nothing is modeled against them.
