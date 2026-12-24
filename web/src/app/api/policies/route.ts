import { handle, readJson } from '@/server/http'
import { createPolicy, listPolicies } from '@/server/policies'

export const dynamic = 'force-dynamic'
export const GET = handle(() => listPolicies())
export const POST = handle(async (req) => createPolicy(await readJson(req)))

