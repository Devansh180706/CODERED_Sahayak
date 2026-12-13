import { Router } from 'express'
import { db } from '../db.js'
import { addClient } from '../events.js'
import { tokenFrom, verify } from '../security.js'
import { findOpenSos } from '../services/dispatch.js'
import { HttpError } from '../util.js'

export const router = Router()

// Realtime channel (Server-Sent Events). EventSource cannot set headers, so ?token= is accepted here only.
//   staff:    new EventSource('/api/events?token=JWT')   -> every alert, call, queue and audit event
//   patient:  new EventSource('/api/events?token=JWT')   -> their own appointment, journey and call events
//   SOS:      new EventSource('/api/events?sos=ID')      -> only their own alert
router.get('/', (req, res) => {
  const c = verify(tokenFrom(req, { allowQuery: true }) || '')
  if (c?.kind === 'staff' && db().staff.some((s) => s.id === c.sub)) return addClient(req, res, { kind: 'staff' })
  if (c?.kind === 'patient' && db().patients.some((p) => p.id === c.sub && !p.erased)) return addClient(req, res, { kind: 'patient', patientId: c.sub })
  const sos = findOpenSos(typeof req.query.sos === 'string' ? req.query.sos : '')
  if (sos) return addClient(req, res, { kind: 'sos', sosId: sos.id })
  throw new HttpError(401, 'Provide ?token= or ?sos=')
})
