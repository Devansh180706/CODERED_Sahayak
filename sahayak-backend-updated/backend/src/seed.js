import { config } from './config.js'
import { hashPassword } from './security.js'
import { clockLabel, fmtDate, fmtTime, opdGrid, todayStr } from './time.js'
import { destination } from './geo.js'
import { uid } from './util.js'
import { fhirLine } from './fhir.js'

const PW = 'sahayak123'

const PATIENTS = [
  { id: 'p_asha', name: 'Asha Verma', age: 58, gender: 'female', mobile: '9876543210', abha: '91123456789012', fhir: { conditions: ['Hypertension'], allergies: ['Sulfa drugs'] } },
  { id: 'p_ramesh', name: 'Ramesh Kumar', age: 64, gender: 'male', mobile: '9000000001', fhir: { conditions: ['Type 2 diabetes'], allergies: ['Penicillin'] } },
  { id: 'p_fatima', name: 'Fatima Shaikh', age: 31, gender: 'female', mobile: '9000000002', fhir: { conditions: ['Asthma'], allergies: [] } },
  { id: 'p_imran', name: 'Imran Ali', age: 47, gender: 'male', mobile: '9000000003', fhir: { conditions: [], allergies: [] } },
  { id: 'p_sunita', name: 'Sunita Rao', age: 52, gender: 'female', mobile: '9000000004', fhir: { conditions: ['Hypothyroidism'], allergies: [] } },
  { id: 'p_kavita', name: 'Kavita Joshi', age: 44, gender: 'female', mobile: '9000000005', fhir: { conditions: [], allergies: [] } },
  { id: 'p_arjun', name: 'Arjun Nair', age: 61, gender: 'male', mobile: '9000000006', fhir: { conditions: ['Hypertension'], allergies: [] } },
]

const STAFF = [
  { id: 's_iyer', staffId: 'dr.iyer@sahayak.demo', name: 'Dr. M. Iyer', role: 'Doctor', dept: 'General Medicine', deptLabel: 'General OPD' },
  { id: 's_mehta', staffId: 'dr.mehta@sahayak.demo', name: 'Dr. R. Mehta', role: 'Doctor', dept: 'Cardiology', deptLabel: 'Cardiology' },
  { id: 's_priya', staffId: 'nurse.priya@sahayak.demo', name: 'Priya Nair', role: 'Nurse / Triage', dept: 'Emergency', deptLabel: 'Emergency' },
  { id: 's_anil', staffId: 'desk.anil@sahayak.demo', name: 'Anil Kapoor', role: 'Reception supervisor', dept: 'General Medicine', deptLabel: 'General OPD' },
  { id: 's_ravi', staffId: 'dispatch.ravi@sahayak.demo', name: 'Ravi Singh', role: 'Ambulance dispatcher', dept: 'Emergency', deptLabel: 'Emergency' },
]

export const sampleReports = (patientId) => {
  const ago = fmtDate(new Date(Date.now() - 14 * 864e5))
  return [
    { id: 'lab', patientId, title: 'Blood test report', meta: ago, status: 'Ready', explain: 'Your haemoglobin is 10.9, a little below the usual range, which can cause tiredness. Fasting sugar is 96, which is normal. Please discuss the haemoglobin with Dr. Iyer.', body: 'Haemoglobin: 10.9 g/dL (ref 12.0 to 15.5)\nFasting glucose: 96 mg/dL (ref 70 to 99)' },
    { id: 'rx', patientId, title: 'Prescription', meta: `Dr. Meera Iyer, ${ago}`, status: 'Ready', explain: 'This lists an iron tablet once a day and your usual blood pressure medicine. Follow the label, and ask your doctor before changing anything.', body: 'Iron supplement, once daily\nContinue current blood pressure medicine' },
    { id: 'bill', patientId, title: 'Visit bill', meta: '₹650, consultation and tests', status: 'Paid', explain: 'The bill is ₹650 for the consultation and blood test. It is already paid.', body: 'Consultation and tests: Rs 650 (paid)' },
  ]
}

// Demo appointments sit in the next free OPD slots, so the demo works at any time of day.
export function seedDemoDay(data) {
  data.appointments = data.appointments.filter((a) => !a.demo)
  data.waitlist = data.waitlist.filter((w) => !w.demo)
  const slots = []
  const now = Date.now() + 10 * 60000
  for (const g of opdGrid(3)) { if (g.t.getTime() >= now) slots.push(g.t); if (slots.length >= 7) break }
  const mk = (patientId, dept, doctor, t, brief, flag = false) => ({ id: uid(), patientId, dept, doctor, startsAt: t.toISOString(), status: 'scheduled', brief, flag, createdAt: new Date().toISOString(), demo: true })
  data.appointments.push(
    mk('p_ramesh', 'General Medicine', 'Dr. Meera Iyer', slots[0], ['Follow-up for blood pressure', 'Type 2 diabetes. Allergic to penicillin', 'No red flags']),
    mk('p_fatima', 'General Medicine', 'Dr. Meera Iyer', slots[1], ['Fever and cough for 3 days', 'Asthma. No known allergies', 'Watch breathing'], true),
  )
  const w = (slot, dept, who, patientId) => ({ id: uid(), slot: `${fmtTime(slot)}, ${dept}`, dept, startsAt: slot.toISOString(), who, patientId, state: 'Waiting for approval', demo: true })
  data.waitlist.unshift(w(slots[5], 'Cardiology', 'Imran Ali', 'p_imran'), w(slots[6], 'General Medicine', 'Sunita Rao', 'p_sunita'))
  data.meta.seedDay = todayStr()
}

export function makeSeed() {
  const hospital = config.hospital
  const fleetDefs = [['AMB-07', 1.8, 40], ['AMB-12', 3.4, 160], ['AMB-03', 6.1, 280]]
  const data = {
    meta: { seedDay: '' },
    patients: PATIENTS.map((p) => ({ ...p, stage: 2, createdAt: new Date().toISOString() })),
    staff: STAFF.map((s) => ({ ...s, passwordHash: hashPassword(PW), duty: true, createdAt: new Date().toISOString() })),
    reports: PATIENTS.flatMap((p) => sampleReports(p.id)),
    appointments: [],
    waitlist: [],
    // People waiting for an earlier slot. When a booking is cancelled the next one in line is offered it.
    waitRequests: [{ name: 'Kavita Joshi', dept: 'General Medicine', patientId: 'p_kavita' }, { name: 'Arjun Nair', dept: 'Cardiology', patientId: 'p_arjun' }],
    calls: [],
    sos: [],
    consents: [],
    fleet: fleetDefs.map(([unit, baseKm, bearing]) => ({ unit, baseKm, status: 'available', ...destination(hospital.lat, hospital.lng, baseKm, bearing) })),
    audit: [{ id: 'a0', at: '03:42 pm', ts: new Date().toISOString(), actor: 'Dr. M. Iyer', action: 'Viewed record', subject: 'R••••• K••••', ok: true }],
  }
  seedDemoDay(data)
  return data
}

export function refreshDemoDay(data) {
  if (data.meta.seedDay !== todayStr()) seedDemoDay(data)
}

export const SEED_PASSWORD = PW
export { clockLabel, fhirLine }
