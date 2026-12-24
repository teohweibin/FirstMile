'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, useInView } from 'framer-motion'
import { apiClient } from '@/lib/api-client'
import { nextPeakSeason } from '@/lib/peak-season'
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
  strategic_waiting: number
  consent_blocked: number
  speed_to_lead_median: number | null
  speed_to_lead_target: number
  persistent: boolean
  demo_data: boolean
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
  account_name: string | null
  industry: string | null
  country: string | null
  is_strategic: boolean
  icp_score: number
  page_url: string | null
  created_at: string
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
  const done = useRef(false)

  useEffect(() => {
    if (!isInView || done.current) return
    done.current = true
    const start = performance.now()
    const duration = 900
    const animate = (now: number) => {
      const p = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(2, -10 * p)
      setDisplay(Math.round(eased * value))
      if (p < 1) requestAnimationFrame(animate)
      else setDisplay(value)
    }
    requestAnimationFrame(animate)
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

/** Worked out after mount, so the server's clock never disagrees with the browser's. */
function useNextPeakSeason() {
  const [next, setNext] = useState<ReturnType<typeof nextPeakSeason> | null>(null)
  useEffect(() => setNext(nextPeakSeason()), [])
  return next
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
              {peak.days} day{peak.days === 1 ? '' : 's'} to {peak.name} · {enterpriseCount} lead{enterpriseCount === 1 ? '' : 's'} from strategic brands waiting
            </p>
            <p className={cn('text-xs', urgent ? 'text-red-700' : 'text-amber-700')}>
              {queueTotal.toLocaleString()} lead{queueTotal === 1 ? '' : 's'} in the review queue
            </p>
          </div>
        </div>
        <Link href="/workbench">
          <Button size="sm" variant={urgent ? 'default' : 'outline'} className={urgent ? 'bg-red-600 hover:bg-red-700 text-white' : ''}>
            Open the queue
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

function PipelineButtons({ demoData, onChanged }: { demoData: boolean; onChanged: () => void }) {
  const [state, setState] = useState<TriggerState>('idle')
  const [detail, setDetail] = useState('')

  const act = async (work: () => Promise<string>) => {
    setState('running')
    setDetail('')
    try {
      setDetail(await work())
      setState('ok')
      onChanged()
    } catch (e) {
      setDetail(e instanceof Error ? e.message : 'That did not work.')
      setState('error')
    }
  }
  const run = () => act(async () => (await apiClient.post<{ detail: string }>('/api/agent/trigger')).detail)
  const addVisitors = () =>
    act(async () => {
      const { added } = await apiClient.post<{ added: number }>('/api/sample-data/visitors')
      return `${added} sample visitors arrived. Run the pipeline to process them.`
    })

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="gradient" onClick={run} disabled={state === 'running'}>
        {state === 'running' ? (
          <Icons.loader className="mr-1.5 h-3.5 w-3.5 animate-spin" />
        ) : (
          <Icons.zap className="mr-1.5 h-3.5 w-3.5" />
        )}
        {state === 'running' ? 'Working…' : 'Run Pipeline'}
      </Button>
      {demoData && (
        <Button size="sm" variant="outline" onClick={addVisitors} disabled={state === 'running'}>
          Add 10 sample visitors
        </Button>
      )}
      <span role="status" className={cn('text-xs font-medium', state === 'error' ? 'text-red-700' : 'text-emerald-700')}>
        {detail}
      </span>
    </div>
  )
}

function HeroSection({ demoData, onChanged }: { demoData: boolean; onChanged: () => void }) {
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
          Brands research their 11.11 and 12.12 logistics partner <em>months</em> ahead, usually without filling in a form. FirstMile spots them while they&rsquo;re looking and gets a specialist on the phone.
        </p>
        <div className="mt-4">
          <PipelineButtons demoData={demoData} onChanged={onChanged} />
        </div>
      </div>
    </motion.div>
  )
}

// ============================================================================
// KPI cards
// ============================================================================

interface RevenueCardProps {
  title: string
  value: number
  subValue?: string
  subTone?: 'good' | 'bad'
  icon: React.ElementType
  gradient: string
  suffix?: string
  prefix?: string
  hint?: string
}

function RevenueCard({ title, value, subValue, subTone, icon: Icon, gradient, suffix, prefix, hint }: RevenueCardProps) {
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
              <span className={cn('text-sm font-semibold', subTone === 'bad' ? 'text-amber-700' : 'text-emerald-700')}>{subValue}</span>
            </div>
          )}
          {hint && (
            <p className="mt-2 text-xs text-muted-foreground">{hint}</p>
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
  const score = item.icp_score
  const scorePercent = Math.min(100, Math.round(score * 100))
  const scoreColor = score >= 0.8 ? 'bg-red-500' : score >= 0.6 ? 'bg-amber-500' : 'bg-emerald-500'
  const url = item.page_url ?? ''
  const short = url.length > 30 ? url.slice(0, 28) + '…' : url

  const timeAgo = formatTimeAgo(new Date(item.created_at))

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
    { label: 'Visitors', value: s.visitors_total, color: 'from-blue-500 to-blue-600', icon: Icons.users },
    { label: 'Identified', value: s.identifications, color: 'from-indigo-500 to-indigo-600', icon: Icons.check },
    { label: 'Scored', value: s.scored, color: 'from-violet-500 to-violet-600', icon: Icons.zap },
    { label: 'Cleared by Suppress', value: s.suppressed_cleared, color: 'from-emerald-500 to-emerald-600', icon: Icons.checkCircle },
    { label: 'Waiting for review', value: s.routing_needs_human, color: 'from-amber-500 to-red-500', icon: Icons.brain },
  ]
  return (
    <motion.div variants={itemVariants}>
      <Card className="relative overflow-hidden">
        <CardWatermark opacity={3} scale={1.1} />
        <CardHeader className="relative z-10 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Icons.activity className="h-4 w-4 text-brand-cornflower" strokeWidth={1.5} />
            From anonymous visit to specialist call
          </CardTitle>
        </CardHeader>
        <CardContent className="relative z-10">
          <div className="space-y-2">
            {steps.map((step, i) => {
              const pct = total > 0 ? (step.value / total) * 100 : 0
              const StepIcon = step.icon
              return (
                <div key={i} className="flex items-center gap-3">
                  <div className="w-32 shrink-0 sm:w-56 flex items-center gap-2">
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
                      <span className={cn('ml-auto text-[10px] font-semibold', pct > 95 ? 'text-white' : 'text-slate-700')}>
                        {pct.toFixed(0)}%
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
                    <th className="pb-2 pr-3 font-medium text-right">Checked</th>
                    <th className="pb-2 pr-3 font-medium text-right">Passed</th>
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
                      <td className="py-2 pr-3 text-right">{r.match_count ?? 0}</td>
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
        apiClient.get<{ runs: RunEntry[] }>('/api/agent/recent-runs?limit=10'),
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
    // Only while someone is looking, so an idle tab does not keep the database awake.
    const t = setInterval(() => !document.hidden && load(), 60_000)
    return () => clearInterval(t)
  }, [])

  if (!summary) {
    return error ? (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
        Couldn&rsquo;t load the pipeline: {error}{' '}
        <button onClick={load} className="font-semibold underline">Try again</button>
      </div>
    ) : (
      <div className="flex items-center justify-center py-24 text-muted-foreground">
        <Icons.loader className="mr-2 h-5 w-5 animate-spin" />
        Loading the pipeline…
      </div>
    )
  }
  const s = summary
  const waiting = s.visitors_total - s.visitors_processed
  const speed = s.speed_to_lead_median
  const onTarget = speed !== null && speed <= s.speed_to_lead_target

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

      {!s.persistent && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          No database is connected yet, so changes here are temporary.{' '}
          <Link href="/data-manager" className="font-semibold underline">See connections</Link>
        </div>
      )}

      {/* URGENT ALERT — buyer sees this FIRST */}
      <UrgentAlertBar enterpriseCount={s.strategic_waiting} queueTotal={s.routing_needs_human} />

      {/* HERO */}
      <HeroSection demoData={s.demo_data} onChanged={load} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <RevenueCard
          title="Leads identified"
          value={s.identifications}
          hint={`from ${s.visitors_total.toLocaleString()} visitors, ${waiting} not processed yet`}
          icon={Icons.users}
          gradient="bg-gradient-to-br from-blue-500 to-indigo-600"
        />
        <RevenueCard
          title="Sent to sales"
          value={s.routing_notifications_sent}
          hint="to a specialist or the deal owner"
          icon={Icons.zap}
          gradient="bg-gradient-to-br from-red-500 to-orange-600"
        />
        <RevenueCard
          title="Speed to lead"
          value={Math.round(speed ?? 0)}
          suffix="m"
          subValue={speed === null ? 'No leads routed yet' : onTarget ? 'On target' : 'Over target'}
          subTone={onTarget ? 'good' : 'bad'}
          hint={`7-day median, target ${s.speed_to_lead_target}m`}
          icon={Icons.clock}
          gradient="bg-gradient-to-br from-emerald-500 to-teal-600"
        />
        <RevenueCard
          title="Kept away from sales"
          value={s.suppressed_out + s.consent_blocked}
          hint={`${s.suppressed_out} suppressed, ${s.consent_blocked} blocked on consent`}
          icon={Icons.brain}
          gradient="bg-gradient-to-br from-violet-500 to-purple-600"
        />
      </div>

      {/* TWO-COLUMN: TOP BRANDS + LIVE INSIGHTS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Top Brands — 2/3 width */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <Card className="relative overflow-hidden">
            <CardWatermark opacity={3} scale={1.1} />
            <CardHeader className="relative z-10 flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Icons.users className="h-4 w-4 text-red-500" strokeWidth={1.5} />
                Waiting for a decision
              </CardTitle>
              <Link href="/workbench" className="text-xs font-semibold text-brand-cornflower hover:underline">
                Full queue →
              </Link>
            </CardHeader>
            <CardContent className="relative z-10 p-2 sm:p-3">
              {queue.length === 0 ? (
                <div className="py-8 text-center text-sm text-muted-foreground">
                  Nothing is waiting for review.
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
