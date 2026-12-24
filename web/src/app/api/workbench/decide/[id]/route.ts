import { handle, HttpError, readJson } from '@/server/http'
import { decide } from '@/server/queries'

export const POST = handle(async (req, { id }) => {
  const visitorId = Number(id)
  if (!Number.isInteger(visitorId) || visitorId < 1 || visitorId > 2_147_483_647) throw new HttpError(404, 'Lead not found.')
  return decide(visitorId, await readJson(req))
})

