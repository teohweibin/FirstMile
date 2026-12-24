/**
 * The five Operators as pure functions: data in, decision out, no I/O.
 * pipeline.ts loads their inputs, runs them in order and saves every result.
 */
import { nextPeakSeason } from '@/lib/peak-season'
import { testCondition, type Condition, type Context, type Decision } from '@/lib/rules'
import type { PipelineSettings } from './settings'

export type Visitor = {
  id: number
  email: string | null
  company_domain: string | null
  url: string
  duration_seconds: number
  country: string | null
  user_agent: string | null
  created_at: Date
}
export type Contact = {
  id: string
  account_id: string | null
  name: string
  email: string | null
  title: string | null
  region: string | null
  do_not_contact: boolean
  last_contacted_at: Date | null
}
export type Account = {
  id: string
  name: string
  domain: string | null
  industry: string | null
  region: string | null
  employees: number | null
  monthly_orders: number | null
  is_strategic: boolean
  is_customer: boolean
  open_opportunity_owner: string | null
}
export type Enrichment = {
  domain: string
  company_name: string | null
  industry: string | null
  region: string | null
  employees: number | null
  monthly_orders: number | null
  is_competitor: boolean
}
export type ConsentRecord = {
  contact_id: string
  region: string
  basis: string
  status: string
  recorded_at: Date
  expires_at: Date | null
}
export type IcpRule = Condition & { label: string; weight: number }
export type Rep = {
  id: string
  name: string
  region: string
  current_capacity: number
  max_capacity: number
}

// ---------------------------------------------------------------------------
// 1. Identify: who is this?
// ---------------------------------------------------------------------------

export type Identity = {
  match_type: 'contact' | 'account' | 'enrichment' | 'none'
  contact: Contact | null
  account: Account | null
  enrichment: Enrichment | null
  company_domain: string | null
  is_competitor: boolean
  is_bot: boolean
  do_not_contact: boolean
}

export type Directory = {
  contactsByEmail: Map<string, Contact>
  accountsById: Map<string, Account>
  accountsByDomain: Map<string, Account>
  enrichmentByDomain: Map<string, Enrichment>
}

const BOT_AGENT = /bot|crawl|spider|headless|scrap|python-requests|curl\//i
const FREE_MAIL = new Set(['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com'])

export function identify(visitor: Visitor, dir: Directory): Identity {
  const email = visitor.email?.trim().toLowerCase() || null
  const mailDomain = email?.split('@')[1] ?? null
  const domain =
    visitor.company_domain?.trim().toLowerCase().replace(/^www\./, '') ||
    (mailDomain && !FREE_MAIL.has(mailDomain) ? mailDomain : null)

  const contact = (email && dir.contactsByEmail.get(email)) || null
  const account =
    (contact?.account_id && dir.accountsById.get(contact.account_id)) ||
    (domain && dir.accountsByDomain.get(domain)) ||
    null
  const enrichment = (domain && dir.enrichmentByDomain.get(domain)) || null

  return {
    match_type: contact ? 'contact' : account ? 'account' : enrichment ? 'enrichment' : 'none',
    contact,
    account,
    enrichment,
    company_domain: domain,
    is_competitor: enrichment?.is_competitor ?? false,
    is_bot: BOT_AGENT.test(visitor.user_agent ?? ''),
    do_not_contact: contact?.do_not_contact ?? false,
  }
}

/** Everything a policy or ICP rule may look at for one lead. */
export function buildContext(visitor: Visitor, who: Identity, now: Date): Context {
  const company = who.account ?? who.enrichment
  return {
    monthly_orders: company?.monthly_orders ?? null,
    employees: company?.employees ?? null,
    industry: company?.industry ?? null,
    account_name: who.account?.name ?? who.enrichment?.company_name ?? null,
    region: who.contact?.region ?? company?.region ?? null,
    country: visitor.country,
    contact_title: who.contact?.title ?? null,
    page_url: visitor.url,
    duration_seconds: visitor.duration_seconds,
    is_strategic: who.account?.is_strategic ?? false,
    has_open_opportunity: Boolean(who.account?.open_opportunity_owner),
    days_to_peak: nextPeakSeason(now).days,
  }
}

// ---------------------------------------------------------------------------
// 2. Score: how good a fit?
// ---------------------------------------------------------------------------

export type ScoreLine = { label: string; weight: number; matched: boolean }

export function score(ctx: Context, rules: IcpRule[]): { score: number; breakdown: ScoreLine[] } {
  const breakdown = rules.map((r) => ({ label: r.label, weight: r.weight, matched: testCondition(r, ctx) }))
  const total = rules.reduce((sum, r) => sum + r.weight, 0)
  const earned = breakdown.reduce((sum, line) => sum + (line.matched ? line.weight : 0), 0)
  return { score: total > 0 ? Math.round((earned / total) * 100) / 100 : 0, breakdown }
}

// ---------------------------------------------------------------------------
// 3. Suppress: should we leave them out?
// ---------------------------------------------------------------------------

export type Suppression = {
  status: 'Cleared' | 'Suppressed' | 'Deduplicated' | 'Low priority'
  reason: string
}
export type ScoredLead = { visitor: Visitor; who: Identity; score: number }

/** One person is one lead. With no known person, the company is. */
export const leadKey = (who: Identity) =>
  who.contact?.id ?? who.account?.id ?? who.company_domain ?? ''

/**
 * `alreadyInPipeline` is a snapshot taken before the batch starts, so a batch
 * can never mistake its own results for history.
 */
export function suppress(
  leads: ScoredLead[],
  alreadyInPipeline: ReadonlySet<string>,
  settings: PipelineSettings,
  now: Date,
): Map<number, Suppression> {
  const results = new Map<number, Suppression>()
  const seen = new Set<string>()
  const recent = now.getTime() - settings.suppression_period_days * 86_400_000

  // Best visit first, so the strongest signal is the one kept.
  for (const { visitor, who, score } of [...leads].sort((a, b) => b.score - a.score || a.visitor.id - b.visitor.id)) {
    const set = (status: Suppression['status'], reason: string) => results.set(visitor.id, { status, reason })
    const key = leadKey(who)

    if (who.is_competitor) set('Suppressed', 'Rival 3PL')
    else if (who.is_bot) set('Suppressed', 'Automated traffic')
    else if (who.do_not_contact) set('Suppressed', 'On the do-not-contact list')
    else if (who.account?.is_customer) set('Suppressed', 'Already a customer')
    else if (who.contact?.last_contacted_at && who.contact.last_contacted_at.getTime() > recent)
      set('Suppressed', `Contacted in the last ${settings.suppression_period_days} days`)
    else if (alreadyInPipeline.has(key)) set('Deduplicated', 'Already in the pipeline')
    else if (seen.has(key)) set('Deduplicated', 'Another visit in this run scored as high or higher')
    else if (score < settings.low_score_threshold) set('Low priority', 'Score below the low threshold')
    else {
      seen.add(key)
      set('Cleared', 'Cleared for the Consent Gate')
    }
  }
  return results
}

// ---------------------------------------------------------------------------
// 4. Consent Gate: are we allowed to contact them?
// ---------------------------------------------------------------------------

export type ConsentCheck = {
  status: 'approved' | 'withdrawn' | 'expired' | 'no_record' | 'region_conflict' | 'no_contact'
  outcome: 'approved' | 'blocked' | 'review'
  reason: string
}

export type PolicyVerdict = { decision: Decision; policy: string } | null

const restrictive = (r: ConsentRecord) => (r.status === 'withdrawn' ? 1 : 0)

/** The newest record wins. On a tie the most restrictive one does. */
export function latestConsent(records: ConsentRecord[]): ConsentRecord | null {
  return (
    [...records].sort(
      (a, b) => b.recorded_at.getTime() - a.recorded_at.getTime() || restrictive(b) - restrictive(a),
    )[0] ?? null
  )
}

export function checkConsent(contact: Contact | null, records: ConsentRecord[], now: Date): ConsentCheck {
  if (!contact) return { status: 'no_contact', outcome: 'approved', reason: 'Company known, no named person yet' }
  const latest = latestConsent(records)
  if (!latest) return { status: 'no_record', outcome: 'blocked', reason: 'No consent on record' }
  if (latest.status === 'withdrawn') return { status: 'withdrawn', outcome: 'blocked', reason: 'Consent was withdrawn' }
  if (latest.status === 'expired' || (latest.expires_at && latest.expires_at <= now))
    return { status: 'expired', outcome: 'blocked', reason: 'Consent has expired' }
  if (contact.region && contact.region !== latest.region)
    return {
      status: 'region_conflict',
      outcome: 'blocked',
      reason: `Consent was given under ${latest.region}, contact is in ${contact.region}`,
    }
  return { status: 'approved', outcome: 'approved', reason: `Valid ${latest.basis.replace(/_/g, ' ')} (${latest.region})` }
}

/**
 * Policies can tighten any result. They can only relax a region conflict:
 * withdrawn, expired and missing consent stay blocked whatever a policy says.
 */
export function applyConsentPolicy(check: ConsentCheck, verdict: PolicyVerdict): ConsentCheck {
  if (!verdict) return check
  const reason = `${check.reason}. Policy: ${verdict.policy}`
  if (verdict.decision === 'deny') return { ...check, outcome: 'blocked', reason }
  const adjustable = check.outcome === 'approved' || check.status === 'region_conflict'
  if (!adjustable) return check
  if (verdict.decision === 'require_human_review') return { ...check, outcome: 'review', reason }
  if (verdict.decision === 'allow') return { ...check, outcome: 'approved', reason }
  return check
}

// ---------------------------------------------------------------------------
// 5. Route: who should act?
// ---------------------------------------------------------------------------

export const REVIEW_ROUTES = ['human_review_strategic', 'human_review_ambiguous', 'pending_sales_review'] as const
export const SENT_ROUTES = ['specialist_notified', 'pipeline_owner_notified'] as const

export type Routing =
  | (typeof REVIEW_ROUTES)[number]
  | (typeof SENT_ROUTES)[number]
  | 'nurture'
  | 'blocked_consent'
  | 'suppressed'
  | 'deduplicated'
  | 'no_action'

export type RouteResult = { routing: Routing; reason: string; assigned_to: string | null; rep_id: string | null }

/** Same region first, then least loaded. Falls back to any region when that desk is full. */
export function pickRep(reps: Rep[], region: string | null): Rep | null {
  const load = (r: Rep) => r.current_capacity / r.max_capacity
  const free = reps.filter((r) => r.current_capacity < r.max_capacity).sort((a, b) => load(a) - load(b))
  return free.find((r) => r.region === region) ?? free[0] ?? null
}

export function route(input: {
  who: Identity
  score: number
  region: string | null
  consent: ConsentCheck
  verdict: PolicyVerdict
  reps: Rep[]
  settings: PipelineSettings
}): RouteResult {
  const { who, score, region, consent, verdict, reps, settings } = input
  const strategic = who.account?.is_strategic ?? false
  const to = (routing: Routing, reason: string, assigned_to: string | null = null, rep_id: string | null = null) => ({
    routing,
    reason,
    assigned_to,
    rep_id,
  })
  const review = (reason: string) => to(strategic ? 'human_review_strategic' : 'pending_sales_review', reason)

  if (consent.outcome === 'blocked') return to('blocked_consent', consent.reason)
  if (verdict?.decision === 'deny') return to('no_action', `Policy: ${verdict.policy}`)
  if (consent.outcome === 'review') return review(consent.reason)
  if (verdict?.decision === 'require_human_review') return review(`Policy: ${verdict.policy}`)
  if (verdict?.decision === 'nurture') return to('nurture', `Policy: ${verdict.policy}`)

  const fastTrack = verdict?.decision === 'allow'
  const high = score >= settings.high_score_threshold
  if (!who.contact) {
    return high || strategic || fastTrack
      ? review('Strong company match, but someone needs to find the right person')
      : to('no_action', 'Company known, no named person, and the score is not high')
  }
  if (!high && !fastTrack) return to('human_review_ambiguous', 'Score is between the low and high thresholds')

  const why = fastTrack ? `Policy: ${verdict!.policy}` : 'Score is above the high threshold'
  const owner = who.account?.open_opportunity_owner
  if (owner) return to('pipeline_owner_notified', `${why}. Open opportunity`, owner)
  const rep = pickRep(reps, region)
  if (!rep) return review('Every specialist is at capacity')
  const overflow = region && rep.region !== region ? `. ${region} desk is full or has no specialist` : ''
  return to('specialist_notified', why + overflow, rep.name, rep.id)
}
