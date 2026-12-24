/** The Orchestrator: loads a batch, runs the five Operators in order, saves everything in one transaction. */
import { randomUUID } from 'node:crypto'
import { insertMany, PIPELINE_LOCK, transaction, type Db } from './db'
import { notifySales } from './notify'
import {
  applyConsentPolicy, buildContext, checkConsent, identify, leadKey, REVIEW_ROUTES, route, score, SENT_ROUTES, suppress,
  type Account, type ConsentCheck, type ConsentRecord, type Contact, type Enrichment, type IcpRule, type Rep,
  type RouteResult, type Visitor,
} from './operators'
import { evaluatePolicies, listPolicies, recordEvaluations, type Evaluation, type EvaluationRow, type Gate } from './policies'
import { describeConditions, type Context } from '@/lib/rules'
import { getSettings } from './settings'

export type RunResult = {
  run_id: string
  fetched: number
  identified: number
  cleared: number
  sent: number
  needs_human: number
  blocked: number
  remaining: number
  digest: string[]
}

/** A specialist's load: conversations they already had, plus everything assigned in the last 14 days. */
export const loadReps = (db: Db, now: Date) =>
  db.query<Rep>(
    `select r.id, r.name, r.region, r.max_capacity, r.base_load + (
       select count(*)::int from scoring_results s
       where s.assigned_to = r.name and s.routing_decision = 'specialist_notified' and s.routed_at > $1
     ) as current_capacity
     from sdr_roster r where r.active order by r.id`,
    [new Date(now.getTime() - 14 * 86_400_000).toISOString()],
  )

const included = (list: readonly string[], value: string) => list.includes(value)

/** Runs one batch inside the caller's transaction. `now` is a parameter so history can be replayed when seeding. */
export async function runBatch(db: Db, now: Date): Promise<RunResult> {
  // One run at a time: two people pressing Run cannot process the same visitor twice.
  await db.query('select pg_advisory_xact_lock($1)', [PIPELINE_LOCK])
  const runId = randomUUID()
  const settings = await getSettings(db)
  const visitors = await db.query<Visitor>(
    `select * from visitor_activity where not processed and created_at <= $1 order by created_at, id limit $2`,
    [now.toISOString(), settings.max_records_per_run],
  )

  const contacts = await db.query<Contact>('select * from contact')
  const accounts = await db.query<Account>('select * from account')
  const enrichment = await db.query<Enrichment>('select * from enrichment_data')
  const consents = await db.query<ConsentRecord>('select * from consent_register')
  const rules = await db.query<IcpRule>('select * from icp_rules order by id')
  const reps = await loadReps(db, now)
  const policies = await listPolicies(db)
  const history = await db.query<{ key: string }>(
    `select distinct coalesce(s.contact_id, s.account_id, i.company_domain) as key
     from scoring_results s join identification_results i using (visitor_activity_id)
     where s.routed_at > $1 and s.routing_decision <> 'blocked_consent'`,
    [new Date(now.getTime() - settings.suppression_period_days * 86_400_000).toISOString()],
  )

  // 1. Identify
  const directory = {
    contactsByEmail: new Map(contacts.filter((c) => c.email).map((c) => [c.email!.toLowerCase(), c])),
    accountsById: new Map(accounts.map((a) => [a.id, a])),
    accountsByDomain: new Map(accounts.filter((a) => a.domain).map((a) => [a.domain!, a])),
    enrichmentByDomain: new Map(enrichment.map((e) => [e.domain, e])),
  }
  const seen = visitors.map((visitor) => ({ visitor, who: identify(visitor, directory) }))

  // 2. Score everyone who was identified
  const leads = seen
    .filter(({ who }) => who.match_type !== 'none')
    .map(({ visitor, who }) => {
      const context = buildContext(visitor, who, now)
      const result = score(context, rules)
      context.icp_score = result.score
      return { visitor, who, context, ...result }
    })

  // 3. Suppress
  const suppression = suppress(leads, new Set(history.map((h) => h.key)), settings, now)
  const cleared = leads.filter((l) => suppression.get(l.visitor.id)!.status === 'Cleared')

  // Policies are asked before the Operator acts, and every match is written down.
  const evaluations: EvaluationRow[] = []
  const ask = (gate: Gate, visitorId: number, context: Context): Evaluation => {
    const verdict = evaluatePolicies(policies, gate, context)
    for (const p of verdict?.matched ?? []) {
      evaluations.push({
        policy_id: p.id,
        policy_name: p.name,
        run_id: runId,
        visitor_activity_id: visitorId,
        operator_source: gate,
        context,
        decision: p.action_on_match,
        reason: `Matched: ${describeConditions(p.dsl)}`,
        evaluated_at: now,
      })
    }
    return verdict
  }

  // 4. Consent Gate
  const consent = new Map<number, ConsentCheck>()
  for (const { visitor, who, context } of cleared) {
    const check = checkConsent(who.contact, consents.filter((c) => c.contact_id === who.contact?.id), now)
    context.consent_status = check.status
    consent.set(visitor.id, applyConsentPolicy(check, ask('consent_gate', visitor.id, context)))
  }

  // 5. Route, strongest lead first so it gets the first free specialist
  const routes = new Map<number, RouteResult>()
  for (const lead of [...cleared].sort((a, b) => b.score - a.score)) {
    const { visitor, who, context } = lead
    const check = consent.get(visitor.id)!
    const verdict = check.outcome === 'blocked' ? null : ask('route', visitor.id, context)
    const result = route({
      who, score: lead.score, region: (context.region as string) ?? null, consent: check, verdict, reps, settings,
    })
    const rep = reps.find((r) => r.id === result.rep_id)
    if (rep) rep.current_capacity += 1
    routes.set(visitor.id, result)
  }

  // Save results first, then mark the visitors done. One transaction: both happen or neither does.
  await insertMany(
    db, 'identification_results',
    ['visitor_activity_id', 'run_id', 'match_type', 'contact_id', 'account_id', 'company_domain', 'is_competitor', 'is_bot', 'do_not_contact', 'identified_at'],
    seen.map(({ visitor, who }) => ({
      visitor_activity_id: visitor.id, run_id: runId, match_type: who.match_type, contact_id: who.contact?.id,
      account_id: who.account?.id, company_domain: who.company_domain, is_competitor: who.is_competitor,
      is_bot: who.is_bot, do_not_contact: who.do_not_contact, identified_at: now,
    })),
  )
  await insertMany(
    db, 'scoring_results',
    ['visitor_activity_id', 'run_id', 'contact_id', 'account_id', 'icp_score', 'breakdown', 'context', 'scored_at', 'routing_decision', 'routing_reason', 'assigned_to', 'routed_at', 'speed_to_lead_minutes'],
    leads.map((l) => {
      const s = suppression.get(l.visitor.id)!
      const r = routes.get(l.visitor.id)
      const stopped = s.status === 'Suppressed' ? 'suppressed' : s.status === 'Deduplicated' ? 'deduplicated' : 'no_action'
      return {
        visitor_activity_id: l.visitor.id, run_id: runId, contact_id: l.who.contact?.id, account_id: l.who.account?.id,
        icp_score: l.score, breakdown: l.breakdown, context: l.context, scored_at: now,
        routing_decision: r?.routing ?? stopped, routing_reason: r?.reason ?? s.reason, assigned_to: r?.assigned_to,
        routed_at: r ? now : null,
        speed_to_lead_minutes: r ? (now.getTime() - l.visitor.created_at.getTime()) / 60_000 : null,
      }
    }),
  )
  await insertMany(
    db, 'suppression_results', ['visitor_activity_id', 'run_id', 'status', 'reason', 'checked_at'],
    leads.map((l) => ({ visitor_activity_id: l.visitor.id, run_id: runId, checked_at: now, ...suppression.get(l.visitor.id)! })),
  )
  await insertMany(
    db, 'consent_results', ['visitor_activity_id', 'run_id', 'consent_status', 'outcome', 'reason', 'checked_at'],
    cleared.map((l) => {
      const c = consent.get(l.visitor.id)!
      return { visitor_activity_id: l.visitor.id, run_id: runId, consent_status: c.status, outcome: c.outcome, reason: c.reason, checked_at: now }
    }),
  )
  await recordEvaluations(db, evaluations)

  const routed = [...routes.values()]
  const allowed = [...consent.values()].filter((c) => c.outcome !== 'blocked').length
  const sent = routed.filter((r) => included(SENT_ROUTES, r.routing))
  const scores = leads.map((l) => l.score)
  const log = (operator_name: string, fetched: number, matched: number, scored = false) => ({
    run_id: runId, operator_name, run_at: now, fetched_count: fetched, processed_count: fetched, match_count: matched,
    records_processed: fetched,
    avg_score: scored && scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    max_score: scored && scores.length ? Math.max(...scores) : null,
  })
  await insertMany(
    db, 'operator_run_log',
    ['run_id', 'operator_name', 'run_at', 'fetched_count', 'processed_count', 'match_count', 'records_processed', 'avg_score', 'max_score'],
    [
      log('Identify', visitors.length, leads.length),
      log('Score', leads.length, leads.length, true),
      log('Suppress', leads.length, cleared.length),
      log('Consent Gate', cleared.length, allowed),
      log('Route', cleared.length, sent.length),
    ],
  )
  await db.query(
    `update visitor_activity set processed = true
     where id in (select value::int from jsonb_array_elements_text($1::jsonb))`,
    [JSON.stringify(visitors.map((v) => v.id))],
  )
  const [{ n: remaining }] = await db.query<{ n: number }>(
    'select count(*)::int as n from visitor_activity where not processed',
  )

  const needsHuman = routed.filter((r) => included(REVIEW_ROUTES, r.routing)).length
  const digest = cleared
    .filter((l) => included([...SENT_ROUTES, ...REVIEW_ROUTES], routes.get(l.visitor.id)!.routing))
    .map((l) => {
      const r = routes.get(l.visitor.id)!
      const company = l.context.account_name ?? leadKey(l.who)
      return `${r.assigned_to ? `Call: ${r.assigned_to}` : 'Review in Workbench'} | ${company}${l.who.contact ? `, ${l.who.contact.name}` : ''} | fit ${l.score.toFixed(2)} | ${r.reason}`
    })
  return {
    run_id: runId, fetched: visitors.length, identified: leads.length, cleared: cleared.length, sent: sent.length,
    needs_human: needsHuman, blocked: cleared.length - allowed, remaining, digest,
  }
}

/** Runs a batch now, then tells the sales team once, after the data is safely saved. */
export async function runPipeline(): Promise<RunResult> {
  const result = await transaction((db) => runBatch(db, new Date()))
  if (result.digest.length) {
    await notifySales(result.run_id, `FirstMile: ${result.sent} to call, ${result.needs_human} to review`, result.digest)
  }
  return result
}
