import { handle } from '@/server/http'
import { pipelineSummary } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle(pipelineSummary)

