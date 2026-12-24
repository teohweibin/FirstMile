import { handle } from '@/server/http'
import { workbenchStats } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle(workbenchStats)

