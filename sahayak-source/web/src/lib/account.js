import { getHealth } from './server.js'

const same = (p, method, value) => p[method] === value

// Calls the Node backend. Returns null when it isn't there, so the demo still works in the browser alone.
async function post(path, body) {
  if (!(await getHealth())) return null
  const r = await fetch(`/api/auth/patient/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await r.json().catch(() => ({}))
  if (r.ok) return data
  if (r.status === 404 && (!data.error || data.error === 'Not found')) return null // older server without accounts
  const err = new Error(data.details?.join('. ') || data.error || 'Something went wrong. Try again.')
  err.status = r.status
  throw err
}

export const requestOtp = (method, value, proxy) => post('otp', { method, value, proxy, consent: true })

export async function signIn(patients, { method, value, otp, proxy }) {
  const server = await post('verify', { method, value, otp, proxy, consent: true, existingOnly: true })
  if (server) return server.profile
  const found = patients.find((p) => same(p, method, value))
  if (found) return found
  throw Object.assign(new Error('No account with these details. Create one first.'), { status: 404 })
}

export async function register(patients, { otp, proxy, ...profile }) {
  const server = await post('register', { ...profile, value: profile.mobile, otp, proxy, consent: true })
  if (server) return server.profile
  if (patients.some((p) => same(p, 'mobile', profile.mobile))) throw new Error('This number already has an account. Sign in instead.')
  return profile
}
