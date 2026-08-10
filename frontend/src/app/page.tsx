'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, useInView } from 'framer-motion'
import { apiClient } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { CardWatermark } from '@/components/ui/card-watermark'
import { Icons } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

// ============================================================================
// Types — match backend responses
// ============================================================================

type AgentSummary = {
  visitors_total: number
  visitors_processed: number
  identifications: number
  scored: number
  suppressed_cleared: number
  suppressed_out: number
  routing_notifications_sent: number
  routing_needs_human: number
}

type RunEntry = {
  id: number
  operator_name: string
  run_at: string
  fetched_count: number | null
  processed_count: number | null
  match_count: number | null
  failure_count: number | null
  records_processed: number | null
  avg_score: number | null
  max_score: number | null
}

type QueueItem = {
  visitor_activity_id: number
  account_id: string | null
  account_name: string | null
  industry: string | null
  country: string | null
  is_strategic: boolean | null
  icp_score: number | null
  routing_decision: string | null
  url: string | null
  duration_seconds: number | null
  created_at: string | null
}

type BackendInsight = {
  id: string
  title: string
  severity: 'critical' | 'warning' | 'info'
  summary: string
  action: string
  action_target: string | null
}

// ============================================================================
// Motion variants
// ============================================================================

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.05 } },
}

const itemVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.3 } },
}

// ============================================================================
// Small building blocks
// ============================================================================

function AnimatedNumber({ value, suffix = '', prefix = '' }: { value: number; suffix?: string; prefix?: string }) {
  const [display, setDisplay] = useState(0)
  const ref = useRef<HTMLSpanElement>(null)
  const isInView = useInView(ref, { once: true, amount: 0.5 })

  useEffect(() => {
    if (!isInView) return
    const start = performance.now()
    const duration = 900
    let frame = 0
    const animate = (now: number) => {
      const p = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(2, -10 * p)
      setDisplay(Math.round(eased * value))
      if (p < 1) frame = requestAnimationFrame(animate)
      else setDisplay(value)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [isInView, value])

  return <span ref={ref}>{prefix}{display.toLocaleString()}{suffix}</span>
}

function PeakSeasonPill({ label, tone, active }: { label: string; tone: 'red' | 'amber' | 'emerald' | 'violet'; active?: boolean }) {
  const toneClass = {
    red: 'bg-red-50 text-red-700 border-red-200',
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    violet: 'bg-violet-50 text-violet-700 border-violet-200',
  }[tone]
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium', toneClass)}>
      <span className={cn('h-1.5 w-1.5 rounded-full bg-current', active ? 'animate-pulse' : 'opacity-70')} />
      {label}
    </span>
  )
}

function useNextPeakSeason() {
  const [state, setState] = useState<{ days: number; name: string; date: Date } | null>(null)
  useEffect(() => {
    const now = new Date()
    const y = now.getFullYear()
    const targets = [
      { d: new Date(y, 10, 11), name: '11.11 Mega Sale' },
      { d: new Date(y, 11, 12), name: '12.12 Sale' },
      { d: new Date(y, 11, 25), name: 'Christmas' },
      { d: new Date(y + 1, 1, 10), name: 'Chinese New Year' },
      { d: new Date(y + 1, 10, 11), name: '11.11 Mega Sale' },
    ]
    const next = targets.find(t => t.d > now) ?? targets[targets.length - 1]
    const diff = Math.ceil((next.d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
    setState({ days: diff, name: next.name, date: next.d })
  }, [])
  return state
}

// ============================================================================
// Urgent Alert Bar — top-most, buyer sees this FIRST
// ============================================================================

function UrgentAlertBar({ enterpriseCount, queueTotal }: { enterpriseCount: number; queueTotal: number }) {
  const peak = useNextPeakSeason()
  if (!peak) return null
  const urgent = peak.days <= 60

  return (
    <motion.div
      variants={itemVariants}
      className={cn(
        'relative overflow-hidden rounded-xl border-l-4 px-5 py-3 shadow-sm',
        urgent
          ? 'border-red-500 bg-gradient-to-r from-red-50 via-red-50/60 to-transparent'
          : 'border-amber-500 bg-gradient-to-r from-amber-50 via-amber-50/60 to-transparent'
      )}
    >
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className={cn(
            'flex h-10 w-10 items-center justify-center rounded-full shadow-inner',
            urgent ? 'bg-red-500 text-white' : 'bg-amber-500 text-white'
          )}>
            <Icons.zap className="h-5 w-5" strokeWidth={2.5} />
          </div>
          <div>
            <p className={cn('text-sm font-bold', urgent ? 'text-red-900' : 'text-amber-900')}>
              {peak.days} days to {peak.name} · {enterpriseCount} enterprise brand{enterpriseCount === 1 ? '' : 's'} in prep window right now
            </p>
            <p className={cn('text-xs', urgent ? 'text-red-700' : 'text-amber-700')}>
              {queueTotal.toLocaleString()} sellers in queue · 8-minute speed-to-lead SLA · every hour = 1 competitor call
            </p>
          </div>
        </div>
        <Link href="/workbench">
          <Button size="sm" variant={urgent ? 'default' : 'outline'} className={urgent ? 'bg-red-600 hover:bg-red-700 text-white' : ''}>
            Open urgent queue
            <Icons.arrowRight className="ml-1 h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>
    </motion.div>
  )
}

// ============================================================================
// Hero — brand + peak season pills + countdown
// ============================================================================

function PortSilhouette() {
  return (
    <svg viewBox="0 0 340 130" className="pointer-events-none absolute right-0 top-0 h-full w-auto max-w-[48%] opacity-[0.12] text-brand-navy" fill="currentColor" aria-hidden="true">
      <path d="M0 118 H340" stroke="currentColor" strokeWidth="1.5" opacity="0.5" />
      <path d="M20 60 L20 118 L140 118 L140 60 L80 30 Z" opacity="0.85" />
      <rect x="40" y="80" width="18" height="24" opacity="0.4" fill="#fff" />
      <rect x="66" y="80" width="18" height="24" opacity="0.4" fill="#fff" />
      <rect x="92" y="80" width="18" height="24" opacity="0.4" fill="#fff" />
      <rect x="112" y="88" width="22" height="30" opacity="0.55" />
      <g transform="translate(160,80)">
        <rect x="0" y="0" width="48" height="26" rx="2" />
        <path d="M48 8 L66 8 L72 20 L72 26 L48 26 Z" />
        <circle cx="14" cy="30" r="6" opacity="0.9" />
        <circle cx="60" cy="30" r="6" opacity="0.9" />
      </g>
      <g transform="translate(250,72)">
        <rect x="0" y="30" width="24" height="20" />
        <rect x="26" y="30" width="24" height="20" opacity="0.85" />
        <rect x="52" y="30" width="24" height="20" opacity="0.7" />
        <rect x="12" y="10" width="24" height="20" opacity="0.9" />
        <rect x="38" y="10" width="24" height="20" opacity="0.75" />
        <rect x="24" y="-10" width="24" height="20" opacity="0.8" />
      </g>
    </svg>
  )
}

type TriggerState = 'idle' | 'running' | 'ok' | 'error'

function RunPipelineButton({ onTriggered }: { onTriggered?: () => void }) {
  const [state, setState] = useState<TriggerState>('idle')
  const [detail, setDetail] = useState<string | null>(null)

  const run = async () => {
    setState('running')
    setDetail(null)
    try {
      const res = await apiClient.post<{ ok: boolean; status: string; detail: string | null }>(
        '/api/agent/trigger',
      )
      if (res.ok) {
        setState('ok')
        onTriggered?.()
      } else {
        setState('error')
        setDetail(res.detail)
      }
    } catch (e) {
      setState('error')
      setDetail(e instanceof Error ? e.message : 'Trigger failed')
    } finally {
      setTimeout(() => setState('idle'), 4000)
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant="gradient"
        onClick={run}
        disabled={state === 'running'}
      >
        {state === 'running' ? (
          <Icons.loader className="mr-1.5 h-3.5 w-3.5 animate-spin" />
        ) : (
          <Icons.zap className="mr-1.5 h-3.5 w-3.5" />
        )}
        {state === 'running' ? 'Running…' : 'Run Pipeline'}
      </Button>
      {state === 'ok' && (
        <span className="text-xs font-medium text-emerald-700">Triggered — refreshing…</span>
      )}
      {state === 'error' && (
        <span className="text-xs font-medium text-red-700" title={detail ?? undefined}>
          Trigger failed{detail ? `: ${detail.slice(0, 80)}` : ''}
        </span>
      )}
    </div>
  )
}

function HeroSection({ userName, onTriggered }: { userName?: string; onTriggered?: () => void }) {
  const first = userName?.split(' ')[0] ?? 'there'
  return (
    <motion.div variants={itemVariants} className="relative overflow-hidden rounded-2xl border border-border/40 bg-gradient-to-br from-red-50/50 via-white to-amber-50/40 px-6 py-6">
      <PortSilhouette />
      <div className="relative z-10 max-w-3xl">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-navy px-2.5 py-1 text-xs font-semibold text-white shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE · SEA First-Mile
          </span>
          <PeakSeasonPill label="11.11" tone="red" active />
          <PeakSeasonPill label="12.12" tone="amber" />
          <PeakSeasonPill label="Raya" tone="emerald" />
          <PeakSeasonPill label="Christmas" tone="violet" />
        </div>
        <h1 className="text-display-3 font-bold tracking-tight text-brand-navy lg:text-display-2">
          Catch Every Peak-Season Buyer — <br className="hidden sm:block" />
          <span className="text-gradient">Before a Rival Calls Them First.</span>
        </h1>
        <p className="mt-3 text-base font-light text-muted-foreground">
          Welcome back, {first}. Brands research their 11.11 / 12.12 logistics partner <em>months</em> ahead — usually without filling a form. This AI spots them while they&rsquo;re looking, and gets a specialist on the phone within 8 minutes, before a rival 3PL signs them the same afternoon.
        </p>
        <div className="mt-4">
          <RunPipelineButton onTriggered={onTriggered} />
        </div>
      </div>
    </motion.div>
  )
}

// ============================================================================
// Revenue Impact KPI Cards — 4 big cards with $ implications
// ============================================================================

interface RevenueCardProps {
  title: string
  value: number
  subValue?: string
  subLabel?: string
  icon: React.ElementType
  gradient: string
  suffix?: string
  prefix?: string
  hint?: string
  trend?: string
}

function RevenueCard({ title, value, subValue, subLabel, icon: Icon, gradient, suffix, prefix, hint, trend }: RevenueCardProps) {
  return (
    <motion.div variants={itemVariants} whileHover={{ y: -3 }}>
      <Card className="group relative h-full overflow-hidden">
        <CardWatermark opacity={3} scale={0.9} />
        <CardContent className="relative z-10 p-5">
          <div className="flex items-start justify-between mb-3">
            <p className="text-[11px] uppercase tracking-wider text-brand-muted font-semibold">{title}</p>
            <div className={cn('rounded-xl p-2 text-white shadow-lg shrink-0', gradient)}>
              <Icon className="h-4 w-4" strokeWidth={1.5} />
            </div>
          </div>
          <p className="font-display text-[2.25rem] leading-none font-bold tracking-tight text-brand-navy">
            <AnimatedNumber value={value} suffix={suffix ?? ''} prefix={prefix ?? ''} />
          </p>
          {subValue && (
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-sm font-semibold text-emerald-700">{subValue}</span>
              {subLabel && <span className="text-xs text-muted-foreground">{subLabel}</span>}
            </div>
          )}
          {hint && (
            <p className="mt-2 text-xs text-muted-foreground truncate">{hint}</p>
          )}
          {trend && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <Icons.trendingUp className="h-3 w-3" />
              {trend}
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ============================================================================
// Top Enterprise Brands — the "who to call NOW" list
// ============================================================================

function BrandRow({ item, rank }: { item: QueueItem; rank: number }) {
  const score = item.icp_score ?? 0
  const scorePercent = Math.min(100, Math.round(score * 100))
  const scoreColor = score >= 0.8 ? 'bg-red-500' : score >= 0.6 ? 'bg-amber-500' : 'bg-emerald-500'
  const url = item.url ?? ''
  const short = url.length > 30 ? url.slice(0, 28) + '…' : url

  const timeAgo = item.created_at ? formatTimeAgo(new Date(item.created_at)) : ''

  return (
    <Link href={`/workbench`} className="block">
      <div className="group flex items-center gap-3 rounded-lg px-3 py-3 transition hover:bg-slate-50 border-b border-border/40 last:border-b-0">
        <div className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-bold text-sm',
          rank === 1 ? 'bg-red-100 text-red-700' :
          rank === 2 ? 'bg-amber-100 text-amber-700' :
          rank === 3 ? 'bg-emerald-100 text-emerald-700' :
          'bg-slate-100 text-slate-600'
        )}>
          {rank}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-semibold text-sm text-brand-navy truncate">
              {item.account_name ?? 'Unknown seller'}
            </p>
            {item.is_strategic && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-1.5 py-0.5 text-[9px] font-bold text-red-700 uppercase tracking-wider">
                <Icons.zap className="h-2.5 w-2.5" /> Tier-1
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
            <span>{item.industry ?? 'DTC'}</span>
            {item.country && <><span>·</span><span>{item.country}</span></>}
            {short && <><span>·</span><span className="font-mono text-[10px] truncate">{short}</span></>}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 max-w-[120px] rounded-full bg-slate-100 overflow-hidden">
              <div className={cn('h-full transition-all', scoreColor)} style={{ width: `${scorePercent}%` }} />
            </div>
            <span className="text-[10px] font-semibold text-slate-600 tabular-nums">
              fit {score.toFixed(2)}
            </span>
          </div>
        </div>
        <div className="text-right shrink-0">
          {timeAgo && (
            <p className="text-[10px] text-muted-foreground whitespace-nowrap">{timeAgo}</p>
          )}
          <Icons.arrowRight className="h-3.5 w-3.5 text-slate-300 group-hover:text-slate-500 mt-1 ml-auto" />
        </div>
      </div>
    </Link>
  )
}

function formatTimeAgo(date: Date): string {
  const diffMs = Date.now() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  return `${diffDay}d ago`
}

// ============================================================================
// Insight Tile — compact
// ============================================================================

function InsightTile({ insight }: { insight: BackendInsight }) {
  const severityBg = {
    critical: 'border-red-200 bg-red-50',
    warning: 'border-amber-200 bg-amber-50',
    info: 'border-blue-200 bg-blue-50',
  }[insight.severity]
  const severityDot = {
    critical: 'bg-red-500',
    warning: 'bg-amber-500',
    info: 'bg-blue-500',
  }[insight.severity]

  return (
    <Link href={insight.action_target ?? '/ai/insights'} className="block">
      <div className={cn('rounded-lg border p-3 transition hover:shadow-md hover:-translate-y-0.5', severityBg)}>
        <div className="flex items-start gap-2">
          <span className={cn('mt-1 h-2 w-2 rounded-full shrink-0 animate-pulse', severityDot)} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-xs text-brand-navy leading-tight">
              {insight.title}
            </p>
            <p className="mt-1 text-[11px] text-slate-700 leading-snug line-clamp-2">
              {insight.summary}
            </p>
          </div>
        </div>
      </div>
    </Link>
  )
}

// ============================================================================
// Pipeline Funnel — visual conversion story
// ============================================================================

function PipelineFunnel({ s }: { s: AgentSummary }) {
  const total = s.visitors_total || 1
  const steps = [
    { label: 'Sellers researching', value: s.visitors_total, color: 'from-blue-500 to-blue-600', icon: Icons.users },
    { label: 'Identified by brand', value: s.identifications, color: 'from-indigo-500 to-indigo-600', icon: Icons.check },
    { label: 'Scored by peak-season fit', value: s.scored, color: 'from-violet-500 to-violet-600', icon: Icons.zap },
    { label: 'Cleared for outreach', value: s.suppressed_cleared, color: 'from-emerald-500 to-emerald-600', icon: Icons.checkCircle },
    { label: 'Sales desk queue', value: s.routing_needs_human, color: 'from-amber-500 to-red-500', icon: Icons.brain },
  ]
  return (
    <motion.div variants={itemVariants}>
      <Card className="relative overflow-hidden">
        <CardWatermark opacity={3} scale={1.1} />
        <CardHeader className="relative z-10 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icons.activity className="h-4 w-4 text-brand-cornflower" strokeWidth={1.5} />
            Peak-Season Funnel — from anonymous visit to specialist call
          </CardTitle>
        </CardHeader>
        <CardContent className="relative z-10">
          <div className="space-y-2">
            {steps.map((step, i) => {
              const pct = total > 0 ? (step.value / total) * 100 : 0
              const StepIcon = step.icon
              return (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-56 shrink-0 flex items-center gap-2">
                    <StepIcon className="h-4 w-4 text-slate-500" strokeWidth={1.5} />
                    <span className="text-xs font-medium text-slate-700">{step.label}</span>
                  </div>
                  <div className="flex-1 relative h-8 rounded-md bg-slate-100 overflow-hidden">
                    <div
                      className={cn('h-full bg-gradient-to-r transition-all duration-700 ease-out', step.color)}
                      style={{ width: `${Math.max(pct, 4)}%` }}
                    />
                    <div className="absolute inset-0 flex items-center px-3">
                      <span className="text-xs font-bold text-white drop-shadow-sm">
                        {step.value.toLocaleString()}
                      </span>
                      <span className="ml-auto text-[10px] font-semibold text-slate-700">
                        {pct.toFixed(0)}% of top-of-funnel
                      </span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ============================================================================
// Recent Runs — compact table (kept from original, slimmer)
// ============================================================================

function RecentRunsCard({ runs, refreshing, onRefresh }: {
  runs: RunEntry[]
  refreshing: boolean
  onRefresh: () => void
}) {
  return (
    <motion.div variants={itemVariants}>
      <Card className="relative overflow-hidden">
        <CardWatermark opacity={3} scale={1.1} />
        <CardHeader className="relative z-10 flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icons.activity className="h-4 w-4 text-brand-cornflower" strokeWidth={1.5} />
            Recent Operator Runs
          </CardTitle>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? (
              <Icons.loader className="mr-2 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Icons.refresh className="mr-2 h-3.5 w-3.5" />
            )}
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="relative z-10">
          {runs.length === 0 ? (
            <div className="py-6 text-sm text-muted-foreground">No runs yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="pb-2 pr-3 font-medium">Operator</th>
                    <th className="pb-2 pr-3 font-medium">Ran at</th>
                    <th className="pb-2 pr-3 font-medium text-right">Processed</th>
                    <th className="pb-2 pr-3 font-medium text-right">Failures</th>
                    <th className="pb-2 font-medium text-right">Avg score</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((r) => (
                    <tr key={r.id} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 font-medium text-brand-navy">{r.operator_name}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-muted-foreground">
                        {new Date(r.run_at).toLocaleString()}
                      </td>
                      <td className="py-2 pr-3 text-right">{r.records_processed ?? '—'}</td>
                      <td className={cn('py-2 pr-3 text-right',
                        r.failure_count && r.failure_count > 0 ? 'text-red-600 font-semibold' : '')}>
                        {r.failure_count ?? 0}
                      </td>
                      <td className="py-2 text-right">
                        {r.avg_score != null ? r.avg_score.toFixed(2) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </motion.div>
  )
}

// ============================================================================
// Main HomePage
// ============================================================================

export default function HomePage() {
  const [summary, setSummary] = useState<AgentSummary | null>(null)
  const [runs, setRuns] = useState<RunEntry[]>([])
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [insights, setInsights] = useState<BackendInsight[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setRefreshing(true)
    setError(null)
    try {
      const [s, r, q, i] = await Promise.all([
        apiClient.get<AgentSummary>('/api/agent/summary'),
        apiClient.get<{ runs: RunEntry[] }>('/api/agent/recent-runs?limit=8'),
        apiClient.get<QueueItem[]>('/api/workbench/queue?limit=8').catch(() => [] as QueueItem[]),
        apiClient.get<BackendInsight[]>('/api/insights').catch(() => [] as BackendInsight[]),
      ])
      setSummary(s)
      setRuns(r.runs ?? [])
      setQueue(q ?? [])
      setInsights(i ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    load()
    const t = setInterval(load, 15000)
    return () => clearInterval(t)
  }, [])

  // Enterprise = strategic accounts among queue
  const strategicQueue = queue.filter(q => q.is_strategic)
  const enterpriseCount = strategicQueue.length

  // Revenue implications (rough model — 8-min-SLA blueprint)
  const s = summary ?? { visitors_total: 0, visitors_processed: 0, identifications: 0, scored: 0, suppressed_cleared: 0, suppressed_out: 0, routing_notifications_sent: 0, routing_needs_human: 0 }
  const arrPotentialK = Math.round(s.identifications * 2.4)          // avg $2.4K ARR/seller
  const enterpriseArrK = Math.round(enterpriseCount * 68)             // avg $68K/enterprise
  const speedToLeadMin = 8                                            // target SLA
  const health = s.visitors_total > 0 ? Math.round((s.scored / s.visitors_total) * 100) : 0

  return (
    <motion.div
      className="space-y-5"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Couldn&rsquo;t reach the pipeline data: {error}
        </div>
      )}

      {/* URGENT ALERT — buyer sees this FIRST */}
      <UrgentAlertBar enterpriseCount={enterpriseCount} queueTotal={s.routing_needs_human} />

      {/* HERO */}
      <HeroSection userName="Developer" onTriggered={load} />

      {/* 4 REVENUE-IMPACT KPI CARDS */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <RevenueCard
          title="Sellers in pipeline"
          value={s.identifications}
          subValue={`~$${arrPotentialK.toLocaleString()}K`}
          subLabel="potential ARR"
          hint={`${s.visitors_total.toLocaleString()} visitors → ${s.identifications} identified`}
          icon={Icons.users}
          gradient="bg-gradient-to-br from-blue-500 to-indigo-600"
        />
        <RevenueCard
          title="Enterprise brands"
          value={enterpriseCount}
          subValue={`~$${enterpriseArrK.toLocaleString()}K`}
          subLabel="peak-season at stake"
          hint="Tier-1 DTC — six-figure contract each"
          icon={Icons.zap}
          gradient="bg-gradient-to-br from-red-500 to-orange-600"
        />
        <RevenueCard
          title="Speed-to-lead SLA"
          value={speedToLeadMin}
          suffix="m"
          subValue="✓ on target"
          subLabel="rival calls in 4h"
          hint="8-minute policy enforces"
          icon={Icons.clock}
          gradient="bg-gradient-to-br from-emerald-500 to-teal-600"
        />
        <RevenueCard
          title="Pipeline health"
          value={health}
          suffix="%"
          subValue={s.routing_needs_human > 0 ? `${s.routing_needs_human} in queue` : 'queue empty'}
          subLabel="waiting for specialist"
          hint={`${s.suppressed_out.toLocaleString()} filtered (rivals / bots)`}
          icon={Icons.brain}
          gradient="bg-gradient-to-br from-violet-500 to-purple-600"
        />
      </div>

      {/* TWO-COLUMN: TOP BRANDS + LIVE INSIGHTS */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Top Brands — 2/3 width */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <Card className="relative overflow-hidden">
            <CardWatermark opacity={3} scale={1.1} />
            <CardHeader className="relative z-10 flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Icons.users className="h-4 w-4 text-red-500" strokeWidth={1.5} />
                Top Sellers Researching — call within 8 minutes
              </CardTitle>
              <Link href="/workbench" className="text-xs font-semibold text-brand-cornflower hover:underline">
                Full queue →
              </Link>
            </CardHeader>
            <CardContent className="relative z-10 p-2 sm:p-3">
              {queue.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  No sellers in queue yet. Trigger a pipeline run to populate.
                </div>
              ) : (
                <div>
                  {queue.slice(0, 6).map((item, i) => (
                    <BrandRow key={`${item.visitor_activity_id}-${i}`} item={item} rank={i + 1} />
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* Live Insights — 1/3 width */}
        <motion.div variants={itemVariants}>
          <Card className="relative h-full overflow-hidden">
            <CardWatermark opacity={3} scale={1.1} />
            <CardHeader className="relative z-10 flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Icons.lightbulb className="h-4 w-4 text-amber-500" strokeWidth={1.5} />
                Live Insights
              </CardTitle>
              <Link href="/ai/insights" className="text-xs font-semibold text-brand-cornflower hover:underline">
                All →
              </Link>
            </CardHeader>
            <CardContent className="relative z-10 space-y-2">
              {insights.length === 0 ? (
                <div className="py-6 text-center text-sm text-muted-foreground">
                  No insights yet.
                </div>
              ) : (
                insights.slice(0, 4).map(i => <InsightTile key={i.id} insight={i} />)
              )}
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* PIPELINE FUNNEL */}
      <PipelineFunnel s={s} />

      {/* RECENT RUNS */}
      <RecentRunsCard runs={runs} refreshing={refreshing} onRefresh={load} />
    </motion.div>
  )
}
