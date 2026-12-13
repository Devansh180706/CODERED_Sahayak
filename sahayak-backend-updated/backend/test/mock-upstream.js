// Stand-in for api.openai.com and api.smallest.ai so tests never spend real credits.
import http from 'node:http'

export function startMock() {
  const state = { chatCalls: [], embedCalls: 0, failChat: false, ttsCalls: [], sttCalls: 0 }
  const embedVec = (t) => {
    const v = new Array(128).fill(0)
    for (const w of t.toLowerCase().match(/[a-zऀ-ॿ]+/g) || []) { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 128; v[h] += 1 }
    return v
  }
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const raw = Buffer.concat(chunks)
      const json = (o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)) }
      if (req.url === '/v1/chat/completions') {
        const body = JSON.parse(raw)
        state.chatCalls.push(body)
        if (state.failChat) return json({ error: 'boom' }, 500)
        const system = body.messages[0].content
        const last = [...body.messages].reverse().find((m) => m.role === 'user')?.content || ''
        const hasTool = body.messages.some((m) => m.role === 'tool')
        const msg = (m) => json({ choices: [{ message: { role: 'assistant', ...m } }] })
        if (body.response_format) return msg({ content: JSON.stringify({ brief: ['Mock reason', 'Mock history', 'No red flags'] }) })
        if (system.includes('ambulance crew')) return msg({ content: 'Mock triage: adult unwell.' })
        if (system.includes("patient's own medical document")) return msg({ content: 'Mock explanation of the report.' })
        if (!body.tools) return msg({ content: 'Mock plain reply.' })
        if (hasTool) return msg({ content: 'Booked. Mock final reply.' })
        const call = (name, args) => msg({ content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
        if (/book/i.test(last)) return call('book_slot', { department: 'General Medicine' })
        if (/queue/i.test(last)) return call('get_queue_position', {})
        if (/human|person/i.test(last)) return call('escalate_to_human', { reason: 'wants a person' })
        return msg({ content: 'Mock agent reply.' })
      }
      if (req.url === '/v1/embeddings') {
        state.embedCalls++
        const body = JSON.parse(raw)
        const inputs = Array.isArray(body.input) ? body.input : [body.input]
        return json({ data: inputs.map((t, i) => ({ index: i, embedding: embedVec(t) })) })
      }
      if (req.url.startsWith('/waves/v1/tts')) {
        state.ttsCalls.push({ auth: req.headers.authorization, body: JSON.parse(raw) })
        res.writeHead(200, { 'Content-Type': 'audio/wav' })
        return res.end(Buffer.from('RIFF0000WAVEfmt '))
      }
      if (req.url.startsWith('/waves/v1/stt/')) { state.sttCalls++; state.sttUrl = req.url; return json({ transcription: 'seene mein dard' }) }
      if (req.url.startsWith('/v1beta/models/') && req.url.endsWith(':generateContent')) {
        state.gemini = { key: req.headers['x-goog-api-key'], body: JSON.parse(raw) }
        return json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: 'kal subah slot chahiye', intent: 'book', slot: 'tom10', urgent: false, categories: ['bogus'], answer: '' }) }] } }] })
      }
      json({ error: 'not found' }, 404)
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, state, port: server.address().port })))
}
