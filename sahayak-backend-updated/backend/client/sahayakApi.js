// Drop this into web/src/lib/sahayakApi.js. Plain fetch + EventSource, no dependencies.
// The Vite proxy (/api -> http://127.0.0.1:8000) already points at this backend.
const KEY = 'sahayak-token'
let token = null
try { token = sessionStorage.getItem(KEY) } catch { /* private window */ }

export const setToken = (t) => { token = t; try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY) } catch { /* ignore */ } }
export const getToken = () => token

async function req(method, path, body, { sosId, blob } = {}) {
  const r = await fetch(`/api${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(sosId ? { 'x-sos-id': sosId } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) { const e = new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`); e.status = r.status; throw e }
  return blob ? r.blob() : r.json()
}
const get = (p, o) => req('GET', p, undefined, o)
const post = (p, b = {}, o) => req('POST', p, b, o)

export const api = {
  health: () => get('/health'),

  auth: {
    requestOtp: (b) => post('/auth/patient/otp', b),                 // {method:'mobile'|'abha', value, proxy, consent}
    verifyOtp: async (b) => { const r = await post('/auth/patient/verify', b); setToken(r.token); return r.session },
    staffLogin: async (b) => { const r = await post('/auth/staff/login', b); setToken(r.token); return r.session }, // {id, password, role, dept, hprId?}
    signOut: () => setToken(null),
    me: () => get('/auth/me'),
  },

  sos: {   // works with no login
    raise: (b) => post('/sos', b),                                    // {who?, lat?, lng?, unavailable?} -> alert {id, unit, km, eta, status}
    location: (id, b) => post(`/sos/${id}/location`, b),
    get: (id) => get(`/sos/${id}`),
    note: (id, text) => post(`/sos/${id}/note`, { text }),
  },

  calls: {  // the AI receptionist. Pass sosId for an anonymous SOS call.
    turn: (callId, text, lang, sosId) => post(`/calls/${callId}/turn`, { text, lang }, { sosId }),
    end: (callId, sosId) => post(`/calls/${callId}/end`, {}, { sosId }),
  },

  voice: {  // Smallest AI, keys stay on the server
    tts: async (text, lang, sosId) => URL.createObjectURL(await req('POST', '/tts', { text, lang }, { sosId, blob: true })),
    stt: async (wavBlob, sosId) => {
      const r = await fetch('/api/stt', { method: 'POST', headers: { 'Content-Type': 'audio/wav', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(sosId ? { 'x-sos-id': sosId } : {}) }, body: wavBlob })
      if (!r.ok) throw new Error('stt failed')
      return (await r.json()).text
    },
  },

  patient: {
    state: () => get('/patient/state'),                               // everything the portal needs
    slots: (dept) => get(`/patient/slots?dept=${encodeURIComponent(dept)}`),
    book: (dept, startsAt) => post('/patient/appointments', { dept, startsAt }),
    checkIn: () => post('/patient/appointment/check-in'),
    cancel: () => req('DELETE', '/patient/appointment'),
    fhir: () => get('/patient/fhir'),
    reports: () => get('/patient/reports'),
    explain: (id, lang) => post(`/patient/reports/${id}/explain`, { lang }),   // -> {q, a}
    download: async (id) => {
      const blob = await get(`/patient/reports/${id}/download`, { blob: true })
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `sahayak-${id}.txt`; a.click()
    },
    consents: () => get('/patient/consents'),
    withdrawConsent: () => post('/patient/consents/withdraw'),
    erase: () => req('DELETE', '/patient/me'),
  },

  staff: {
    dashboard: () => get('/staff/dashboard'),                         // {me, departments, sos, handoffs, liveCalls, roster, waitlist, audit}
    duty: (on) => req('PATCH', '/staff/duty', { on }),
    setSos: (id, status) => req('PATCH', `/staff/sos/${id}`, { status }), // 'En route' | 'Arrived' | 'Closed'
    takeover: (callId) => post(`/staff/calls/${callId}/takeover`),
    say: (callId, text) => post(`/staff/calls/${callId}/say`, { text }),
    resolve: (callId) => post(`/staff/calls/${callId}/resolve`),
    transcript: (callId) => get(`/staff/calls/${callId}`),
    openRecord: (apptId) => post(`/staff/appointments/${apptId}/open`),
    setStatus: (apptId, status) => req('PATCH', `/staff/appointments/${apptId}`, { status }), // in_consult | done | no_show
    regenerateBrief: (apptId) => post(`/staff/appointments/${apptId}/brief`),
    approveRefill: (id) => post(`/staff/waitlist/${id}/approve`),
    dismissRefill: (id) => post(`/staff/waitlist/${id}/dismiss`),
    audit: (q = '') => get(`/staff/audit${q}`),
    reset: () => post('/staff/reset'),
  },
}

// Realtime. Staff or patient: subscribe({ token }). Anonymous SOS caller: subscribe({ sosId }).
// handlers: { 'sos:update': fn, 'call:update': fn, 'queue:update': fn, 'waitlist:update': fn, 'audit:new': fn,
//             'duty:update': fn, 'appointment:update': fn, 'journey:update': fn, 'call:taken': fn, 'call:message': fn }
export function subscribe({ token: t = token, sosId } = {}, handlers = {}) {
  const es = new EventSource(`/api/events?${sosId ? `sos=${encodeURIComponent(sosId)}` : `token=${encodeURIComponent(t)}`}`)
  for (const [type, fn] of Object.entries(handlers)) es.addEventListener(type, (e) => fn(JSON.parse(e.data)))
  return () => es.close()
}
