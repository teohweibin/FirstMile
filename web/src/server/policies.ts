import { insertMany, query, type Db } from './db'
import { HttpError } from './http'
import { askJson } from './llm'
import {
  compileText, DECISION_TEXT, decisionFromActions, describeConditions, FIELDS, testDsl, validateDsl,
  type Context, type Decision, type Dsl,
} from '@/lib/rules'

export type Policy = {
  id: string
  name: string
  description: string
  natural_language: string
  summary: string | null
  policy_type: 'logical' | 'natural_language'
  dsl: Dsl
  refined_instruction: string | null
  ai_instruction: string | null
  entity_name: string | null
  applies_to: Gate
  action_on_match: Decision
  is_active: boolean
  priority: number
  tags: string[]
  execution_count: number
  last_executed_at: Date | null
  created_at: Date
  updated_at: Date
}

/** The two Operators that ask the policy engine before they act. */
export type Gate = 'consent_gate' | 'route'
const GATES: Gate[] = ['consent_gate', 'route']
const DECISIONS = Object.keys(DECISION_TEXT) as Decision[]

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

// The strictest matching policy wins.
const STRICTNESS: Record<Decision, number> = { deny: 3, require_human_review: 2, nurture: 1, allow: 0 }

export type Evaluation = { decision: Decision; policy: string; matched: Policy[] } | null

export function evaluatePolicies(policies: Policy[], gate: Gate, ctx: Context): Evaluation {
  const matched = policies.filter((p) => p.is_active && p.applies_to === gate && testDsl(p.dsl, ctx))
  if (matched.length === 0) return null
  const winner = matched.reduce((best, p) =>
    STRICTNESS[p.action_on_match] > STRICTNESS[best.action_on_match] ? p : best,
  )
  return { decision: winner.action_on_match, policy: winner.name, matched }
}

export type EvaluationRow = {
  policy_id: string
  policy_name: string
  run_id: string | null
  visitor_activity_id: number | null
  operator_source: Gate
  context: Context
  decision: Decision
  reason: string
  evaluated_at: Date
}

export async function recordEvaluations(db: Db, rows: EvaluationRow[]): Promise<void> {
  if (rows.length === 0) return
  await insertMany(
    db,
    'policy_evaluations',
    ['policy_id', 'policy_name', 'run_id', 'visitor_activity_id', 'operator_source', 'context', 'decision', 'reason', 'evaluated_at'],
    rows,
  )
  await db.query(
    `update policies p set execution_count = p.execution_count + c.n, last_executed_at = $2
     from (select (x->>'id')::uuid as id, (x->>'n')::int as n from jsonb_array_elements($1::jsonb) x) c
     where p.id = c.id`,
    [
      JSON.stringify(
        [...new Set(rows.map((r) => r.policy_id))].map((id) => ({ id, n: rows.filter((r) => r.policy_id === id).length })),
      ),
      rows[0].evaluated_at.toISOString(),
    ],
  )
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------

export const listPolicies = (db: Db = { query }) =>
  db.query<Policy>('select * from policies order by priority, created_at desc')

export async function getPolicy(id: string): Promise<Policy> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Policy not found.')
  const [row] = await query<Policy>('select * from policies where id = $1', [id])
  if (!row) throw new HttpError(404, 'Policy not found.')
  return row
}

const COLUMNS = [
  'name', 'description', 'natural_language', 'summary', 'policy_type', 'dsl', 'refined_instruction',
  'ai_instruction', 'entity_name', 'applies_to', 'action_on_match', 'is_active', 'priority', 'tags',
]

/** Turns a form payload into a row the engine can run, or explains why it cannot. */
async function prepare(input: Record<string, unknown>, existing?: Policy): Promise<Record<string, unknown>> {
  const str = (key: keyof Policy, max = 2000) => {
    const v = input[key] === undefined ? existing?.[key] : input[key]
    return typeof v === 'string' ? v.trim().slice(0, max) : null
  }
  const name = str('name', 200)
  if (!name) throw new HttpError(422, 'Give the policy a name.')

  const natural = input.policy_type === undefined
    ? existing?.policy_type === 'natural_language'
    : input.policy_type === 'natural_language'
  const sentence = str('natural_language') || name

  let dsl: Dsl
  let decision: Decision | null = null
  if (!natural) {
    const checked = validateDsl(input.dsl === undefined ? existing?.dsl : input.dsl)
    if ('problem' in checked) throw new HttpError(422, checked.problem)
    dsl = checked.dsl
    decision = decisionFromActions(dsl.actions)
  } else if (existing?.policy_type === 'natural_language' && existing.natural_language === sentence) {
    dsl = existing.dsl // Same sentence, same meaning: do not re-interpret it.
    decision = existing.action_on_match
  } else {
    const compiled = await interpret(sentence)
    if (compiled.dsl.conditions.length === 0) throw new HttpError(422, NOT_UNDERSTOOD)
    dsl = compiled.dsl
    decision = compiled.decision
  }
  if (DECISIONS.includes(input.action_on_match as Decision)) decision = input.action_on_match as Decision
  decision ??= existing?.action_on_match ?? 'require_human_review'

  const usesConsent = dsl.conditions.some((c) => c.field === 'consent_status')
  const priority = Number(input.priority ?? existing?.priority ?? 50)
  const tags = input.tags ?? existing?.tags
  return {
    name,
    description: str('description') ?? '',
    natural_language: sentence,
    summary: str('summary'),
    policy_type: natural ? 'natural_language' : 'logical',
    dsl,
    refined_instruction: natural ? readBack(dsl, decision) : null,
    ai_instruction: readBack(dsl, decision),
    entity_name: str('entity_name', 100),
    applies_to: GATES.includes(input.applies_to as Gate) ? input.applies_to : usesConsent ? 'consent_gate' : 'route',
    action_on_match: decision,
    is_active: typeof input.is_active === 'boolean' ? input.is_active : (existing?.is_active ?? true),
    priority: Number.isFinite(priority) ? Math.min(Math.max(Math.round(priority), 1), 999) : 50,
    tags: Array.isArray(tags) ? tags.map((t) => String(t).slice(0, 40)).slice(0, 12) : [],
  }
}

export async function insertPolicy(db: Db, input: Record<string, unknown>): Promise<Policy> {
  const row = await prepare(input)
  const [created] = await db.query<Policy>(
    `insert into policies (${COLUMNS.join(',')}) values (${COLUMNS.map((_, i) => `$${i + 1}`).join(',')}) returning *`,
    COLUMNS.map((c) => (c === 'dsl' || c === 'tags' ? JSON.stringify(row[c]) : row[c])),
  )
  return created
}

export const createPolicy = (input: Record<string, unknown>) => insertPolicy({ query }, input)

export async function updatePolicy(id: string, input: Record<string, unknown>): Promise<Policy> {
  const row = await prepare(input, await getPolicy(id))
  const [updated] = await query<Policy>(
    `update policies set ${COLUMNS.map((c, i) => `${c} = $${i + 2}`).join(', ')}, updated_at = now()
     where id = $1 returning *`,
    [id, ...COLUMNS.map((c) => (c === 'dsl' || c === 'tags' ? JSON.stringify(row[c]) : row[c]))],
  )
  if (!updated) throw new HttpError(404, 'Policy not found.')
  return updated
}

export async function togglePolicy(id: string): Promise<Policy> {
  await getPolicy(id)
  const [row] = await query<Policy>(
    'update policies set is_active = not is_active, updated_at = now() where id = $1 returning *',
    [id],
  )
  return row
}

export async function deletePolicy(id: string): Promise<void> {
  await getPolicy(id)
  await query('delete from policies where id = $1', [id])
}

// ---------------------------------------------------------------------------
// Create with AI
// ---------------------------------------------------------------------------

const NOT_UNDERSTOOD =
  'I could not find anything checkable in that rule. Try naming a score, monthly orders, region, industry, page or consent status.'

const readBack = (dsl: Dsl, decision: Decision) => `When ${describeConditions(dsl)}: ${DECISION_TEXT[decision]}.`

/** A model reads the sentence when one is configured. Its answer must pass the same checks as the form. */
async function interpret(sentence: string): Promise<{ dsl: Dsl; decision: Decision }> {
  const answer = (await askJson(
    `Translate a sales-routing rule into JSON: {"conditions":[{"field","operator","value"}],"match_mode":"all"|"any","decision"}.
Fields: ${Object.entries(FIELDS).map(([k, f]) => `${k} (${f.type}, ${f.label})`).join('; ')}.
Operators: eq, neq, gt, gte, lt, lte, in, not_in, contains. Lists are comma-separated strings. Regions are codes: MY, SG, ID, TH, VN, PH, IN, EU, US.
consent_status is one of approved, withdrawn, expired, no_record, region_conflict, no_contact.
decision is one of: ${DECISIONS.map((d) => `${d} (${DECISION_TEXT[d]})`).join('; ')}.
Use only these fields. If the rule cannot be expressed with them, return {"conditions":[]}.`,
    sentence,
  )) as { decision?: Decision } | null
  if (answer && DECISIONS.includes(answer.decision as Decision)) {
    const checked = validateDsl(answer)
    if ('dsl' in checked) return { dsl: checked.dsl, decision: answer.decision! }
  }
  return compileText(sentence)
}

type Replayed = { visitor_activity_id: number; context: Context }
const recentLeads = () =>
  query<Replayed>(
    `select visitor_activity_id, context from scoring_results
     where routing_decision not in ('suppressed', 'deduplicated') order by scored_at desc limit 200`,
  )

export async function analyzePolicy(input: string) {
  if (!input.trim()) throw new HttpError(422, 'Write a rule first.')
  const { dsl, decision } = await interpret(input)
  if (dsl.conditions.length === 0) throw new HttpError(422, NOT_UNDERSTOOD)

  const leads = await recentLeads()
  const hits = leads.filter((l) => testDsl(dsl, l.context)).length
  const words = input.trim().replace(/[.!]+$/, '').split(/\s+/)
  return {
    suggested_type: 'logical',
    reason: `It would have matched ${hits} of the last ${leads.length} leads. Outcome: ${DECISION_TEXT[decision]}.`,
    suggested_name: words.slice(0, 7).join(' ') + (words.length > 7 ? '…' : ''),
    summary: readBack(dsl, decision),
    dsl,
    refined_instruction: readBack(dsl, decision),
    entity_name: null,
    suggested_tags: [...new Set(dsl.conditions.map((c) => c.field.replace(/_/g, '-')))],
  }
}

export async function translatePolicy(input: string) {
  const { dsl } = await analyzePolicy(input)
  return { dsl }
}

/** Finds clashes by replaying recent leads: two rules conflict when one real lead gets two answers. */
export async function checkConflicts(input: string) {
  const { dsl, decision } = await interpret(input)
  const leads = (await recentLeads()).filter((l) => testDsl(dsl, l.context))
  const gate: Gate = dsl.conditions.some((c) => c.field === 'consent_status') ? 'consent_gate' : 'route'
  const conflicts = []
  const overrides = []
  for (const p of await listPolicies()) {
    if (!p.is_active || p.applies_to !== gate || p.action_on_match === decision) continue
    const shared = leads.filter((l) => testDsl(p.dsl, l.context)).length
    if (shared === 0) continue
    const both = `${shared} recent lead${shared === 1 ? '' : 's'} match${shared === 1 ? 'es' : ''} both.`
    if (STRICTNESS[p.action_on_match] > STRICTNESS[decision]) {
      conflicts.push({
        conflicting_rule_id: p.id,
        conflicting_rule_name: p.name,
        explanation: `${both} The existing rule is stricter (${DECISION_TEXT[p.action_on_match]}), so it wins.`,
      })
    } else {
      overrides.push({
        overridden_rule_id: p.id,
        overridden_rule_name: p.name,
        explanation: `${both} Your new rule is stricter, so it wins.`,
      })
    }
  }
  return {
    conflicts,
    overrides,
    clarifications: [],
    suggested_instructions: [],
    refined_instruction: readBack(dsl, decision),
    is_valid: true,
    warnings: [],
  }
}

export const listEvaluations = (limit: number) =>
  query('select * from policy_evaluations order by id desc limit $1', [limit])
