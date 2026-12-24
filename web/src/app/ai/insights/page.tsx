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
    created_at: b.generated_at,
    is_demo: false,
  }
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
    await fetchInsights()
    setIsAnalyzing(false)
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
        router.push('/ai/policies')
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
        router.push('/ai/policies')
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
            What stands out in this week&rsquo;s visits, and what to do about it. Each one is worked out from your own leads.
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
                {insights.length + actions.length} item{insights.length + actions.length === 1 ? '' : 's'} to look at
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

