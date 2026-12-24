import { handle, intParam } from '@/server/http'
import { listEvaluations } from '@/server/policies'

export const dynamic = 'force-dynamic'
export const GET = handle((req) => listEvaluations(intParam(req, 'limit', 50, 500)))

