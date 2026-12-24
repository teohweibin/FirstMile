import { handle } from '@/server/http'
import { getInsights } from '@/server/insights'

export const dynamic = 'force-dynamic'
export const GET = handle(getInsights)

