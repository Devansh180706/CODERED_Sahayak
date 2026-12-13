import { useState } from 'react'
import { useStore } from '../store.jsx'
import { LANGS } from '../prefs.js'
import { register, requestOtp } from '../lib/account.js'

const BLOOD = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
const digits = (v, n) => v.replace(/\D/g, '').slice(0, n)
const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean)
const today = new Date().toISOString().slice(0, 10)

const EMPTY = { name: '', dob: '', gender: '', mobile: '', language: 'en', ecName: '', ecPhone: '', bloodGroup: '', address: '', abha: '', allergies: '', conditions: '', medications: '' }

export default function SignUp({ proxy, mobile, onDone }) {
  const { state } = useStore()
  const [f, setF] = useState({ ...EMPTY, mobile })
  const [consent, setConsent] = useState(false)
  const [sent, setSent] = useState(false)
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const bind = (k, clean) => ({ value: f[k], onChange: (e) => { setF({ ...f, [k]: clean ? clean(e.target.value) : e.target.value }); setError('') } })
  const num = (n) => (v) => digits(v, n)

  const submit = async (e) => {
    e.preventDefault()
    if (f.mobile.length !== 10 || f.ecPhone.length !== 10) return setError('Both phone numbers need 10 digits.')
    if (f.abha && f.abha.length !== 14) return setError('ABHA ID needs 14 digits, or leave it empty.')
    setBusy(true); setError('')
    try {
      if (!sent) { await requestOtp('mobile', f.mobile, proxy); setSent(true) }
      else {
        const { ecName, ecPhone, allergies, conditions, medications, ...rest } = f
        const profile = await register(state.patients, { ...rest, emergencyContact: { name: ecName.trim(), phone: ecPhone }, allergies: list(allergies), conditions: list(conditions), medications: list(medications), otp, proxy })
        onDone(profile, 'Created an account')
      }
    } catch (err) { setError(err.message) }
    setBusy(false)
  }

  return (
    <form onSubmit={submit}>
      <h3>About the patient</h3>
      <label className="field">Full name<input required minLength={2} autoComplete="name" {...bind('name')} /></label>
      <div className="two">
        <label className="field">Date of birth<input required type="date" min="1900-01-01" max={today} {...bind('dob')} /></label>
        <label className="field">Gender<select required {...bind('gender')}><option value="">Choose</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="unknown">Prefer not to say</option></select></label>
      </div>
      <label className="field">Mobile number<input required inputMode="numeric" autoComplete="tel-national" {...bind('mobile', num(10))} disabled={sent} /></label>
      <label className="field">Preferred language<select {...bind('language')}>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>

      <h3>Emergency contact</h3>
      <div className="two">
        <label className="field">Name<input required minLength={2} {...bind('ecName')} /></label>
        <label className="field">Phone<input required inputMode="numeric" {...bind('ecPhone', num(10))} /></label>
      </div>

      <h3>Health details <small>Optional. Separate several items with commas.</small></h3>
      <div className="two">
        <label className="field">Blood group<select {...bind('bloodGroup')}>{BLOOD.map((b) => <option key={b} value={b}>{b || 'Not sure'}</option>)}</select></label>
        <label className="field">ABHA ID<input inputMode="numeric" {...bind('abha', num(14))} /></label>
      </div>
      <label className="field">Allergies<input maxLength={300} {...bind('allergies')} /></label>
      <label className="field">Long-term conditions<input maxLength={300} {...bind('conditions')} /></label>
      <label className="field">Current medicines<input maxLength={300} {...bind('medications')} /></label>
      <label className="field">Address<input maxLength={200} autoComplete="street-address" {...bind('address')} /></label>

      <label className="check">
        <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>I agree to the hospital storing these details for care, under the DPDP Act 2023.</span>
      </label>
      {sent && (
        <label className="field">6-digit code
          <input required autoFocus inputMode="numeric" pattern="[0-9]{6}" value={otp} onChange={(e) => setOtp(digits(e.target.value, 6))} />
          <small>Demo: no SMS is sent. Type any 6 digits.</small>
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{sent ? 'Create account' : 'Send code'}</button>
    </form>
  )
}
