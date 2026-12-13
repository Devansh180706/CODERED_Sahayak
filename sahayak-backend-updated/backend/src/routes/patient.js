import { Router } from 'express'
import { z } from 'zod'
import { chat } from '../ai/openai.js'
import { hasOpenAI } from '../config.js'
import { db, save } from '../db.js'
import { fhirLine, toBundle } from '../fhir.js'
import { requirePatient } from '../security.js'
import { audit } from '../services/audit.js'
import { patientView, reportsFor } from '../services/patients.js'
import { activeFor, apptView, bookAppointment, cancelAppointment, checkIn, departments, freeSlots, normDept } from '../services/scheduling.js'
import { onSlotFreed } from '../services/waitlist.js'
import { HttpError, LANG, ah, parse } from '../util.js'

export const router = Router()
router.use(requirePatient)

const docView = (r) => ({ id: r.id, title: r.title, meta: r.meta, status: r.status })

// One call that hydrates the whole patient portal.
router.get('/state', (req, res) => {
  const p = req.patient
  const a = activeFor(p.id)
  res.json({
    patient: patientView(p),
    stage: p.stage,
    appointment: a ? apptView(a) : null,
    record: p.abha ? { summary: fhirLine(p), conditions: p.fhir?.conditions || [], allergies: p.fhir?.allergies || [], sample: true } : null,
    reports: reportsFor(p.id).map(docView),
  })
})

router.patch('/profile', ah(async (req, res) => {
  const b = parse(z.object({ name: z.string().min(1).max(80).optional(), age: z.number().int().min(0).max(120).optional(), gender: z.enum(['female', 'male', 'other']).optional() }), req.body)
  Object.assign(req.patient, b)
  audit(req.patient.name, 'Updated profile', 'Own record')
  save()
  res.json(patientView(req.patient))
}))

// Journey tracker: Identify > Register > Intake > Schedule > Prepare > In hospital > Follow-up
router.get('/journey', (req, res) => res.json({ stage: req.patient.stage, stages: patientView(req.patient).stages }))

router.get('/slots', (req, res) => {
  const dept = normDept(String(req.query.dept || 'General Medicine'))
  if (!dept || dept === 'Emergency') throw new HttpError(400, 'Choose General Medicine or Cardiology')
  res.json({ dept, available: departments().find((d) => d.dept === dept)?.available, slots: freeSlots(dept, { limit: 8 }) })
})

router.get('/appointment', (req, res) => {
  const a = activeFor(req.patient.id)
  res.json({ appointment: a ? apptView(a) : null })
})

router.post('/appointments', ah(async (req, res) => {
  const b = parse(z.object({ dept: z.string().default('General Medicine'), startsAt: z.string().optional() }), req.body)
  const r = bookAppointment({ patient: req.patient, dept: b.dept, startsAt: b.startsAt, actor: req.patient.name })
  if (!r.ok) throw new HttpError(r.reason === 'already_booked' ? 409 : 400, `Could not book: ${r.reason}`, r)
  res.status(201).json(r.appointment)
}))

// "I have reached the hospital"
router.post('/appointment/check-in', ah(async (req, res) => {
  const a = checkIn(req.patient)
  if (!a) throw new HttpError(404, 'No visit booked')
  res.json({ appointment: apptView(a), stage: req.patient.stage })
}))

router.delete('/appointment', ah(async (req, res) => {
  const a = activeFor(req.patient.id)
  if (!a) throw new HttpError(404, 'No visit booked')
  cancelAppointment(a, req.patient.name, onSlotFreed)
  res.json({ ok: true })
}))

router.get('/fhir', ah(async (req, res) => {
  if (!req.patient.abha) throw new HttpError(404, 'No ABHA record linked. Sign in with your ABHA ID.')
  audit(req.patient.name, 'Viewed own ABHA record', 'Own record')
  res.json(toBundle(req.patient))
}))

router.get('/reports', (req, res) => res.json(reportsFor(req.patient.id).map(docView)))

function ownReport(req) {
  const r = reportsFor(req.patient.id).find((x) => x.id === req.params.id)
  if (!r) throw new HttpError(404, 'Report not found') // another person's id looks identical to "does not exist"
  return r
}

router.get('/reports/:id/download', ah(async (req, res) => {
  const r = ownReport(req)
  audit(req.patient.name, `Downloaded ${r.title.toLowerCase()}`, 'Own record')
  res.set('Content-Disposition', `attachment; filename="sahayak-${r.id}.txt"`).type('text/plain').send(`SAHAYAK DEMO DOCUMENT (sample data)\n${r.title}\n${r.meta}\n\n${r.body}\n`)
}))

// "Ask Sahayak to explain this report"
router.post('/reports/:id/explain', ah(async (req, res) => {
  const r = ownReport(req)
  const b = parse(z.object({ lang: LANG.default('en') }), req.body)
  audit(req.patient.name, `Asked Sahayak to explain ${r.title.toLowerCase()}`, 'Own record')
  let text = r.explain
  if (hasOpenAI()) {
    try {
      const L = { en: 'simple English', hi: 'Hindi (Devanagari)', hg: 'Hinglish (Roman script)' }[b.lang]
      const out = await chat([
        { role: 'system', content: `You explain a patient's own medical document in ${L}, in at most three short sentences a worried person can follow. Say what is normal or not only if the document gives a reference range. Never diagnose, never advise doses or changes to medicine; tell them to ask their doctor about anything that matters.` },
        { role: 'user', content: `${r.title} (${r.meta})\n${r.body}` },
      ])
      text = (out.choices[0].message.content || '').trim() || text
    } catch { /* canned explanation */ }
  }
  res.json({ q: `Explain my ${r.title.toLowerCase()}`, a: text })
}))

router.get('/consents', (req, res) => res.json(db().consents.filter((c) => c.patientId === req.patient.id)))

router.post('/consents/withdraw', ah(async (req, res) => {
  let n = 0
  for (const c of db().consents) if (c.patientId === req.patient.id && !c.withdrawnAt) { c.withdrawnAt = new Date().toISOString(); n++ }
  audit(req.patient.name, 'Withdrew consent', 'Own record')
  save()
  res.json({ withdrawn: n })
}))

// DPDP right to erasure: personal data is removed; the masked audit trail stays as a legal record.
router.delete('/me', ah(async (req, res) => {
  const p = req.patient
  audit(p.name, 'Requested erasure of personal data', 'Own record')
  db().appointments.filter((a) => a.patientId === p.id && ['scheduled', 'checked_in'].includes(a.status)).forEach((a) => { a.status = 'cancelled' })
  db().reports = db().reports.filter((r) => r.patientId !== p.id)
  db().calls.filter((c) => c.patientId === p.id).forEach((c) => { c.turns = []; c.who = 'Erased' })
  Object.assign(p, { erased: true, name: 'Erased', mobile: null, abha: null, dob: null, age: null, gender: 'unknown', bloodGroup: '', address: '', emergencyContact: null, medications: [], language: null, fhir: { conditions: [], allergies: [] } })
  save()
  res.json({ erased: true })
}))
