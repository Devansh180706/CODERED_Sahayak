import { useState } from 'react'
import { Bell, X } from 'lucide-react'
import JourneyTracker from '../components/JourneyTracker.jsx'
import PatientCall from './PatientCall.jsx'
import Report from './Report.jsx'
import SosButton from './SosButton.jsx'
import { useStore } from '../store.jsx'

export default function PatientPortal({ session, onSos }) {
  const { state, update } = useStore()
  const pid = session.id
  const [tab, setTab] = useState('talk')
  const me = state.patients.find((p) => (p.mobile || p.abha) === session.id)
  const [lang, setLang] = useState(me?.language || 'en')
  const [ask, setAsk] = useState(null)
  const a = state.appointment
  const notices = state.notices.filter((n) => n.patientId === pid && !n.read)
  const mine = state.queue.find((q) => q.patientId === pid)
  const place = mine ? state.queue.filter((q) => (q.status || 'Waiting') === 'Waiting' && q.token <= mine.token).length : null
  const dismiss = () => update((s) => ({ ...s, notices: s.notices.map((n) => n.patientId === pid ? { ...n, read: true } : n) }))
  const open = (k) => { setTab(k); if (k === 'reports') dismiss() }

  return (
    <div className="patient">
      <div className="greet">
        <h1>Namaste, {session.name.split(' ')[0]}</h1>
        <SosButton onSos={onSos} who={session.name} className="compact" />
      </div>
      {notices.length > 0 && (
        <div className="notice" role="status" aria-live="polite">
          <Bell size={20} /><div>{notices.slice(0, 3).map((n) => <p key={n.id}><b>{n.text}</b> <small>{n.at}</small></p>)}</div>
          <button type="button" className="link" onClick={() => open('reports')}>View</button>
          <button type="button" className="icon" aria-label="Dismiss" onClick={dismiss}><X size={18} /></button>
        </div>
      )}
      <JourneyTracker stage={state.stage} />
      <nav className="tabs">
        {[['talk', 'Talk to Sahayak'], ['reports', 'Reports and bills']].map(([k, l]) => (
          <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => open(k)}>{l}{k === 'reports' && notices.length > 0 && <i className="dot">{notices.length}</i>}</button>
        ))}
      </nav>

      {/* The call stays mounted so the conversation survives switching tabs. */}
      <div className="cols" hidden={tab !== 'talk'}>
        <PatientCall who={session.name} lang={lang} setLang={setLang} ask={ask} />
        <aside>
          {a ? (
            <div className="panel appt">
              <p className="big">{a.time}</p>
              <h2>{a.doctor}</h2>
              {a.patient && a.patient !== session.name && <p><b>For {a.patient}</b></p>}
              <p>{a.dept}, {a.day || 'today'}</p>
              <p className="prep">Bring your last prescription and any old reports.</p>
              {state.stage < 6 && place > 0 && <div className="queue"><b>{place}</b><span>your place in the queue<br />about {place * 10} minutes</span></div>}
              {mine?.status === 'In consultation' && <p className="tag ok">The doctor is ready for you</p>}
              {state.stage < 5
                ? <button type="button" className="primary" onClick={() => update((s) => ({ ...s, stage: 5 }))}>I have reached the hospital</button>
                : <p className="tag ok">Checked in</p>}
            </div>
          ) : (
            <div className="panel empty">
              <h2>No visit booked yet</h2>
              <p>Say “book appointment” and Sahayak will find the next free slot.</p>
            </div>
          )}
          {me && (
            <div className="panel health">
              <h2>Your health details</h2>
              <p>Conditions: {me.conditions?.join(', ') || 'none added'}</p>
              <p>Allergies: {me.allergies?.join(', ') || 'none added'}</p>
              {me.bloodGroup && <p>Blood group: {me.bloodGroup}</p>}
              {me.emergencyContact && <p>Emergency contact: {me.emergencyContact.name}, {me.emergencyContact.phone}</p>}
            </div>
          )}
        </aside>
      </div>
      {tab === 'reports' && <Report who={session.name} patientId={pid} onExplain={(q) => { setAsk(q); setTab('talk') }} />}
    </div>
  )
}
