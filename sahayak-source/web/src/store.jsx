import { createContext, useContext, useEffect, useState } from 'react'

// Shared by both portals. Saved in localStorage so a patient tab and a staff tab stay in step.
const KEY = 'sahayak-demo-v2'
const now = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
export const uid = () => Math.random().toString(36).slice(2, 8)

const seed = () => ({
  stage: 2,
  activePatient: '9876543210',
  patients: [{ name: 'Asha Verma', mobile: '9876543210', abha: '91123456789012', dob: '1968-03-12', conditions: ['Hypertension'], allergies: ['Sulfa drugs'], medications: [], demo: true }],
  appointment: null,
  duty: true,
  sos: [],
  calls: [],
  queue: [
    { id: 'q1', token: 1, name: 'Ramesh Kumar', age: 64, time: '4:00 PM', brief: ['Follow-up for blood pressure', 'Type 2 diabetes. Allergic to penicillin', 'No red flags'] },
    { id: 'q2', token: 2, name: 'Fatima Shaikh', age: 31, time: '4:15 PM', brief: ['Fever and cough for 3 days', 'Asthma. No known allergies', 'Watch breathing'], flag: true },
    { id: 'q3', token: 3, patientId: '9876543210', name: 'Asha Verma', age: 58, time: '4:30 PM', brief: ['Tiredness, routine blood test', 'Hypertension. Allergic to sulfa drugs', 'No red flags'] },
  ],
  waitlist: [
    { id: 'w1', slot: '5:00 PM, Cardiology', who: 'Imran Ali', state: 'Waiting for approval' },
    { id: 'w2', slot: '5:30 PM, General Medicine', who: 'Sunita Rao', state: 'Waiting for approval' },
  ],
  // Everything the doctor writes lands here and the patient portal reads it. One record per visit.
  records: [{
    id: 'r0', patientId: '9876543210', patient: 'Asha Verma', date: '28 Nov 2026', doctor: 'Dr. Meera Iyer',
    diagnosis: 'Mild anaemia', notes: 'Eat iron-rich food. Recheck haemoglobin in 6 weeks.',
    meds: [{ name: 'Iron supplement', dose: 'Once daily after lunch', days: 42 }, { name: 'Current BP medicine', dose: 'Continue as before', days: 30 }],
    tests: [{ name: 'Blood test', status: 'Ready', result: 'Haemoglobin 10.9 g/dL (ref 12.0 to 15.5). Fasting glucose 96 mg/dL (ref 70 to 99).' }],
    bill: { items: [{ label: 'Consultation', amt: 400 }, { label: 'Blood test', amt: 250 }], status: 'Paid' }, followUp: '9 Jan 2027',
  }],
  notices: [],
  audit: [{ id: 'a0', at: '03:42 pm', actor: 'Dr. M. Iyer', action: 'Viewed record', subject: 'R••••• K••••', ok: true }],
})

const load = () => {
  try { return { ...seed(), ...JSON.parse(localStorage.getItem(KEY)) } } catch { return seed() }
}

const Ctx = createContext(null)
export const useStore = () => useContext(Ctx)

export function StoreProvider({ children }) {
  const [state, setState] = useState(load)

  useEffect(() => {
    const sync = (e) => { if (e.key === KEY) setState(load()) }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  const update = (fn) => setState((prev) => {
    const next = fn(prev)
    try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private window */ }
    return next
  })

  const audit = (actor, action, subject, ok = true) =>
    update((s) => ({ ...s, audit: [{ id: uid(), at: now(), actor, action, subject, ok }, ...s.audit] }))

  const reset = () => update(seed)

  // Staff to patient: one call adds a record and a notification the patient sees at once.
  const notify = (patientId, text) => update((s) => ({ ...s, notices: [{ id: uid(), patientId, text, at: now(), read: false }, ...s.notices].slice(0, 30) }))

  return <Ctx.Provider value={{ state, update, audit, reset, now, notify }}>{children}</Ctx.Provider>
}
