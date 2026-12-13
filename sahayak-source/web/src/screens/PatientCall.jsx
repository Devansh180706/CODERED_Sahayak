import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Send, Check } from 'lucide-react'
import { Bot } from '../components/Brand.jsx'
import { LANGS } from '../prefs.js'
import { useStore, uid } from '../store.jsx'
import { checkRedFlags, isOtherPersonsRecord } from '../lib/safety.js'
import { DOCTORS, SLOTS, findNumber, findSymptoms, intent, namesATime, parseDoctor, parseSlot, parseWho, yesOrNo } from '../lib/brain.js'
import { preparation, triage } from '../lib/triage.js'
import { createListener, isEcho, speak, speakText, spokenOf, stopSpeaking, textOf } from '../lib/voice.js'
import { hasGemini, understand } from '../lib/server.js'

const TRY = { en: ['Book appointment tomorrow morning', 'How long is the wait?', 'I have chest pain'], hi: ['कल सुबह अपॉइंटमेंट बुक करें', 'मुझे बुखार है', 'सीने में दर्द है'], hg: ['Kal subah appointment book karo', 'Mujhe bukhar hai', 'Seene mein dard ho raha hai'] }

const SOS_TRY = { en: ['Road accident, heavy bleeding', 'Chest pain', 'Not breathing'], hi: ['एक्सीडेंट हुआ है, खून बह रहा है', 'सीने में दर्द है', 'साँस नहीं आ रही'], hg: ['Accident hua hai, khoon beh raha hai', 'Seene mein dard hai', 'Saans nahi aa rahi'] }

const WHO_TRY = { en: ['Myself', 'My mother', 'My father'], hi: ['मेरे लिए', 'मेरी माँ', 'मेरे पापा'], hg: ['Mere liye', 'Meri mummy', 'Mere papa'] }
const CONFIRM_TRY = { en: ['Yes, book it', 'No'], hi: ['हाँ, कर दो', 'नहीं'], hg: ['Haan, kar do', 'Nahi'] }

export default function PatientCall({ who, lang, setLang, autoStart, sosId, ask }) {
  const { state: store, update, audit, now } = useStore()
  const [turns, setTurns] = useState([{ who: 'ai', id: autoStart ? 'sos' : 'greet' }])
  const [micOn, setMicOn] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [partial, setPartial] = useState('')
  const [pending, setPendingState] = useState(null) // something to confirm before acting on it
  const [error, setError] = useState('')
  const [typed, setTyped] = useState('')
  const callId = useRef(uid())
  const listener = useRef(null)
  const voice = useRef({ text: '', speaking: false, endedAt: 0 })
  const memory = useRef({ last: '', pending: null, greeted: false, booking: null, step: '' })
  const [step, setStepState] = useState('') // the booking question we are waiting on
  const log = useRef(null)
  const latest = useRef()
  const asked = useRef(null)
  const queue = useRef(Promise.resolve())
  const [gemini, setGemini] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { hasGemini().then(setGemini) }, [])

  const setPending = (p) => { memory.current.pending = p; setPendingState(p) }

  // Mirror the call to the staff dashboard.
  const publish = (patch) => update((s) => {
    const id = callId.current
    const old = s.calls.find((c) => c.id === id) || { id, who, at: now(), turns: [], symptoms: [], tools: [], status: 'live' }
    const next = { ...old, ...patch(old) }
    return { ...s, calls: [next, ...s.calls.filter((c) => c.id !== id)].slice(0, 8) }
  })
  const tool = (name) => publish((c) => ({ tools: [...c.tools, name] }))

  const quiet = () => {
    stopSpeaking()
    if (voice.current.speaking) voice.current = { ...voice.current, speaking: false, endedAt: Date.now() }
    setSpeaking(false)
    listener.current?.mute(false)
  }
  const done = () => { voice.current = { ...voice.current, speaking: false, endedAt: Date.now() }; setSpeaking(false); listener.current?.mute(false) }
  const play = (id) => {
    voice.current = { text: spokenOf(id, lang), speaking: true, endedAt: 0 }
    setSpeaking(true); listener.current?.mute(true)
    speak(id, lang, done)
  }
  // A free-text answer from Gemini.
  const answer = (text) => {
    memory.current.last = 'answer'
    setTurns((t) => [...t, { who: 'ai', text }])
    publish((c) => ({ turns: [...c.turns, { who: 'ai', text }] }))
    voice.current = { text, speaking: true, endedAt: 0 }
    setSpeaking(true); listener.current?.mute(true)
    speakText(text, lang, done)
  }
  const reply = (id) => {
    memory.current.last = Array.isArray(id) ? 'offer' : id
    setTurns((t) => [...t, { who: 'ai', id, text: textOf(id, lang) }])
    publish((c) => ({ turns: [...c.turns, { who: 'ai', text: textOf(id, lang) }] }))
    play(id)
  }

  const setStep = (v) => { memory.current.step = v; setStepState(v) }
  const endBooking = () => { memory.current.booking = null; setStep('') }

  const book = () => {
    const b = memory.current.booking
    const slot = SLOTS[b.slot]
    const doc = DOCTORS.find((d) => d.id === b.doc)
    const patient = b.who.self ? who : b.who.name
    update((s) => {
      const me = s.patients.find((p) => p.name === who)
      const patientId = me?.mobile || me?.abha
      const old = s.queue.find((q) => q.name === patient && q.patientId === patientId && q.status !== 'Done')
      const entry = {
        ...(old || {
          id: uid(), token: s.queue.length + 1, patientId, status: 'Waiting', name: patient,
          age: b.who.self && me?.dob ? Math.floor((Date.now() - new Date(me.dob)) / 31557600000) : '–',
          brief: b.who.self
            ? ['Visit booked by voice', `${me?.conditions?.join(', ') || 'No known conditions'}. Allergies: ${me?.allergies?.join(', ') || 'none added'}`, 'No red flags']
            : [`Booked by ${who} for their ${b.who.relation?.toLowerCase() || 'relative'}`, 'No record on file. Ask about allergies', 'No red flags'],
          forOther: !b.who.self,
        }),
        time: `${slot.time}, ${slot.day}`, dept: doc.dept, doctor: doc.name,
      }
      return {
        ...s, stage: 4,
        queue: old ? s.queue.map((q) => (q.id === old.id ? entry : q)) : [...s.queue, entry],
        appointment: { time: slot.time, day: slot.day, doctor: doc.name, dept: doc.dept, patient },
      }
    })
    tool(`book_slot(${patient}, ${doc.dept}, ${slot.day} ${slot.time})`)
    audit('Sahayak', `Booked appointment with ${doc.name}`, who)
    endBooking()
    reply('booked')
  }

  // Ask for whatever is still missing, then offer the time and wait for a yes.
  const advance = (b) => {
    memory.current.booking = b
    setPending(null)
    if (!b.who) { setStep('who'); return reply('ask_who') }
    if (!b.who.self && !b.who.name) { setStep('name'); return reply('ask_name') }
    if (!b.doc) { setStep('doctor'); return reply('ask_doctor') }
    const slot = b.slot || 'today'
    memory.current.booking = { ...b, slot }
    const doc = DOCTORS.find((d) => d.id === b.doc)
    const person = b.who.self ? who : b.who.name
    setStep('confirm')
    setPending({ kind: 'slot', label: `Appointment for ${person}`, value: `${SLOTS[slot].day === 'today' ? 'Today' : 'Tomorrow'}, ${SLOTS[slot].time}, ${doc.name}, ${doc.dept}` })
    reply([`doc_${doc.id}`, `slot_${slot}`])
  }

  // Add anything this sentence tells us about the visit.
  const fill = (b, text, ai) => {
    const at = memory.current.step
    const next = { ...b }
    const local = parseWho(text, at === 'who' || at === 'name')
    const person = ai?.forWhom?.trim()
    const heardWho = local || (person ? (person.toLowerCase() === 'self' ? { self: true } : parseWho(person, true)) : null)
    // A bare name completes "my mother"; it never replaces someone already chosen.
    if (heardWho?.name && !heardWho.relation && b.who && !b.who.self) next.who = { ...b.who, name: heardWho.name }
    else if (heardWho && (heardWho.self || heardWho.relation || !b.who)) next.who = heardWho.relation && b.who?.relation === heardWho.relation ? b.who : heardWho
    const doc = parseDoctor(text, at === 'doctor') || ai?.department
    if (doc) next.doc = doc
    const slot = ai?.slot || (namesATime(text) ? parseSlot(text) : null)
    if (slot) next.slot = slot
    return next
  }
  const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b)

  const settle = (yes) => {
    const p = memory.current.pending
    if (!p) return
    setPending(null)
    if (p.kind === 'slot') {
      if (yes) return book()
      setStep('time')
      return reply('not_booked')
    }
    if (yes) audit('Sahayak', `Confirmed ${p.label.toLowerCase()}`, who)
    reply(yes ? 'number_ok' : 'number_no')
  }

  // An SOS call never runs the routine questions: whatever is said goes to the hospital at once.
  const raiseAlert = (text, ai) => {
    const before = store.sos.find((a) => a.id === sosId)?.cats || []
    const found = [...new Set([...triage(text), ...(ai?.categories || [])])]
    const real = found.filter((c) => c !== 'unclear')
    const fresh = (real.length ? real : found).filter((c) => !before.includes(c) && !(c === 'unclear' && before.length))
    const cats = [...before.filter((c) => c !== 'unclear' || !fresh.length), ...fresh]
    update((s) => ({
      ...s,
      sos: s.sos.map((a) => a.id !== sosId ? a : {
        ...a, cats, note: [a.note, text].filter(Boolean).join('. ').slice(-240),
        ready: fresh.length ? false : a.ready, // new preparation needs a new confirmation
      }),
    }))
    if (!fresh.length) return reply('sos_added')
    const { labels, clip } = preparation(fresh)
    tool(`pre_arrival_alert(${labels.join(', ')})`)
    audit('Sahayak', `Sent pre-arrival alert: ${labels.join(', ')}`, who)
    reply(clip)
  }

  const handle = (raw, ai = null) => {
    const text = raw.trim()
    if (!text) return
    quiet(); setError('')
    setTurns((t) => [...t, { who: 'you', text }])
    const found = findSymptoms(text)
    publish((c) => ({ turns: [...c.turns, { who: 'you', text }], symptoms: [...new Set([...c.symptoms, ...found])] }))

    if (sosId) return raiseAlert(text, ai)

    const flag = checkRedFlags(text)
    if (flag) {
      setPending(null)
      publish((c) => ({ escalation: flag, status: c.status === 'taken' ? 'taken' : 'escalated', tools: [...c.tools, 'escalate_to_human'] }))
      audit('Sahayak', `Escalated: ${flag.rule}`, who)
      return reply('emergency')
    }
    // Gemini can add an escalation the phrase list missed; it can never remove one.
    if (ai?.urgent) {
      publish((c) => ({ escalation: { rule: 'Possible emergency', phrase: text, match: 'Flagged by Gemini' }, status: c.status === 'taken' ? 'taken' : 'escalated' }))
      tool('escalate_to_human')
      audit('Sahayak', 'Escalated: possible emergency', who)
      return reply('emergency')
    }
    if (isOtherPersonsRecord(text) || ai?.intent === 'other_persons_records') {
      audit('Sahayak', 'Refused access to another person’s record', who, false)
      return reply('refuse')
    }
    const { pending: waiting, last, step: at, booking } = memory.current
    const said = yesOrNo(text) || (ai?.intent === 'yes' || ai?.intent === 'no' ? ai.intent : null)

    if (waiting?.kind === 'number' && said) return settle(said === 'yes')
    const number = findNumber(text)
    if (number) { setPending({ kind: 'number', ...number }); return reply('check_number') }

    if (booking) {
      if (/cancel|rehne do|रहने दो|रहने दीजिए|कैंसल/i.test(text)) { endBooking(); setPending(null); return reply('not_booked') }
      const next = fill(booking, text, ai)
      if (at === 'confirm') {
        if (changed(next, booking)) return advance(next)
        if (said) return settle(said === 'yes')
      } else if (changed(next, booking)) return advance(next)
    } else if (said === 'yes' && (last === 'duration' || last === 'fallback')) return advance({})

    if (ai?.intent === 'question' && ai.answer) return answer(ai.answer)
    const kind = ai && !['unclear', 'question', 'yes', 'no'].includes(ai.intent) ? ai.intent : intent(text)
    if (booking && ['who', 'name', 'doctor'].includes(at) && (!kind || kind === 'book' || kind === 'symptom')) {
      return at === 'doctor' && /\bdr\b|doctor|डॉक्टर/i.test(text) ? reply('unknown_doctor') : advance(booking)
    }
    if (kind === 'book') return advance(fill(booking || {}, text, ai))
    if (kind === 'queue') { tool('get_queue_position'); return reply('queue') }
    if (kind === 'human') {
      publish((c) => ({ escalation: { rule: 'Asked for a person', phrase: text, match: 'Request' }, status: c.status === 'taken' ? 'taken' : 'escalated' }))
      tool('escalate_to_human')
      return reply('human')
    }
    if (kind === 'documents' || kind === 'thanks' || kind === 'greet') return reply(kind)
    if (last === 'symptom') return reply('duration')
    reply(kind === 'symptom' ? 'symptom' : 'fallback')
  }

  // A turn from the microphone or keyboard. Danger phrases act at once; everything else waits for Gemini.
  const take = (browserText, audio) => {
    if (!browserText && !audio) return
    if (browserText && checkRedFlags(browserText)) return handle(browserText)
    queue.current = queue.current.then(async () => {
      if (!(await hasGemini())) return latest.current.handle(browserText)
      setBusy(true)
      const ai = await understand({ audio, text: browserText, lang, sos: !!sosId, last: voice.current.text, step: memory.current.step })
      setBusy(false)
      if (!alive.current) return
      if (ai.failed) {
        setError(`Gemini didn't respond (${ai.failed}). ${browserText ? 'Using the browser’s text.' : 'Please say that again or type it.'}`)
        return latest.current.handle(browserText)
      }
      latest.current.handle(ai.transcript || browserText, ai)
    }).catch(() => setBusy(false))
  }
  latest.current = { handle, take }

  // Words heard while Sahayak is talking are either its own voice (ignore) or the caller cutting in.
  const heard = (text, final) => {
    const v = voice.current
    const recent = v.speaking || Date.now() - v.endedAt < 1000
    if (recent && isEcho(text, v.text)) return false
    if (v.speaking) {
      const cutIn = text.trim().includes(' ') || yesOrNo(text) || /stop|wait|ruko|रुको|रुकिए|बस/i.test(text) || checkRedFlags(text)
      if (!cutIn && !final) return false
      quiet()
    }
    return true
  }

  const startMic = (record = gemini) => {
    setError('')
    listener.current = createListener(lang, {
      record,
      onPartial: (t) => setPartial(t && heard(t, false) ? t : ''),
      onTurn: (t, audio) => { if (!t || heard(t, true)) latest.current.take(t, audio) },
      onError: setError,
      onStop: () => { listener.current = null; setMicOn(false); setPartial('') },
    })
    setMicOn(!!listener.current)
  }

  const tapOrb = () => {
    if (speaking) { quiet(); listener.current?.discard(); if (!micOn) startMic(); return }
    if (micOn) return listener.current?.stop()
    startMic()
    if (!memory.current.greeted && turns.length === 1) { memory.current.greeted = true; play('greet') }
  }

  const changeLang = (k) => {
    quiet()
    const wasOn = micOn
    listener.current?.cancel()
    setLang(k)
    if (wasOn) memory.current.reopen = true
  }
  useEffect(() => { if (memory.current.reopen) { memory.current.reopen = false; startMic() } }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const alive = useRef(true)
  const autoMic = useRef(false)
  // An SOS call opens the microphone by itself, once we know whether Gemini is there.
  useEffect(() => {
    if (!autoStart) return
    const t = setTimeout(async () => { const g = await hasGemini(); if (!alive.current) return; play('sos'); autoMic.current = g; if (g) setGemini(true); startMic(g) }, 300)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    alive.current = true
    const id = callId.current
    return () => {
      alive.current = false; listener.current?.cancel(); stopSpeaking()
      update((s) => ({ ...s, calls: s.calls.map((c) => c.id === id && c.status === 'live' ? { ...c, status: 'ended' } : c) }))
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (ask && asked.current !== ask.id) { asked.current = ask.id; setTurns((t) => [...t, { who: 'you', text: ask.q }]); if (ask.clip) reply(ask.clip); else answer(ask.text) }
  }, [ask]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }) }, [turns, partial])

  const state = speaking ? (micOn ? 'Speaking. Just talk to interrupt' : 'Speaking. Tap to interrupt') : busy ? 'Understanding' : micOn ? 'Listening' : 'Tap to talk'

  return (
    <section className="call panel" aria-label="Talk to Sahayak">
      <div className="seg small" aria-label="Language">
        {Object.entries(LANGS).map(([k, v]) => <button key={k} type="button" aria-pressed={lang === k} onClick={() => changeLang(k)}>{v.label}</button>)}
      </div>
      <button type="button" className={`orb ${speaking ? 'speaking' : micOn ? 'listening' : ''}`} onClick={tapOrb} aria-label={micOn && !speaking ? 'Turn microphone off' : 'Talk to Sahayak'}>
        <Bot />
        <i>{micOn ? <Square size={18} /> : <Mic size={20} />}</i>
      </button>
      <p className="state" aria-live="polite">{state}</p>
      <small>{gemini ? 'Transcribed by Gemini' : 'Transcribed by your browser'}</small>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="captions" ref={log} aria-live="polite">
        {turns.map((t, i) => <p key={i} className={t.who}>{t.text || textOf(t.id, lang)}</p>)}
        {partial && <p className="you partial">{partial}</p>}
      </div>
      {pending && (
        <div className="confirm" role="group" aria-label="Please confirm">
          <span><small>{pending.label}</small><b>{pending.value}</b></span>
          <button type="button" className="primary" onClick={() => { quiet(); settle(true) }}><Check size={18} />Confirm</button>
          <button type="button" className="ghost" onClick={() => { quiet(); settle(false) }}>Change</button>
        </div>
      )}
      <div className="chips suggest">
        {step === 'doctor'
          ? DOCTORS.map((d) => <button key={d.id} type="button" onClick={() => take(d.name, null)}>{d.dept}, {d.name}</button>)
          : (sosId ? SOS_TRY : step === 'who' ? WHO_TRY : step === 'confirm' ? CONFIRM_TRY : step === 'name' ? { en: [], hi: [], hg: [] } : TRY)[lang].map((s) => <button key={s} type="button" onClick={() => take(s, null)}>{s}</button>)}
      </div>
      <form className="typebar" onSubmit={(e) => { e.preventDefault(); take(typed.trim(), null); setTyped('') }}>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type here" aria-label="Type a message" />
        <button className="icon solid" aria-label="Send"><Send size={20} /></button>
      </form>
    </section>
  )
}
