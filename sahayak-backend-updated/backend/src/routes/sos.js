import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { z } from 'zod'
import { appendNote, createSos, dispatch, findOpenSos, sosView } from '../services/dispatch.js'
import { db } from '../db.js'
import { HttpError, ah, parse } from '../util.js'

export const router = Router()
const limit = rateLimit({ windowMs: 60000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many SOS requests from this device' } })

const loc = z.object({ lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), unavailable: z.boolean().optional() })

// No login: the caller holds a button for 1.5 s. The returned id is the caller's capability for this alert.
router.post('/', limit, ah(async (req, res) => {
  const b = parse(loc.extend({ who: z.string().max(80).optional() }), req.body)
  const s = createSos({ who: req.patient?.name || b.who || 'Unknown caller', patientId: req.patient?.id })
  if ((b.lat != null && b.lng != null) || b.unavailable) dispatch(s, b.lat ?? null, b.lng ?? null)
  res.status(201).json(sosView(s))
}))

router.post('/:id/location', ah(async (req, res) => {
  const s = db().sos.find((x) => x.id === req.params.id)
  if (!s) throw new HttpError(404, 'SOS not found')
  const b = parse(loc, req.body)
  if (s.status === 'Locating') dispatch(s, b.lat ?? null, b.lng ?? null)
  res.json(sosView(s))
}))

router.get('/:id', ah(async (req, res) => {
  const s = db().sos.find((x) => x.id === req.params.id)
  if (!s) throw new HttpError(404, 'SOS not found')
  res.json(sosView(s))
}))

router.post('/:id/note', ah(async (req, res) => {
  const s = findOpenSos(req.params.id)
  if (!s) throw new HttpError(404, 'SOS not found or closed')
  appendNote(s, parse(z.object({ text: z.string().min(1).max(500) }), req.body).text)
  res.json(sosView(s))
}))
