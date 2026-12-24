import { describe, expect, it } from 'vitest'
import {
  applyConsentPolicy, checkConsent, identify, pickRep, route, score, suppress,
  type Account, type ConsentRecord, type Contact, type Identity, type Rep, type Visitor,
} from '@/server/operators'
import { DEFAULT_SETTINGS } from '@/server/settings'

const now = new Date('2026-10-01T00:00:00Z')
const days = (n: number) => new Date(now.getTime() - n * 86_400_000)
const account: Account = {
  id: 'A1', name: 'Aurora', domain: 'aurora.example', industry: 'Beauty', region: 'MY', employees: 100,
  monthly_orders: 9000, is_strategic: false, is_customer: false, open_opportunity_owner: null,
}
const contact: Contact = {
  id: 'C1', account_id: 'A1', name: 'Aisha', email: 'aisha@aurora.example', title: 'Head of Ops', region: 'MY',
  do_not_contact: false, last_contacted_at: null,
}
const visitor = (over: Partial<Visitor> = {}): Visitor => ({
  id: 1, email: null, company_domain: null, url: '/pricing', duration_seconds: 200, country: 'MY',
  user_agent: 'Mozilla', created_at: now, ...over,
})
const directory = {
  contactsByEmail: new Map([[contact.email!, contact]]),
  accountsById: new Map([[account.id, account]]),
  accountsByDomain: new Map([[account.domain!, account]]),
  enrichmentByDomain: new Map([
    ['rival.example', { domain: 'rival.example', company_name: 'Rival', industry: 'Logistics', region: 'SG', employees: 1, monthly_orders: 0, is_competitor: true }],
  ]),
}
const who = (over: Partial<Identity> = {}): Identity => ({
  match_type: 'contact', contact, account, enrichment: null, company_domain: 'aurora.example',
  is_competitor: false, is_bot: false, do_not_contact: false, ...over,
})
const record = (over: Partial<ConsentRecord>): ConsentRecord => ({
  contact_id: 'C1', region: 'MY', basis: 'consent', status: 'active', recorded_at: days(30), expires_at: null, ...over,
})

describe('Identify', () => {
  it('prefers the person, then the company, then enrichment', () => {
    expect(identify(visitor({ email: 'AISHA@aurora.example ' }), directory)).toMatchObject({ match_type: 'contact', account: { id: 'A1' } })
    expect(identify(visitor({ company_domain: 'www.aurora.example' }), directory).match_type).toBe('account')
    expect(identify(visitor({ company_domain: 'rival.example' }), directory)).toMatchObject({ match_type: 'enrichment', is_competitor: true })
    expect(identify(visitor({ email: 'someone@gmail.com' }), directory)).toMatchObject({ match_type: 'none', company_domain: null })
  })
  it('uses the mail domain for an unknown colleague, and spots bots', () => {
    expect(identify(visitor({ email: 'new@aurora.example' }), directory)).toMatchObject({ match_type: 'account', contact: null })
    expect(identify(visitor({ user_agent: 'PriceCrawler/2.1' }), directory).is_bot).toBe(true)
  })
})

describe('Score', () => {
  it('matches messy titles and explains the result', () => {
    const rules = [
      { label: 'Senior', field: 'contact_title', operator: 'contains', value: 'Head,VP', weight: 1 },
      { label: 'Big', field: 'monthly_orders', operator: 'gte', value: '10000', weight: 3 },
    ]
    const r = score({ contact_title: 'Head of Ops', monthly_orders: 9000 }, rules)
    expect(r.score).toBe(0.25)
    expect(r.breakdown.map((b) => b.matched)).toEqual([true, false])
  })
})

describe('Suppress', () => {
  const lead = (id: number, s: number, w = who()) => ({ visitor: visitor({ id }), who: w, score: s })
  it('keeps the best visit per person and ignores its own batch as history', () => {
    const r = suppress([lead(1, 0.5), lead(2, 0.9)], new Set(), DEFAULT_SETTINGS, now)
    expect(r.get(2)!.status).toBe('Cleared')
    expect(r.get(1)!.status).toBe('Deduplicated')
  })
  it('drops rivals, bots, do-not-contact, customers, recent contacts and history', () => {
    const status = (w: Identity, history = new Set<string>(), s = 0.9) =>
      suppress([lead(1, s, w)], history, DEFAULT_SETTINGS, now).get(1)!.status
    expect(status(who({ is_competitor: true }))).toBe('Suppressed')
    expect(status(who({ is_bot: true }))).toBe('Suppressed')
    expect(status(who({ do_not_contact: true }))).toBe('Suppressed')
    expect(status(who({ account: { ...account, is_customer: true } }))).toBe('Suppressed')
    expect(status(who({ contact: { ...contact, last_contacted_at: days(3) } }))).toBe('Suppressed')
    expect(status(who({ contact: { ...contact, last_contacted_at: days(60) } }))).toBe('Cleared')
    expect(status(who(), new Set(['C1']))).toBe('Deduplicated')
    expect(status(who(), new Set(), 0.2)).toBe('Low priority')
  })
})

describe('Consent Gate', () => {
  it('lets the newest record win, so a later withdrawal beats an older consent', () => {
    expect(checkConsent(contact, [record({ recorded_at: days(200) }), record({ status: 'withdrawn', recorded_at: days(5) })], now)).toMatchObject({ status: 'withdrawn', outcome: 'blocked' })
    expect(checkConsent(contact, [record({ status: 'withdrawn', recorded_at: days(200) }), record({ recorded_at: days(5) })], now).outcome).toBe('approved')
    expect(checkConsent(contact, [record({}), record({ status: 'withdrawn' })], now).status).toBe('withdrawn')
  })
  it('blocks missing, expired and cross-region consent', () => {
    expect(checkConsent(contact, [], now)).toMatchObject({ status: 'no_record', outcome: 'blocked' })
    expect(checkConsent(contact, [record({ expires_at: days(1) })], now).status).toBe('expired')
    expect(checkConsent(contact, [record({ region: 'EU' })], now)).toMatchObject({ status: 'region_conflict', outcome: 'blocked' })
  })
  it('never lets a policy override withdrawn, expired or missing consent', () => {
    for (const records of [[record({ status: 'withdrawn' })], [record({ expires_at: days(1) })], []]) {
      const check = checkConsent(contact, records, now)
      for (const decision of ['allow', 'require_human_review', 'nurture'] as const) {
        expect(applyConsentPolicy(check, { decision, policy: 'p' }).outcome).toBe('blocked')
      }
    }
    const conflict = checkConsent(contact, [record({ region: 'EU' })], now)
    expect(applyConsentPolicy(conflict, { decision: 'require_human_review', policy: 'p' }).outcome).toBe('review')
    expect(applyConsentPolicy(checkConsent(contact, [record({})], now), { decision: 'deny', policy: 'p' }).outcome).toBe('blocked')
  })
})

describe('Route', () => {
  const reps: Rep[] = [
    { id: 'R1', name: 'Wei', region: 'SG', current_capacity: 1, max_capacity: 10 },
    { id: 'R2', name: 'Farah', region: 'MY', current_capacity: 5, max_capacity: 10 },
  ]
  const approved = { status: 'approved', outcome: 'approved', reason: 'ok' } as const
  const go = (over: Partial<Parameters<typeof route>[0]> = {}) =>
    route({ who: who(), score: 0.9, region: 'MY', consent: approved, verdict: null, reps, settings: DEFAULT_SETTINGS, ...over })

  it('sends high scores to the regional specialist or the deal owner', () => {
    expect(go()).toMatchObject({ routing: 'specialist_notified', assigned_to: 'Farah' })
    expect(go({ who: who({ account: { ...account, open_opportunity_owner: 'Dan' } }) })).toMatchObject({ routing: 'pipeline_owner_notified', assigned_to: 'Dan' })
  })
  it('sends the middle band to a person unless a policy fast-tracks it', () => {
    expect(go({ score: 0.5 }).routing).toBe('human_review_ambiguous')
    expect(go({ score: 0.5, verdict: { decision: 'allow', policy: 'p' } }).routing).toBe('specialist_notified')
  })
  it('never routes a blocked lead, even if a policy says allow', () => {
    expect(go({ consent: { status: 'withdrawn', outcome: 'blocked', reason: 'x' }, verdict: { decision: 'allow', policy: 'p' } }).routing).toBe('blocked_consent')
  })
  it('overflows to another region, then to review when everyone is full', () => {
    const full = reps.map((r) => ({ ...r, current_capacity: r.region === 'MY' ? 10 : r.current_capacity }))
    expect(go({ reps: full })).toMatchObject({ assigned_to: 'Wei' })
    expect(go({ reps: [] }).routing).toBe('pending_sales_review')
    expect(pickRep([], 'MY')).toBeNull()
  })
  it('asks a person to find the contact when only the company is known', () => {
    expect(go({ who: who({ contact: null, match_type: 'account' }) }).routing).toBe('pending_sales_review')
    expect(go({ who: who({ contact: null, match_type: 'account' }), score: 0.5 }).routing).toBe('no_action')
  })
})
