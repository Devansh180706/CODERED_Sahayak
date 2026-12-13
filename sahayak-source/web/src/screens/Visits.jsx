import { useState } from 'react'
import { useStore } from '../store.jsx'

// Staff publish a lab result; the patient's Reports tab updates and they get a notification.
export default function Visits({ actor }) {
  const { state, update, audit, notify } = useStore()
  const [draft, setDraft] = useState({})
  const publish = (r, t) => {
    const result = draft[r.id + t.name]; if (!result) return
    update((s) => ({ ...s, records: s.records.map((x) => x.id !== r.id ? x : { ...x, tests: x.tests.map((y) => y.name === t.name ? { ...y, status: 'Ready', result } : y) }) }))
    notify(r.patientId, `Your ${t.name.toLowerCase()} report is ready.`)
    audit(actor, `Published ${t.name.toLowerCase()} result`, r.patient)
  }
  if (!state.records.length) return <p className="quiet">No visits yet. Finish a consultation and it appears here.</p>
  return (
    <ul className="rows visits">
      {state.records.map((r) => (
        <li key={r.id}>
          <div><b>{r.patient}</b><small>{r.date}, {r.diagnosis}</small></div>
          <div>{r.tests.length ? r.tests.map((t) => (
            <div key={t.name} className="testrow">
              <span>{t.name}</span>
              {t.status === 'Ready' ? <span className="tag ok">Published</span> : <>
                <input aria-label={`${t.name} result`} placeholder="Type the result" value={draft[r.id + t.name] || ''} onChange={(e) => setDraft({ ...draft, [r.id + t.name]: e.target.value })} />
                <button type="button" className="ghost" onClick={() => publish(r, t)}>Publish</button></>}
            </div>
          )) : <small>No tests ordered</small>}</div>
          <span className={`tag ${r.bill.status === 'Paid' ? 'ok' : ''}`}>₹{r.bill.items.reduce((n, i) => n + i.amt, 0)} {r.bill.status.toLowerCase()}</span>
        </li>
      ))}
    </ul>
  )
}
