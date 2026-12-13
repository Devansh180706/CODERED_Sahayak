// Speech in and out with no API keys.
// Out: recordings in assets/voice (made by tools/make_voice.py). In: the browser's own recogniser, kept open.
import PHRASES from './phrases.json'
import { createRecorder } from './recorder.js'

const CLIPS = import.meta.glob('../assets/voice/*.mp3', { eager: true, query: '?url', import: 'default' })
const voiceLang = (lang) => (lang === 'en' ? 'en' : 'hi')
export const textOf = (id, lang) => [id].flat().map((k) => PHRASES[k][lang]).join(' ')
export const spokenOf = (id, lang) => [id].flat().map((k) => PHRASES[k][voiceLang(lang)]).join(' ')

let audio
export function stopSpeaking() {
  if (audio) { audio.onended = audio.onerror = null; audio.pause(); audio = null }
  window.speechSynthesis?.cancel()
}

// Speaks a free-text answer with the device's best voice.
export function speakText(text, lang, onDone = () => {}) {
  stopSpeaking()
  if (!window.speechSynthesis) return onDone()
  const u = new SpeechSynthesisUtterance(text)
  u.lang = lang === 'en' ? 'en-IN' : 'hi-IN'
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith(voiceLang(lang)))
  u.voice = voices.find((v) => /natural|neural|premium|enhanced/i.test(v.name)) || voices.find((v) => /google/i.test(v.name)) || null
  u.onend = onDone
  window.speechSynthesis.speak(u)
}

// `id` may be a list of lines, played one after another.
export function speak(id, lang, onDone = () => {}) {
  if (Array.isArray(id)) {
    const [first, ...rest] = id
    return speak(first, lang, rest.length ? () => speak(rest, lang, onDone) : onDone)
  }
  stopSpeaking()
  const backup = () => speakText(spokenOf(id, lang), lang, onDone) // only if a recording can't play
  const src = CLIPS[`../assets/voice/${voiceLang(lang)}-${id}.mp3`]
  if (!src) return backup()
  const clip = new Audio(src)
  audio = clip
  clip.onended = onDone
  clip.play().catch(() => { if (audio === clip) backup() })
}

const FATAL = {
  'not-allowed': 'Microphone is blocked. Allow it in your browser, or type below.',
  'service-not-allowed': "This browser won't allow voice input here. Open the site in Google Chrome.",
  'audio-capture': 'No microphone found.',
  'language-not-supported': "This browser can't transcribe that language. Try Google Chrome.",
  network: "Can't reach the browser's speech service. Check the internet, use Google Chrome, or type below.",
}

// Keeps the microphone open. The browser gives live captions; with `record`, each turn also carries its
// audio for Gemini, and the recorder can end a turn on its own where the browser can't transcribe.
export function createListener(lang, { record, onPartial, onTurn, onError, onStop }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!SR && !record) { onError('Voice input needs Google Chrome. You can type below.'); onStop(); return null }
  let active = true, rec = null, tape = null, captions = !!SR, kept = '', current = '', pause, idle, restart, failures = 0

  const join = () => `${kept} ${current}`.trim()
  const clear = () => { clearTimeout(pause); kept = ''; current = '' }
  const fresh = () => { if (rec) { rec.onresult = null; rec.abort() } }
  const stop = () => {
    if (!active) return
    active = false
    ;[pause, idle, restart].forEach(clearTimeout)
    fresh(); tape?.close(); onPartial(''); onStop()
  }
  const commit = () => {
    const text = join()
    const audio = tape?.take() || null
    clear(); onPartial('')
    fresh() // start the next sentence with an empty buffer
    if (text || audio) { armIdle(); onTurn(text, audio) }
  }
  const armIdle = () => { clearTimeout(idle); idle = setTimeout(stop, 60000) }
  const giveUp = (message) => {
    if (record && tape) { captions = false; return } // Gemini can still transcribe without captions
    onError(message); stop()
  }

  const begin = () => {
    if (!active || !captions) return
    rec = new SR()
    rec.lang = lang === 'en' ? 'en-IN' : 'hi-IN'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      let text = '', unfinished = false
      for (const r of e.results) { text += r[0].transcript; if (!r.isFinal) unfinished = true }
      current = text.trim()
      failures = 0
      armIdle(); onPartial(join())
      clearTimeout(pause)
      // Wait longer while the recogniser is still unsure, so sentences aren't cut in half.
      pause = setTimeout(commit, unfinished ? 1800 : 1000)
    }
    rec.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      if (e.error === 'network' && ++failures < 3) return
      giveUp(FATAL[e.error] || `Voice input failed (${e.error}). You can type below.`)
    }
    // Browsers end recognition on their own now and then: carry the words over and reopen.
    rec.onend = () => { if (!active) return; kept = join(); current = ''; restart = setTimeout(begin, 150) }
    try { rec.start() } catch { restart = setTimeout(begin, 400) }
  }

  if (record) {
    createRecorder({ onPause: () => { if (!join()) commit() } })
      .then((t) => { if (active) tape = t; else t.close() })
      .catch(() => { if (!captions) { onError(FATAL['not-allowed']); stop() } })
  }
  begin(); armIdle()
  return {
    stop: () => { if (join() || tape) commit(); stop() },
    cancel: () => { clear(); stop() },
    discard: () => { clear(); onPartial(''); tape?.reset(); fresh() },
    // Without captions there is no way to tell Sahayak's voice from the caller's, so stop recording while it talks.
    mute: (on) => tape?.mute(on && !captions),
  }
}

const words = (t) => t.toLowerCase().replace(/[.,!?।'’"-]/g, ' ').split(/\s+/).filter(Boolean)

// True when the microphone is hearing Sahayak's own voice from the speakers. A short answer such as
// "कर दो" shares words with the question, so only an exact run of its words counts as an echo.
export function isEcho(heard, spoken) {
  const said = words(spoken)
  const got = words(heard)
  if (!got.length) return false
  if (` ${said.join(' ')} `.includes(` ${got.join(' ')} `)) return true
  return got.length >= 4 && got.filter((w) => said.includes(w)).length / got.length >= 0.75
}
