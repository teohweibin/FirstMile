/**
 * One OpenAI-compatible client for every supported provider. All are optional:
 * without a key, chat and policy reading use their built-in deterministic paths.
 */
type Provider = { name: string; url: string; key: string; model: string }

const PROVIDERS = [
  { name: 'Groq', env: 'GROQ', url: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  { name: 'Gemini', env: 'GEMINI', url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
  { name: 'Claude', env: 'ANTHROPIC', url: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5' },
  { name: 'Vercel AI Gateway', env: 'AI_GATEWAY', url: 'https://ai-gateway.vercel.sh/v1', model: 'anthropic/claude-haiku-5.5' },
]

export function activeProvider(): Provider | null {
  for (const p of PROVIDERS) {
    const key = process.env[`${p.env}_API_KEY`]
    if (key) {
      return {
        name: p.name,
        key,
        model: process.env[`${p.env}_MODEL`] || p.model,
        url: process.env[`${p.env}_BASE_URL`] || p.url,
      }
    }
  }
  return null
}

export type Message = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | null
  tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[]
  tool_call_id?: string
}

export async function complete(provider: Provider, messages: Message[], extra: object = {}): Promise<Message> {
  const res = await fetch(`${provider.url}/chat/completions`, {
    method: 'POST',
    headers: { authorization: `Bearer ${provider.key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: provider.model, messages, max_tokens: 1024, ...extra }),
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`${provider.name} answered HTTP ${res.status}`)
  const message = (await res.json()).choices?.[0]?.message
  if (!message) throw new Error(`${provider.name} sent no message`)
  return message
}

/** Asks for a JSON object. Returns null when no model is configured or the answer is unusable. */
export async function askJson(system: string, user: string): Promise<unknown> {
  const provider = activeProvider()
  if (!provider) return null
  try {
    const { content } = await complete(provider, [
      { role: 'system', content: `${system}\nReply with JSON only.` },
      { role: 'user', content: user },
    ])
    return JSON.parse((content ?? '').match(/\{[\s\S]*\}/)?.[0] ?? 'null')
  } catch (err) {
    console.warn('[llm] falling back to the built-in reader:', err)
    return null
  }
}
