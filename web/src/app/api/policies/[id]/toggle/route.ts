import { handle } from '@/server/http'
import { togglePolicy } from '@/server/policies'

export const PATCH = handle((_req, { id }) => togglePolicy(id))

