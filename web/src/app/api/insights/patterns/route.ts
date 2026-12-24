import { handle } from '@/server/http'
import { getPatterns } from '@/server/insights'

export const dynamic = 'force-dynamic'
export const GET = handle(getPatterns)

