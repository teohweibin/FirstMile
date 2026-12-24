import { timingSafeEqual } from 'node:crypto'
import { after } from 'next/server'
import { handle, HttpError, readJson } from '@/server/http'
import { runPipeline } from '@/server/pipeline'
import { recordVisit } from '@/server/queries'

export const maxDuration = 60

const same = (a: string, b: string) => {
  const [x, y] = [Buffer.from(a), Buffer.from(b)]
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Your website's server posts visits here. The pipeline starts straight away, so nobody waits for a schedule. */
export const POST = handle(async (req) => {
  const token = process.env.INGEST_TOKEN
  if (!token) throw new HttpError(503, 'Set INGEST_TOKEN to accept visits.')
  if (!same(req.headers.get('x-ingest-token') ?? '', token)) throw new HttpError(401, 'Wrong or missing x-ingest-token.')
  const visit = await recordVisit(await readJson(req))
  after(() => runPipeline().catch((err) => console.error('[visitors] pipeline run failed', err)))
  return visit
})

