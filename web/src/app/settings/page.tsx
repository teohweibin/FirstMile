'use client'

import { useEffect, useState } from 'react'
import { apiClient } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/components/ui/toast'

const FIELDS = [
  { key: 'high_score_threshold', label: 'High score', help: 'At or above this, a lead goes straight to a specialist.', step: 0.05 },
  { key: 'low_score_threshold', label: 'Low score', help: 'Below this, a lead is left out. In between, a person decides.', step: 0.05 },
  { key: 'suppression_period_days', label: 'Quiet period (days)', help: 'How long before the same person can become a new lead.', step: 1 },
  { key: 'max_records_per_run', label: 'Visitors per run', help: 'The most visitors one run will process.', step: 1 },
  { key: 'speed_to_lead_target_minutes', label: 'Speed-to-lead target (minutes)', help: 'What the Dashboard measures against.', step: 1 },
]
const message = (e: unknown) => (e instanceof Error ? e.message : 'That did not work.')

export default function SettingsPage() {
  const [values, setValues] = useState<Record<string, string> | null>(null)
  const [demoData, setDemoData] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const load = () =>
    Promise.all([
      apiClient.get<Record<string, number>>('/api/settings'),
      apiClient.get<{ demo_data: boolean }>('/api/agent/summary'),
    ])
      .then(([settings, summary]) => {
        setValues(Object.fromEntries(Object.entries(settings).map(([k, v]) => [k, String(v)])))
        setDemoData(summary.demo_data)
      })
      .catch((e) => toast.error(message(e)))

  useEffect(() => void load(), [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try {
      await apiClient.put('/api/settings', values)
      toast.success('Saved. The next run uses these settings.')
    } catch (err) {
      toast.error(message(err))
    } finally {
      setBusy(false)
    }
  }

  const reset = async () => {
    setBusy(true)
    try {
      await apiClient.post('/api/sample-data/reset')
      await load()
      toast.success('Sample data is back to the start.')
    } catch (err) {
      toast.error(message(err))
    } finally {
      setBusy(false)
      setConfirming(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-display-3 font-bold tracking-tight text-brand-navy">Settings</h1>
        <p className="mt-1 text-lg text-muted-foreground">How the pipeline decides. Changes apply from the next run.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pipeline</CardTitle>
        </CardHeader>
        <CardContent>
          {values ? (
            <form onSubmit={save} className="space-y-5">
              {FIELDS.map((f) => (
                <div key={f.key} className="grid items-center gap-2 sm:grid-cols-[1fr_8rem]">
                  <div>
                    <Label htmlFor={f.key}>{f.label}</Label>
                    <p className="text-xs text-muted-foreground">{f.help}</p>
                  </div>
                  <Input
                    id={f.key}
                    type="number"
                    min={0}
                    step={f.step}
                    required
                    value={values[f.key]}
                    onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                  />
                </div>
              ))}
              <Button type="submit" disabled={busy}>Save</Button>
            </form>
          ) : (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
        </CardContent>
      </Card>

      {demoData && (
        <Card>
          <CardHeader>
            <CardTitle>Sample data</CardTitle>
            <CardDescription>
              Every company and person here is invented. Resetting erases all leads, decisions, policies and settings, then
              builds a fresh week of samples.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex gap-2">
            {confirming ? (
              <>
                <Button variant="destructive" onClick={reset} disabled={busy}>Erase and start over</Button>
                <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setConfirming(true)}>Reset sample data</Button>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}
