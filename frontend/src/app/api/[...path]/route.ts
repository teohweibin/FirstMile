// frontend/src/app/api/[...path]/route.ts
// Server-side proxy to the backend — keeps the backend off the public
// internet entirely. The browser only ever talks to this app's own origin
// (localhost:3001 or whatever public tunnel it's served through); this
// route handler forwards to the backend over the Docker-internal network
// (INTERNAL_API_URL, e.g. http://backend:8000) and relays the response back.
//
// Next.js matches more specific routes first, so this catch-all never
// intercepts the existing /api/auth/* (NextAuth) routes.

import { NextRequest, NextResponse } from 'next/server'

const INTERNAL_API_URL = process.env.INTERNAL_API_URL || 'http://backend:8000'

// Render Blueprints expose an internal service as "host:port". Docker Compose
// and local setups commonly provide a complete URL, so support both forms.
const backendOrigin = /^https?:\/\//.test(INTERNAL_API_URL)
  ? INTERNAL_API_URL
  : `http://${INTERNAL_API_URL}`

async function proxy(req: NextRequest, path: string[]) {
  const search = req.nextUrl.search
  const targetUrl = `${backendOrigin}/api/${path.join('/')}${search}`

  const headers = new Headers(req.headers)
  headers.delete('host')
  headers.delete('connection')

  const hasBody = !['GET', 'HEAD'].includes(req.method)

  const upstream = await fetch(targetUrl, {
    method: req.method,
    headers,
    body: hasBody ? await req.arrayBuffer() : undefined,
    redirect: 'manual',
  })

  const responseHeaders = new Headers(upstream.headers)
  responseHeaders.delete('content-encoding')
  responseHeaders.delete('content-length')

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  })
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path)
}
export async function POST(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path)
}
export async function PUT(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path)
}
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path)
}
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  return proxy(req, (await params).path)
}
