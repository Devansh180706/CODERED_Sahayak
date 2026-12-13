import { config } from '../config.js'
import { db, save } from '../db.js'
import { publish } from '../events.js'
import { fmtTime } from '../time.js'
import { uid } from '../util.js'
import { audit } from './audit.js'
import { bookAppointment, normDept } from './scheduling.js'

// Called whenever a booked slot is freed. The next person waiting for that department is offered it.
export function onSlotFreed(appt) {
  const i = db().waitRequests.findIndex((r) => r.dept === appt.dept)
  if (i < 0) return null
  const [r] = db().waitRequests.splice(i, 1)
  const item = { id: uid(), slot: `${fmtTime(new Date(appt.startsAt))}, ${appt.dept}`, dept: appt.dept, startsAt: appt.startsAt, who: r.name, patientId: r.patientId, state: 'Waiting for approval' }
  db().waitlist.unshift(item)
  save()
  publish('waitlist:update', item, { staff: true })
  return item
}

export const script = (item) =>
  `Namaste ${item.who.split(' ')[0]}, this is Sahayak from ${config.hospital.name}. A ${item.dept} slot at ${fmtTime(new Date(item.startsAt))} has just opened up. Would you like it? Say yes to confirm, or no to stay on the waitlist.`

const setState = (item, state) => { item.state = state; save(); publish('waitlist:update', item, { staff: true }) }

// Staff approve -> Sahayak places the outbound call. There is no telephony provider in a hackathon
// build, so the call is simulated; set OUTBOUND_CALL_WEBHOOK to hand the script to a real dialler.
export function approve(item, staff) {
  item.script = script(item)
  setState(item, 'Call queued (simulated)')
  audit(staff.name, 'Approved refill call', item.who)
  if (config.outboundWebhook) {
    fetch(config.outboundWebhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ waitlistId: item.id, who: item.who, script: item.script }) }).catch((e) => console.error('outbound webhook failed:', e.message))
  }
  const t1 = setTimeout(() => setState(item, 'Calling (simulated)'), config.outboundSimMs)
  const t2 = setTimeout(() => {
    const p = db().patients.find((x) => x.id === item.patientId)
    const r = p ? bookAppointment({ patient: p, dept: normDept(item.dept), startsAt: item.startsAt, actor: 'Sahayak (outbound)' }) : { ok: false }
    setState(item, r.ok ? 'Accepted, slot filled' : 'Slot no longer available')
  }, config.outboundSimMs * 2)
  t1.unref?.(); t2.unref?.()
  return item
}

export function reject(item, staff) {
  setState(item, 'Dismissed')
  audit(staff.name, 'Dismissed refill call', item.who)
  return item
}
