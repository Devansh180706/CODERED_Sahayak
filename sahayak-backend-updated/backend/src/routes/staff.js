import { Router } from 'express'
import { z } from 'zod'
import { chat } from '../ai/openai.js'
import { hasOpenAI, config } from '../config.js'
import { db, resetDb, save } from '../db.js'
import { publish } from '../events.js'
import { fhirLine, toBundle } from '../fhir.js'
import { makeSeed } from '../seed.js'
import { requireStaff } from '../security.js'
import { audit, publicAudit } from '../services/audit.js'
import { callView, findCall, resolveCall, staffSay, takeOver } from '../services/calls.js'
import { fleet, openSos, setSosStatus, sosView } from '../services/dispatch.js'
import { apptView, departments, roster, setApptStatus } from '../services/scheduling.js'
import * as waitlist from '../services/waitlist.js'
import { HttpError, ah, parse } from '../util.js'

export const router = Router()
router.use(requireStaff())

const DISPATCH = ['Ambulance dispatcher', 'Nurse / Triage', 'Doctor']
const CALLS = ['Doctor', 'Nurse / Triage', 'Reception supervisor']
const WAITLIST = ['Reception supervisor', 'Nurse / Triage', 'Doctor']
const CLINICAL = ['Doctor', 'Nurse / Triage']

const handoffs = () => db().calls.filter((c) => c.escalation && c.status !== 'closed' && c.status !== 'ended').map(callView)
const live = () => db().calls.filter((c) => c.status === 'live' || c.status === 'escalated').map(callView)
const scope = (req) => (req.query.dept === 'all' ? null : req.query.dept || (CLINICAL.includes(req.staff.role) && req.staff.dept !== 'Emergency' ? req.staff.dept : null))

// Everything the command centre needs in one request; /api/events then pushes the changes.
router.get('/dashboard', (req, res) => {
  res.json({
    me: { name: req.staff.name, role: req.staff.role, dept: req.staff.dept, duty: req.staff.duty },
    departments: departments(),
    sos: openSos().map(sosView),
    handoffs: handoffs(),
    liveCalls: live(),
    roster: roster(scope(req)),
    waitlist: db().waitlist.slice(0, 30),
    audit: db().audit.slice(0, 50).map(publicAudit),
  })
})

// Quick shift toggle: "On duty / Available" vs "In surgery / Busy". Feeds Sahayak's availability and booking tools.
router.patch('/duty', ah(async (req, res) => {
  const { on } = parse(z.object({ on: z.boolean() }), req.body)
  req.staff.duty = on
  audit(req.staff.name, on ? 'Marked available' : 'Marked busy', 'Own record')
  save()
  publish('duty:update', { staff: req.staff.name, dept: req.staff.dept, duty: on, departments: departments() }, { staff: true })
  res.json({ duty: on, departments: departments() })
}))

// ---- SOS dispatch queue
router.get('/sos', (_req, res) => res.json({ open: openSos().map(sosView), fleet: fleet() }))
router.patch('/sos/:id', requireStaff(...DISPATCH), ah(async (req, res) => {
  const s = db().sos.find((x) => x.id === req.params.id)
  if (!s) throw new HttpError(404, 'SOS not found')
  const { status } = parse(z.object({ status: z.enum(['Assigned', 'En route', 'Arrived', 'Closed']) }), req.body)
  setSosStatus(s, status)
  audit(req.staff.name, status === 'Closed' ? 'Closed SOS' : `SOS marked ${status.toLowerCase()}`, s.who)
  res.json(sosView(s))
}))

// ---- Calls: live monitor, human handoff
router.get('/calls', (_req, res) => res.json({ live: live(), handoffs: handoffs() }))
router.get('/calls/:id', (req, res) => {
  const c = findCall(req.params.id)
  if (!c) throw new HttpError(404, 'Call not found')
  audit(req.staff.name, 'Read call transcript', c.who)
  res.json(callView(c))
})
const callOr404 = (id) => findCall(id) || (() => { throw new HttpError(404, 'Call not found') })()
router.post('/calls/:id/takeover', requireStaff(...CALLS), (req, res) => { const c = callOr404(req.params.id); takeOver(c, req.staff); res.json(callView(c)) })
router.post('/calls/:id/say', requireStaff(...CALLS), (req, res) => {
  const c = callOr404(req.params.id)
  staffSay(c, req.staff, parse(z.object({ text: z.string().min(1).max(600) }), req.body).text)
  res.json(callView(c))
})
router.post('/calls/:id/resolve', requireStaff(...CALLS), (req, res) => { const c = callOr404(req.params.id); resolveCall(c, req.staff); res.json(callView(c)) })

// ---- OPD roster with the AI intake brief
router.get('/queue', (req, res) => res.json(roster(scope(req))))

router.post('/appointments/:id/open', ah(async (req, res) => {
  const a = db().appointments.find((x) => x.id === req.params.id)
  if (!a) throw new HttpError(404, 'Appointment not found')
  const p = db().patients.find((x) => x.id === a.patientId)
  audit(req.staff.name, 'Opened record', p?.name || 'Unknown')
  res.json({ appointment: apptView(a, { staff: true }), summary: p ? fhirLine(p) : '', fhir: p ? toBundle(p) : null })
}))

router.patch('/appointments/:id', requireStaff(...CLINICAL), ah(async (req, res) => {
  const a = db().appointments.find((x) => x.id === req.params.id)
  if (!a) throw new HttpError(404, 'Appointment not found')
  setApptStatus(a, parse(z.object({ status: z.enum(['checked_in', 'in_consult', 'done', 'no_show']) }), req.body).status, req.staff.name)
  res.json(apptView(a, { staff: true }))
}))

// Re-write the 3-bullet brief with the language model from the caller's own words plus FHIR data.
router.post('/appointments/:id/brief', requireStaff(...CLINICAL), ah(async (req, res) => {
  const a = db().appointments.find((x) => x.id === req.params.id)
  if (!a) throw new HttpError(404, 'Appointment not found')
  const p = db().patients.find((x) => x.id === a.patientId)
  const call = a.callId ? findCall(a.callId) : db().calls.find((c) => c.patientId === a.patientId)
  if (!hasOpenAI() || !p) return res.json({ brief: a.brief, source: 'rules' })
  const said = call?.turns.filter((t) => t.who === 'you').map((t) => t.text).join(' | ') || 'No call transcript'
  try {
    const r = await chat([
      { role: 'system', content: 'Write a 3-bullet pre-consultation brief for a doctor, as JSON {"brief":["...","...","..."]}. Bullet 1: reason for visit. Bullet 2: chronic conditions and allergies. Bullet 3: red flags or "No red flags". Each under 12 words. Use only the facts given. No diagnosis.' },
      { role: 'user', content: `Patient ${p.name}, age ${p.age ?? 'unknown'}. Record: ${fhirLine(p)}. Caller said: ${said}. Escalation: ${call?.escalation?.rule || 'none'}.` },
    ], { response_format: { type: 'json_object' }, max_completion_tokens: 400 })
    const brief = JSON.parse(r.choices[0].message.content).brief
    if (Array.isArray(brief) && brief.length === 3 && brief.every((x) => typeof x === 'string')) { a.brief = brief.map((x) => x.slice(0, 120)); save(); publish('queue:update', { reason: 'brief' }, { staff: true }); return res.json({ brief: a.brief, source: 'ai' }) }
  } catch (e) { console.error('brief generation failed:', e.message) }
  res.json({ brief: a.brief, source: 'rules' })
}))

// ---- Slot recovery & waitlist
router.get('/waitlist', (_req, res) => res.json(db().waitlist.slice(0, 50)))
router.post('/waitlist/:id/approve', requireStaff(...WAITLIST), ah(async (req, res) => {
  const w = db().waitlist.find((x) => x.id === req.params.id)
  if (!w) throw new HttpError(404, 'Not found')
  if (w.state !== 'Waiting for approval') throw new HttpError(409, `Already ${w.state}`)
  res.json(waitlist.approve(w, req.staff))
}))
router.post('/waitlist/:id/dismiss', requireStaff(...WAITLIST), ah(async (req, res) => {
  const w = db().waitlist.find((x) => x.id === req.params.id)
  if (!w) throw new HttpError(404, 'Not found')
  res.json(waitlist.reject(w, req.staff))
}))

// ---- DPDP consent & audit log (names are masked at the source)
router.get('/audit', (req, res) => {
  const limit = Math.min(+req.query.limit || 100, 500)
  const refusedOnly = req.query.ok === 'false'
  res.json(db().audit.filter((e) => !refusedOnly || !e.ok).slice(0, limit).map(publicAudit))
})
router.get('/audit.csv', requireStaff('Reception supervisor', 'Doctor'), (req, res) => {
  const q = (s) => `"${String(s).replace(/"/g, '""')}"`
  const rows = db().audit.map(publicAudit).map((e) => [e.ts, e.actor, e.action, e.subject, e.ok ? 'allowed' : 'refused'].map(q).join(','))
  audit(req.staff.name, 'Exported audit log', 'System')
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="sahayak-audit.csv"').send(['time,actor,action,record,outcome', ...rows].join('\n'))
})
router.get('/consents', (_req, res) => res.json(db().consents.slice(-100).reverse().map((c) => ({ ...c, patient: db().patients.find((p) => p.id === c.patientId)?.name || 'Unknown' })).map((c) => ({ ...c, patient: c.patient.split(' ').map((w) => w[0] + '•••').join(' ') }))))

// ---- Demo
router.post('/reset', ah(async (_req, res) => {
  if (config.isProd) throw new HttpError(403, 'Disabled in production')
  resetDb(makeSeed)
  res.json({ ok: true })
}))
