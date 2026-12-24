import { handle } from '@/server/http'
import { integrations, summarize } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle(async () => {
  const items = await integrations()
  return { items, summary: summarize(items) }
})

