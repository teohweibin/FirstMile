import { query, type Db } from './db'
import { HttpError } from './http'

export type PipelineSettings = {
  high_score_threshold: number
  low_score_threshold: number
  max_records_per_run: number
  suppression_period_days: number
  speed_to_lead_target_minutes: number
}

export const DEFAULT_SETTINGS: PipelineSettings = {
  high_score_threshold: 0.7,
  low_score_threshold: 0.35,
  max_records_per_run: 100,
  suppression_period_days: 30,
  speed_to_lead_target_minutes: 8,
}

const LIMITS: Record<keyof PipelineSettings, [number, number]> = {
  high_score_threshold: [0, 1],
  low_score_threshold: [0, 1],
  max_records_per_run: [1, 500],
  suppression_period_days: [0, 365],
  speed_to_lead_target_minutes: [1, 1440],
}

export async function getSettings(db: Db = { query }): Promise<PipelineSettings> {
  const [row] = await db.query<{ value: Partial<PipelineSettings> }>(
    'select value from app_settings where id = 1',
  )
  return { ...DEFAULT_SETTINGS, ...row?.value }
}

export async function saveSettings(input: Record<string, unknown>): Promise<PipelineSettings> {
  const next = await getSettings()
  for (const key of Object.keys(LIMITS) as (keyof PipelineSettings)[]) {
    if (input[key] === undefined) continue
    const value = Number(input[key])
    const [min, max] = LIMITS[key]
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new HttpError(422, `${key} must be between ${min} and ${max}.`)
    }
    next[key] = max > 1 ? Math.round(value) : value
  }
  if (next.low_score_threshold >= next.high_score_threshold) {
    throw new HttpError(422, 'The low score threshold must be below the high one.')
  }
  await query(
    `insert into app_settings (id, value) values (1, $1)
     on conflict (id) do update set value = excluded.value`,
    [JSON.stringify(next)],
  )
  return next
}
