import { NextRequest } from 'next/server'

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

type Params = Record<string, string>
type Context = { params: Promise<Params> }

/** Wraps a handler: its return value becomes JSON, `undefined` becomes 204, errors become `{detail}`. */
export function handle(fn: (req: NextRequest, params: Params) => Promise<unknown>) {
  return async (req: NextRequest, ctx: Context) => {
    try {
      const result = await fn(req, (await ctx.params) ?? {})
      return result === undefined ? new Response(null, { status: 204 }) : Response.json(result)
    } catch (err) {
      if (err instanceof HttpError) {
        return Response.json({ detail: err.message }, { status: err.status })
      }
      console.error(`[api] ${req.method} ${req.nextUrl.pathname} failed`, err)
      return Response.json({ detail: 'Something went wrong on the server.' }, { status: 500 })
    }
  }
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Expected a JSON object.')
  }
  return body as Record<string, unknown>
}

export function intParam(req: NextRequest, name: string, fallback: number, max: number): number {
  const n = Number.parseInt(req.nextUrl.searchParams.get(name) ?? '', 10)
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback
}
