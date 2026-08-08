'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { apiClient } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Icons } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

type Health = 'healthy' | 'degraded' | 'down' | 'not_configured'
type Category = 'system_of_record' | 'channel' | 'workflow' | 'database'

type Integration = {
  id: string
  name: string
  category: Category
  purpose: string
  endpoint: string
  health: Health
  detail: string
  latency_ms: number | null
  last_checked: string
}

type Summary = {
  total: number
  healthy: number
  degraded: number
  down: number
  not_configured: number
}

const HEALTH_STYLE: Record<Health, { label: string; badge: string; dot: string }> = {
  healthy: { label: 'Healthy', badge: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500' },
  degraded: { label: 'Degraded', badge: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500' },
  down: { label: 'Down', badge: 'bg-red-100 text-red-700', dot: 'bg-red-500' },
  not_configured: { label: 'Not configured', badge: 'bg-gray-100 text-gray-600', dot: 'bg-gray-400' },
}

const CATEGORY_LABEL: Record<Category, string> = {
  system_of_record: 'System of record',
  database: 'Database',
  workflow: 'Workflow / agent runtime',
  channel: 'Channel',
}

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.04 } },
}

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
}

function StatusBadge({ health }: { health: Health }) {
  const s = HEALTH_STYLE[health]
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium', s.badge)}>
      <span className={cn('h-2 w-2 rounded-full', s.dot)} />
      {s.label}
    </span>
  )
}

function IntegrationRow({ item }: { item: Integration }) {
  return (
    <motion.tr variants={itemVariants} className="border-b last:border-b-0">
      <td className="py-3 pl-4 pr-3">
        <div className="font-medium text-brand-navy">{item.name}</div>
        <div className="text-xs text-muted-foreground mt-0.5">{item.purpose}</div>
      </td>
      <td className="py-3 pr-3">
        <span className="text-xs text-muted-foreground">{CATEGORY_LABEL[item.category]}</span>
      </td>
      <td className="py-3 pr-3">
        <code className="text-xs text-muted-foreground font-mono truncate max-w-[300px] inline-block">
          {item.endpoint}
        </code>
      </td>
      <td className="py-3 pr-3">
        <StatusBadge health={item.health} />
        <div className="mt-1 text-[11px] text-muted-foreground">{item.detail}</div>
      </td>
      <td className="py-3 pr-4 text-right text-xs text-muted-foreground">
        {item.latency_ms != null ? `${item.latency_ms}ms` : '—'}
      </td>
    </motion.tr>
  )
}

export default function DataManagerPage() {
  const [integrations, setIntegrations] = useState<Integration[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setRefreshing(true)
    setError(null)
    try {
      const [i, s] = await Promise.all([
        apiClient.get<Integration[]>('/api/data-manager/integrations'),
        apiClient.get<Summary>('/api/data-manager/summary'),
      ])
      setIntegrations(i)
      setSummary(s)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed')
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const stats = [
    { label: 'Total', value: summary?.total ?? 0, tone: 'text-brand-navy' },
    { label: 'Healthy', value: summary?.healthy ?? 0, tone: 'text-emerald-600' },
    { label: 'Degraded', value: summary?.degraded ?? 0, tone: 'text-amber-600' },
    { label: 'Down', value: summary?.down ?? 0, tone: 'text-red-600' },
    { label: 'Not configured', value: summary?.not_configured ?? 0, tone: 'text-gray-500' },
  ]

  return (
    <motion.div
      className="space-y-6"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <motion.div variants={itemVariants} className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-display-3 font-bold tracking-tight text-brand-navy">Data Manager</h1>
          <p className="mt-1 text-lg text-muted-foreground">
            Every system this AI Employee is connected to, live-checked.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={refreshing}>
          {refreshing ? (
            <Icons.loader className="mr-2 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Icons.refresh className="mr-2 h-3.5 w-3.5" />
          )}
          Re-check
        </Button>
      </motion.div>

      {error && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-gray-200 bg-white p-4">
            <div className={cn('text-2xl font-bold', s.tone)}>{s.value}</div>
            <div className="text-xs text-muted-foreground">{s.label}</div>
          </div>
        ))}
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-gray-50/50 text-left text-[10px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pl-4 pr-3 font-medium">Integration</th>
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Endpoint</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {integrations.map((i) => (
                  <IntegrationRow key={i.id} item={i} />
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}
