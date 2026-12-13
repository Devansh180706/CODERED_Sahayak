import { db, save } from '../db.js'
import { publish } from '../events.js'
import { lookupAbha, fhirLine } from '../fhir.js'
import { sampleReports } from '../seed.js'
import { uid } from '../util.js'

export const STAGES = ['Identify', 'Register', 'Intake', 'Schedule', 'Prepare', 'In hospital', 'Follow-up']

export const findPatient = (id) => db().patients.find((p) => p.id === id && !p.erased)

export function setStage(p, n) {
  if (n <= p.stage) return
  p.stage = n
  save()
  publish('journey:update', { stage: n }, { patientId: p.id })
}

function create(fields, { samples = true } = {}) {
  const p = { id: `p_${uid(8)}`, gender: 'unknown', stage: 2, fhir: { conditions: [], allergies: [] }, createdAt: new Date().toISOString(), ...fields }
  db().patients.push(p)
  if (samples) db().reports.push(...sampleReports(p.id)) // sample documents so the Reports tab is never empty in the demo
  save()
  return p
}

export function patientByMobile(mobile, name) {
  return db().patients.find((p) => p.mobile === mobile && !p.erased) || create({ mobile, name })
}

// ABHA sign-in: hydrate FHIR history if the ID resolves, otherwise register with basic details only.
export function patientByAbha(abha, name) {
  const existing = db().patients.find((p) => p.abha === abha && !p.erased)
  if (existing) return { patient: existing, hydrated: !!existing.fhir }
  const fhir = lookupAbha(abha)
  const p = create({ abha, name, fhir: fhir || { conditions: [], allergies: [] } })
  return { patient: p, hydrated: !!fhir }
}

export const reportsFor = (patientId) => db().reports.filter((r) => r.patientId === patientId)

export const patientView = (p) => ({ id: p.id, name: p.name, age: p.age ?? null, gender: p.gender, mobile: p.mobile ? `${p.mobile.slice(0, 2)}••••••${p.mobile.slice(-2)}` : null, abha: !!p.abha, stage: p.stage, stages: STAGES })

export function buildBrief(patient, call) {
  const symptoms = call?.symptoms?.length ? call.symptoms.join(', ').toLowerCase() : null
  const reason = symptoms ? `Caller reported ${symptoms}` : 'Routine visit booked by voice'
  const flagged = !!call?.escalation
  return { brief: [reason, fhirLine(patient), flagged ? `Red flag: ${call.escalation.rule}` : 'No red flags'], flag: flagged }
}

export const findByIdentity = (method, value) => db().patients.find((p) => p[method] === value && !p.erased)

// A real registration starts with no documents; only demo sign-ins get sample ones.
export function registerPatient(d) {
  const age = Math.floor((Date.now() - new Date(d.dob)) / (365.25 * 864e5))
  return create({
    name: d.name, dob: d.dob, age, gender: d.gender, mobile: d.mobile, abha: d.abha || null, language: d.language,
    bloodGroup: d.bloodGroup, address: d.address, emergencyContact: d.emergencyContact, medications: d.medications,
    fhir: { conditions: d.conditions, allergies: d.allergies },
  }, { samples: false })
}

export const profileOf = (p) => ({
  name: p.name, dob: p.dob || '', gender: p.gender, mobile: p.mobile || '', abha: p.abha || '', language: p.language || 'en',
  bloodGroup: p.bloodGroup || '', address: p.address || '', emergencyContact: p.emergencyContact || null,
  conditions: p.fhir?.conditions || [], allergies: p.fhir?.allergies || [], medications: p.medications || [],
})
