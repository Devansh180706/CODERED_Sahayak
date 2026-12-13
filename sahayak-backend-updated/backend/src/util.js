import crypto from 'node:crypto'
import { z } from 'zod'

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message)
    this.status = status
    this.details = details
  }
}

export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)
export const uid = (n = 8) => crypto.randomUUID().replace(/-/g, '').slice(0, n)

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {})
  if (!r.success) throw new HttpError(400, 'Invalid request', r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`))
  return r.data
}

// Names in the audit log are masked ("R••••• K••••"), as DPDP data minimisation asks.
const GENERIC = new Set(['Own record', 'Location requested', 'System', 'Unknown caller'])
export const maskName = (s) =>
  !s || GENERIC.has(s) || s.includes('•')
    ? s
    : s.split(/\s+/).filter(Boolean).map((w) => w[0] + '•'.repeat(Math.min(Math.max(w.length - 1, 1), 5))).join(' ')

export const LANG = z.enum(['en', 'hi', 'hg'])
export const digits = (s) => String(s ?? '').replace(/\D/g, '')
