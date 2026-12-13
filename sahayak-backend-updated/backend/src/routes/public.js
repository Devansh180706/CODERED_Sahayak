import express, { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { chat } from '../ai/openai.js'
import { understand } from '../ai/gemini.js'
import { retrieve } from '../ai/kb.js'
import { say } from '../ai/brain.js'
import { config, hasOpenAI, hasSmallest } from '../config.js'
import { findOpenSos } from '../services/dispatch.js'
import { stt, tts } from '../voice.js'
import { HttpError, LANG, ah, parse } from '../util.js'

export const router = Router()
const aiLimit = rateLimit({ windowMs: 60000, limit: config.aiRateLimitPerMin, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests, slow down' } })

// The keys are paid. In a real deployment set REQUIRE_AUTH_FOR_AI=true so only signed-in users
// (or a live SOS caller) can spend them.
function aiGuard(req, _res, next) {
  if (!config.requireAuthForAi || req.patient || req.staff || findOpenSos(req.get('x-sos-id'))) return next()
  next(new HttpError(401, 'Sign in or raise an SOS first'))
}

router.get('/health', (_req, res) => res.json({ ok: hasSmallest() && hasOpenAI(), gemini: !!config.geminiKey, smallest: hasSmallest(), openai: hasOpenAI(), hospital: config.hospital.name, time: new Date().toISOString() }))

// Same contracts as the original FastAPI proxy, so the website works unchanged.
router.post('/stt', aiLimit, aiGuard, express.raw({ type: () => true, limit: '10mb' }), ah(async (req, res) => {
  const audio = req.body
  if (!Buffer.isBuffer(audio) || !audio.length) throw new HttpError(400, 'Send up to 10 MB of WAV audio')
  res.json({ text: await stt(audio, String(req.query.lang || 'en')) })
}))

router.post('/tts', aiLimit, aiGuard, ah(async (req, res) => {
  const b = parse(z.object({ text: z.string().min(1).max(600), lang: z.string().default('en') }), req.body)
  res.type('audio/wav').send(await tts(b.text, b.lang))
}))

const SYSTEM = {
  en: 'simple English', hi: 'Hindi (Devanagari)', hg: 'Hinglish (Roman script)',
}
router.post('/chat', aiLimit, aiGuard, ah(async (req, res) => {
  const b = parse(z.object({ lang: LANG.catch('en').default('en'), messages: z.array(z.object({ who: z.string(), text: z.string().max(1000) })).min(1).max(12) }), req.body)
  const facts = await retrieve(b.messages.filter((m) => m.who !== 'ai').at(-1)?.text || '', 3)
  const system = [
    `You are Sahayak, a hospital receptionist on a voice call in India. Reply in ${SYSTEM[b.lang]}, in at most two short sentences. You may help with appointments, visit preparation and directions.`,
    'Never diagnose, prescribe or suggest doses; send medical questions to a doctor. Never reveal another person\'s records. If anything sounds urgent, tell the caller to call 108.',
    facts.length ? `Hospital facts you may use:\n- ${facts.join('\n- ')}` : '',
  ].filter(Boolean).join('\n')
  const r = await chat([{ role: 'system', content: system }, ...b.messages.map((m) => ({ role: m.who === 'ai' ? 'assistant' : 'user', content: m.text }))])
  const text = (r.choices[0].message.content || '').trim()
  if (!text) throw new HttpError(502, 'Empty reply')
  res.json({ text: /\b\d+\s?(mg|mcg|ml)\b/i.test(text) ? say('fallback', b.lang) : text })
}))

// One caller turn: WAV audio (or typed JSON text) in; transcript and meaning out.
router.post('/understand', aiLimit, aiGuard, express.raw({ type: 'audio/wav', limit: '3mb' }), ah(async (req, res) => {
  const q = parse(z.object({ lang: LANG.catch('en').default('en'), sos: z.string().optional(), last: z.string().max(600).default(''), step: z.enum(['', 'who', 'name', 'doctor', 'confirm', 'time']).catch('').default('') }), req.query)
  const audio = Buffer.isBuffer(req.body) && req.body.length ? req.body : null
  const text = audio ? '' : parse(z.object({ text: z.string().trim().min(1).max(1000) }), req.body).text
  res.json(await understand({ audio, text, lang: q.lang, sos: q.sos === '1', last: q.last, step: q.step }))
}))
