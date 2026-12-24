/** Everything the screens read, and the one thing a reviewer writes. */
import { after } from 'next/server'
import { demoData, isPersistent, query, transaction, type Row } from './db'
import { HttpError } from './http'
import { notifySales } from './notify'
import { pickRep, REVIEW_ROUTES, SENT_ROUTES } from './operators'
import { loadReps } from './pipeline'
import { getSettings } from './settings'

const quoted = (values: readonly string[]) => values.map((v) => `'${v}'`).join(',')
const REVIEW = quoted(REVIEW_ROUTES)
const SENT = quoted(SENT_ROUTES)

export async function pipelineSummary() {
  const [row] = await query<Record<string, number | null>>(`select
    (select count(*)::int from visitor_activity) as visitors_total,
    (select count(*)::int from visitor_activity where processed) as visitors_processed,
    (select count(*)::int from identification_results where match_type <> 'none') as identifications,
    (select count(*)::int from scoring_results) as scored,
    (select count(*)::int from suppression_results where status = 'Cleared') as suppressed_cleared,
    (select count(*)::int from suppression_results where status = 'Suppressed') as suppressed_out,
    (select count(*)::int from suppression_results where status = 'Deduplicated') as deduplicated,
    (select count(*)::int from consent_results where outcome = 'blocked') as consent_blocked,
    (select count(*)::int from scoring_results where routing_decision in (${SENT})) as routing_notifications_sent,
    (select count(*)::int from scoring_results where routing_decision in (${REVIEW})) as routing_needs_human,
    (select count(*)::int from scoring_results where routing_decision = 'human_review_strategic') as strategic_waiting,
    (select percentile_cont(0.5) within group (order by speed_to_lead_minutes) from scoring_results
      where routed_at > now() - interval '7 days') as speed_to_lead_median`)
  const settings = await getSettings()
  return {
    ...row,
    speed_to_lead_target: settings.speed_to_lead_target_minutes,
    persistent: isPersistent(),
    demo_data: demoData(),
  }
}

export const recentRuns = (limit: number) =>
  query('select * from operator_run_log order by id desc limit $1', [limit])

const LEAD = `select s.visitor_activity_id, s.contact_id, s.account_id, s.icp_score, s.breakdown, s.routing_decision,
    s.routing_reason, s.assigned_to, s.scored_at, s.speed_to_lead_minutes,
    c.name as contact_name, c.email as contact_email, c.title as contact_title,
    coalesce(c.region, a.region, s.context->>'region') as region,
    coalesce(a.name, s.context->>'account_name') as account_name,
    coalesce(a.industry, s.context->>'industry') as industry,
    coalesce(a.is_strategic, false) as is_strategic,
    v.url as page_url, v.duration_seconds, v.country, v.created_at,
    k.consent_status, k.reason as consent_reason
  from scoring_results s
  join visitor_activity v on v.id = s.visitor_activity_id
  left join contact c on c.id = s.contact_id
  left join account a on a.id = s.account_id
  left join consent_results k on k.visitor_activity_id = s.visitor_activity_id`

export type Lead = Row & {
  visitor_activity_id: number
  account_name: string | null
  contact_name: string | null
  icp_score: number
  routing_decision: string
  routing_reason: string
  breakdown: { label: string; weight: number; matched: boolean }[]
}

export const reviewQueue = (limit: number, accountId: string | null = null) =>
  query<Lead>(
    `${LEAD} where s.routing_decision in (${REVIEW}) and ($2::text is null or s.account_id = $2)
     order by coalesce(a.is_strategic, false) desc, s.icp_score desc, s.scored_at desc limit $1`,
    [limit, accountId],
  )

export const topLeads = (limit: number) =>
  query<Lead>(
    `${LEAD} where s.routing_decision not in ('suppressed', 'deduplicated')
     order by s.icp_score desc, s.scored_at desc limit $1`,
    [limit],
  )

/** Finds leads by visitor number, or by part of a company or person's name. */
export const findLeads = (term: string, limit: number) =>
  query<Lead>(
    `${LEAD} where s.visitor_activity_id::text = $1 or strpos(lower(a.name), lower($1)) > 0 or strpos(lower(c.name), lower($1)) > 0
     order by s.scored_at desc limit $2`,
    [term.trim(), limit],
  )

export async function workbenchStats() {
  const [row] = await query(`select
    count(*)::int as queue_total,
    count(*) filter (where routing_decision = 'human_review_strategic')::int as strategic,
    count(*) filter (where routing_decision = 'human_review_ambiguous')::int as ambiguous,
    count(*) filter (where routing_decision = 'pending_sales_review')::int as pending_review,
    (select count(*)::int from workbench_decisions where decided_at >= date_trunc('day', now())) as decisions_today
    from scoring_results where routing_decision in (${REVIEW})`)
  return row
}

export async function decide(visitorId: number, input: Record<string, unknown>) {
  const { action } = input
  if (action !== 'approve' && action !== 'reject' && action !== 'modify') {
    throw new HttpError(422, 'Choose approve, modify or reject.')
  }
  const notes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 2000) || null : null

  const decision = await transaction(async (db) => {
    // Lock the row, so two reviewers cannot both decide the same lead.
    const [lead] = await db.query<{ contact_id: string | null; account_id: string | null; routing_decision: string }>(
      `select contact_id, account_id, routing_decision from scoring_results
       where visitor_activity_id = $1 and routing_decision in (${REVIEW}) for update`,
      [visitorId],
    )
    if (!lead) throw new HttpError(409, 'This lead is no longer in the queue. Someone may have decided it already.')

    let routing = action === 'reject' ? 'no_action' : 'nurture'
    let assigned: string | null = null
    if (action === 'approve') {
      const [info] = await db.query<{ owner: string | null; region: string | null }>(
        `select a.open_opportunity_owner as owner, coalesce(c.region, a.region) as region
         from scoring_results s left join account a on a.id = s.account_id left join contact c on c.id = s.contact_id
         where s.visitor_activity_id = $1`,
        [visitorId],
      )
      const rep = info.owner ? null : pickRep(await loadReps(db, new Date()), info.region)
      assigned = info.owner ?? rep?.name ?? null
      if (!assigned) throw new HttpError(409, 'Every specialist is at capacity. Send this lead to nurture, or try again later.')
      routing = info.owner ? 'pipeline_owner_notified' : 'specialist_notified'
    }
    await db.query(
      `update scoring_results set routing_decision = $2, routing_reason = $3, assigned_to = $4, routed_at = now()
       where visitor_activity_id = $1`,
      [visitorId, routing, `Decided by a person${notes ? `: ${notes}` : ''}`, assigned],
    )
    const [record] = await db.query<Row & { id: number }>(
      `insert into workbench_decisions (visitor_activity_id, contact_id, account_id, previous_routing, action, new_routing, notes)
       values ($1, $2, $3, $4, $5, $6, $7) returning *`,
      [visitorId, lead.contact_id, lead.account_id, lead.routing_decision, action, routing, notes],
    )
    return { ...record, assigned_to: assigned }
  })

  if (decision.assigned_to) {
    const [lead] = await findLeads(String(visitorId), 1)
    after(() =>
      notifySales(null, `FirstMile: approved lead for ${decision.assigned_to}`, [
        `${lead.account_name ?? 'Unknown company'}${lead.contact_name ? `, ${lead.contact_name}` : ''} | fit ${lead.icp_score.toFixed(2)}${notes ? ` | ${notes}` : ''}`,
      ]),
    )
  }
  return decision
}

export const listDecisions = (limit: number) =>
  query('select * from workbench_decisions order by id desc limit $1', [limit])

/** Records a visit from the company's own website. */
export async function recordVisit(input: Record<string, unknown>): Promise<{ id: number }> {
  const str = (key: string, max: number) =>
    typeof input[key] === 'string' && input[key].trim() ? input[key].trim().slice(0, max) : null
  const url = str('url', 500)
  if (!url) throw new HttpError(422, 'url is required.')
  const duration = Number(input.duration_seconds ?? 0)
  if (!Number.isFinite(duration) || duration < 0) throw new HttpError(422, 'duration_seconds must be a positive number.')
  const [row] = await query<{ id: number }>(
    `insert into visitor_activity (email, company_domain, url, duration_seconds, country, user_agent)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [str('email', 200), str('company_domain', 200), url, Math.min(Math.round(duration), 86_400), str('country', 2)?.toUpperCase() ?? null, str('user_agent', 400)],
  )
  return row
}

type Health = 'healthy' | 'degraded' | 'down' | 'not_configured'

const utc = (d: Date) => `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`

export async function integrations() {
  const { activeProvider } = await import('./llm')
  const { emailConfigured, slackConfigured } = await import('./notify')
  const now = new Date()
  const item = (id: string, name: string, category: string, purpose: string, endpoint: string, health: Health, detail: string, latency_ms: number | null = null) =>
    ({ id, name, category, purpose, endpoint, health, detail, latency_ms, last_checked: now })

  const started = performance.now()
  let dbError: string | null = null
  await query('select 1').catch(() => (dbError = 'The database did not answer'))
  const latency = Math.round(performance.now() - started)
  if (dbError) {
    return [item('database', 'Database', 'database', 'Leads, results, policies and decisions', 'Postgres', 'down', dbError)]
  }

  const [run] = await query<{ run_at: Date; failure_count: number }>('select run_at, failure_count from operator_run_log order by id desc limit 1')
  const sends = await query<{ channel: string; ok: boolean; detail: string; sent_at: Date }>(
    'select distinct on (channel) channel, ok, detail, sent_at from notification_log order by channel, id desc')
  const channel = (id: string, name: string, endpoint: string, configured: boolean, env: string) => {
    const last = sends.find((s) => s.channel === id)
    const purpose = 'One digest per run to the sales team'
    if (!configured) return item(id, name, 'channel', purpose, endpoint, 'not_configured', `Set ${env}`)
    if (!last) return item(id, name, 'channel', purpose, endpoint, 'degraded', 'Configured, but nothing has been sent yet')
    return item(id, name, 'channel', purpose, endpoint, last.ok ? 'healthy' : 'down', `Last send ${utc(last.sent_at)}: ${last.detail}`)
  }
  const provider = activeProvider()
  return [
    item('database', 'Database', 'database', 'Leads, results, policies and decisions',
      isPersistent() ? 'Postgres (DATABASE_URL)' : 'In memory',
      isPersistent() ? 'healthy' : 'degraded',
      isPersistent() ? 'Connected' : 'No database connected. Changes can disappear between clicks until one is', latency),
    item('pipeline', 'Pipeline', 'workflow', 'Identify, Score, Suppress, Consent Gate, Route', 'Runs inside this app',
      run ? 'healthy' : 'not_configured', run ? `Last run ${utc(run.run_at)}` : 'No runs yet'),
    item('model', 'Language model', 'workflow', 'Free-form chat and reading plain-English policies',
      provider ? `${provider.name}: ${provider.model}` : 'Built-in answers',
      provider ? 'degraded' : 'not_configured',
      provider ? 'Key is set. Not test-called here' : 'Optional. Set GROQ_API_KEY, GEMINI_API_KEY, ANTHROPIC_API_KEY or AI_GATEWAY_API_KEY'),
    channel('slack', 'Slack', 'Incoming webhook', slackConfigured(), 'SLACK_WEBHOOK_URL'),
    channel('email', 'Email', 'Resend', emailConfigured(), 'RESEND_API_KEY, SALES_TEAM_EMAIL and NOTIFY_FROM_EMAIL'),
  ]
}

export function summarize(items: { health: Health }[]) {
  const count = (h: Health) => items.filter((i) => i.health === h).length
  return { total: items.length, healthy: count('healthy'), degraded: count('degraded'), down: count('down'), not_configured: count('not_configured') }
}

export async function getMatrix(): Promise<{ matrix: Record<string, string[]> }> {
  const rows = await query<{ role_id: string; permissions: string[] }>('select * from role_permissions')
  return { matrix: Object.fromEntries(rows.map((r) => [r.role_id, r.permissions])) }
}

export async function saveMatrix(input: Record<string, unknown>) {
  const matrix = input.matrix as Record<string, unknown>
  if (!matrix || typeof matrix !== 'object') throw new HttpError(422, 'matrix is required.')
  await transaction(async (db) => {
    for (const [role, permissions] of Object.entries(matrix).slice(0, 50)) {
      if (!Array.isArray(permissions)) throw new HttpError(422, `Permissions for ${role} must be a list.`)
      await db.query(
        `insert into role_permissions (role_id, permissions) values ($1, $2)
         on conflict (role_id) do update set permissions = excluded.permissions`,
        [role.slice(0, 50), JSON.stringify(permissions.map(String))],
      )
    }
  })
  return getMatrix()
}
