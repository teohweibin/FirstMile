import { describe, expect, it } from 'vitest'
import { nextPeakSeason } from '@/lib/peak-season'
import { compileText, testDsl, validateDsl } from '@/lib/rules'

const conds = (t: string) => compileText(t).dsl.conditions.map((c) => `${c.field} ${c.operator} ${c.value}`)

describe('plain-English policies', () => {
  it.each([
    ['Nurture sellers under 1,000 orders a month.', ['monthly_orders lt 1000'], 'nurture'],
    ['Fast-track leads with a score above 0.6 and more than 5,000 orders within 60 days of a peak sale.', ['icp_score gt 0.6', 'monthly_orders gt 5000', 'days_to_peak lte 60'], 'allow'],
    ['Hold every strategic account for human review before anyone calls.', ['is_strategic eq true'], 'require_human_review'],
    ['Block leads outside Malaysia and Singapore', ['region not_in MY,SG'], 'deny'],
    ['Send beauty brands with more than 10K orders straight to a specialist', ['monthly_orders gt 10000', 'industry contains Beauty'], 'allow'],
    ['Escalate anyone who spent over 5 minutes on the pricing page', ['duration_seconds gt 300', 'page_url contains pricing'], 'require_human_review'],
    ['Reject if the score is below 40', ['icp_score lt 0.4'], 'deny'],
    ['Hold leads with a cross-border consent conflict for human review.', ['consent_status eq region_conflict'], 'require_human_review'],
  ])('%s', (text, expected, decision) => {
    expect(conds(text)).toEqual(expected)
    expect(compileText(text).decision).toBe(decision)
  })
  it('admits when it understood nothing', () => {
    expect(conds('Make the good ones happy')).toEqual([])
  })
})

describe('structured policies', () => {
  it('accepts the names used by the builder and by the old engine', () => {
    for (const operator of ['gt', 'greater_than']) {
      const r = validateDsl({ conditions: [{ field: 'monthly_orders', operator, value: '500' }] })
      expect('dsl' in r && testDsl(r.dsl, { monthly_orders: 501 })).toBe(true)
    }
  })
  it('rejects unknown fields, operators and bad numbers', () => {
    expect(validateDsl({ conditions: [{ field: 'invoice', operator: 'eq', value: '1' }] })).toHaveProperty('problem')
    expect(validateDsl({ conditions: [{ field: 'constructor', operator: 'eq', value: '1' }] })).toHaveProperty('problem')
    expect(validateDsl({ conditions: [{ field: 'employees', operator: 'gt', value: 'many' }] })).toHaveProperty('problem')
    expect(validateDsl({ conditions: [] })).toHaveProperty('problem')
  })
  it('never matches on missing data', () => {
    const r = validateDsl({ conditions: [{ field: 'region', operator: 'not_in', value: 'MY' }] })
    expect('dsl' in r && testDsl(r.dsl, { region: null })).toBe(false)
  })
})

it('finds the next peak sale across the year end', () => {
  expect(nextPeakSeason(new Date('2026-12-24T04:00:00Z'))).toMatchObject({ name: 'Christmas', days: 1 })
  expect(nextPeakSeason(new Date('2026-12-26T04:00:00Z')).name).toBe('Chinese New Year')
})
