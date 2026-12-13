import { useState } from 'react'
import { useStore } from '../store.jsx'
import PatientCall from './PatientCall.jsx'
import { preparation } from '../lib/triage.js'

export default function Sos({ sosId, onClose }) {
  const { state } = useStore()
  const [lang, setLang] = useState('hg')
  const a = state.sos.find((x) => x.id === sosId)
  if (!a) return null
  const plan = a.cats && preparation(a.cats)
  return (
    <div className="sos-screen">
      <section className="sos-status" aria-live="polite">
        <h1>{a.unit ? `${a.unit} is ${a.eta} minutes away` : 'Finding the nearest ambulance'}</h1>
        <p>{!a.unit ? 'Keep this screen open.' : a.gps ? `${a.km} km from your location (${a.gps}).` : 'Location not shared. Tell Sahayak your address.'}</p>
        {plan ? (
          <div className={`prep-status ${a.ready ? 'ready' : ''}`}>
            <h2>{a.ready ? 'The hospital is preparing' : 'Alert sent to the hospital'}</h2>
            <ul>{plan.prep.map((p) => <li key={p}>{p}</li>)}</ul>
            {!a.ready && <small>Waiting for the desk to confirm.</small>}
          </div>
        ) : <p>Say what the problem is, so the hospital can get ready.</p>}
        <p className="simulated">This dispatch is simulated. For a real emergency, <a href="tel:108">call 108 now</a>.</p>
        <button type="button" className="ghost" onClick={onClose}>Close</button>
      </section>
      <PatientCall who={a.who} lang={lang} setLang={setLang} sosId={sosId} autoStart />
    </div>
  )
}
