import { handle, readJson } from '@/server/http'
import { getSettings, saveSettings } from '@/server/settings'

export const dynamic = 'force-dynamic'
export const GET = handle(() => getSettings())
export const PUT = handle(async (req) => saveSettings(await readJson(req)))

