import { hasOpenAI } from '../config.js'
import { cosine, embedCached } from './embeddings.js'
import { embed } from './openai.js'

// Sample hospital facts the receptionist can quote. Replace with the real hospital's content.
export const KB = [
  'OPD runs from 9 AM to 6 PM. Appointments are in 15 minute slots. The Emergency department is open 24 hours.',
  'Visiting hours are 4 PM to 6 PM and 7 PM to 8 PM. Two visitors per patient. ICU visits need the nurse in charge to allow it.',
  'For a fasting blood test, do not eat for 8 hours before. Water is fine. Take regular medicines unless the doctor says otherwise.',
  'Bring your ABHA card or phone number, previous prescriptions and reports, and your insurance card if you have one. Aadhaar is not compulsory.',
  'Billing accepts cash, UPI and cards. Ayushman Bharat PM-JAY patients should show their card at the help desk before admission.',
  'The main gate is on Hospital Road and parking is in the basement. The Emergency entrance is a separate gate on the left and is open all day and night.',
  'In an emergency call 108 for an ambulance, or hold the red SOS button on the Sahayak home screen. Do not wait for an appointment.',
  'Lab reports appear in Reports and bills, usually within 24 hours of the test. You can download them or ask Sahayak to explain them in simple words.',
  'You can sign in with your 14 digit ABHA ID so the doctor can see your history, only with your consent. A mobile number and OTP also works.',
  'Records are shared only with the patient. Under the DPDP Act 2023 a family caregiver or NGO volunteer needs the patient consent, recorded at sign-in or at the reception desk.',
  'Departments: General Medicine (General OPD), Cardiology and Emergency.',
]

const words = (s) => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])

function keywordSearch(q, k) {
  const qw = words(q)
  return KB.map((d) => ({ d, s: [...words(d)].filter((w) => qw.has(w)).length })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.d)
}

export async function retrieve(query, k = 3, min = 0.25) {
  if (!hasOpenAI()) return keywordSearch(query, k)
  try {
    const [docs, [q]] = await Promise.all([embedCached(KB), embed([query])])
    return KB.map((d, i) => ({ d, s: cosine(q, docs[i]) })).filter((x) => x.s >= min).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.d)
  } catch { return keywordSearch(query, k) }
}
