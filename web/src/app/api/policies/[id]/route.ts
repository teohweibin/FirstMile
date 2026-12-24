import { handle, readJson } from '@/server/http'
import { deletePolicy, getPolicy, updatePolicy } from '@/server/policies'

export const dynamic = 'force-dynamic'
export const GET = handle((_req, { id }) => getPolicy(id))
export const PATCH = handle(async (req, { id }) => updatePolicy(id, await readJson(req)))
export const DELETE = handle((_req, { id }) => deletePolicy(id))

