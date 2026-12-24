/** Insights, patterns and actions. Each one is a query; if the data is not there, neither is the insight. */
import { query } from './db'
import { REVIEW_ROUTES } from './operators'
import { loadReps } from './pipeline'

export type Insight = {
  id: string
  title: string
  kind: 'pattern' | 'anomaly' | 'recommendation'
  severity: 'critical' | 'warning' | 'info'
  summary: string
  detail: Record<string, unknown>
  action: string
  action_target: string
  generated_at: Date
}
type Draft = Omit<Insight, 'generated_at'>
const s = (n: number) => (n === 1 ? '' : 's')

async function buyingGroups(): Promise<Draft | null> {
  const groups = await query<{ id: string; name: string; is_strategic: boolean; people: number; avg_score: number }>(
    `select a.id, a.name, a.is_strategic, count(distinct r.contact_id)::int as people, avg(r.icp_score) as avg_score
     from scoring_results r join account a on a.id = r.account_id join visitor_activity v on v.id = r.visitor_activity_id
     where v.created_at > now() - interval '7 days' and not a.is_customer
     group by a.id having count(distinct r.contact_id) >= 3
     order by a.is_strategic desc, people desc, avg_score desc`)
  const top = groups[0]
  if (!top) return null
  return {
    id: `buying-group-${top.id}`, kind: 'pattern', severity: top.is_strategic ? 'warning' : 'info',
    title: `${top.people} people from ${top.name} are researching you`,
    summary: `${top.people} different people from ${top.name} visited in the last 7 days, with an average fit of ${top.avg_score.toFixed(2)}. That usually means a buying team, so one specialist should own the whole account.`,
    detail: { accounts_with_3_or_more: groups.length, account: top.name, people: top.people, average_fit: Number(top.avg_score.toFixed(2)) },
    action: 'See this account in the Workbench', action_target: `/workbench?account=${top.id}`,
  }
}

async function rivals(): Promise<Draft | null> {
  const rows = await query<{ company: string; visits: number }>(
    `select e.company_name as company, count(*)::int as visits
     from identification_results i join enrichment_data e on e.domain = i.company_domain
     join visitor_activity v on v.id = i.visitor_activity_id
     where i.is_competitor and v.created_at > now() - interval '7 days' group by 1 order by 2 desc`)
  if (rows.length === 0) return null
  const visits = rows.reduce((n, r) => n + r.visits, 0)
  return {
    id: 'rival-visits', kind: 'anomaly', severity: 'warning',
    title: `Rival 3PLs visited ${visits} time${s(visits)} this week`,
    summary: `${rows.length} rival${s(rows.length)} viewed your pages. ${rows[0].company} came most often (${rows[0].visits} visit${s(rows[0].visits)}). All were suppressed before reaching sales.`,
    detail: Object.fromEntries(rows.slice(0, 5).map((r) => [r.company, r.visits])),
    action: 'Review the policies that guard pricing pages', action_target: '/ai/policies',
  }
}

async function consentConflicts(): Promise<Draft | null> {
  const [row] = await query<{ n: number; pairs: string[] | null }>(
    `select count(*)::int as n, array_agg(distinct split_part(reason, '. Policy:', 1)) as pairs from consent_results k
     where consent_status = 'region_conflict' and checked_at > now() - interval '7 days'`)
  if (row.n === 0) return null
  return {
    id: 'consent-region-conflicts', kind: 'anomaly', severity: row.n >= 5 ? 'critical' : 'warning',
    title: `${row.n} lead${s(row.n)} gave consent under a different region's law`,
    summary: `The Consent Gate stopped ${row.n} lead${s(row.n)} this week because the consent region does not match where the person is. None were contacted automatically.`,
    detail: { leads: row.n, examples: row.pairs?.slice(0, 3).join('; ') },
    action: 'Check the cross-border consent policy', action_target: '/ai/policies',
  }
}

async function capacity(): Promise<Draft | null> {
  const full = (await loadReps({ query }, new Date())).filter((r) => r.current_capacity >= r.max_capacity)
  if (full.length === 0) return null
  return {
    id: 'specialist-capacity', kind: 'recommendation', severity: 'warning',
    title: `${full.map((r) => r.name).join(', ')} ${full.length === 1 ? 'is' : 'are'} at capacity`,
    summary: `New ${full.map((r) => r.region).join(', ')} leads now go to the least busy specialist in another region.`,
    detail: Object.fromEntries(full.map((r) => [r.name, `${r.current_capacity} of ${r.max_capacity}`])),
    action: 'Send smaller sellers to nurture to free up time', action_target: '/ai/policies',
  }
}

/** The feedback loop: reviewers keep overruling the same kind of hold, so suggest changing the rule. */
async function reviewerFeedback(): Promise<Draft | null> {
  const [row] = await query<{ routing: string; total: number; approved: number }>(
    `select previous_routing as routing, count(*)::int as total, count(*) filter (where action = 'approve')::int as approved
     from workbench_decisions group by 1 having count(*) >= 5
     and (count(*) filter (where action = 'approve') >= 0.8 * count(*) or count(*) filter (where action = 'reject') >= 0.8 * count(*))
     order by 2 desc limit 1`)
  if (!row) return null
  const approves = row.approved * 2 > row.total
  return {
    id: 'reviewer-feedback', kind: 'recommendation', severity: 'info',
    title: `Reviewers almost always ${approves ? 'approve' : 'reject'} "${row.routing.replace(/_/g, ' ')}" leads`,
    summary: `${approves ? row.approved : row.total - row.approved} of ${row.total} decisions went the same way. A policy could make this call and save the queue.`,
    detail: { decisions: row.total, approved: row.approved },
    action: 'Write a policy for these leads', action_target: '/ai/policies',
  }
}

export async function getInsights(): Promise<Insight[]> {
  const now = new Date()
  const drafts = await Promise.all([buyingGroups(), rivals(), consentConflicts(), capacity(), reviewerFeedback()])
  const rank = { critical: 0, warning: 1, info: 2 }
  return drafts
    .filter((d) => d !== null)
    .map((d) => ({ ...d, generated_at: now }))
    .sort((a, b) => rank[a.severity] - rank[b.severity])
}

export async function getPatterns() {
  const [p] = await query<{ visits: number; pricing: number; avg_seconds: number | null; companies: number; dedup: number }>(
    `select count(*)::int as visits,
       count(*) filter (where url like '%pricing%' or url like '%capacity%')::int as pricing,
       avg(duration_seconds) filter (where url like '%pricing%' or url like '%capacity%') as avg_seconds,
       (select count(distinct account_id)::int from scoring_results r join visitor_activity x on x.id = r.visitor_activity_id
         where x.created_at > now() - interval '7 days') as companies,
       (select count(*)::int from suppression_results where status = 'Deduplicated' and checked_at > now() - interval '7 days') as dedup
     from visitor_activity where created_at > now() - interval '7 days'`)
  if (p.visits === 0) return []
  const patterns = []
  if (p.pricing)
    patterns.push({
      name: 'Pricing and capacity research', frequency: `${p.pricing} of ${p.visits} visits this week`, sample_size: p.visits,
      description: `Visitors spend ${Math.round(Number(p.avg_seconds))} seconds on these pages on average.`,
    })
  if (p.dedup)
    patterns.push({
      name: 'Repeat visits', frequency: `${p.dedup} this week`, sample_size: p.visits,
      description: 'Merged into an existing lead, so sales sees each person once.',
    })
  return patterns
}

export async function getActions() {
  const [row] = await query<{ waiting: number; strategic: number; oldest: Date | null }>(
    `select count(*)::int as waiting, count(*) filter (where routing_decision = 'human_review_strategic')::int as strategic, min(routed_at) as oldest
     from scoring_results where routing_decision = any($1::text[])`, [[...REVIEW_ROUTES]])
  if (row.waiting === 0) return []
  const hours = Math.round((Date.now() - row.oldest!.getTime()) / 3_600_000)
  return [
    {
      title: `Decide ${row.waiting} lead${s(row.waiting)} waiting in the Workbench`,
      priority: row.strategic ? 'critical' : 'high',
      estimated_impact: `${row.strategic} from strategic accounts. The oldest has waited ${hours} hour${s(hours)}.`,
      action_type: 'investigate', action_config: { route: '/workbench' },
    },
  ]
}
