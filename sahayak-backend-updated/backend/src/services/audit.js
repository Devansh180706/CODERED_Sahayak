import { db, save } from '../db.js'
import { publish } from '../events.js'
import { clockLabel } from '../time.js'
import { maskName, uid } from '../util.js'

export const publicAudit = (e) => ({ id: e.id, at: e.at, ts: e.ts, actor: e.actor, action: e.action, subject: maskName(e.subject), ok: e.ok })

export function audit(actor, action, subject, ok = true) {
  const e = { id: uid(), at: clockLabel(), ts: new Date().toISOString(), actor, action, subject, ok }
  const list = db().audit
  list.unshift(e)
  if (list.length > 2000) list.length = 2000
  save()
  publish('audit:new', publicAudit(e), { staff: true })
  return e
}
