import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import crypto from 'node:crypto'
import { z } from 'zod'
import { config } from '../config.js'
import { db, save } from '../db.js'
import { checkPassword, hashPassword, requirePatient, sign } from '../security.js'
import { audit } from '../services/audit.js'
import { findByIdentity, patientByAbha, patientByMobile, patientView, profileOf, registerPatient } from '../services/patients.js'
import { normDept } from '../services/scheduling.js'
import { HttpError, LANG, ah, digits, parse, uid } from '../util.js'

export const router = Router()
const limit = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts, wait a minute' } })

const PROXY = ['Myself', 'Family caregiver', 'NGO volunteer']
const ROLES = ['Doctor', 'Nurse / Triage', 'Reception supervisor', 'Ambulance dispatcher']
const DEPTS = ['General OPD', 'Cardiology', 'Orthopaedics', 'Paediatrics', 'Gynaecology', 'Neurology', 'Dermatology', 'ENT', 'Ophthalmology', 'Emergency']

const patientBase = z.object({
  method: z.enum(['mobile', 'abha']),
  value: z.string().max(40),
  proxy: z.enum(PROXY).default('Myself'),
  consent: z.boolean().refine((v) => v === true, 'Consent is required under the DPDP Act 2023'),
})

function ident(method, raw) {
  let v = digits(raw)
  if (method === 'mobile' && v.length === 12 && v.startsWith('91')) v = v.slice(2)
  if (v.length !== (method === 'mobile' ? 10 : 14)) throw new HttpError(400, method === 'mobile' ? 'Mobile number must be 10 digits' : 'ABHA ID must be 14 digits')
  return v
}

const otps = new Map() // key -> { otp, exp, tries }

router.post('/patient/otp', limit, ah(async (req, res) => {
  const b = parse(patientBase, req.body)
  const value = ident(b.method, b.value)
  const key = `${b.method}:${value}`
  if (config.otpMode === 'demo') return res.json({ sent: true, expiresIn: 300, demo: 'No SMS is sent. Any 6 digits are accepted.' })
  const otp = String(crypto.randomInt(100000, 1000000))
  otps.set(key, { otp, exp: Date.now() + 300000, tries: 0 })
  const text = `Your Sahayak code is ${otp}. It expires in 5 minutes.`
  if (config.smsWebhook && b.method === 'mobile') {
    const r = await fetch(config.smsWebhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: `+91${value}`, text }) }).catch(() => null)
    if (!r?.ok) throw new HttpError(502, 'Could not send the code')
  } else if (!config.isProd) console.log(`[otp] ${key} -> ${otp}`)
  res.json({ sent: true, expiresIn: 300, ...(config.isProd ? {} : { devOtp: otp }) })
}))

function checkOtp(method, value, otp) {
  if (config.otpMode === 'demo') return
  const key = `${method}:${value}`
  const o = otps.get(key)
  if (!o || o.exp < Date.now()) throw new HttpError(401, 'Code expired, request a new one')
  if (++o.tries > 5) { otps.delete(key); throw new HttpError(429, 'Too many wrong codes') }
  if (!crypto.timingSafeEqual(Buffer.from(o.otp), Buffer.from(otp))) throw new HttpError(401, 'Wrong code')
  otps.delete(key)
}

function signInPatient(res, patient, proxy, extra = {}) {
  db().consents.push({ id: uid(), patientId: patient.id, proxy, purpose: 'visit', version: 'dpdp-2023-v1', givenAt: new Date().toISOString(), withdrawnAt: null })
  audit(patient.name, `Signed in (${proxy}), consent given`, patient.name)
  save()
  const token = sign({ sub: patient.id, kind: 'patient', proxy })
  res.json({ token, session: { kind: 'patient', name: patient.name, role: proxy, abha: !!patient.abha, ...extra }, patient: patientView(patient), profile: profileOf(patient) })
}

const text = (max) => z.string().trim().max(max)
const list = z.array(text(80).min(1)).max(20).default([])
const phone = z.string().regex(/^\d{10}$/, 'Phone must be 10 digits')

router.post('/patient/register', limit, ah(async (req, res) => {
  const b = parse(z.object({
    value: phone,
    otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
    proxy: z.enum(PROXY).default('Myself'),
    consent: z.boolean().refine((v) => v === true, 'Consent is required under the DPDP Act 2023'),
    name: text(80).min(2),
    dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(d) <= new Date() && d > '1900', 'Enter a valid date of birth'),
    gender: z.enum(['female', 'male', 'other', 'unknown']),
    language: LANG.default('en'),
    emergencyContact: z.object({ name: text(80).min(2), phone }),
    bloodGroup: text(3).default(''),
    address: text(200).default(''),
    abha: z.string().regex(/^(\d{14})?$/, 'ABHA ID must be 14 digits').default(''),
    conditions: list,
    allergies: list,
    medications: list,
  }), req.body)
  if (findByIdentity('mobile', b.value)) throw new HttpError(409, 'This number already has an account. Sign in instead.')
  if (b.abha && findByIdentity('abha', b.abha)) throw new HttpError(409, 'This ABHA ID already has an account.')
  checkOtp('mobile', b.value, b.otp)
  const patient = registerPatient({ ...b, mobile: b.value })
  audit(patient.name, 'Created an account', patient.name)
  signInPatient(res, patient, b.proxy)
}))

router.post('/patient/verify', limit, ah(async (req, res) => {
  const b = parse(patientBase.extend({ otp: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'), name: z.string().min(1).max(80).optional(), existingOnly: z.boolean().optional() }), req.body)
  const value = ident(b.method, b.value)
  // The website asks for existing accounts only, so first-time users are sent to sign up.
  if (b.existingOnly && !findByIdentity(b.method, value)) throw new HttpError(404, 'No account with these details. Create one first.')
  checkOtp(b.method, value, b.otp)
  const name = b.name?.trim() || (config.otpMode === 'demo' ? 'Asha Verma' : 'Patient')
  let patient, hydrated = false
  if (b.method === 'mobile') patient = patientByMobile(value, name)
  else ({ patient, hydrated } = patientByAbha(value, name))

  signInPatient(res, patient, b.proxy, { hydrated })
}))

const fails = new Map() // staffId -> { n, until }

router.post('/staff/login', limit, ah(async (req, res) => {
  const b = parse(z.object({
    id: z.string().min(3).max(80),
    password: z.string().min(4).max(100),
    role: z.enum(ROLES).default('Doctor'),
    dept: z.enum(DEPTS).default('General OPD'),
    hprId: z.string().max(40).optional(),
  }), req.body)
  const id = b.id.trim().toLowerCase()
  const f = fails.get(id)
  if (f && f.n >= 5 && f.until > Date.now()) throw new HttpError(429, 'Too many failed sign-ins. Try again in a few minutes.')

  let s = db().staff.find((x) => x.staffId === id || x.staffId.split('@')[0] === id)
  if (!s) {
    if (!config.staffOpenSignup) throw new HttpError(401, 'Unknown staff ID. Ask an administrator for an account.')
    if (b.password.length < (config.isProd ? 8 : 4)) throw new HttpError(400, 'Password too short')
    s = { id: `s_${uid(8)}`, staffId: id, name: id.split('@')[0], role: b.role, dept: normDept(b.dept), deptLabel: b.dept, passwordHash: hashPassword(b.password), duty: true, createdAt: new Date().toISOString() }
    db().staff.push(s)
    audit('System', `Staff account created (${s.role})`, s.name)
  } else if (!checkPassword(b.password, s.passwordHash)) {
    fails.set(id, { n: (f?.n || 0) + 1, until: Date.now() + 600000 })
    audit('System', 'Failed staff sign-in', s.name, false)
    throw new HttpError(401, 'Wrong ID or password')
  }
  fails.delete(id)
  if (b.hprId) s.hprId = b.hprId.trim()
  audit(s.name, `Signed in (${s.role})`, 'Own record')
  save()
  // The role comes from the account, never from the sign-in form.
  res.json({ token: sign({ sub: s.id, kind: 'staff', role: s.role }, '10h'), session: { kind: 'staff', name: s.name, role: `${s.role}, ${s.deptLabel}`, job: s.role, duty: s.duty, hprId: s.hprId || null } })
}))

router.get('/me', (req, res) => {
  if (req.patient) return res.json({ kind: 'patient', ...patientView(req.patient), proxy: req.proxy })
  if (req.staff) return res.json({ kind: 'staff', name: req.staff.name, role: req.staff.role, dept: req.staff.dept, duty: req.staff.duty })
  res.status(401).json({ error: 'Not signed in' })
})

export { requirePatient }
