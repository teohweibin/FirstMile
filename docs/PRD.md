# PRD — SEA First-Mile Peak-Season Revenue Capture AI

**Team N1 · Track 4 (Sales Intelligence) · Supervity Autopilot Asia Hackathon 2026**

---

## 1. One-Liner

**An AI Employee that catches every e-commerce seller researching peak-season logistics capacity — and puts them in front of a human specialist within 8 minutes, before a rival 3PL signs them the same afternoon.**

Built for **first-mile logistics companies** (Ninja Van, GDEX, J&T, Lalamove, DHL eCommerce) selling into SEA e-commerce brands during 11.11 / 12.12 / Raya / Christmas peak windows.

---

## 2. The Problem

**In first-mile logistics, the biggest revenue opportunity isn't optimising existing clients — it's capturing B2B clients who are planning for peak season but haven't committed yet.**

Concrete scenario:
- A mid-size DTC brand visits our pricing page in September, planning 11.11 fulfilment.
- Spends **8 minutes** on the capacity planning page.
- **Doesn't fill a form.**
- Our sales team has **4 people covering all of SEA** — nobody is watching the dashboard at 3pm on a Tuesday.
- **2 days later**, our SDR discovers this "lead" — but the brand already signed with a rival who called them the same afternoon.

**Root causes:**
| Cause | Why it hurts |
|---|---|
| Peak-season demand is spiky (3–10× regular volume) | Sales team can't scale headcount for 60 days/year |
| Buyers research 60–90 days before committing | Traditional "wait for the form fill" misses them entirely |
| Speed-to-lead determines win rate (HBR: 100× at 5 min vs 30 min) | Manual triage is fatal |
| Rival 3PLs scan competitor pricing pages | Rate leakage during Q3/Q4 evaluation season |

---

## 3. Target Audience

### 🎯 Primary Buyer — **VP Sales / Head of Revenue** (First-Mile 3PL)
- **Company shape:** 100–2,000 employees, $50M–$500M ARR, SEA regional footprint
- **Pain:** Missing peak-season quota because inbound leads leak between form-fill and specialist handoff
- **KPI they care about:** Peak-season contract count, speed-to-lead, quota attainment
- **Buys because:** One saved enterprise contract pays for the product for a year

### 👤 Primary Daily User — **Peak-Season Sales Specialist / Enterprise Account Executive**
- **Daily job:** Work Workbench queue, call warm leads within 8 min of alert, close enterprise brand contracts
- **Frustration:** "I don't know a lead exists until the SDR emails me two days late"
- **Success looks like:** Every alert on my phone is a 30%-close-rate opportunity

### ⚙️ Secondary User — **Revenue Operations Manager**
- **Daily job:** Configure AI Policies, wire integrations (Slack, CRM, Marketplace APIs), tune scoring thresholds
- **Frustration:** "Our routing rules live in a Google Doc that no one updates"
- **Success looks like:** Judge / new hire can change a routing rule in the UI, live, without engineering

### 📞 Secondary User — **SDR (Sales Development Rep)**
- **Daily job:** Triage exceptions (leads AI wasn't sure about), qualify borderline sellers
- **Frustration:** "I re-do the AI's homework"
- **Success looks like:** I only see exceptions, never routine leads

### ❌ NOT the audience:
- ~~Logistics operations manager~~ (they run fleets, not sales)
- ~~E-commerce sellers themselves~~ (they're the *buyers* our system is looking for, not the users)
- ~~Warehouse workers~~ (different operations problem entirely)

---

## 4. User Flow

### Where users start and where they go next

```
                                LOG IN
                                   ↓
                          ┌─────────────────┐
                          │    DASHBOARD    │  ← default landing
                          │ Countdown +     │
                          │ 4 live KPIs +   │
                          │ Recent runs     │
                          └────────┬────────┘
                                   │
             ┌─────────────────────┼─────────────────────┐
             ↓                     ↓                     ↓
      ┌──────────────┐      ┌─────────────┐      ┌──────────────┐
      │ AI INSIGHTS  │      │  WORKBENCH  │      │  AI POLICIES │
      │              │      │             │      │              │
      │ "Something   │      │ "Show me    │      │ "Change how  │
      │  needs my    │      │  what I     │      │  routing     │
      │  attention"  │      │  should     │      │  decisions   │
      │              │      │  work now"  │      │  are made"   │
      └──────┬───────┘      └──────┬──────┘      └──────┬───────┘
             │                     │                     │
             │                     ↓                     │
             │           ┌───────────────────┐           │
             │           │ APPROVE / MODIFY  │           │
             │           │     / REJECT      │           │
             │           └────────┬──────────┘           │
             │                    │                      │
             ↓                    ↓                      ↓
                        ┌──────────────────┐
                        │   AI MANAGER     │ ← float button, any time
                        │      CHAT        │
                        │  "Ask questions  │
                        │   in plain       │
                        │   language"      │
                        └──────────────────┘

  DATA MANAGER   ← RevOps-only: monitor integration health, add sources
  SETTINGS       ← account, notifications, API keys
```

### Detailed step-by-step (Peak-Season Specialist, first hour of day)

| Step | Where | What they do | What system does |
|---|---|---|---|
| 1 | Login | Sign in | Auto-authenticate (dev mode) |
| 2 | Dashboard | Glance at countdown ("95 days to 11.11"), 4 KPIs | Pulls live pipeline stats every 15s |
| 3 | Dashboard → Insights | Click "AI Insights" | Shows 4 real anomalies (pre-peak burst, rival 3PL scan, consent conflict, capacity) |
| 4 | Insights → Workbench | Click "Route entire buying team to specialist" action | Deep-links to Workbench filtered to that account |
| 5 | Workbench | See queue of 208 scored inquiries, top = enterprise brand | Live-fetches from Supabase |
| 6 | Workbench detail | Click a seller row → see: pages visited, duration, buying group members, ICP score | Joins scoring_results + contact + account + visitor_activity |
| 7 | Workbench detail | Click **Approve** → assign to self | POST /workbench/decide → writes to workbench_decisions |
| 8 | Any page | Cmd+J to open AI Manager | Chat with Gemini + tool-use over live data |
| 9 | Ad-hoc question | Ask "How many enterprise brands researching 11.11 this week?" | Gemini calls get_top_leads tool → grounded answer |

### RevOps Manager weekly workflow

| Step | Where | What they do |
|---|---|---|
| 1 | AI Policies | Review last week's policy_evaluations (audit log) |
| 2 | AI Policies | See "SMB Auto-Nurture" fired 340×, "Peak-Season Priority" fired 12× |
| 3 | AI Policies | Tune threshold (e.g., raise Enterprise from 10K → 15K orders/mo) |
| 4 | Data Manager | Confirm all 5 integrations green (Supabase, Slack, Outlook, Postgres, Supervity) |
| 5 | Insights → Actions | Apply suggested action: "Overflow routing needed — Wei Ho at 32/30 capacity" |

---

## 5. Unique Selling Points (USPs)

### USP #1 — **Peak-Season Awareness** 🚨
No other sales tool has a **live countdown to 11.11 / 12.12 / Raya / Christmas** wired into every routing decision. Peak-Season Priority policy escalates leads within 90 days of a mega sale.

### USP #2 — **8-Minute Speed-to-Lead SLA** ⚡
Backed by HBR research (5-min response = 100× qualification rate). The Peak-Season Priority policy hard-enforces this via the Route Operator.

### USP #3 — **Live-Editable AI Policies** ✏️
Every routing rule lives in the UI, editable in seconds — no engineering, no redeploy. **Judges can change a threshold live during demo and see it take effect on the next Operator run.**

### USP #4 — **Two-Layer Architecture** 🏗️
- **Layer 1** (Supervity Auto): 5 autonomous Operators — Identify / Score / Suppress / Route / Consent Gate
- **Layer 2** (Command Center): 6 human surfaces to steer, audit, and course-correct
- Every AI decision is a) recorded in an audit log b) reversible in Workbench c) explainable via Insights

### USP #5 — **Consent-Native, Multi-Jurisdiction** 🛡️
Only tool with a **5th Operator (Consent Gate)** enforcing PDPA + GDPR + DPDP cross-border rules before any outreach. Cross-border DTC sellers (Malaysia → EU/US/JP) are the fastest-growing segment; every rival tool ignores this.

### USP #6 — **Grounded AI Manager Chat** 🎯
Gemini-powered natural-language Q&A that **calls tools against live Supabase data** — never fabricates numbers. Ask "Which enterprise brands researched capacity this week?" and get a real answer with the underlying rows.

---

## 6. Feature Map — 6 Command Center Surfaces

| # | Surface | For | Purpose |
|---|---|---|---|
| 1 | **Dashboard** | All roles | At-a-glance state — countdown, 4 KPIs, recent runs |
| 2 | **Workbench** | Specialist / SDR | Work the exception queue — approve / modify / reject leads |
| 3 | **AI Policies** | RevOps | Configure routing rules, review evaluation audit log |
| 4 | **AI Insights** | VP Sales / RevOps | Real anomalies from live data + suggested actions |
| 5 | **AI Manager (chat)** | All roles | Natural-language Q&A over live pipeline |
| 6 | **Data Manager** | RevOps | Integration health monitoring |

---

## 7. AI vs Human Decision Boundary

### ✅ AI does autonomously (no human required)

| Task | Why safe |
|---|---|
| Identify visitor → company domain via IP enrichment | Read-only, easily reversed |
| Score by ICP fit (industry, size, page depth) | Deterministic, replayable |
| Suppress rival 3PL / bot visits | Domain matched against known list |
| Auto-nurture SMB sellers (<500 orders/mo) | Low-value, high-volume — human bottleneck removed |
| Draft outreach message (never send) | Human sees + edits before send |
| Log every decision to audit table | Compliance requirement |
| Route to territory specialist | Rule-based, transparent |

### 🚦 Human MUST approve (blocked by Consent Gate / Workbench)

| Task | Why gated |
|---|---|
| **Enterprise brand contact** (>10K orders/mo) | Six-figure ARR at stake, worth 5 min of human judgment |
| **Cross-border consent conflict** (MY→EU / IN→US) | Regulatory (PDPA / GDPR / DPDP) |
| **Regulated Parcel** (lithium batteries, cosmetics with alcohol, aerosols) | IMDG compliance, cross-border shipping restrictions |
| **Send outreach message** | Every send is a brand touchpoint — brand voice consistency |
| **Contract terms / pricing exceptions** | Never automated |
| **Policy change** | Any RevOps change logged with user attribution |
| **Data source addition** | Integration credentials require human validation |

### 🤝 Hybrid (AI recommends, human decides in seconds)

| Task | Flow |
|---|---|
| Reassign lead to different specialist | AI suggests based on capacity; human clicks Approve/Modify |
| Escalate ambiguous score | AI flags "confidence 55%"; human resolves via Workbench |
| Handle rate shopper visits | AI flags suspicion; human checks and adds to suppress list |

---

## 8. Improvement Roadmap — How to make it easier / more capable

### Phase 1 — Ship-blockers (next 2 weeks)
- [ ] **Mobile-responsive Workbench** — specialists work on-the-go; today it's desktop-first
- [ ] **Slack / Teams alerts** — when Peak-Season Priority fires, ping specialist in Slack DM with lead link
- [ ] **Email digest** for VP Sales — daily "what happened yesterday" summary
- [ ] **Persistent AI Manager chat history** — currently resets on refresh

### Phase 2 — 30 days
- [ ] **Auto-drafted outreach messages** — Gemini generates first draft based on visited pages; specialist edits
- [ ] **Native CRM sync** (HubSpot / Salesforce / Zoho) — every approve/reject writes back to CRM
- [ ] **Predictive scoring (ML)** — train on historical wins / losses, not just rules
- [ ] **Multi-language support** — Bahasa Malaysia, Bahasa Indonesia, Vietnamese, Thai, Simplified Chinese
- [ ] **Voice AI callback** — after 8-min alert, AI voice call to warm-lead form fields

### Phase 3 — 90 days
- [ ] **Rev-tech benchmark** — anonymous industry benchmarks (e.g., "your speed-to-lead beats 78% of SEA 3PLs")
- [ ] **Peak-season simulator** — "what if 11.11 volume doubles?" — surge routing recommendations
- [ ] **Buyer-side portal** — sellers see estimated capacity, book intro call — closes the loop
- [ ] **Marketplace ingest** (Shopee Partner API, Lazada Seller API) — pull public seller catalogs to enrich scoring

### Improvements that lower cognitive load
| Change | Impact |
|---|---|
| Onboarding tour first login | Specialist productive in <10 min |
| Keyboard-first Workbench (J/K to navigate, A/R/M to decide) | 3× throughput |
| One-click "Approve & call" | Reduces context switch to phone |
| Persistent filter presets | "Show me only Enterprise brands in Trans-Pacific lane" |

---

## 9. Success Metrics

### For the buyer (VP Sales)
- **Speed-to-lead p50**: from 2 days → **<8 minutes**
- **Peak-season contract win rate**: baseline +40% Q4 vs Q4 prior year
- **Specialist productivity**: leads worked/rep/day up 3×
- **Compliance incidents**: 0 (Consent Gate enforces)

### For the daily user (Specialist)
- **Time from alert → phone call**: <8 min p90
- **False-positive rate on Workbench queue**: <10% (else raise Auto-Nurture threshold)
- **Deals sourced via AI vs manual outreach**: >60% via AI within 90 days

### For the product itself (Round 2 rubric)
- **Round 2 score**: 90+/100
  - AI Policies flexibility (20 pts): editable in UI, judges can change live ✅
  - Additional Operators (10 pts): Consent Gate (5th) shipped ✅
  - AI Insights (15 pts): 4 real insights from live data ✅
  - Data Manager (10 pts): 5 integrations monitored ✅

---

## 10. Non-Goals (What we deliberately do NOT do)

- ❌ **Operations / fleet management** — that's a different product for a different buyer
- ❌ **B2C last-mile tracking** — not our audience (consumers, not sellers)
- ❌ **Freight quote engine** — we route inquiries, don't price them
- ❌ **Contract signing / e-sign** — hand-off to DocuSign at approve
- ❌ **Marketing automation** — hand-off to HubSpot / Mailchimp after routing decision

---

## Appendix A — Tech Stack

- **Frontend**: Next.js 15 + React 19 + Tailwind + shadcn/ui + Framer Motion
- **Backend**: FastAPI + SQLAlchemy 2 + Alembic + Pydantic v2
- **DB**: Supabase (Postgres) — system of record; local Postgres for CC-internal state
- **AI**: Gemini (function-calling for chat, LLM for natural-language policy evaluation)
- **Orchestration**: Supervity Auto (5 Operators: Identify / Score / Suppress / Route / Consent Gate)
- **Runtime**: Docker Compose (backend + local Postgres + frontend)
- **Public tunnel**: ngrok (Supervity Cloud → local backend)

## Appendix B — Round 2 Rubric Coverage

| Rubric Item | Points | Where Covered |
|---|---|---|
| AI Policies engine + flexibility | 20 | `/ai/policies` — 7 live policies, live-editable |
| 5th Operator (Consent Gate) | 5+ | Supervity workflow — calls `/api/policies/evaluate` |
| AI Insights | 15 | `/ai/insights` — 4 insights from real Supabase data |
| AI Manager (grounded chat) | 15 | `/api/ai/chat` — Gemini + tool-use, never fabricates |
| Data Manager | 10 | `/data-manager` — 5 live integration health checks |
| Workbench (exception queue) | 10 | `/workbench` — join across 4 tables, approve/modify/reject |
| Dashboard + polish | 10 | `/` — countdown, live KPIs, recent runs, peak-season branding |
| Consent / compliance | 5 | Consent Gate + cross-border policies |
| Round 2 dataset ingested | 5 | 549 visitors, 296 contacts, 68 accounts, 209 in workbench |
| Real end-to-end flow | 5 | Supervity → CC policy eval → Workbench decision → audit log |
