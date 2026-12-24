import { handle, readJson } from '@/server/http'
import { getMatrix, saveMatrix } from '@/server/queries'

export const dynamic = 'force-dynamic'
export const GET = handle(getMatrix)
export const PUT = handle(async (req) => saveMatrix(await readJson(req)))

