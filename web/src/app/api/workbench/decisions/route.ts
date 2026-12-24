import { handle, intParam } from '@/server/http'
import { listDecisions } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle((req) => listDecisions(intParam(req, 'limit', 50, 500)))

