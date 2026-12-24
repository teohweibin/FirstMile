import { handle } from '@/server/http'
import { getActions } from '@/server/insights'

export const dynamic = 'force-dynamic'
export const GET = handle(getActions)

