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
import { demoInsights, demoPolicies, demoQueue, demoRuns, demoSummary, triggerDemoRun } from '@/lib/portfolio-demo'

const INTERNAL_API_URL = process.env.INTERNAL_API_URL || 'http://backend:8000'

// Render Blueprints expose an internal service as "host:port". Docker Compose
// and local setups commonly provide a complete URL, so support both forms.
const backendOrigin = /^https?:\/\//.test(INTERNAL_API_URL)
  ? INTERNAL_API_URL
  : `http://${INTERNAL_API_URL}`

function isPortfolioDemo() {
  return process.env.PORTFOLIO_DEMO === 'true'
}

function demoResponse(req: NextRequest, path: string[]) {
  const endpoint = path.join('/')
  const limit = Number(req.nextUrl.searchParams.get('limit') || 20)

  if (endpoint === 'agent/trigger' && req.method === 'POST') return NextResponse.json(triggerDemoRun())
  if (endpoint === 'agent/summary') return NextResponse.json(demoSummary())
  if (endpoint === 'agent/recent-runs') return NextResponse.json({ runs: demoRuns(limit), count: demoRuns(limit).length })
  if (endpoint === 'workbench/queue') return NextResponse.json(demoQueue.slice(0, limit))
  if (endpoint === 'workbench/stats') return NextResponse.json({ queue_total: demoQueue.length, strategic: 1, ambiguous: 1, pending_review: 0, decisions_today: 0 })
  if (endpoint === 'insights') return NextResponse.json(demoInsights)
  if (endpoint === 'insights/stats') return NextResponse.json({ total: demoInsights.length, critical: 1, warning: 1, info: 0 })
  if (endpoint === 'data-manager/integrations') return NextResponse.json([
    { id: 'portfolio-data', name: 'Portfolio demo dataset', category: 'system_of_record', purpose: 'Embedded data for safe product exploration', endpoint: 'In-memory', health: 'healthy', detail: 'No external provider is connected', last_checked: new Date().toISOString() },
  ])
  if (endpoint === 'data-manager/summary') return NextResponse.json({ total: 1, healthy: 1, degraded: 0, down: 0, not_configured: 0 })
  if (endpoint === 'policies') return NextResponse.json(demoPolicies)
  if (endpoint === 'policies/stats') return NextResponse.json({ total: demoPolicies.length, active: demoPolicies.filter(policy => policy.is_active).length, logical: demoPolicies.filter(policy => policy.policy_type === 'logical').length, natural_language: demoPolicies.filter(policy => policy.policy_type === 'natural_language').length, total_evaluations: demoPolicies.reduce((total, policy) => total + policy.execution_count, 0) })
  if (endpoint === 'ai/chat' && req.method === 'POST') return NextResponse.json({ response: 'This portfolio demo uses embedded sample data. Try “What\'s the pipeline state?” or click Run Pipeline to simulate a safe workflow run.', tool_calls: [], model_used: 'portfolio-demo', suggested_followups: ['What\'s the pipeline state?', 'Show recent operator runs'] })

  return NextResponse.json({ detail: 'This action is unavailable in the portfolio demo.' }, { status: 501 })
}

async function proxy(req: NextRequest, path: string[]) {
  if (isPortfolioDemo()) return demoResponse(req, path)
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
