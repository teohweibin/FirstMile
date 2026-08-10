export type DemoRun = {
  id: string
  operator_name: string
  run_at: string
  fetched_count: number
  processed_count: number
  match_count: number
  failure_count: number
  records_processed: number
  avg_score: number
  max_score: number
}

const summary = {
  visitors_total: 184,
  visitors_processed: 181,
  identifications: 126,
  scored: 119,
  suppressed_cleared: 92,
  suppressed_out: 27,
  routing_notifications_sent: 18,
  routing_needs_human: 7,
}

const runs: DemoRun[] = [
  { id: 'demo-route', operator_name: 'Route Operator', run_at: '2026-08-09T09:00:00Z', fetched_count: 22, processed_count: 22, match_count: 8, failure_count: 0, records_processed: 22, avg_score: 0.74, max_score: 0.94 },
  { id: 'demo-score', operator_name: 'Score Operator', run_at: '2026-08-09T08:59:00Z', fetched_count: 22, processed_count: 22, match_count: 14, failure_count: 0, records_processed: 22, avg_score: 0.71, max_score: 0.94 },
]

export const demoQueue = [
  { visitor_activity_id: 101, contact_id: 'demo-contact-101', account_id: 'demo-acct-aurora', icp_score: 0.93, routing_decision: 'human_review_strategic', scored_at: '2026-08-09T09:00:00Z', speed_to_lead_minutes: 4, contact_name: 'Aisha Rahman', contact_email: 'aisha@aurora-commerce.example', contact_title: 'Head of Operations', region: 'MY', consent_basis: 'legitimate_interest', account_name: 'Aurora Commerce', industry: 'Beauty & Personal Care', is_strategic: true, page_url: '/peak-season/11-11-capacity', duration_seconds: 542, ai_recommendation: 'Strategic account — assign a senior peak-season specialist within the 8-minute SLA.' },
  { visitor_activity_id: 103, contact_id: 'demo-contact-103', account_id: 'demo-acct-tide', icp_score: 0.81, routing_decision: 'human_review_ambiguous', scored_at: '2026-08-09T08:53:00Z', speed_to_lead_minutes: 7, contact_name: 'Minh Tran', contact_email: 'minh@tide-trail.example', contact_title: 'E-commerce Manager', region: 'VN', consent_basis: 'consent', account_name: 'Tide & Trail', industry: 'Apparel', is_strategic: false, page_url: '/pricing/fulfillment', duration_seconds: 386, ai_recommendation: 'Score is in the ambiguous band — review fulfilment volume before routing.' },
]

export const demoInsights = [
  { id: 'buying-group-demo', title: 'Pre-peak-season research burst at Aurora Commerce', kind: 'pattern', severity: 'warning', confidence: 0.92, summary: 'Three stakeholders reviewed capacity and pricing content within one week, signalling an active 11.11 vendor evaluation.', detail: { stakeholder_count: 3, avg_fit_score: 0.93 }, action: 'Assign a senior peak-season specialist within 8 minutes', action_target: '/workbench?account=demo-acct-aurora', generated_at: '2026-08-09T09:00:00Z' },
  { id: 'consent-demo', title: 'Two seller contacts need consent review', kind: 'anomaly', severity: 'critical', confidence: 0.95, summary: 'Demo consent records indicate a cross-region mismatch before outreach.', detail: { conflict_count: 2 }, action: 'Review the Consent Gate policy', action_target: '/ai/policies', generated_at: '2026-08-09T09:00:00Z' },
]

export function demoSummary() {
  return { ...summary }
}

export function demoRuns(limit = 20) {
  return runs.slice(0, limit)
}

export function triggerDemoRun() {
  const runId = `demo-${Date.now()}`
  const now = new Date().toISOString()
  Object.assign(summary, {
    visitors_total: summary.visitors_total + 12,
    visitors_processed: summary.visitors_processed + 12,
    identifications: summary.identifications + 8,
    scored: summary.scored + 8,
    suppressed_cleared: summary.suppressed_cleared + 5,
    suppressed_out: summary.suppressed_out + 2,
    routing_notifications_sent: summary.routing_notifications_sent + 1,
    routing_needs_human: summary.routing_needs_human + 1,
  })
  runs.unshift({ id: runId, operator_name: 'Demo Orchestrator', run_at: now, fetched_count: 12, processed_count: 12, match_count: 8, failure_count: 0, records_processed: 12, avg_score: 0.76, max_score: 0.93 })
  return { ok: true, run_id: runId, status: 'demo_completed', detail: 'Demo run completed — no external services were called.' }
}
