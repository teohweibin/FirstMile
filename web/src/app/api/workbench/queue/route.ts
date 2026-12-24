import { handle, intParam } from '@/server/http'
import { reviewQueue } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle((req) =>
  reviewQueue(intParam(req, 'limit', 50, 200), req.nextUrl.searchParams.get('account')),
)

