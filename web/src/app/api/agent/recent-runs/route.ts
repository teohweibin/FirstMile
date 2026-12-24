import { handle, intParam } from '@/server/http'
import { recentRuns } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle(async (req) => ({ runs: await recentRuns(intParam(req, 'limit', 20, 200)) }))

