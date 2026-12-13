import { config, hasOpenAI } from '../config.js'
import { HttpError } from '../util.js'

async function post(path, body, timeoutMs = 25000) {
  if (!hasOpenAI()) throw new HttpError(503, 'AI service is not configured')
  let r
  try {
    r = await fetch(`${config.openaiBase}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.openaiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (e) { console.error('OpenAI unreachable:', e.message); throw new HttpError(502, 'Upstream service failed') }
  if (!r.ok) { console.error('OpenAI error', r.status, (await r.text()).slice(0, 300)); throw new HttpError(502, 'Upstream service failed') }
  return r.json()
}

// gpt-5-nano is a reasoning model: no temperature, minimal reasoning keeps voice latency low.
export const chat = (messages, extra = {}, timeoutMs) =>
  post('/chat/completions', { model: config.chatModel, messages, reasoning_effort: 'minimal', max_completion_tokens: 400, ...extra }, timeoutMs)

export async function embed(inputs, timeoutMs = 8000) {
  const j = await post('/embeddings', { model: config.embedModel, input: inputs }, timeoutMs)
  return j.data.map((d) => d.embedding)
}
