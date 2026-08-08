'use client'

import { useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { apiClient } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { CardWatermark } from '@/components/ui/card-watermark'
import { Icons } from '@/components/ui/icons'
import { InsightCard, type Insight } from '@/components/ai/insights/InsightCard'
import { PatternCluster, type Pattern } from '@/components/ai/insights/PatternCluster'
import { ActionCard, type ActionItem } from '@/components/ai/insights/ActionCard'

// Backend response type from /api/insights
type BackendInsight = {
  id: string
  title: string
  kind: 'pattern' | 'anomaly' | 'recommendation'
  severity: 'critical' | 'warning' | 'info'
  confidence: number
  summary: string
  detail: Record<string, unknown>
  action: string
  action_target: string | null
  generated_at: string
}

function mapInsight(b: BackendInsight): Insight {
  return {
    id: b.id,
    type: b.kind,
    severity: b.severity,
    title: b.title,
    description: b.summary,
    data: b.detail,
    suggested_action: b.action,
    action_type: b.action_target?.startsWith('/ai/policies')
      ? 'create_policy'
      : b.action_target?.startsWith('/workbench')
      ? 'investigate'
      : 'review',
    action_target: b.action_target,
    confidence: b.confidence,
    created_at: b.generated_at,
    is_demo: false,
  }
}

// ============================================================================
// Demo Data — Replace with your own API integration
// ============================================================================

const DEMO_INSIGHTS: Insight[] = [
  {
    id: 'demo-insight-001',
    type: 'pattern',
    severity: 'info',
    title: 'Peak Usage Pattern Detected',
    description: 'Most user activity occurs between 9 AM and 11 AM on weekdays. Tuesday shows 23% higher engagement than other days.',
    data: { peak_hours: '9:00 - 11:00', peak_day: 'Tuesday', avg_daily_sessions: 156, tuesday_increase: '23%' },
    suggested_action: 'Schedule system maintenance outside peak hours (before 8 AM or after 6 PM)',
    action_type: 'schedule_maintenance',
    confidence: 0.92,
    created_at: new Date(Date.now() - 2 * 3600000).toISOString(),
    is_demo: true,
  },
  {
    id: 'demo-insight-002',
    type: 'anomaly',
    severity: 'warning',
    title: 'Unusual API Activity Spike',
    description: 'API requests spiked 340% at 3:15 AM, significantly outside normal usage patterns. Source traced to 3 IP addresses.',
    data: { spike_time: '03:15 AM', normal_avg_requests: 45, spike_requests: 198, increase_percent: '340%', source_ips: 3 },
    suggested_action: 'Review API access logs and verify source IP addresses',
    action_type: 'investigate',
    confidence: 0.95,
    created_at: new Date(Date.now() - 6 * 3600000).toISOString(),
    is_demo: true,
  },
  {
    id: 'demo-insight-003',
    type: 'recommendation',
    severity: 'info',
    title: 'Policy Optimization Opportunity',
    description: '23 transactions were manually reviewed that match the Auto-Approve Low Value policy criteria. Creating a supporting policy could save ~3.5 hours per week.',
    data: { manual_reviews: 23, matching_criteria: 'amount < $50, status = pending', potential_savings_hours: 3.5 },
    suggested_action: 'Create a complementary policy for amounts under $50',
    action_type: 'create_policy',
    confidence: 0.88,
    created_at: new Date(Date.now() - 12 * 3600000).toISOString(),
    is_demo: true,
  },
  {
    id: 'demo-insight-004',
    type: 'anomaly',
    severity: 'warning',
    title: 'Duplicate Transaction Detected',
    description: 'Two transactions with identical amounts, timestamps, and vendor details submitted within 2 seconds. Potential duplicate entry.',
    data: { transaction_1_id: 'TXN-2024-001234', transaction_2_id: 'TXN-2024-001235', amount: 4750.0, vendor: 'TechSupply Inc', time_difference_seconds: 1.8 },
    suggested_action: 'Review and potentially void duplicate transaction',
    action_type: 'review_duplicate',
    confidence: 0.97,
    created_at: new Date(Date.now() - 30 * 60000).toISOString(),
    is_demo: true,
  },
]

const DEMO_PATTERNS: Pattern[] = [
  { name: 'Peak Business Hours', frequency: 'daily', confidence: 0.92, sample_size: 2500, description: 'Activity peaks between 9-11 AM and 2-4 PM on weekdays', is_demo: true },
  { name: 'Weekend Activity Drop', frequency: 'weekly', confidence: 0.96, sample_size: 8400, description: 'Weekend activity drops to 12% of weekday average', is_demo: true },
  { name: 'Month-End Surge', frequency: 'monthly', confidence: 0.89, sample_size: 15000, description: 'Last 3 days of month show 45% higher transaction volume', is_demo: true },
  { name: 'Vendor Preference Clustering', frequency: 'ongoing', confidence: 0.78, sample_size: 1200, description: 'Top 5 vendors account for 67% of all transactions', is_demo: true },
]

const DEMO_ACTIONS: ActionItem[] = [
  { title: 'Create policy for sub-$50 auto-approval', priority: 'high', estimated_impact: 'Save 3.5 hours/week', action_type: 'create_policy', action_config: { template: 'auto_approve', threshold: 50 }, is_demo: true },
  { title: 'Investigate 3 AM API spike', priority: 'high', estimated_impact: 'Security improvement', action_type: 'investigate', action_config: { log_type: 'api_access', time_range: '02:00-04:00' }, is_demo: true },
  { title: 'Review duplicate transaction pair', priority: 'critical', estimated_impact: 'Prevent $4,750 overpayment', action_type: 'review_transaction', action_config: { transaction_ids: ['TXN-2024-001234', 'TXN-2024-001235'] }, is_demo: true },
]

interface _InsightsResponse {
  insights: Insight[]
  patterns: Pattern[]
  actions: ActionItem[]
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.1 },
  },
}

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
}

export default function AIInsightsPage() {
  const [insights, setInsights] = useState<Insight[]>([])
  const [patterns, setPatterns] = useState<Pattern[]>([])
  const [actions, setActions] = useState<ActionItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const router = useRouter()

  const fetchInsights = useCallback(async () => {
    setIsLoading(true)
    try {
      const [insightsData, patternsData, actionsData] = await Promise.allSettled([
        apiClient.get<BackendInsight[]>('/api/insights'),
        apiClient.get<Pattern[]>('/api/insights/patterns'),
        apiClient.get<ActionItem[]>('/api/insights/actions'),
      ])
      if (insightsData.status === 'fulfilled') {
        setInsights(insightsData.value.map(mapInsight))
      }
      if (patternsData.status === 'fulfilled') {
        setPatterns(patternsData.value.map(p => ({ ...p, is_demo: false })))
      }
      if (actionsData.status === 'fulfilled') {
        setActions(actionsData.value.map(a => ({ ...a, is_demo: false })))
      }
    } catch (err) {
      console.error('[insights] fetch failed:', err)
      setInsights([])
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchInsights()
  }, [fetchInsights])

  const handleAnalyze = async () => {
    setIsAnalyzing(true)
    try {
      const [insightsData, patternsData, actionsData] = await Promise.allSettled([
        apiClient.get<BackendInsight[]>('/api/insights'),
        apiClient.get<Pattern[]>('/api/insights/patterns'),
        apiClient.get<ActionItem[]>('/api/insights/actions'),
      ])
      if (insightsData.status === 'fulfilled') {
        setInsights(insightsData.value.map(mapInsight))
      }
      if (patternsData.status === 'fulfilled') {
        setPatterns(patternsData.value.map(p => ({ ...p, is_demo: false })))
      }
      if (actionsData.status === 'fulfilled') {
        setActions(actionsData.value.map(a => ({ ...a, is_demo: false })))
      }
    } catch (err) {
      console.error('[insights] re-analyze failed:', err)
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleInsightAction = useCallback(async (insight: Insight) => {
    // Prefer the real deep link the backend computed (e.g. /workbench?account=123)
    // over a generic fallback, so the button actually lands you on the specific
    // account/lead the insight is about instead of just "a relevant page."
    if (insight.action_target) {
      router.push(insight.action_target)
      return
    }
    switch (insight.action_type) {
      case 'create_policy':
        router.push('/ai/policies?tab=create-with-ai')
        break
      case 'investigate':
      case 'review_duplicate':
        router.push('/workbench')
        break
      default:
        break
    }
  }, [router])

  const handleDismissInsight = useCallback(async (id: string) => {
    // Optimistic UI update
    setInsights(prev => prev.filter(i => i.id !== id))
  }, [])

  const handleApplyAction = useCallback(async (action: ActionItem) => {
    const configuredRoute = typeof action.action_config?.route === 'string'
      ? action.action_config.route
      : null
    if (configuredRoute) {
      router.push(configuredRoute)
      return
    }
    switch (action.action_type) {
      case 'create_policy':
        router.push('/ai/policies?tab=create-with-ai')
        break
      case 'investigate':
      case 'review_transaction':
        router.push('/workbench')
        break
      default:
        break
    }
  }, [router])

  // Stats for summary
  const criticalCount = insights.filter(i => i.severity === 'critical').length
  const warningCount = insights.filter(i => i.severity === 'warning').length
  const infoCount = insights.filter(i => i.severity === 'info').length

  return (
    <motion.div
      className="space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* Header */}
      <motion.div variants={itemVariants} className="flex items-center justify-between">
        <div>
          <h1 className="text-display-3 font-bold tracking-tight text-brand-navy lg:text-display-2">
            First-Mile AI Insights
          </h1>
          <p className="mt-2 text-lg text-muted-foreground">
            Live peak-season research patterns, rival 3PL anomalies, and specialist recommendations — computed from real seller inquiry data.
          </p>
        </div>
        <Button
          variant="gradient"
          onClick={handleAnalyze}
          disabled={isAnalyzing}
        >
          {isAnalyzing ? (
            <>
              <Icons.loader className="mr-2 h-4 w-4 animate-spin" />
              Analyzing...
            </>
          ) : (
            <>
              <Icons.sparkles className="mr-2 h-4 w-4" strokeWidth={1.5} />
              Run Analysis
            </>
          )}
        </Button>
      </motion.div>

      {/* Live Data Notice */}
      <motion.div 
        variants={itemVariants}
        className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4"
      >
        <div className="flex items-start gap-3">
          <Icons.checkCircle className="h-5 w-5 text-emerald-600 mt-0.5" />
          <div className="flex-1">
            <p className="font-medium text-emerald-900">Live First-Mile Pipeline Insights</p>
            <p className="text-sm text-emerald-700 mt-1">
              Synthesized directly from processed seller inquiry signals, peak-season routing decisions, and Consent Gate policy evaluations.
            </p>
          </div>
        </div>
      </motion.div>

      {/* Stats Cards */}
      <motion.div variants={itemVariants} className="grid gap-4 sm:grid-cols-3">
        <Card className="relative overflow-hidden">
          <CardWatermark opacity={2} scale={0.8} />
          <CardContent className="relative z-10 flex items-center gap-4 py-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-100">
              <Icons.alertCircle className="h-6 w-6 text-red-600" strokeWidth={1.5} />
            </div>
            <div>
              <p className="text-2xl font-bold text-brand-navy">{criticalCount}</p>
              <p className="text-sm text-muted-foreground">Critical Issues</p>
            </div>
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <CardWatermark opacity={2} scale={0.8} />
          <CardContent className="relative z-10 flex items-center gap-4 py-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100">
              <Icons.alertTriangle className="h-6 w-6 text-amber-600" strokeWidth={1.5} />
            </div>
            <div>
              <p className="text-2xl font-bold text-brand-navy">{warningCount}</p>
              <p className="text-sm text-muted-foreground">Warnings</p>
            </div>
          </CardContent>
        </Card>

        <Card className="relative overflow-hidden">
          <CardWatermark opacity={2} scale={0.8} />
          <CardContent className="relative z-10 flex items-center gap-4 py-6">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-100">
              <Icons.lightbulb className="h-6 w-6 text-blue-600" strokeWidth={1.5} />
            </div>
            <div>
              <p className="text-2xl font-bold text-brand-navy">{infoCount + patterns.length}</p>
              <p className="text-sm text-muted-foreground">Recommendations</p>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Single continuous flow — no tabs to click through */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Icons.loader className="h-8 w-8 animate-spin text-brand-cornflower" />
        </div>
      ) : (
        <motion.div variants={itemVariants} className="space-y-6">
          {/* Insights + Actions — each card is its own issue + suggested action */}
          <Card className="relative overflow-hidden">
            <CardWatermark opacity={2} scale={1} />
            <CardHeader className="relative z-10">
              <CardTitle>Issues &amp; Recommended Actions</CardTitle>
              <CardDescription>
                {insights.length + actions.length} item{insights.length + actions.length === 1 ? '' : 's'} — each with its own issue and suggested action, so there&rsquo;s nothing to flip between.
              </CardDescription>
            </CardHeader>
            <CardContent className="relative z-10 space-y-4">
              {insights.length === 0 && actions.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className={cn(
                    'mb-4 flex h-16 w-16 items-center justify-center rounded-2xl',
                    'bg-gradient-to-br from-brand-cornflower/20 to-brand-purple/20'
                  )}>
                    <Icons.lightbulb className="h-8 w-8 text-brand-cornflower" strokeWidth={1.5} />
                  </div>
                  <h3 className="font-display text-lg font-semibold text-brand-navy">
                    No insights yet
                  </h3>
                  <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                    Run an analysis to discover issues and recommendations.
                  </p>
                  <Button
                    variant="gradient"
                    className="mt-6"
                    onClick={handleAnalyze}
                    disabled={isAnalyzing}
                  >
                    <Icons.sparkles className="mr-2 h-4 w-4" strokeWidth={1.5} />
                    Generate Insights
                  </Button>
                </div>
              ) : (
                <>
                  {insights.map((insight) => (
                    <InsightCard
                      key={insight.id}
                      insight={insight}
                      onAction={handleInsightAction}
                      onDismiss={handleDismissInsight}
                    />
                  ))}
                  {actions.map((action, idx) => (
                    <ActionCard
                      key={`action-${idx}`}
                      action={action}
                      onApply={handleApplyAction}
                    />
                  ))}
                </>
              )}
            </CardContent>
          </Card>

          {/* Background context — not an issue, just what the AI is seeing */}
          {patterns.length > 0 && (
            <Card className="relative overflow-hidden">
              <CardWatermark opacity={2} scale={1} />
              <CardHeader className="relative z-10">
                <CardTitle className="text-base">Patterns Observed</CardTitle>
                <CardDescription>
                  Background context — recurring trends with no action needed yet.
                </CardDescription>
              </CardHeader>
              <CardContent className="relative z-10">
                <PatternCluster patterns={patterns} />
              </CardContent>
            </Card>
          )}
        </motion.div>
      )}
    </motion.div>
  )
}

