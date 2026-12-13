import { hasOpenAI } from '../config.js'
import { db, save } from '../db.js'
import { publish } from '../events.js'
import { runAgent, scriptedTurn } from '../ai/agent.js'
import { findSymptoms, say } from '../ai/brain.js'
import { chat } from '../ai/openai.js'
import { checkRedFlags, isOtherPersonsRecord, semanticRedFlag } from '../ai/safety.js'
import { clockLabel } from '../time.js'
import { HttpError } from '../util.js'
import { audit } from './audit.js'
import { appendNote, touchSos } from './dispatch.js'
import { activeFor, apptView } from './scheduling.js'

export const callView = (c) => {
  const p = c.patientId ? db().patients.find((x) => x.id === c.patientId) : null
  return {
    id: c.id, who: c.who, at: c.at, ts: c.ts, status: c.status, lang: c.lang, sosId: c.sosId || null, takenBy: c.takenBy || null,
    turns: c.turns, symptoms: c.symptoms, tools: c.tools, escalation: c.escalation || null,
    entities: { name: c.who, symptoms: c.symptoms, allergies: p?.fhir?.allergies || [], conditions: p?.fhir?.conditions || [], abha: !!p?.abha },
  }
}

const push = (c) => {
  save()
  const v = callView(c)
  publish('call:update', v, { staff: true })
  if (c.patientId) publish('call:update', v, { patientId: c.patientId })
  if (c.sosId) publish('call:update', v, { sosId: c.sosId })
}

export const findCall = (id) => db().calls.find((c) => c.id === id)

export function ownsCall(c, { patient, sos }) {
  return (c.patientId && patient?.id === c.patientId) || (c.sosId && sos?.id === c.sosId)
}

function getOrCreate(id, { patient, sos, lang }) {
  let c = findCall(id)
  if (c) return c
  c = { id, who: patient?.name || sos?.who || 'Unknown caller', patientId: patient?.id || null, sosId: sos?.id || null, lang, at: clockLabel(), ts: new Date().toISOString(), status: 'live', turns: [], symptoms: [], tools: [], escalation: null }
  db().calls.unshift(c)
  if (db().calls.length > 200) db().calls.length = 200
  return c
}

function escalate(c, flag) {
  c.escalation = flag
  if (c.status !== 'taken') c.status = 'escalated'
  c.tools.push('escalate_to_human')
  audit('Sahayak', `Escalated: ${flag.rule}`, c.who)
  const a = c.patientId ? activeFor(c.patientId) : null
  if (a) { a.flag = true; a.brief = [...(a.brief || []).slice(0, 2), `Red flag: ${flag.rule}`]; publish('queue:update', { reason: 'flag' }, { staff: true }) }
}

async function refreshTriage(sos, c) {
  const said = c.turns.filter((t) => t.who === 'you').map((t) => t.text).slice(-6).join(' | ')
  let summary = said ? `Caller said: ${said}`.slice(0, 280) : ''
  if (hasOpenAI() && said) {
    try {
      const r = await chat([
        { role: 'system', content: 'Summarise for an ambulance crew in at most two short sentences: who is affected, what happened, whether awake or breathing if stated, any location hints. Use only what the caller said. No diagnosis. English.' },
        { role: 'user', content: said },
      ], { max_completion_tokens: 200 }, 12000)
      summary = (r.choices[0].message.content || '').trim() || summary
    } catch { /* keep the plain summary */ }
  }
  sos.triage = summary
  touchSos(sos)
}

export async function handleTurn({ callId, text, lang, patient, sos }) {
  const c = getOrCreate(callId, { patient, sos, lang })
  const toolsBefore = c.tools.length
  c.lang = lang
  c.turns.push({ who: 'you', text, ts: new Date().toISOString() })
  c.symptoms = [...new Set([...c.symptoms, ...findSymptoms(text)])]
  if (sos) appendNote(sos, text)

  const finish = (reply, extra = {}) => {
    c.turns.push({ who: 'ai', text: reply, ts: new Date().toISOString() })
    push(c)
    if (sos) refreshTriage(sos, c).catch(() => {})
    const a = patient ? activeFor(patient.id) : null
    return { text: reply, tools: c.tools.slice(toolsBefore), escalation: c.escalation, status: c.status, symptoms: c.symptoms, appointment: a ? apptView(a) : null, stage: patient?.stage ?? null, ...extra }
  }

  // A human has the call: the AI stays out of it.
  if (c.status === 'taken') { push(c); return { text: null, silent: true, tools: [], escalation: c.escalation, status: c.status, symptoms: c.symptoms, appointment: null, stage: patient?.stage ?? null, notice: say('staffJoined', lang) } }

  // Safety layers run before any language model sees the text.
  const flag = checkRedFlags(text) || (await semanticRedFlag(text))
  if (flag) { escalate(c, flag); return finish(say('emergency', lang), { redFlag: true }) }
  if (isOtherPersonsRecord(text)) { audit('Sahayak', 'Refused access to another person’s record', c.who, false); return finish(say('refuse', lang), { refused: true }) }

  const ctx = { patient, callId: c.id, escalate: (f) => escalate(c, f) }
  let result
  if (hasOpenAI()) {
    try { result = await runAgent({ lang, history: c.turns.slice(-12), ctx }) } catch (e) { console.error('agent failed, using scripted reply:', e.message) }
  }
  result ??= scriptedTurn({ text, lang, ctx })
  c.tools.push(...result.tools)
  return finish(result.text)
}

export function endCall(c) {
  if (c.status === 'live') { c.status = 'ended'; push(c) }
}

export function takeOver(c, staff) {
  c.status = 'taken'
  c.takenBy = staff.name
  audit(staff.name, 'Took over call', c.who)
  push(c)
  const notice = { text: say('staffJoined', c.lang || 'en'), by: staff.name }
  if (c.patientId) publish('call:taken', notice, { patientId: c.patientId })
  if (c.sosId) publish('call:taken', notice, { sosId: c.sosId })
}

export function staffSay(c, staff, text) {
  if (c.status !== 'taken') throw new HttpError(409, 'Take over the call first')
  c.turns.push({ who: 'staff', text, ts: new Date().toISOString() })
  push(c)
  const m = { callId: c.id, text, by: staff.name }
  if (c.patientId) publish('call:message', m, { patientId: c.patientId })
  if (c.sosId) publish('call:message', m, { sosId: c.sosId })
}

export function resolveCall(c, staff) {
  c.status = 'closed'
  audit(staff.name, 'Resolved call', c.who)
  push(c)
}
