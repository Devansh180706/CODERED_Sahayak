import { config } from '../config.js'
import { db, save } from '../db.js'
import { publish } from '../events.js'
import { haversineKm } from '../geo.js'
import { clockLabel } from '../time.js'
import { uid } from '../util.js'
import { audit } from './audit.js'

const view = (s) => ({ id: s.id, at: s.at, ts: s.ts, who: s.who, gps: s.gps, lat: s.lat, lng: s.lng, unit: s.unit, km: s.km, eta: s.eta, note: s.note, triage: s.triage || '', status: s.status, callId: s.callId || null })
export const sosView = view
export const openSos = () => db().sos.filter((s) => s.status !== 'Closed')

function broadcast(s) {
  publish('sos:update', view(s), { staff: true })
  publish('sos:update', view(s), { sosId: s.id })
}

export function createSos({ who = 'Unknown caller', patientId = null }) {
  const s = { id: uid(10), at: clockLabel(), ts: new Date().toISOString(), who, patientId, gps: null, lat: null, lng: null, unit: null, km: null, eta: null, note: '', status: 'Locating' }
  db().sos.unshift(s)
  audit(who, 'Raised SOS', 'Location requested')
  save()
  broadcast(s)
  return s
}

// Nearest available unit within the radius wins. Without GPS the caller is treated as being at the
// hospital's catchment centre, like the original front-end demo.
export function dispatch(s, lat, lng) {
  if (lat != null && lng != null) { s.lat = lat; s.lng = lng; s.gps = `${lat.toFixed(4)}, ${lng.toFixed(4)}` }
  const cands = db().fleet
    .filter((u) => u.status === 'available')
    .map((u) => ({ u, km: lat == null || config.fleetRelative ? u.baseKm : Math.round(haversineKm(lat, lng, u.lat, u.lng) * 10) / 10 }))
    .filter((c) => c.km <= config.sosRadiusKm)
    .sort((a, b) => a.km - b.km)
  const best = cands[0]
  if (best) {
    best.u.status = 'dispatched'
    Object.assign(s, { unit: best.u.unit, km: best.km, eta: Math.ceil(best.km * 3), status: 'Assigned' })
    audit('Sahayak', `Dispatched ${best.u.unit}`, s.who)
  } else {
    s.status = 'No unit within range'
    audit('Sahayak', `No ambulance within ${config.sosRadiusKm} km, dispatcher alerted`, s.who, false)
  }
  save()
  broadcast(s)
  return s
}

export function setSosStatus(s, status) {
  const prev = s.status
  s.status = status
  if (status === 'Closed' && s.unit) {
    const u = db().fleet.find((x) => x.unit === s.unit)
    if (u) u.status = 'available'
  }
  save()
  broadcast(s)
  return prev
}

export function appendNote(s, text) {
  s.note = [s.note, text].filter(Boolean).join('. ').slice(-240)
  save()
  broadcast(s)
}

export const fleet = () => db().fleet.map(({ unit, status, baseKm }) => ({ unit, status, baseKm }))

export const touchSos = (s) => { save(); broadcast(s) }

export const findOpenSos = (id) => (id ? db().sos.find((s) => s.id === id && s.status !== 'Closed') : null)
