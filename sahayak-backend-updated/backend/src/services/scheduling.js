import { config } from '../config.js'
import { db, save } from '../db.js'
import { publish } from '../events.js'
import { dayWord, fmtTime, opdGrid, todayStr } from '../time.js'
import { uid } from '../util.js'
import { audit } from './audit.js'
import { buildBrief, setStage } from './patients.js'

export const ACTIVE = ['scheduled', 'checked_in', 'in_consult']

export const DEPTS = {
  'General Medicine': {
    doctor: 'Dr. Meera Iyer',
    prep: {
      en: 'Please fast for 8 hours before your blood test. Bring your last prescription.',
      hi: 'ब्लड टेस्ट से पहले 8 घंटे कुछ न खाएँ। अपनी पिछली पर्ची साथ लाएँ।',
      hg: 'Blood test se pehle 8 ghante kuch na khayein. Apni pichli prescription saath laayein.',
    },
  },
  Cardiology: {
    doctor: 'Dr. Rohan Mehta',
    prep: {
      en: 'Avoid tea or coffee for 4 hours before. Bring your earlier ECG reports.',
      hi: 'आने से 4 घंटे पहले चाय या कॉफ़ी न लें। पुरानी ECG रिपोर्ट साथ लाएँ।',
      hg: 'Aane se 4 ghante pehle chai ya coffee na lein. Purani ECG reports saath laayein.',
    },
  },
}

export function normDept(label = '') {
  const t = String(label).toLowerCase().trim()
  if (/cardio|heart|दिल/.test(t)) return 'Cardiology'
  if (/general|medicine|opd|physician/.test(t)) return 'General Medicine'
  if (/emergency|casualty/.test(t)) return 'Emergency'
  return null
}

// Doctors' "On duty / In surgery" toggles feed this directly.
export function deptAvailable(dept) {
  const docs = db().staff.filter((s) => s.role === 'Doctor' && s.dept === dept)
  return docs.length === 0 || docs.some((d) => d.duty)
}
export const departments = () => Object.keys(DEPTS).map((d) => ({ dept: d, doctor: DEPTS[d].doctor, available: deptAvailable(d) }))

const byStart = (a, b) => a.startsAt.localeCompare(b.startsAt)
export const activeFor = (patientId) => db().appointments.filter((a) => a.patientId === patientId && ACTIVE.includes(a.status)).sort(byStart)[0]

export function freeSlots(dept, { limit = 6 } = {}) {
  const earliest = Date.now() + 10 * 60000
  const booked = new Set(db().appointments.filter((a) => a.dept === dept && ACTIVE.includes(a.status)).map((a) => a.startsAt))
  const open = deptAvailable(dept)
  const out = []
  for (const g of opdGrid(3)) {
    if (g.dayIndex === 0 && !open) continue // doctor busy: no new same-day slots
    if (g.t.getTime() < earliest) continue
    const iso = g.t.toISOString()
    if (booked.has(iso)) continue
    out.push({ startsAt: iso, label: fmtTime(g.t), day: dayWord(g.t) })
    if (out.length >= limit) break
  }
  return out
}

export function queueFor(appt) {
  if (!ACTIVE.includes(appt.status)) return null
  const today = todayStr()
  if (todayStr(new Date(appt.startsAt)) !== today) return null
  const same = db().appointments.filter((a) => a.dept === appt.dept && ACTIVE.includes(a.status) && todayStr(new Date(a.startsAt)) === today).sort(byStart)
  const i = same.findIndex((a) => a.id === appt.id)
  return i < 0 ? null : { position: i + 1, ahead: i, etaMin: i * config.avgConsultMin, total: same.length }
}

export function apptView(a, { staff = false } = {}) {
  const d = new Date(a.startsAt)
  const prep = DEPTS[a.dept]?.prep || { en: '', hi: '', hg: '' }
  const base = { id: a.id, time: fmtTime(d), day: dayWord(d), startsAt: a.startsAt, doctor: a.doctor, dept: a.dept, status: a.status, prep: prep.en, prepI18n: prep, queue: queueFor(a) }
  if (!staff) return base
  const p = db().patients.find((x) => x.id === a.patientId)
  return { ...base, patientId: a.patientId, name: p?.name || 'Unknown', age: p?.age ?? null, brief: a.brief || [], flag: !!a.flag }
}

export function bookAppointment({ patient, dept, startsAt, callId, actor = 'Sahayak' }) {
  const d = normDept(dept)
  if (!d || !DEPTS[d]) return { ok: false, reason: 'unknown_department' }
  const existing = activeFor(patient.id)
  if (existing) return { ok: false, reason: 'already_booked', appointment: apptView(existing) }
  const free = freeSlots(d, { limit: 60 })
  let slot
  if (startsAt) {
    const iso = new Date(startsAt).toString() === 'Invalid Date' ? null : new Date(startsAt).toISOString()
    slot = free.find((s) => s.startsAt === iso)
    if (!slot) return { ok: false, reason: 'slot_unavailable', alternatives: free.slice(0, 3) }
  } else slot = free[0]
  if (!slot) return { ok: false, reason: 'no_slots' }

  const call = callId ? db().calls.find((c) => c.id === callId) : null
  const { brief, flag } = buildBrief(patient, call)
  const a = { id: uid(), patientId: patient.id, dept: d, doctor: DEPTS[d].doctor, startsAt: slot.startsAt, status: 'scheduled', brief, flag, callId: callId || null, createdAt: new Date().toISOString() }
  db().appointments.push(a)
  setStage(patient, 4)
  audit(actor, 'Booked appointment', patient.name)
  save()
  const view = apptView(a)
  publish('appointment:update', view, { patientId: patient.id })
  publish('queue:update', { reason: 'booked' }, { staff: true })
  return { ok: true, appointment: view }
}

export function checkIn(patient) {
  const a = activeFor(patient.id)
  if (!a) return null
  a.status = 'checked_in'
  setStage(patient, 5)
  audit(patient.name, 'Checked in at hospital', 'Own record')
  save()
  publish('appointment:update', apptView(a), { patientId: patient.id })
  publish('queue:update', { reason: 'checked_in' }, { staff: true })
  return a
}

export function setApptStatus(a, status, actorName) {
  a.status = status
  const p = db().patients.find((x) => x.id === a.patientId)
  if (p && status === 'in_consult') setStage(p, 5)
  if (p && status === 'done') setStage(p, 6)
  audit(actorName, status === 'done' ? 'Completed consultation' : status === 'in_consult' ? 'Started consultation' : `Marked ${status}`, p?.name || 'Unknown')
  save()
  if (p) publish('appointment:update', apptView(a), { patientId: p.id })
  publish('queue:update', { reason: status }, { staff: true })
}

export function cancelAppointment(a, actorName, onFreed) {
  a.status = 'cancelled'
  const p = db().patients.find((x) => x.id === a.patientId)
  audit(actorName, 'Cancelled appointment', p?.name || 'Unknown')
  save()
  if (p) publish('appointment:update', { id: a.id, status: 'cancelled' }, { patientId: p.id })
  publish('queue:update', { reason: 'cancelled' }, { staff: true })
  onFreed?.(a)
}

// Roster for doctors/nurses: today's active patients in order, with the 3-bullet intake brief.
export function roster(dept) {
  const today = todayStr()
  return db().appointments
    .filter((a) => (!dept || a.dept === dept) && (ACTIVE.includes(a.status)) && todayStr(new Date(a.startsAt)) === today)
    .sort(byStart)
    .map((a, i) => ({ ...apptView(a, { staff: true }), token: i + 1 }))
}
