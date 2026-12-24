/**
 * Rules: the condition language shared by ICP scoring and AI Policies.
 *
 * Plain-English policies are compiled into this same structure when they are
 * saved. A run therefore never waits on, or is changed by, a language model.
 */

export const FIELDS = {
  icp_score: { label: 'ICP score (0 to 1)', type: 'number' },
  monthly_orders: { label: 'Monthly orders', type: 'number' },
  employees: { label: 'Employees', type: 'number' },
  duration_seconds: { label: 'Seconds on page', type: 'number' },
  days_to_peak: { label: 'Days to next peak sale', type: 'number' },
  is_strategic: { label: 'Strategic account', type: 'boolean' },
  has_open_opportunity: { label: 'Has open opportunity', type: 'boolean' },
  region: { label: 'Contact region', type: 'text' },
  country: { label: 'Visitor country', type: 'text' },
  industry: { label: 'Industry', type: 'text' },
  account_name: { label: 'Company name', type: 'text' },
  contact_title: { label: 'Job title', type: 'text' },
  page_url: { label: 'Page visited', type: 'text' },
  consent_status: { label: 'Consent status', type: 'text' },
} as const

export type Field = keyof typeof FIELDS
export type Context = Partial<Record<Field, string | number | boolean | null>>
export type Decision = 'allow' | 'nurture' | 'require_human_review' | 'deny'
export type Condition = { field: string; operator: string; value: string }
export type Dsl = {
  conditions: Condition[]
  actions: { type: string; value?: string }[]
  match_mode: 'all' | 'any'
}

const list = (v: unknown) => String(v).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
const text = (v: unknown) => String(v).trim().toLowerCase()
const truthy = (v: unknown) => ['true', 'yes', '1'].includes(text(v))

type Test = (actual: string | number | boolean, expected: string) => boolean
const OPERATORS: Record<string, Test> = {
  eq: (a, b) => (typeof a === 'boolean' ? a === truthy(b) : typeof a === 'number' ? a === Number(b) : text(a) === text(b)),
  neq: (a, b) => !OPERATORS.eq(a, b),
  gt: (a, b) => Number(a) > Number(b),
  gte: (a, b) => Number(a) >= Number(b),
  lt: (a, b) => Number(a) < Number(b),
  lte: (a, b) => Number(a) <= Number(b),
  in: (a, b) => list(b).includes(text(a)),
  not_in: (a, b) => !list(b).includes(text(a)),
  // Matches any of a comma-separated list, so "Head, VP" finds "Head of Operations".
  contains: (a, b) => list(b).some((part) => text(a).includes(part)),
}

// Names used by the original FastAPI engine, accepted so old policies still import.
const ALIASES: Record<string, string> = {
  equals: 'eq', not_equals: 'neq', greater_than: 'gt', greater_or_equal: 'gte',
  less_than: 'lt', less_or_equal: 'lte',
}

/** A condition on missing data is never met. */
export function testCondition(c: Condition, ctx: Context): boolean {
  const actual = ctx[c.field as Field]
  if (actual === null || actual === undefined) return false
  return OPERATORS[c.operator]?.(actual, c.value) ?? false
}

export function testDsl(dsl: Dsl, ctx: Context): boolean {
  if (dsl.conditions.length === 0) return false
  const met = (c: Condition) => testCondition(c, ctx)
  return dsl.match_mode === 'any' ? dsl.conditions.some(met) : dsl.conditions.every(met)
}

const SYMBOLS: Record<string, string> = {
  eq: '=', neq: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤', in: 'in', not_in: 'not in', contains: 'contains',
}

export function describeConditions(dsl: Dsl): string {
  return dsl.conditions
    .map((c) => `${FIELDS[c.field as Field]?.label ?? c.field} ${SYMBOLS[c.operator] ?? c.operator} ${c.value}`)
    .join(dsl.match_mode === 'any' ? ' or ' : ' and ')
}

export const DECISION_TEXT: Record<Decision, string> = {
  allow: 'send straight to a specialist',
  nurture: 'send to nurture',
  require_human_review: 'hold for human review',
  deny: 'block outreach',
}

const DECISION_ACTION: Record<Decision, string> = {
  allow: 'auto_approve',
  nurture: 'nurture',
  require_human_review: 'flag_review',
  deny: 'auto_reject',
}

export function decisionFromActions(actions: { type: string }[]): Decision | null {
  const types = actions.map((a) => a.type)
  return (
    (['deny', 'require_human_review', 'nurture', 'allow'] as Decision[]).find((d) =>
      types.includes(DECISION_ACTION[d]),
    ) ?? null
  )
}

/** Checks a structure from the UI or a model. Returns it cleaned up, or a sentence saying what is wrong. */
export function validateDsl(input: unknown): { dsl: Dsl } | { problem: string } {
  const raw = input as { conditions?: unknown; actions?: unknown; match_mode?: unknown } | null
  if (!raw || !Array.isArray(raw.conditions) || raw.conditions.length === 0) {
    return { problem: 'A policy needs at least one condition.' }
  }
  const conditions: Condition[] = []
  for (const item of raw.conditions as Partial<Condition>[]) {
    const field = String(item?.field ?? '')
    const named = String(item?.operator ?? '')
    const operator = ALIASES[named] ?? named
    let value = String(item?.value ?? '').trim()
    if (!Object.hasOwn(FIELDS, field)) return { problem: `"${field}" is not something the pipeline knows about a lead.` }
    if (!Object.hasOwn(OPERATORS, operator)) return { problem: `"${named}" is not a comparison I know.` }
    if (value === '') return { problem: `${FIELDS[field as Field].label} needs a value to compare with.` }
    if (FIELDS[field as Field].type === 'number' && !['in', 'not_in'].includes(operator)) {
      if (!Number.isFinite(Number(value))) return { problem: `${FIELDS[field as Field].label} needs a number, not "${value}".` }
      if (field === 'icp_score' && Number(value) > 1) value = String(Number(value) / 100)
    }
    conditions.push({ field, operator, value })
  }
  const actions = (Array.isArray(raw.actions) ? raw.actions : [])
    .filter((a) => a && typeof a.type === 'string')
    .map((a) => ({ type: a.type as string, ...(a.value ? { value: String(a.value) } : {}) }))
  return { dsl: { conditions, actions, match_mode: raw.match_mode === 'any' ? 'any' : 'all' } }
}

// ---------------------------------------------------------------------------
// Plain English → conditions
// ---------------------------------------------------------------------------

const COMPARATORS: [RegExp, string][] = [
  [/^(at least|minimum of|>=|≥)$/, 'gte'],
  [/^(at most|up to|within|<=|≤)$/, 'lte'],
  [/^(under|below|less than|fewer than|lower than|<)$/, 'lt'],
  [/^(over|above|more than|greater than|higher than|exceeds|exceeding|>)$/, 'gt'],
]

const NUMBER =
  /(at least|minimum of|at most|up to|within|under|below|less than|fewer than|lower than|over|above|more than|greater than|higher than|exceeds|exceeding|>=|<=|≥|≤|>|<)\s*([\d,]*\.?\d+)\s*(k|m)?\b/gi

const UNITS: [RegExp, Field, number][] = [
  [/\borders?\b/i, 'monthly_orders', 1],
  [/\b(employees|staff|headcount)\b/i, 'employees', 1],
  [/\b(minutes?|mins?)\b/i, 'duration_seconds', 60],
  [/\b(seconds?|secs?)\b/i, 'duration_seconds', 1],
  [/\bdays?\b/i, 'days_to_peak', 1],
  [/\b(score|fit)\b/i, 'icp_score', 1],
]

const PLACES: Record<string, string> = {
  malaysia: 'MY', singapore: 'SG', indonesia: 'ID', thailand: 'TH', vietnam: 'VN',
  philippines: 'PH', india: 'IN', europe: 'EU', 'european union': 'EU', gdpr: 'EU', dpdp: 'IN',
}
export const INDUSTRIES = ['Beauty', 'Fashion', 'Electronics', 'Home & Living', 'Health', 'Toys', 'Marketplace', 'Food & Beverage', 'Sports']

function readDecision(t: string): Decision {
  if (/\bnurture\b/.test(t)) return 'nurture'
  if (/without (human |manual )?review|skip (the )?(human |manual )?review|fast[- ]?track|straight to|auto[- ]?(approve|route)/.test(t)) return 'allow'
  if (/\b(review|approval|escalate|human|flag|hold|check with)\b/.test(t)) return 'require_human_review'
  if (/\b(block|deny|reject|suppress|exclude|ignore|never|stop|don'?t|do not)\b/.test(t)) return 'deny'
  if (/\b(allow|approve|route|send|call|assign)\b/.test(t)) return 'allow'
  return 'require_human_review'
}

/** Reads a sentence into conditions and a decision. No conditions means it could not be understood. */
export function compileText(input: string): { dsl: Dsl; decision: Decision } {
  const t = input.toLowerCase()
  const conditions: Condition[] = []
  const add = (field: Field, operator: string, value: string) => {
    if (!conditions.some((c) => c.field === field && c.operator === operator)) {
      conditions.push({ field, operator, value })
    }
  }

  for (const m of input.matchAll(NUMBER)) {
    const operator = COMPARATORS.find(([re]) => re.test(m[1].toLowerCase()))![1]
    const scale = m[3] ? (m[3].toLowerCase() === 'k' ? 1_000 : 1_000_000) : 1
    const value = Number(m[2].replace(/,/g, '')) * scale
    // The unit normally follows the number ("under 500 orders"), else it leads ("score above 0.8").
    const after = input.slice(m.index + m[0].length, m.index + m[0].length + 18).split(/[,.;]| and | or /i)[0]
    const before = input.slice(Math.max(0, m.index - 40), m.index).split(/[,.;]| and | or /i).at(-1)!
    const unit = UNITS.find(([re]) => re.test(after)) ?? UNITS.find(([re]) => re.test(before))
    if (unit) add(unit[1], operator, String(unit[1] === 'icp_score' && value > 1 ? value / 100 : value * unit[2]))
  }

  if (/\b(cross[- ]border|region (conflict|mismatch)|consent (conflict|mismatch))/.test(t)) add('consent_status', 'eq', 'region_conflict')
  if (/\bnot (a )?strategic|non-strategic\b/.test(t)) add('is_strategic', 'eq', 'false')
  else if (/\b(strategic|enterprise|tier[- ]?1)\b/.test(t)) add('is_strategic', 'eq', 'true')
  if (/\b(open (opportunity|deal)|existing (opportunity|deal))\b/.test(t)) add('has_open_opportunity', 'eq', 'true')

  const places = new Set(input.match(/\b(MY|SG|ID|TH|VN|PH|IN|EU|US)\b/g) ?? [])
  for (const [name, code] of Object.entries(PLACES)) if (t.includes(name)) places.add(code)
  if (places.size) {
    const negated = /\b(outside|not in|except|other than)\b/.test(t)
    add('region', negated ? 'not_in' : 'in', [...places].join(','))
  }

  const industries = INDUSTRIES.filter((name) => new RegExp(`\\b${name.toLowerCase()}\\b`).test(t))
  if (industries.length) add('industry', 'contains', industries.join(','))

  const pages = ['pricing', 'capacity', 'sla', 'integrations', 'careers', 'blog'].filter((p) =>
    new RegExp(`\\b${p}\\b[^.]{0,20}\\bpages?\\b|\\bpages?\\b[^.]{0,20}\\b${p}\\b`).test(t),
  )
  if (pages.length) add('page_url', 'contains', pages.join(','))

  const titles = ['director', 'vp', 'head of', 'founder', 'manager', 'intern'].filter((x) =>
    new RegExp(`\\b${x}s?\\b`).test(t),
  )
  if (titles.length) add('contact_title', 'contains', titles.join(','))

  const decision = readDecision(t)
  return { dsl: { conditions, actions: [{ type: DECISION_ACTION[decision] }], match_mode: 'all' }, decision }
}
