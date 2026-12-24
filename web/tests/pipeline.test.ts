/** Runs the real pipeline on a real database: in-memory Postgres, or TEST_DATABASE_URL if you set DATABASE_URL to it. */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { chat } from '@/server/chat'
import { query } from '@/server/db'
import { getInsights } from '@/server/insights'
import { runPipeline } from '@/server/pipeline'
import { analyzePolicy, checkConflicts, createPolicy, deletePolicy, listPolicies, togglePolicy, updatePolicy } from '@/server/policies'
import { decide, pipelineSummary, recordVisit, reviewQueue } from '@/server/queries'
import { resetSampleData, simulateVisitors } from '@/server/seed'
import { saveSettings } from '@/server/settings'

vi.mock('next/server', () => ({ after: (fn: () => unknown) => fn() }))
const one = async (sql: string, params: unknown[] = []) => (await query<{ n: number }>(sql, params))[0].n

beforeAll(async () => void (await resetSampleData()))

describe('pipeline', () => {
  it('has a week of history that fills every outcome', async () => {
    const routes = await query<{ r: string; n: number }>('select routing_decision as r, count(*)::int as n from scoring_results group by 1 order by 2 desc')
    console.log(routes.map((x) => `${x.r}=${x.n}`).join(' '), await pipelineSummary())
    expect(routes.map((x) => x.r)).toEqual(expect.arrayContaining([
      'specialist_notified', 'human_review_strategic', 'human_review_ambiguous', 'blocked_consent', 'suppressed', 'deduplicated', 'nurture',
    ]))
  })

  it('processes waiting visitors once, even when two runs start together', async () => {
    const waiting = await one('select count(*)::int as n from visitor_activity where not processed')
    expect(waiting).toBeGreaterThan(0)
    const [a, b] = await Promise.all([runPipeline(), runPipeline()])
    expect(a.fetched + b.fetched).toBe(waiting)
    expect(await one('select count(*)::int as n from visitor_activity v where processed and not exists (select 1 from identification_results i where i.visitor_activity_id = v.id)')).toBe(0)
    expect((await runPipeline()).fetched).toBe(0)
  })

  it('never sends a lead whose newest consent is not valid', async () => {
    await simulateVisitors(60)
    await runPipeline()
    expect(await one(`select count(*)::int as n from scoring_results s join consent_results k using (visitor_activity_id)
      where s.routing_decision in ('specialist_notified','pipeline_owner_notified') and k.outcome <> 'approved'`)).toBe(0)
    expect(await one(`select count(*)::int as n from scoring_results s where s.contact_id is not null
      and s.routing_decision in ('specialist_notified','pipeline_owner_notified')
      and (select status from consent_register c where c.contact_id = s.contact_id order by recorded_at desc limit 1) is distinct from 'active'`)).toBe(0)
  })

  it('changes behaviour on the next run when a policy changes', async () => {
    const visit = async (email: string) => {
      await query(`insert into contact (id, account_id, name, email, title, region) values ($1, 'ACC-9', $1, $1, 'Head of Ops', 'TH')`, [email])
      await query(`insert into consent_register (contact_id, region, basis, status, recorded_at) values ($1, 'TH', 'consent', 'active', now())`, [email])
      const { id } = await recordVisit({ email, url: '/pricing/fulfilment', duration_seconds: 400, country: 'th' })
      await runPipeline()
      return (await query<{ routing_decision: string }>('select routing_decision from scoring_results where visitor_activity_id = $1', [id]))[0].routing_decision
    }
    expect(await visit('one@siamskin.example')).toBe('specialist_notified')
    const policy = await createPolicy({ name: 'Hold TH', policy_type: 'logical', dsl: { conditions: [{ field: 'region', operator: 'eq', value: 'TH' }], actions: [{ type: 'flag_review' }] } })
    expect(policy.action_on_match).toBe('require_human_review')
    expect(await visit('two@siamskin.example')).toBe('pending_sales_review')
    expect(await one('select execution_count as n from policies where id = $1', [policy.id])).toBe(1)
    expect(await one('select count(*)::int as n from policy_evaluations where policy_id = $1', [policy.id])).toBe(1)
    await togglePolicy(policy.id)
    expect(await visit('three@siamskin.example')).toBe('specialist_notified')
    await deletePolicy(policy.id)
  })
})

describe('policies', () => {
  it('rejects a rule it cannot check, and previews one it can', async () => {
    await expect(createPolicy({ name: 'x', policy_type: 'natural_language', natural_language: 'Be nice' })).rejects.toThrow(/checkable/)
    const a = await analyzePolicy('Block sellers under 6,000 orders a month')
    expect(a.reason).toMatch(/would have matched [1-9]\d* of the last/)
    expect((await checkConflicts('Block sellers under 1,000 orders a month')).overrides.length).toBeGreaterThan(0)
  })
  it('re-reads an edited sentence and keeps an unedited one', async () => {
    const p = (await listPolicies()).find((x) => x.name === 'Small sellers go to nurture')!
    const edited = await updatePolicy(p.id, { natural_language: 'Nurture sellers under 2,000 orders a month.' })
    expect(edited.dsl.conditions[0].value).toBe('2000')
    expect((await updatePolicy(p.id, { priority: 7 })).dsl).toEqual(edited.dsl)
  })
})

describe('workbench', () => {
  it('records one decision per lead', async () => {
    const [lead] = await reviewQueue(1)
    const results = await Promise.allSettled([
      decide(lead.visitor_activity_id, { action: 'approve', notes: 'good' }),
      decide(lead.visitor_activity_id, { action: 'reject' }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(await one('select count(*)::int as n from workbench_decisions where visitor_activity_id = $1', [lead.visitor_activity_id])).toBe(1)
  })
})

it('validates settings', async () => {
  await expect(saveSettings({ low_score_threshold: 0.9 })).rejects.toThrow(/below/)
  await expect(saveSettings({ max_records_per_run: 0 })).rejects.toThrow(/between/)
})

describe('AI Manager without a model', () => {
  it.each([
    ["What's the current first-mile seller pipeline state?", 'get_pipeline_summary'],
    ['Show me the top-scored sellers researching peak-season capacity', 'get_top_leads'],
    ['How many sellers are waiting for a specialist in the sales desk queue?', 'get_review_queue'],
    ['Any rival 3PLs rate-scanning our pricing pages recently?', 'get_insights'],
    ['Show recent operator run history', 'get_recent_runs'],
    ['Which policies are active?', 'get_policies'],
    ['When is the next peak sale?', 'get_next_peak_season'],
    ['Why did Siam Skin get that score?', 'explain_lead'],
    ['Run the pipeline', 'run_pipeline'],
  ])('%s', async (message, tool) => {
    const reply = await chat({ message })
    expect(reply.tool_calls[0]?.name).toBe(tool)
    expect(reply.response).not.toMatch(/undefined|NaN|could not find/)
  })
})

it('computes insights from what is there', async () => {
  const ids = (await getInsights()).map((i) => i.id)
  expect(ids).toEqual(expect.arrayContaining(['rival-visits', 'specialist-capacity', 'consent-region-conflicts']))
})
