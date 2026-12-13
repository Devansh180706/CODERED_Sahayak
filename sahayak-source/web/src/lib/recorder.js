// Records the caller's audio alongside the live captions, so Gemini can transcribe what was really said.
const RATE = 16000

function toWav(chunks) {
  const n = chunks.reduce((a, c) => a + c.length, 0)
  const v = new DataView(new ArrayBuffer(44 + n * 2))
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  str(36, 'data'); v.setUint32(40, n * 2, true)
  let o = 44
  for (const c of chunks) for (const s of c) { v.setInt16(o, Math.max(-1, Math.min(1, s)) * 0x7fff, true); o += 2 }
  return new Blob([v], { type: 'audio/wav' })
}

// onPause fires after the caller has spoken and gone quiet.
export async function createRecorder({ onPause }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  const ctx = new AudioContext({ sampleRate: RATE })
  await ctx.resume().catch(() => {})
  const node = ctx.createScriptProcessor(2048, 1, 1)
  let chunks = [], startedAt = 0, voiced = 0, quietSince = 0, floor = 0.02, muted = false
  const reset = () => { chunks = []; voiced = 0; startedAt = 0 }
  node.onaudioprocess = (e) => {
    if (muted) return
    const data = new Float32Array(e.inputBuffer.getChannelData(0))
    const level = Math.sqrt(data.reduce((a, b) => a + b * b, 0) / data.length)
    floor = Math.min(floor * 1.02, Math.max(level, 0.003)) // follows the room's background noise
    const loud = level > Math.max(0.012, Math.min(floor * 3, 0.06))
    chunks.push(data)
    if (loud) { startedAt ||= Date.now(); voiced += data.length / RATE; quietSince = Date.now() }
    if (!voiced && chunks.length > 6) chunks.shift() // keep a short lead-in only
    if (chunks.length > (25 * RATE) / 2048) chunks.shift()
    // End the turn after a pause, or after 15 seconds in a room that never goes quiet.
    if (voiced > 0.25 && ((!loud && Date.now() - quietSince > 2200) || Date.now() - startedAt > 15000)) onPause()
  }
  ctx.createMediaStreamSource(stream).connect(node)
  node.connect(ctx.destination)
  return {
    take: () => { const wav = voiced > 0.15 ? toWav(chunks) : null; reset(); return wav },
    reset,
    mute: (on) => { if (muted !== on) { muted = on; reset() } },
    close: () => { node.onaudioprocess = null; stream.getTracks().forEach((t) => t.stop()); ctx.close() },
  }
}
