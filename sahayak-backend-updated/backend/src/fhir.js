import crypto from 'node:crypto'

// Simulated ABHA / ABDM lookup. A real integration calls the ABDM Health Information Exchange
// (sandbox credentials needed) and returns the same shape: conditions + allergies.
const SAMPLES = [
  { conditions: ['Hypertension'], allergies: ['Sulfa drugs'] },
  { conditions: ['Type 2 diabetes'], allergies: ['Penicillin'] },
  { conditions: ['Asthma'], allergies: [] },
  { conditions: ['Hypothyroidism'], allergies: ['Dust'] },
  { conditions: [], allergies: [] },
]

export function lookupAbha(id) {
  if (!/^\d{14}$/.test(id) || id.startsWith('00')) return null // "not found": caller falls back to basic registration
  if (id === '91123456789012') return { ...SAMPLES[0] }
  const n = crypto.createHash('sha1').update(id).digest()[0] % SAMPLES.length
  return { ...SAMPLES[n] }
}

export function toBundle(p) {
  const entry = [{ resource: { resourceType: 'Patient', id: p.id, identifier: p.abha ? [{ system: 'https://healthid.ndhm.gov.in', value: p.abha }] : [], name: [{ text: p.name }], gender: p.gender || 'unknown' } }]
  for (const c of p.fhir?.conditions || []) entry.push({ resource: { resourceType: 'Condition', clinicalStatus: { coding: [{ code: 'active' }] }, code: { text: c }, subject: { reference: `Patient/${p.id}` } } })
  for (const a of p.fhir?.allergies || []) entry.push({ resource: { resourceType: 'AllergyIntolerance', clinicalStatus: { coding: [{ code: 'active' }] }, code: { text: a }, patient: { reference: `Patient/${p.id}` } } })
  return { resourceType: 'Bundle', type: 'collection', meta: { tag: [{ code: 'SAMPLE', display: 'Simulated FHIR data' }] }, entry }
}

export const fhirLine = (p) => {
  const c = p.fhir?.conditions?.length ? p.fhir.conditions.join(', ') : 'No known conditions'
  const a = p.fhir?.allergies?.length ? `Allergic to ${p.fhir.allergies.join(', ').toLowerCase()}` : 'No known allergies'
  return `${c}. ${a}`
}
