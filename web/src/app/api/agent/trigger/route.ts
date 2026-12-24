import { handle } from '@/server/http'
import { runPipeline } from '@/server/pipeline'

export const maxDuration = 60

export const POST = handle(async () => {
  const run = await runPipeline()
  return {
    ok: true,
    run_id: run.run_id,
    status: 'completed',
    detail: run.fetched === 0
      ? 'No new visitors to process.'
      : `${run.fetched} visitors processed: ${run.sent} sent to specialists, ${run.needs_human} to review, ${run.blocked} blocked on consent.`,
  }
})

