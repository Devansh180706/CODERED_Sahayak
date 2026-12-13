import { useState } from 'react'
import { useStore } from '../store.jsx'
import Residents from './Residents.jsx'
import Evidence from './Evidence.jsx'
import Drawer from './Drawer.jsx'
import Visits from './Visits.jsx'
import { preparation } from '../lib/triage.js'

export default function Dashboard({ session }) {
  const { state, update, audit, reset } = useStore()
  const [tab, setTab] = useState(session.job === 'Reception supervisor' ? 'calls' : session.job === 'Ambulance dispatcher' ? 'waitlist' : 'roster')
  const [open, setOpen] = useState(null)
  const sos = state.sos.filter((a) => a.status !== 'Closed')
  const handoffs = state.calls.filter((c) => c.escalation && c.status !== 'closed')
  const live = state.calls.filter((c) => c.status === 'live' || c.status === 'escalated')

  const setCall = (id, status) => update((s) => ({ ...s, calls: s.calls.map((c) => c.id === id ? { ...c, status } : c) }))
  const setSos = (id, status) => update((s) => ({ ...s, sos: s.sos.map((a) => a.id === id ? { ...a, status } : a) }))

  return (
    <div className="staff">
      <div className="greet">
        <h1>Today’s desk</h1>
        <button type="button" role="switch" aria-checked={state.duty} className="duty"
          onClick={() => { update((s) => ({ ...s, duty: !s.duty })); audit(session.name, state.duty ? 'Marked busy' : 'Marked available', 'Own record') }}>
          <i />{state.duty ? 'On duty, taking patients' : 'Busy or in surgery'}
        </button>
      </div>

      <section className="alerts" aria-label="Urgent" aria-live="polite">
        {!sos.length && !handoffs.length && <p className="quiet">No urgent alerts. SOS requests and red-flag calls appear here first.</p>}
        {sos.map((a) => (
          <article key={a.id} className="alert">
            <h2>SOS from {a.who}</h2>
            <dl>
              <div><dt>Raised</dt><dd>{a.at}</dd></div>
              <div><dt>Location</dt><dd>{a.gps || 'Not shared'}</dd></div>
              <div><dt>Unit</dt><dd>{a.unit ? `${a.unit}, ${a.km} km` : 'Assigning'}</dd></div>
              <div><dt>ETA</dt><dd>{a.eta ? `${a.eta} min` : '—'}</dd></div>
            </dl>
            <p>{a.note ? `Caller said: “${a.note}”` : 'Problem not described yet. Keep an emergency bed on standby.'}</p>
            {a.cats && (
              <div className="prepare">
                <h3>Prepare now: {preparation(a.cats).labels.join(', ')}</h3>
                <ul>{preparation(a.cats).prep.map((p) => <li key={p}>{p}</li>)}</ul>
                <small>Suggested from the caller’s words. A clinician decides.</small>
              </div>
            )}
            {state.patients.filter((p) => p.name === a.who).map((p) => (
              <p key={p.name}><b>On record:</b> {p.conditions?.join(', ') || 'no conditions'}. Allergies: {p.allergies?.join(', ') || 'none added'}.{p.bloodGroup ? ` Blood group ${p.bloodGroup}.` : ''}</p>
            ))}
            <div className="actions">
              <span className="tag">{a.status}</span>
              {a.cats && (a.ready
                ? <span className="tag ok">Preparation confirmed</span>
                : <button type="button" className="primary urgent" onClick={() => { update((s) => ({ ...s, sos: s.sos.map((x) => x.id === a.id ? { ...x, ready: true } : x) })); audit(session.name, 'Confirmed emergency preparation', a.who) }}>Confirm we are preparing</button>)}
              <button type="button" className="ghost" onClick={() => { setSos(a.id, 'Closed'); audit(session.name, 'Closed SOS', a.who) }}>Close alert</button>
            </div>
          </article>
        ))}
        {handoffs.map((c) => (
          <article key={c.id} className="alert">
            <h2>{c.escalation.rule}: {c.who}</h2>
            <dl>
              <div><dt>Trigger phrase</dt><dd>“{c.escalation.phrase}”</dd></div>
              <div><dt>Rule fired</dt><dd>{c.escalation.rule}</dd></div>
              <div><dt>Match</dt><dd>{c.escalation.match}</dd></div>
            </dl>
            <div className="actions">
              {c.status === 'taken'
                ? <><span className="tag ok">You have this call</span><button type="button" className="ghost" onClick={() => setCall(c.id, 'closed')}>Resolve</button></>
                : <button type="button" className="primary urgent" onClick={() => { setCall(c.id, 'taken'); audit(session.name, 'Took over call', c.who) }}>Take over call</button>}
              <button type="button" className="ghost" onClick={() => setOpen(c)}>Read transcript</button>
            </div>
          </article>
        ))}
      </section>

      <nav className="tabs">
        {[['roster', 'OPD roster'], ['calls', `Live calls (${live.length})`], ['visits', 'Visits and bills'], ['waitlist', 'Slot recovery'], ['audit', 'Consent and audit']].map(([k, l]) => (
          <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>{l}</button>
        ))}
      </nav>

      {tab === 'roster' && <Residents actor={session.name} />}
      {tab === 'visits' && <Visits actor={session.name} />}
      {tab === 'calls' && (live.length ? (
        <ul className="rows">
          {live.map((c) => (
            <li key={c.id}>
              <div><b>{c.who}</b><small>Started {c.at}</small></div>
              <p>“{c.turns.at(-1)?.text}”</p>
              <div className="tags">{c.symptoms.map((s) => <span key={s} className="tag">{s}</span>)}{c.tools.map((t, i) => <code key={i}>{t}</code>)}</div>
              <button type="button" className="ghost" onClick={() => setOpen(c)}>Transcript</button>
            </li>
          ))}
        </ul>
      ) : <p className="quiet">No calls right now. Open the patient portal in another tab and speak to see it here.</p>)}
      {tab === 'waitlist' && (
        <ul className="rows">
          {state.waitlist.map((w) => (
            <li key={w.id}>
              <div><b>{w.slot}</b><small>Cancelled slot</small></div>
              <p>Next on waitlist: {w.who}</p>
              <span className="tag">{w.state}</span>
              <button type="button" className="ghost" disabled={w.state !== 'Waiting for approval'}
                onClick={() => { update((s) => ({ ...s, waitlist: s.waitlist.map((x) => x.id === w.id ? { ...x, state: 'Call queued (simulated)' } : x) })); audit(session.name, 'Approved refill call', w.who) }}>Approve call</button>
            </li>
          ))}
        </ul>
      )}
      {tab === 'audit' && <Evidence />}

      <button type="button" className="link reset" onClick={reset}>Reset demo data</button>
      {open && <Drawer call={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
