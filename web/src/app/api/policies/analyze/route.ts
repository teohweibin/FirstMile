import { handle, readJson } from '@/server/http'
import { analyzePolicy } from '@/server/policies'

export const POST = handle(async (req) => analyzePolicy(String((await readJson(req)).input ?? '').slice(0, 2000)))

