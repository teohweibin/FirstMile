import { handle, readJson } from '@/server/http'
import { checkConflicts } from '@/server/policies'

export const POST = handle(async (req) => checkConflicts(String((await readJson(req)).natural_language ?? '').slice(0, 2000)))

