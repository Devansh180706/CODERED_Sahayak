import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import { config } from './config.js'
import { db } from './db.js'
import { HttpError } from './util.js'

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16)
  return `${salt.toString('hex')}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`
}
export function checkPassword(pw, stored) {
  const [s, h] = String(stored || '').split(':')
  if (!s || !h) return false
  const calc = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 32)
  const want = Buffer.from(h, 'hex')
  return calc.length === want.length && crypto.timingSafeEqual(calc, want)
}

const secret = () => {
  if (config.jwtSecret) return config.jwtSecret
  if (config.isProd) throw new Error('JWT_SECRET must be set in production')
  return db().meta.jwtSecret
}
export const sign = (claims, expiresIn = '12h') => jwt.sign(claims, secret(), { expiresIn })
export const verify = (t) => { try { return jwt.verify(t, secret()) } catch { return null } }

export function tokenFrom(req, { allowQuery = false } = {}) {
  const h = req.headers.authorization || ''
  if (h.startsWith('Bearer ')) return h.slice(7)
  return allowQuery && typeof req.query.token === 'string' ? req.query.token : null
}

// Attaches req.patient / req.staff when a valid token is present. Never rejects.
export function optionalAuth(req, _res, next) {
  const c = verify(tokenFrom(req) || '')
  if (c?.kind === 'patient') {
    const p = db().patients.find((x) => x.id === c.sub && !x.erased)
    if (p) { req.patient = p; req.proxy = c.proxy }
  } else if (c?.kind === 'staff') {
    const s = db().staff.find((x) => x.id === c.sub)
    if (s) req.staff = s
  }
  next()
}

export function requirePatient(req, _res, next) {
  if (!req.patient) return next(new HttpError(401, 'Sign in as a patient first'))
  next()
}
export const requireStaff = (...roles) => (req, _res, next) => {
  if (!req.staff) return next(new HttpError(401, 'Staff sign-in required'))
  if (roles.length && !roles.includes(req.staff.role)) return next(new HttpError(403, `This action needs one of: ${roles.join(', ')}`))
  next()
}
