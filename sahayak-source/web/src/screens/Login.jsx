import { useState } from 'react'
import SosButton from './SosButton.jsx'
import logo from '../assets/logo.png'
import { useStore } from '../store.jsx'
import SignUp from './SignUp.jsx'
import { requestOtp, signIn } from '../lib/account.js'

const PROXY = ['Myself', 'Family caregiver', 'NGO volunteer']
const ROLES = ['Doctor', 'Nurse / Triage', 'Reception supervisor', 'Ambulance dispatcher']
const DEPTS = ['General OPD', 'Cardiology', 'Orthopaedics', 'Paediatrics', 'Gynaecology', 'Neurology', 'Dermatology', 'ENT', 'Ophthalmology', 'Emergency']
const digits = (v, n) => v.replace(/\D/g, '').slice(0, n)

export default function Login({ door, setDoor, onSignIn, onSos }) {
  return (
    <div className="landing">
      <section className="hero">
        <img src={logo} alt="Sahayak" className="hero-logo" />
        <h1>Share how you’re feeling. We’ll guide you through.</h1>
        <p>Your voice front desk for hospital visits—securing your queue spot, scheduling appointments, and escalating urgent needs right away.</p>
      </section>

      <section className="entry">
        <SosButton onSos={onSos} />
        <p className="hint">No sign-in needed. Press and hold for a second and a half.</p>

        <div className="panel">
          <div className="seg" role="tablist" aria-label="Who is signing in">
            {[['patient', 'Patient and caregiver'], ['staff', 'Hospital staff']].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={door === k} onClick={() => setDoor(k)}>{l}</button>
            ))}
          </div>
          {door === 'patient' ? <PatientForm onSignIn={onSignIn} /> : <StaffForm onSignIn={onSignIn} />}
        </div>
      </section>
    </div>
  )
}

function PatientForm({ onSignIn }) {
  const { state, update, audit } = useStore()
  const [isNew, setNew] = useState(false)
  const [method, setMethod] = useState('mobile')
  const [proxy, setProxy] = useState(PROXY[0])
  const [value, setValue] = useState('')
  const [otp, setOtp] = useState('')
  const [sent, setSent] = useState(false)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')
  const need = method === 'mobile' ? 10 : 14
  const ready = value.length === need && consent && (!sent || otp.length === 6)

  // Saves the profile to the shared dataset and opens the portal. A different patient starts a fresh journey.
  const enter = (profile, action) => {
    const id = profile.mobile || profile.abha
    update((s) => ({
      ...s,
      patients: [...s.patients.filter((p) => (p.mobile || p.abha) !== id), profile],
      ...(s.activePatient === id ? {} : { activePatient: id, stage: 2, appointment: null }),
    }))
    audit(profile.name, `${action || 'Signed in'} (${proxy}), consent given`, profile.name)
    onSignIn({ kind: 'patient', name: profile.name, role: proxy, id })
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!ready) return
    setError('')
    try {
      if (!sent) { await requestOtp(method, value, proxy); setSent(true) }
      else enter(await signIn(state.patients, { method, value, otp, proxy }))
    } catch (err) { setError(err.message) }
  }
  const swap = () => { setMethod(method === 'mobile' ? 'abha' : 'mobile'); setValue(''); setOtp(''); setSent(false); setError('') }
  const toggle = () => { setNew(!isNew); setSent(false); setOtp(''); setError('') }

  const who = (
    <fieldset className="chips">
      <legend>Who is this visit for?</legend>
      {PROXY.map((p) => (
        <label key={p}><input type="radio" name="proxy" checked={proxy === p} onChange={() => setProxy(p)} /><span>{p}</span></label>
      ))}
    </fieldset>
  )
  const switcher = <button type="button" className="link" onClick={toggle}>{isNew ? 'I already have an account' : 'New here? Create an account'}</button>

  if (isNew) return <div className="stack">{switcher}{who}<SignUp proxy={proxy} mobile={method === 'mobile' ? value : ''} onDone={enter} /></div>

  return (
    <div className="stack">
      <form onSubmit={submit}>
        {who}
        <label className="field">{method === 'mobile' ? 'Mobile number' : 'ABHA ID (14 digits)'}
          <input inputMode="numeric" autoComplete={method === 'mobile' ? 'tel-national' : 'off'} value={value} onChange={(e) => { setValue(digits(e.target.value, need)); setSent(false); setError('') }} placeholder={method === 'mobile' ? '98765 43210' : '00000000000000'} />
        </label>
        {sent && (
          <label className="field">6-digit code
            <input inputMode="numeric" autoFocus value={otp} onChange={(e) => setOtp(digits(e.target.value, 6))} />
            <small>Demo: no SMS is sent. Type any 6 digits.</small>
          </label>
        )}
        <label className="check">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>I agree to the hospital using these details for this visit, under the DPDP Act 2023.</span>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={!ready}>{sent ? 'Sign in' : 'Send code'}</button>
        <button type="button" className="link" onClick={swap}>{method === 'mobile' ? 'Continue with ABHA ID instead' : 'Use mobile number instead'}</button>
      </form>
      {switcher}
    </div>
  )
}

function StaffForm({ onSignIn }) {
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [role, setRole] = useState(ROLES[0])
  const [dept, setDept] = useState(DEPTS[0])
  const ready = id.trim().length > 2 && pw.length > 3
  const submit = (e) => {
    e.preventDefault()
    if (ready) onSignIn({ kind: 'staff', name: id.split('@')[0], role: `${role}, ${dept}`, job: role })
  }
  return (
    <form onSubmit={submit}>
      <label className="field">Staff ID or work email<input autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} /></label>
      <label className="field">Password<input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <small>Demo: any 4 or more characters.</small></label>
      <div className="two">
        <label className="field">Role<select value={role} onChange={(e) => setRole(e.target.value)}>{ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
        <label className="field">Department<select value={dept} onChange={(e) => setDept(e.target.value)}>{DEPTS.map((r) => <option key={r}>{r}</option>)}</select></label>
      </div>
      <label className="field">HPR ID (optional)<input /></label>
      <button className="primary" disabled={!ready}>Sign in</button>
    </form>
  )
}
