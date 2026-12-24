import { handle } from '@/server/http'
import { resetSampleData } from '@/server/seed'

export const maxDuration = 60
export const POST = handle(resetSampleData)

