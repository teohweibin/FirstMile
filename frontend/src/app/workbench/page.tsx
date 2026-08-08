'use client'

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { apiClient } from '@/lib/api-client'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Icons } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

// ============================================================================
// Types (match backend /api/workbench/*)
// ============================================================================

type WorkbenchItem = {
  visitor_activity_id: number
  contact_id: string | null
  account_id: string | null
  icp_score: number | null
  routing_decision: string
  scored_at: string | null
  speed_to_lead_minutes: number | null
  contact_name: string | null
  contact_email: string | null
  contact_title: string | null
  region: string | null
  consent_basis: string | null
  account_name: string | null
  industry: string | null
  is_strategic: boolean | null
  page_url: string | null
  duration_seconds: number | null
  ai_recommendation: string
}

type WorkbenchStats = {
  queue_total: number
  strategic: number
  ambiguous: number
  pending_review: number
  decisions_today: number
}

type Action = 'approve' | 'reject' | 'modify'

// ============================================================================
// Animation variants
// ============================================================================

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.03 } },
}

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
}

// ============================================================================
// Helpers
// ============================================================================

function fmtDuration(seconds: number | null): string {
  if (!seconds) return '—'
  if (seconds < 60) return `${seconds}s`
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s}s`
}

function fmtScore(score: number | null): string {
  if (score == null) return '—'
  return score.toFixed(2)
}

function routingLabel(r: string): string {
  return {
    human_review_strategic: 'Strategic',
    human_review_ambiguous: 'Ambiguous',
    pending_sales_review: 'Pending Review',
  }[r] ?? r
}

// ICP score bands — derived from the live scoring_results data (the Score
// Operator routes >=0.70 to sales review, 0.35-0.69 to ambiguous human
// review, <0.35 to no action). Score itself is computed upstream by the
// Supervity Auto Score Operator, not by this app — it sums per-attribute
// match weights (Industry, company size, page visited, country, title,
// time on page); see a lead's breakdown by asking the AI Manager.
function scoreBand(score: number | null): { label: string; className: string } {
  if (score == null) return { label: 'Unscored', className: 'bg-gray-100 text-gray-600' }
  if (score >= 0.7) return { label: 'High fit', className: 'bg-emerald-100 text-emerald-700' }
  if (score >= 0.35) return { label: 'Medium fit', className: 'bg-amber-100 text-amber-700' }
  return { label: 'Low fit', className: 'bg-gray-100 text-gray-600' }
}

// ============================================================================
// Queue item card
// ============================================================================

function QueueItem({
  item,
  isSelected,
  onSelect,
}: {
  item: WorkbenchItem
  isSelected: boolean
  onSelect: (item: WorkbenchItem) => void
}) {
  return (
    <motion.button
      variants={itemVariants}
      onClick={() => onSelect(item)}
      whileHover={{ y: -1 }}
      className={cn(
        'w-full text-left rounded-lg border bg-white p-4 transition-all',
        'hover:border-brand-cornflower hover:shadow-sm',
        isSelected && 'border-brand-cornflower shadow-md ring-1 ring-brand-cornflower/30',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-brand-navy truncate">
              {item.contact_name ?? 'Anonymous visitor'}
            </span>
            {item.is_strategic && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                Strategic
              </span>
            )}
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-gray-600">
              {routingLabel(item.routing_decision)}
            </span>
          </div>
          <div className="mt-1 text-sm text-muted-foreground truncate">
            {item.contact_title ?? '—'} · {item.account_name ?? 'Unknown account'} · {item.industry ?? ''}
          </div>
          <div className="mt-2 text-xs text-muted-foreground truncate">
            {item.page_url ?? '—'} · {fmtDuration(item.duration_seconds)} on page · {item.region ?? '—'}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-2xl font-bold text-brand-cornflower">
            {fmtScore(item.icp_score)}
          </div>
          <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            ICP score
          </div>
          <span className={cn(
            'mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold',
            scoreBand(item.icp_score).className,
          )}>
            {scoreBand(item.icp_score).label}
          </span>
        </div>
      </div>
    </motion.button>
  )
}

// ============================================================================
// Detail panel with Approve / Reject / Modify
// ============================================================================

function DetailPanel({
  item,
  onDecided,
  onClose,
}: {
  item: WorkbenchItem
  onDecided: (id: number) => void
  onClose: () => void
}) {
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState<Action | null>(null)
  const [error, setError] = useState<string | null>(null)

  const decide = async (action: Action) => {
    setBusy(action)
    setError(null)
    try {
      await apiClient.post(`/api/workbench/decide/${item.visitor_activity_id}`, {
        action,
        notes: notes || null,
        ...(action === 'modify' ? { new_routing: 'pipeline_owner_notified' } : {}),
      })
      onDecided(item.visitor_activity_id)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Decision failed')
      setBusy(null)
    }
  }

  return (
    <Card className="sticky top-4">
      <CardHeader className="flex flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="text-lg">
            {item.contact_name ?? 'Anonymous visitor'}
          </CardTitle>
          <CardDescription>
            {item.contact_email ?? ''}
          </CardDescription>
        </div>
        <button
          onClick={onClose}
          className="rounded-md p-1 text-muted-foreground hover:bg-gray-100"
          aria-label="Close"
        >
          <Icons.close className="h-4 w-4" />
        </button>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* AI recommendation banner */}
        <div className="rounded-lg border border-brand-cornflower/30 bg-brand-cornflower/5 p-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-navy">
            <Icons.sparkles className="h-3.5 w-3.5" />
            AI recommendation
          </div>
          <div className="mt-1 text-sm text-brand-navy">{item.ai_recommendation}</div>
        </div>

        {/* Context grid */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Account</div>
            <div className="mt-0.5 font-medium">{item.account_name ?? '—'}</div>
            {item.is_strategic && (
              <div className="mt-0.5 text-[11px] font-semibold text-amber-700">Strategic account</div>
            )}
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Title / Role</div>
            <div className="mt-0.5 font-medium">{item.contact_title ?? '—'}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Region</div>
            <div className="mt-0.5 font-medium">{item.region ?? '—'}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Consent basis</div>
            <div className="mt-0.5 font-medium">{item.consent_basis ?? '—'}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Page viewed</div>
            <div className="mt-0.5 font-mono text-xs">{item.page_url ?? '—'}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Time on page</div>
            <div className="mt-0.5 font-medium">{fmtDuration(item.duration_seconds)}</div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">ICP score</div>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="text-lg font-bold text-brand-cornflower">{fmtScore(item.icp_score)}</span>
              <span className={cn(
                'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                scoreBand(item.icp_score).className,
              )}>
                {scoreBand(item.icp_score).label}
              </span>
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Industry</div>
            <div className="mt-0.5 font-medium">{item.industry ?? '—'}</div>
          </div>
        </div>

        {/* Notes */}
        <div>
          <label className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Notes (optional)
          </label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why did you decide this?"
            className="mt-1 w-full rounded-lg border border-input bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-cornflower/50"
            rows={2}
          />
        </div>

        {error && (
          <div className="rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Action buttons */}
        <div className="grid grid-cols-3 gap-2">
          <Button
            variant="default"
            disabled={busy !== null}
            onClick={() => decide('approve')}
            className="bg-emerald-600 hover:bg-emerald-700"
          >
            {busy === 'approve' ? (
              <Icons.loader className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Icons.check className="mr-1 h-4 w-4" />
                Approve
              </>
            )}
          </Button>
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => decide('modify')}
          >
            {busy === 'modify' ? (
              <Icons.loader className="h-4 w-4 animate-spin" />
            ) : (
              <>Modify</>
            )}
          </Button>
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() => decide('reject')}
            className="border-red-200 text-red-600 hover:bg-red-50"
          >
            {busy === 'reject' ? (
              <Icons.loader className="h-4 w-4 animate-spin" />
            ) : (
              <>
                <Icons.close className="mr-1 h-4 w-4" />
                Reject
              </>
            )}
          </Button>
        </div>
        <div className="text-[10px] text-muted-foreground">
          Approve → sent to sales · Reject → suppressed · Modify → routed with override
        </div>
      </CardContent>
    </Card>
  )
}

// ============================================================================
// Page
// ============================================================================

export default function WorkbenchPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Icons.loader className="mr-2 h-5 w-5 animate-spin" />
          Loading queue…
        </div>
      }
    >
      <WorkbenchPageInner />
    </Suspense>
  )
}

function WorkbenchPageInner() {
  const searchParams = useSearchParams()
  const accountFilter = searchParams.get('account')

  const [items, setItems] = useState<WorkbenchItem[]>([])
  const [stats, setStats] = useState<WorkbenchStats | null>(null)
  const [selected, setSelected] = useState<WorkbenchItem | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      // When jumping in filtered to one account (e.g. from an AI Insight),
      // fetch a much larger page so that account isn't cut off by the
      // default top-50-by-score limit.
      const limit = accountFilter ? 200 : 50
      const [q, s] = await Promise.all([
        apiClient.get<WorkbenchItem[]>(`/api/workbench/queue?limit=${limit}`),
        apiClient.get<WorkbenchStats>('/api/workbench/stats'),
      ])
      setItems(q)
      setStats(s)
    } catch (e) {
      console.error('[workbench] load failed', e)
    } finally {
      setLoading(false)
    }
  }, [accountFilter])

  useEffect(() => {
    load()
  }, [load])

  const displayedItems = useMemo(
    () => (accountFilter ? items.filter((i) => i.account_id === accountFilter) : items),
    [items, accountFilter],
  )
  const filteredAccountName = accountFilter
    ? displayedItems[0]?.account_name ?? accountFilter
    : null

  const onDecided = useCallback(
    (id: number) => {
      setItems((prev) => prev.filter((x) => x.visitor_activity_id !== id))
      setSelected(null)
      // refresh stats in background
      apiClient.get<WorkbenchStats>('/api/workbench/stats').then(setStats).catch(() => {})
    },
    [],
  )

  const statCards = [
    { label: 'In queue', value: stats?.queue_total ?? 0, tone: 'text-brand-navy' },
    { label: 'Strategic', value: stats?.strategic ?? 0, tone: 'text-amber-600' },
    { label: 'Ambiguous', value: stats?.ambiguous ?? 0, tone: 'text-brand-cornflower' },
    { label: 'Pending review', value: stats?.pending_review ?? 0, tone: 'text-purple-600' },
    { label: 'Decisions today', value: stats?.decisions_today ?? 0, tone: 'text-emerald-600' },
  ]

  return (
    <motion.div
      className="space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={itemVariants}>
        <h1 className="text-display-3 font-bold tracking-tight text-brand-navy">Workbench</h1>
        <p className="mt-1 text-lg text-muted-foreground">
          Human queue for exceptions the AI can&rsquo;t decide alone. Every decision is recorded.
        </p>
      </motion.div>

      {/* Stat strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {statCards.map((s) => (
          <div key={s.label} className="rounded-xl border border-gray-200 bg-white p-4">
            <div className={cn('text-2xl font-bold', s.tone)}>{s.value}</div>
            <div className="text-xs text-muted-foreground">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Account filter banner — set when arriving from an AI Insight deep link */}
      {accountFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-cornflower/30 bg-brand-cornflower/5 px-4 py-3 text-sm">
          <span className="text-brand-navy">
            Filtered to <span className="font-semibold">{filteredAccountName}</span>
            {' '}&mdash; {displayedItems.length} lead{displayedItems.length === 1 ? '' : 's'} in queue
          </span>
          <Link href="/workbench" className="text-brand-cornflower hover:underline font-medium">
            Clear filter
          </Link>
        </div>
      )}

      {/* ICP score legend — how to read "high vs low" at a glance */}
      <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="font-medium text-brand-navy">ICP score guide:</span>
          <span className="flex items-center gap-1.5">
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">High fit</span>
            <span className="text-xs text-muted-foreground">&ge; 0.70 — routed straight to sales review</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">Medium fit</span>
            <span className="text-xs text-muted-foreground">0.35 &ndash; 0.69 — ambiguous, needs your judgment</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-600">Low fit</span>
            <span className="text-xs text-muted-foreground">&lt; 0.35 — unlikely to be a real buyer</span>
          </span>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          The score itself is computed upstream by the Score Operator — it sums weighted matches against your ICP (industry, company size, page visited, country, title, time on page). This app only reads the result; ask AI Manager for the breakdown on any lead.
        </p>
      </div>

      {/* Two-column: queue on left, detail panel on right */}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3 space-y-2">
          {loading ? (
            <div className="flex items-center justify-center py-16 text-muted-foreground">
              <Icons.loader className="mr-2 h-5 w-5 animate-spin" />
              Loading queue…
            </div>
          ) : displayedItems.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <Icons.check className="h-8 w-8 text-emerald-500" />
                <div className="font-semibold text-brand-navy">
                  {accountFilter ? 'No queue items for this account' : 'Queue clear'}
                </div>
                <div className="text-sm text-muted-foreground">
                  {accountFilter
                    ? 'This account has nothing waiting for human review right now.'
                    : 'No exceptions waiting. Run the pipeline to check for new leads.'}
                </div>
              </CardContent>
            </Card>
          ) : (
            <AnimatePresence>
              {displayedItems.map((item) => (
                <QueueItem
                  key={item.visitor_activity_id}
                  item={item}
                  isSelected={selected?.visitor_activity_id === item.visitor_activity_id}
                  onSelect={setSelected}
                />
              ))}
            </AnimatePresence>
          )}
        </div>

        <div className="lg:col-span-2">
          {selected ? (
            <DetailPanel
              item={selected}
              onDecided={onDecided}
              onClose={() => setSelected(null)}
            />
          ) : (
            <Card>
              <CardContent className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                <Icons.brain className="h-8 w-8 text-brand-cornflower" strokeWidth={1.5} />
                <div className="font-semibold text-brand-navy">Select an item</div>
                <div className="text-sm text-muted-foreground">
                  Click any lead in the queue to review its context and decide.
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </motion.div>
  )
}
