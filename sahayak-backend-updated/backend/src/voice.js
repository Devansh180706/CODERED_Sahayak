import { config } from './config.js'
import { HttpError } from './util.js'

const auth = () => ({ Authorization: `Bearer ${config.smallestKey}` })

async function upstream(url, init) {
  if (!config.smallestKey) throw new HttpError(503, 'Voice service is not configured')
  let r
  try { r = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) }) } catch (e) { console.error('Smallest AI unreachable:', e.message); throw new HttpError(502, 'Upstream service failed') }
  if (!r.ok) { console.error('Smallest AI error', r.status, (await r.text()).slice(0, 300)); throw new HttpError(502, 'Upstream service failed') }
  return r
}

// Speech to text (Pulse). Expects WAV bytes. Pulse needs an explicit language: "multi" is not accepted.
// Hinglish is transcribed as Hindi, so English words in it come back in Devanagari.
export async function stt(wav, lang = 'en') {
  const query = new URLSearchParams({ model: 'pulse', language: lang === 'en' ? 'en' : 'hi' })
  const r = await upstream(`${config.smallestBase}/stt/?${query}`, { method: 'POST', headers: { ...auth(), 'Content-Type': 'application/octet-stream' }, body: wav })
  const j = await r.json()
  return (j.transcription || '').trim()
}

// Text to speech (Lightning). Returns a WAV buffer.
export async function tts(text, lang = 'en') {
  const r = await upstream(`${config.smallestBase}/tts`, {
    method: 'POST',
    headers: { ...auth(), 'Content-Type': 'application/json', Accept: 'audio/wav' },
    body: JSON.stringify({ text, voice_id: config.voice, model: config.ttsModel, language: lang === 'en' ? 'en' : 'hi', sample_rate: 24000, output_format: 'wav' }),
  })
  return Buffer.from(await r.arrayBuffer())
}
