import { query } from './db'

/** Notifications only ever go to the sales team. Nothing here can message a prospect. */
export const slackConfigured = () => Boolean(process.env.SLACK_WEBHOOK_URL)
export const emailConfigured = () =>
  Boolean(process.env.RESEND_API_KEY && process.env.SALES_TEAM_EMAIL && process.env.NOTIFY_FROM_EMAIL)

async function post(url: string, headers: Record<string, string>, body: object): Promise<{ ok: boolean; detail: string }> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8_000),
    })
    return { ok: res.ok, detail: `HTTP ${res.status}` }
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : 'request failed' }
  }
}

/** Sends one message to each configured channel and records what really happened. */
export async function notifySales(runId: string | null, subject: string, lines: string[]): Promise<void> {
  const body = lines.join('\n')
  const sends: [string, Promise<{ ok: boolean; detail: string }>][] = []
  if (slackConfigured()) {
    // Slack reads <...> as links and mentions, so visitor-supplied text is escaped.
    const safe = `${subject}\n${body}`.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    sends.push(['slack', post(process.env.SLACK_WEBHOOK_URL!, {}, { text: safe })])
  }
  if (emailConfigured()) {
    sends.push([
      'email',
      post(
        'https://api.resend.com/emails',
        { authorization: `Bearer ${process.env.RESEND_API_KEY}` },
        { from: process.env.NOTIFY_FROM_EMAIL, to: [process.env.SALES_TEAM_EMAIL], subject, text: body },
      ),
    ])
  }
  for (const [channel, sending] of sends) {
    const { ok, detail } = await sending
    await query('insert into notification_log (run_id, channel, ok, detail) values ($1, $2, $3, $4)', [runId, channel, ok, detail])
  }
}
