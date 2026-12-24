import { handle, readJson } from '@/server/http'
import { translatePolicy } from '@/server/policies'

export const POST = handle(async (req) => translatePolicy(String((await readJson(req)).natural_language ?? '').slice(0, 2000)))

