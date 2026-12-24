import { chat } from '@/server/chat'
import { handle, readJson } from '@/server/http'

export const maxDuration = 60
export const POST = handle(async (req) => chat(await readJson(req)))

