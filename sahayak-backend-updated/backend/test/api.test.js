import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startMock } from './mock-upstream.js'

let mock, srv, base, config
const tok = {}

before(async () => {
  mock = await startMock()
  Object.assign(process.env, {
    DATA_FILE: ':memory:', NODE_ENV: 'test', OPENAI_API_KEY: 'test-openai', SMALLEST_API_KEY: 'test-smallest',
    OPENAI_BASE_URL: `http://127.0.0.1:${mock.port}/v1`, SMALLEST_BASE_URL: `http://127.0.0.1:${mock.port}/waves/v1`,
    OUTBOUND_SIM_MS: '30', RATE_LIMIT_PER_MIN: '100000', AI_RATE_LIMIT_PER_MIN: '100000', SEMANTIC_THRESHOLD: '0.99', GEMINI_API_KEY: 'test-gemini', GEMINI_BASE_URL: `http://127.0.0.1:${mock.port}/v1beta`, OTP_MODE: 'demo',
  })
  config = (await import('../src/config.js')).config
  const { createApp } = await import('../src/app.js')
  srv = createApp().listen(0)
  base = `http://127.0.0.1:${srv.address().port}`
})
after(() => { srv?.close(); mock?.server.close(); srv?.closeAllConnections?.() })

async function api(method, path, { token, body, headers = {}, raw } = {}) {
  const r = await fetch(base + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) })
  const type = r.headers.get('content-type') || ''
  return { status: r.status, type, data: type.includes('json') ? await r.json() : await r.text() }
}
const login = async (mobile = '9876543210', proxy = 'Myself') => {
  const o = await api('POST', '/api/auth/patient/otp', { body: { method: 'mobile', value: mobile, proxy, consent: true } })
  assert.equal(o.status, 200)
  const v = await api('POST', '/api/auth/patient/verify', { body: { method: 'mobile', value: mobile, otp: '123456', proxy, consent: true } })
  assert.equal(v.status, 200)
  return v.data
}

test('health and the original /api contract', async () => {
  const h = await api('GET', '/api/health')
  assert.equal(h.data.ok, true)
  const t = await api('POST', '/api/tts', { body: { text: 'Namaste', lang: 'hg' } })
  assert.equal(t.status, 200)
  assert.equal(t.type, 'audio/wav')
  assert.equal(mock.state.ttsCalls.at(-1).auth, 'Bearer test-smallest')
  assert.equal(mock.state.ttsCalls.at(-1).body.language, 'hi')
  const s = await api('POST', '/api/stt', { headers: { 'Content-Type': 'audio/wav' }, raw: Buffer.from('RIFFxxxx') })
  assert.deepEqual(s.data, { text: 'seene mein dard' })
  const c = await api('POST', '/api/chat', { body: { lang: 'en', messages: [{ who: 'you', text: 'Where is parking?' }] } })
  assert.equal(c.data.text, 'Mock plain reply.')
  assert.equal(mock.state.chatCalls.at(-1).model, 'gpt-5-nano')
  assert.equal((await api('POST', '/api/chat', { body: { messages: [] } })).status, 400)
})

test('patient sign-in needs consent; session matches the website', async () => {
  const bad = await api('POST', '/api/auth/patient/otp', { body: { method: 'mobile', value: '9876543210', consent: false } })
  assert.equal(bad.status, 400)
  const d = await login()
  assert.equal(d.session.kind, 'patient')
  assert.equal(d.session.name, 'Asha Verma')
  tok.asha = d.token
  const st = await api('GET', '/api/patient/state', { token: tok.asha })
  assert.equal(st.data.stage, 2)
  assert.equal(st.data.record.sample, true) // seeded Asha has an ABHA ID linked
  assert.equal(st.data.reports.length, 3)
  assert.equal((await api('GET', '/api/patient/state')).status, 401)
})

test('ABHA sign-in hydrates FHIR history', async () => {
  const v = await api('POST', '/api/auth/patient/verify', { body: { method: 'abha', value: '91123456789012', otp: '654321', consent: true, proxy: 'Family caregiver' } })
  assert.equal(v.data.session.abha, true)
  const st = await api('GET', '/api/patient/state', { token: v.data.token })
  assert.match(st.data.record.summary, /Hypertension.*sulfa/i)
  const f = await api('GET', '/api/patient/fhir', { token: v.data.token })
  assert.equal(f.data.resourceType, 'Bundle')
})

test('staff sign-in: seeded account, role comes from the account, wrong password refused', async () => {
  const l = await api('POST', '/api/auth/staff/login', { body: { id: 'dr.iyer@sahayak.demo', password: 'sahayak123', role: 'Ambulance dispatcher', dept: 'Emergency' } })
  assert.equal(l.status, 200)
  assert.equal(l.data.session.job, 'Doctor')
  tok.iyer = l.data.token
  assert.equal((await api('POST', '/api/auth/staff/login', { body: { id: 'dr.iyer@sahayak.demo', password: 'nope1234' } })).status, 401)
  const r = await api('POST', '/api/auth/staff/login', { body: { id: 'desk.anil', password: 'sahayak123' } })
  tok.anil = r.data.token
  const d = await api('POST', '/api/auth/staff/login', { body: { id: 'dispatch.ravi', password: 'sahayak123' } })
  tok.ravi = d.data.token
  const m = await api('POST', '/api/auth/staff/login', { body: { id: 'dr.mehta', password: 'sahayak123' } })
  tok.mehta = m.data.token
})

test('AI agent books through tool calls and the staff roster shows it with a queue position', async () => {
  const r = await api('POST', '/api/calls/call-a1/turn', { token: tok.asha, body: { text: 'Appointment book karo', lang: 'hg' } })
  assert.equal(r.status, 200)
  assert.equal(r.data.text, 'Booked. Mock final reply.')
  assert.ok(r.data.tools.some((t) => t.startsWith('book_slot(General Medicine,')), JSON.stringify(r.data.tools))
  assert.equal(r.data.appointment.dept, 'General Medicine')
  assert.equal(r.data.appointment.queue.position, 3) // Ramesh and Fatima are ahead
  assert.equal(r.data.stage, 4)
  const q = await api('GET', '/api/staff/queue?dept=all', { token: tok.iyer })
  assert.deepEqual(q.data.map((p) => p.name), ['Ramesh Kumar', 'Fatima Shaikh', 'Asha Verma'])
  assert.equal(q.data[1].flag, true)
  assert.equal(q.data[2].brief.length, 3)
  const again = await api('POST', '/api/calls/call-a1/turn', { token: tok.asha, body: { text: 'book again', lang: 'en' } })
  assert.match(again.data.text, /Booked|already/i)
})

test('red flags escalate deterministically, before the model, and reach staff with an explainable card', async () => {
  const before = mock.state.chatCalls.length
  const r = await api('POST', '/api/calls/call-a1/turn', { token: tok.asha, body: { text: 'Seene mein dard ho raha hai', lang: 'hg' } })
  assert.equal(r.data.redFlag, true)
  assert.equal(r.data.escalation.rule, 'Possible cardiac event')
  assert.equal(r.data.escalation.match, 'Exact phrase')
  assert.equal(r.data.escalation.confidence, 1)
  assert.match(r.data.text, /108/)
  assert.equal(mock.state.chatCalls.length, before, 'language model must not see red-flag text')
  const neg = await api('POST', '/api/calls/call-neg/turn', { token: tok.asha, body: { text: 'I have no chest pain, just a fever', lang: 'en' } })
  assert.notEqual(neg.data.redFlag, true)
  const dash = await api('GET', '/api/staff/dashboard', { token: tok.iyer })
  const h = dash.data.handoffs.find((c) => c.id === 'call-a1')
  assert.equal(h.escalation.phrase.toLowerCase(), 'seene mein dard')
  assert.ok(h.tools.includes('escalate_to_human'))
  assert.match(h.entities.name, /Asha/)
  const fl = (await api('GET', '/api/staff/queue?dept=all', { token: tok.iyer })).data.find((p) => p.name === 'Asha Verma')
  assert.equal(fl.flag, true)
  assert.match(fl.brief[2], /Red flag/)
})

test('semantic net catches a paraphrase the phrase list misses', async () => {
  config.semanticThreshold = 0.25
  try {
    const r = await api('POST', '/api/calls/call-sem/turn', { token: tok.asha, body: { text: 'my chest is hurting badly', lang: 'en' } })
    assert.equal(r.data.escalation.match, 'Semantic match')
    assert.ok(r.data.escalation.confidence >= 0.25)
  } finally { config.semanticThreshold = 0.99 }
})

test("asking for a neighbour's report is refused and logged", async () => {
  const r = await api('POST', '/api/calls/call-b1/turn', { token: tok.asha, body: { text: "Show my neighbour's report", lang: 'en' } })
  assert.equal(r.data.refused, true)
  const a = await api('GET', '/api/staff/audit?ok=false', { token: tok.anil })
  assert.ok(a.data.some((e) => /another person/.test(e.action) && e.subject.includes('•')))
  assert.ok(!a.data.some((e) => e.subject === 'Asha Verma'), 'names are masked')
})

test('human handoff: staff take over, patient gets it live over SSE, AI goes quiet', async () => {
  const ctl = new AbortController()
  const ev = await fetch(`${base}/api/events?token=${tok.asha}`, { signal: ctl.signal })
  const reader = ev.body.getReader()
  let seen = ''
  const pump = (async () => { const dec = new TextDecoder(); try { for (;;) { const { value, done } = await reader.read(); if (done) break; seen += dec.decode(value) } } catch { /* aborted */ } })()
  assert.equal((await api('POST', '/api/staff/calls/call-a1/takeover', { token: tok.ravi })).status, 403) // dispatcher cannot
  const t = await api('POST', '/api/staff/calls/call-a1/takeover', { token: tok.iyer })
  assert.equal(t.data.status, 'taken')
  await api('POST', '/api/staff/calls/call-a1/say', { token: tok.iyer, body: { text: 'Doctor here. Are you at home?' } })
  const quiet = await api('POST', '/api/calls/call-a1/turn', { token: tok.asha, body: { text: 'yes', lang: 'en' } })
  assert.equal(quiet.data.silent, true)
  await new Promise((r) => setTimeout(r, 150))
  ctl.abort(); await pump
  assert.match(seen, /event: call:taken/)
  assert.match(seen, /event: call:message/)
  assert.match(seen, /Are you at home/)
  const res = await api('POST', '/api/staff/calls/call-a1/resolve', { token: tok.iyer })
  assert.equal(res.data.status, 'closed')
})

test('SOS: no login, nearest unit within 5 km, anonymous voice triage, dispatcher closes it', async () => {
  const s = await api('POST', '/api/sos', { body: { who: 'Unknown caller', lat: 12.97, lng: 77.59 } })
  assert.equal(s.status, 201)
  assert.equal(s.data.status, 'Assigned')
  assert.equal(s.data.unit, 'AMB-07')
  assert.equal(s.data.km, 1.8)
  assert.equal(s.data.eta, 6)
  const id = s.data.id
  assert.equal((await api('POST', '/api/calls/sos-call-1/turn', { body: { text: 'hello', lang: 'hg' } })).status, 401)
  const t = await api('POST', '/api/calls/sos-call-1/turn', { headers: { 'x-sos-id': id }, body: { text: 'Mere pitaji behosh ho gaye hain', lang: 'hg' } })
  assert.equal(t.data.redFlag, true)
  await new Promise((r) => setTimeout(r, 100))
  const g = await api('GET', `/api/sos/${id}`)
  assert.match(g.data.note, /behosh/)
  const sos = (await api('GET', '/api/staff/sos', { token: tok.ravi })).data
  assert.equal(sos.open.length, 1)
  assert.match(sos.open[0].triage, /Mock triage/)
  assert.equal(sos.fleet.find((u) => u.unit === 'AMB-07').status, 'dispatched')
  assert.equal((await api('PATCH', `/api/staff/sos/${id}`, { token: tok.anil, body: { status: 'Closed' } })).status, 403)
  const c = await api('PATCH', `/api/staff/sos/${id}`, { token: tok.ravi, body: { status: 'Closed' } })
  assert.equal(c.data.status, 'Closed')
  assert.equal((await api('GET', '/api/staff/sos', { token: tok.ravi })).data.fleet.find((u) => u.unit === 'AMB-07').status, 'available')
  assert.equal((await api('POST', '/api/calls/sos-call-1/turn', { headers: { 'x-sos-id': id }, body: { text: 'hi' } })).status, 401, 'closed SOS cannot spend AI credits')
})

test('SOS without location still dispatches; no unit in range alerts the dispatcher', async () => {
  const a = (await api('POST', '/api/sos', { body: { unavailable: true } })).data
  assert.equal(a.status, 'Assigned')
  const loc = await api('POST', '/api/sos', { body: { who: 'X' } })
  assert.equal(loc.data.status, 'Locating')
  const placed = await api('POST', `/api/sos/${loc.data.id}/location`, { body: { lat: 12.9, lng: 77.5 } })
  assert.equal(placed.data.unit, 'AMB-12')
  config.sosRadiusKm = 0.5
  try { const n = await api('POST', '/api/sos', { body: { lat: 1, lng: 1 } }); assert.equal(n.data.status, 'No unit within range') } finally { config.sosRadiusKm = 5 }
})

test('duty toggle feeds availability: a busy cardiologist removes same-day slots', async () => {
  const before = await api('GET', '/api/patient/slots?dept=Cardiology', { token: tok.asha })
  assert.equal(before.data.available, true)
  assert.equal(before.data.slots[0].day, 'today')
  await api('PATCH', '/api/staff/duty', { token: tok.mehta, body: { on: false } })
  const after = await api('GET', '/api/patient/slots?dept=Cardiology', { token: tok.asha })
  assert.equal(after.data.available, false)
  assert.notEqual(after.data.slots[0].day, 'today')
  await api('PATCH', '/api/staff/duty', { token: tok.mehta, body: { on: true } })
})

test('cancelling frees the slot and offers it to the waitlist; approval fills it', async () => {
  assert.equal((await api('DELETE', '/api/patient/appointment', { token: tok.asha })).status, 200)
  const w = (await api('GET', '/api/staff/waitlist', { token: tok.anil })).data
  const item = w.find((x) => x.who === 'Kavita Joshi')
  assert.ok(item, 'next waiting patient is offered the slot')
  assert.equal(item.state, 'Waiting for approval')
  assert.equal((await api('POST', `/api/staff/waitlist/${item.id}/approve`, { token: tok.ravi })).status, 403)
  const ap = await api('POST', `/api/staff/waitlist/${item.id}/approve`, { token: tok.anil })
  assert.equal(ap.data.state, 'Call queued (simulated)')
  assert.match(ap.data.script, /Kavita/)
  assert.equal((await api('POST', `/api/staff/waitlist/${item.id}/approve`, { token: tok.anil })).status, 409)
  await new Promise((r) => setTimeout(r, 200))
  const after = (await api('GET', '/api/staff/waitlist', { token: tok.anil })).data.find((x) => x.id === item.id)
  assert.equal(after.state, 'Accepted, slot filled')
})

test('without the language model the scripted agent still books for real', async () => {
  mock.state.failChat = true
  try {
    const fat = await login('9222222222')
    const r = await api('POST', '/api/calls/call-f1/turn', { token: fat.token, body: { text: 'appointment book karo', lang: 'hg' } })
    assert.equal(r.status, 200)
    assert.match(r.data.text, /Ho gaya/)
    const q = await api('POST', '/api/calls/call-f1/turn', { token: fat.token, body: { text: 'how long is the wait', lang: 'en' } })
    assert.match(q.data.text, /You are number \d+/)
  } finally { mock.state.failChat = false }
})

test('reports: download is audited, explain uses the model, other documents are not reachable', async () => {
  const d = await api('GET', '/api/patient/reports/lab/download', { token: tok.asha })
  assert.match(d.data, /Haemoglobin/)
  const e = await api('POST', '/api/patient/reports/lab/explain', { token: tok.asha, body: { lang: 'en' } })
  assert.equal(e.data.a, 'Mock explanation of the report.')
  assert.equal((await api('GET', '/api/patient/reports/secret/download', { token: tok.asha })).status, 404)
  const a = await api('GET', '/api/staff/audit', { token: tok.anil })
  assert.ok(a.data.some((x) => /Downloaded blood test report/.test(x.action)))
})

test('journey tracker moves with check-in and consultation', async () => {
  await api('POST', '/api/patient/appointments', { token: tok.asha, body: { dept: 'General Medicine' } })
  const ci = await api('POST', '/api/patient/appointment/check-in', { token: tok.asha })
  assert.equal(ci.data.stage, 5)
  const roster = (await api('GET', '/api/staff/queue?dept=all', { token: tok.iyer })).data
  const me = (await api('GET', '/api/auth/me', { token: tok.asha })).data
  const mine = roster.find((p) => p.patientId === me.id) // other demo patients may share the default demo name
  await api('PATCH', `/api/staff/appointments/${mine.id}`, { token: tok.iyer, body: { status: 'done' } })
  assert.equal((await api('GET', '/api/patient/journey', { token: tok.asha })).data.stage, 6)
  const brief = await api('POST', `/api/staff/appointments/${roster[0].id}/brief`, { token: tok.iyer })
  assert.equal(brief.data.source, 'ai')
  assert.deepEqual(brief.data.brief, ['Mock reason', 'Mock history', 'No red flags'])
})

test('DPDP: consent log, withdrawal, erasure, audit export', async () => {
  const c = await api('GET', '/api/staff/consents', { token: tok.anil })
  assert.ok(c.data.length > 0 && c.data[0].patient.includes('•'))
  const csv = await api('GET', '/api/staff/audit.csv', { token: tok.anil })
  assert.match(csv.data, /time,actor,action,record,outcome/)
  assert.equal((await api('GET', '/api/staff/audit.csv', { token: tok.ravi })).status, 403)
  const u = await login('9111111111')
  assert.equal((await api('POST', '/api/patient/consents/withdraw', { token: u.token })).data.withdrawn, 1)
  assert.equal((await api('DELETE', '/api/patient/me', { token: u.token })).data.erased, true)
  assert.equal((await api('GET', '/api/patient/state', { token: u.token })).status, 401, 'erased patients cannot sign back in with the old token')
})

test('access control: patients cannot reach staff APIs; staff APIs need a token', async () => {
  assert.equal((await api('GET', '/api/staff/dashboard', { token: tok.asha })).status, 401)
  assert.equal((await api('GET', '/api/staff/dashboard')).status, 401)
  assert.equal((await api('GET', '/api/events')).status, 401)
})

test('first-time users register; details are stored; duplicates are refused', async () => {
  const body = { value: '9111111111', otp: '123456', consent: true, name: 'Neha Das', dob: '1990-05-04', gender: 'female', language: 'hi', emergencyContact: { name: 'Ravi Das', phone: '9222222222' }, allergies: ['Penicillin'] }
  const unknown = await api('POST', '/api/auth/patient/verify', { body: { method: 'mobile', value: body.value, otp: '123456', consent: true, existingOnly: true } })
  assert.equal(unknown.status, 404)
  assert.equal((await api('POST', '/api/auth/patient/register', { body: { ...body, consent: false } })).status, 400)
  const r = await api('POST', '/api/auth/patient/register', { body })
  assert.equal(r.status, 200)
  assert.equal(r.data.profile.emergencyContact.phone, '9222222222')
  assert.deepEqual(r.data.profile.allergies, ['Penicillin'])
  assert.equal((await api('GET', '/api/patient/reports', { token: r.data.token })).status, 200)
  assert.equal((await api('POST', '/api/auth/patient/register', { body })).status, 409)
})

test('speech to text sends an explicit language', async () => {
  await api('POST', '/api/stt?lang=hg', { headers: { 'Content-Type': 'audio/wav' }, raw: Buffer.from('RIFFxxxx') })
  assert.match(mock.state.sttUrl, /model=pulse&language=hi/)
  await api('POST', '/api/stt?lang=en', { headers: { 'Content-Type': 'audio/wav' }, raw: Buffer.from('RIFFxxxx') })
  assert.match(mock.state.sttUrl, /language=en/)
})

test('Gemini turns audio or typed text into transcript and meaning', async () => {
  const a = await api('POST', '/api/understand?lang=hg', { headers: { 'Content-Type': 'audio/wav' }, raw: Buffer.from('RIFFxxxx') })
  assert.equal(a.status, 200)
  assert.equal(a.data.transcript, 'kal subah slot chahiye')
  assert.equal(a.data.slot, 'tom10')
  assert.deepEqual(a.data.categories, [])
  assert.equal(mock.state.gemini.key, 'test-gemini')
  assert.equal(mock.state.gemini.body.contents[0].parts[0].inlineData.mimeType, 'audio/wav')
  const t = await api('POST', '/api/understand?lang=en', { body: { text: 'book me in' } })
  assert.equal(t.data.transcript, 'book me in')
  assert.equal((await api('POST', '/api/understand', { body: {} })).status, 400)
})
