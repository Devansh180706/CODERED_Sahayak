// Is the Node backend there? Only a successful answer is remembered, so starting it later needs no reload.
let health
export async function getHealth() {
  health ??= await fetch('/api/health').then((r) => (r.ok ? r.json() : null)).catch(() => null) ?? undefined
  return health
}

export const hasGemini = async () => !!(await getHealth())?.gemini

// Sends one turn (WAV audio or typed text) to Gemini. Returns null if it can't, so the caller carries on without.
export async function understand({ audio, text, lang, sos, last, step = '' }) {
  const q = new URLSearchParams({ lang, sos: sos ? '1' : '0', last: last.slice(0, 500), step })
  try {
    const r = await fetch(`/api/understand?${q}`, {
      method: 'POST',
      headers: { 'Content-Type': audio ? 'audio/wav' : 'application/json' },
      body: audio || JSON.stringify({ text }),
      signal: AbortSignal.timeout(9000),
    })
    return r.ok ? await r.json() : { failed: r.status }
  } catch { return { failed: 'timeout' } }
}
