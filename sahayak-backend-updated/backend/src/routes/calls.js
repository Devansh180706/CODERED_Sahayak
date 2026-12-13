import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { config } from '../config.js'
import { findOpenSos } from '../services/dispatch.js'
import { endCall, findCall, handleTurn, callView, ownsCall } from '../services/calls.js'
import { HttpError, LANG, ah, parse } from '../util.js'

export const router = Router()
const limit = rateLimit({ windowMs: 60000, limit: config.aiRateLimitPerMin, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests, slow down' } })

// A call belongs to a signed-in patient or to a live SOS (by id). Nobody else can spend the AI keys.
function principal(req) {
  const sos = findOpenSos(req.get('x-sos-id') || req.body?.sosId)
  if (!req.patient && !sos) throw new HttpError(401, 'Sign in as a patient, or raise an SOS, to talk to Sahayak')
  return { patient: req.patient || null, sos }
}

const ID = /^[A-Za-z0-9_-]{4,40}$/

// One conversational turn. The website sends what the caller said (typed or transcribed by /api/stt)
// and gets back what Sahayak says (speak it with /api/tts), plus everything that changed.
router.post('/:id/turn', limit, ah(async (req, res) => {
  if (!ID.test(req.params.id)) throw new HttpError(400, 'Bad call id')
  const b = parse(z.object({ text: z.string().trim().min(1).max(1000), lang: LANG.default('en'), sosId: z.string().optional() }), req.body)
  const who = principal(req)
  const existing = findCall(req.params.id)
  if (existing && !ownsCall(existing, who)) throw new HttpError(403, 'This call belongs to someone else')
  res.json(await handleTurn({ callId: req.params.id, text: b.text, lang: b.lang, ...who }))
}))

router.post('/:id/end', ah(async (req, res) => {
  const c = findCall(req.params.id)
  if (!c) return res.json({ ok: true })
  if (!ownsCall(c, principal(req))) throw new HttpError(403, 'This call belongs to someone else')
  endCall(c)
  res.json({ ok: true })
}))

router.get('/:id', ah(async (req, res) => {
  const c = findCall(req.params.id)
  if (!c) throw new HttpError(404, 'Call not found')
  if (!ownsCall(c, principal(req))) throw new HttpError(403, 'This call belongs to someone else')
  res.json(callView(c))
}))
