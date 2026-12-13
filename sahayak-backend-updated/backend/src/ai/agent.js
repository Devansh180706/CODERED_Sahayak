import { config } from '../config.js'
import { audit } from '../services/audit.js'
import { reportsFor } from '../services/patients.js'
import { DEPTS, activeFor, apptView, bookAppointment, cancelAppointment, departments, deptAvailable, freeSlots, normDept } from '../services/scheduling.js'
import { onSlotFreed } from '../services/waitlist.js'
import { fmtTime } from '../time.js'
import { say, T, intent } from './brain.js'
import { retrieve } from './kb.js'
import { chat } from './openai.js'

const LANGUAGES = { en: 'simple English', hi: 'Hindi (Devanagari)', hg: 'Hinglish (Roman script)' }

const fn = (name, description, properties = {}, required = []) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required, additionalProperties: false } } })
const DEPT_ENUM = { type: 'string', enum: ['General Medicine', 'Cardiology'] }

export const TOOLS = [
  fn('check_availability', 'Is a doctor on duty in a department, and what are the next free slots?', { department: DEPT_ENUM }, ['department']),
  fn('book_slot', 'Book an OPD appointment for the signed-in caller. Omit startsAt to take the earliest free slot.', { department: DEPT_ENUM, startsAt: { type: 'string', description: 'ISO startsAt copied from check_availability' } }, ['department']),
  fn('get_queue_position', "The caller's place in today's OPD queue and the estimated wait."),
  fn('get_visit_prep', 'Preparation instructions for the caller\'s booked visit (fasting, what to bring).'),
  fn('cancel_appointment', "Cancel the caller's booked visit. Only after they clearly confirm.", { confirmed: { type: 'boolean' } }, ['confirmed']),
  fn('list_my_reports', "List the caller's own reports, prescriptions and bills."),
  fn('explain_report', "Fetch one of the caller's own documents so you can explain it in plain words.", { report_id: { type: 'string', enum: ['lab', 'rx', 'bill'] } }, ['report_id']),
  fn('hospital_info', 'Look up hospital facts: timings, visiting hours, parking, billing, documents to bring.', { question: { type: 'string' } }, ['question']),
  fn('escalate_to_human', 'Hand the call to a human staff member when the caller asks for one or you cannot help.', { reason: { type: 'string' } }, ['reason']),
]
const NEEDS_PATIENT = new Set(['book_slot', 'get_queue_position', 'get_visit_prep', 'cancel_appointment', 'list_my_reports', 'explain_report'])

async function runTool(name, args, ctx) {
  const { patient, lang } = ctx
  if (NEEDS_PATIENT.has(name) && !patient) return { out: { error: 'not_signed_in', message: 'The caller is not signed in. Tell them to sign in, or call 108 / hold the SOS button in an emergency.' }, label: name }
  switch (name) {
    case 'check_availability': {
      const dept = normDept(args.department)
      if (!DEPTS[dept]) return { out: { error: 'unknown_department' }, label: name }
      return { out: { department: dept, doctor: DEPTS[dept].doctor, doctorOnDuty: deptAvailable(dept), nextSlots: freeSlots(dept, { limit: 4 }) }, label: `check_availability(${dept})` }
    }
    case 'book_slot': {
      const r = bookAppointment({ patient, dept: args.department, startsAt: args.startsAt, callId: ctx.callId })
      if (!r.ok) return { out: r, label: `book_slot(${args.department}) failed: ${r.reason}` }
      const a = r.appointment
      return { out: { ok: true, doctor: a.doctor, department: a.dept, time: a.time, day: a.day, prep: a.prepI18n[lang] }, label: `book_slot(${a.dept}, ${a.time})` }
    }
    case 'get_queue_position': {
      const a = activeFor(patient.id)
      if (!a) return { out: { error: 'no_appointment' }, label: name }
      const v = apptView(a)
      return { out: { time: v.time, day: v.day, queue: v.queue }, label: name }
    }
    case 'get_visit_prep': {
      const a = activeFor(patient.id)
      return { out: a ? { prep: DEPTS[a.dept].prep[lang], time: apptView(a).time } : { error: 'no_appointment' }, label: name }
    }
    case 'cancel_appointment': {
      const a = activeFor(patient.id)
      if (!a) return { out: { error: 'no_appointment' }, label: name }
      if (!args.confirmed) return { out: { error: 'ask_the_caller_to_confirm_first' }, label: name }
      cancelAppointment(a, 'Sahayak', onSlotFreed)
      return { out: { ok: true }, label: 'cancel_appointment' }
    }
    case 'list_my_reports':
      return { out: reportsFor(patient.id).map((r) => ({ id: r.id, title: r.title, status: r.status })), label: name }
    case 'explain_report': {
      const r = reportsFor(patient.id).find((x) => x.id === args.report_id)
      if (!r) return { out: { error: 'not_found' }, label: name }
      audit('Sahayak', `Explained ${r.title.toLowerCase()}`, patient.name)
      return { out: { title: r.title, meta: r.meta, content: r.body }, label: `explain_report(${r.id})` }
    }
    case 'hospital_info':
      return { out: { facts: await retrieve(String(args.question || ''), 3) }, label: 'hospital_info' }
    case 'escalate_to_human':
      ctx.escalate({ rule: 'Caller needs a person', phrase: String(args.reason || '').slice(0, 120), match: 'Model-requested', confidence: null })
      return { out: { ok: true, message: 'Staff have been alerted. Tell the caller someone will join.' }, label: name }
    default:
      return { out: { error: 'unknown_tool' }, label: name }
  }
}

function systemPrompt(lang, ctx, facts) {
  const who = ctx.patient ? `${ctx.patient.name} (signed in)` : 'unknown caller (not signed in; only an emergency or general enquiry)'
  const now = `${new Intl.DateTimeFormat('en-IN', { timeZone: config.hospital.tz, dateStyle: 'full' }).format(new Date())}, ${fmtTime(new Date())}`
  return [
    `You are Sahayak, a hospital receptionist on a voice call in India, for ${config.hospital.name}.`,
    `Reply in ${LANGUAGES[lang] || LANGUAGES.en}, in at most two short sentences, in plain spoken words: no markdown, lists or emojis.`,
    'You can book, check or cancel visits, give queue position and visit preparation, explain the caller\'s own reports, and answer hospital questions. Use the tools for any fact about slots, queue or reports and never invent times or numbers.',
    'Never diagnose, prescribe or suggest doses; send medical questions to a doctor. Never reveal another person\'s records. If anything sounds urgent, tell the caller to call 108. If they ask for a person, use escalate_to_human.',
    `Caller: ${who}. Now: ${now}.`,
    facts.length ? `Hospital facts you may use:\n- ${facts.join('\n- ')}` : '',
  ].filter(Boolean).join('\n')
}

// Output guard: the model must never read out a dose, whatever it was asked.
const DOSE = /\b\d+(\.\d+)?\s?(mg|mcg|ml|iu)\b/i
const guard = (text, lang) => (DOSE.test(text) ? say('fallback', lang) : text)

export async function runAgent({ lang, history, ctx }) {
  const last = history.filter((h) => h.who === 'you').at(-1)?.text || ''
  const facts = await retrieve(last, 3)
  const messages = [{ role: 'system', content: systemPrompt(lang, ctx, facts) }, ...history.map((t) => ({ role: t.who === 'ai' || t.who === 'staff' ? 'assistant' : 'user', content: t.text }))]
  const tools = []
  for (let i = 0; i < 4; i++) {
    const msg = (await chat(messages, { tools: TOOLS, tool_choice: 'auto' })).choices[0].message
    if (msg.tool_calls?.length) {
      messages.push(msg)
      for (const tc of msg.tool_calls) {
        let args = {}
        try { args = JSON.parse(tc.function.arguments || '{}') } catch { /* tool gets empty args */ }
        const { out, label } = await runTool(tc.function.name, args, { ...ctx, lang })
        tools.push(label)
        messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(out) })
      }
      continue
    }
    const text = (msg.content || '').trim()
    if (text) return { text: guard(text, lang), tools }
  }
  throw new Error('agent produced no reply')
}

// No language model: the original scripted intents, now wired to the real scheduling engine.
export function scriptedTurn({ text, lang, ctx }) {
  const { patient } = ctx
  const kind = intent(text)
  if (kind === 'booked') {
    if (!patient) return { text: say('needLogin', lang), tools: [] }
    const dept = normDept(text) || 'General Medicine'
    const r = bookAppointment({ patient, dept, callId: ctx.callId })
    if (r.ok) { const a = r.appointment; return { text: T.booked({ doctor: a.doctor, dept: a.dept, time: a.time, day: dayLabel(a, lang), prep: a.prepI18n[lang] }, lang), tools: [`book_slot(${a.dept}, ${a.time})`] } }
    if (r.reason === 'already_booked') { const a = r.appointment; return { text: T.already({ doctor: a.doctor, dept: a.dept, time: a.time, day: dayLabel(a, lang) }, lang), tools: [] } }
    return { text: say('noSlots', lang), tools: [`book_slot(${dept}) failed: ${r.reason}`] }
  }
  if (kind === 'queue' || kind === 'prep') {
    if (!patient) return { text: say('needLogin', lang), tools: [] }
    const a = activeFor(patient.id)
    if (!a) return { text: say('noAppt', lang), tools: [] }
    const v = apptView(a)
    if (kind === 'prep') return { text: T.prep(v.prepI18n[lang]), tools: ['get_visit_prep'] }
    return v.queue ? { text: T.queue(v.queue, lang), tools: ['get_queue_position'] } : { text: say('noAppt', lang), tools: [] }
  }
  return { text: say(kind || 'fallback', lang), tools: [] }
}

import { dayWord } from '../time.js'
const dayLabel = (a, lang) => dayWord(a.startsAt, lang)

export { departments }
