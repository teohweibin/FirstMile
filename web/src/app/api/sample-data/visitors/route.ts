import { handle } from '@/server/http'
import { simulateVisitors } from '@/server/seed'

export const POST = handle(() => simulateVisitors(10))

