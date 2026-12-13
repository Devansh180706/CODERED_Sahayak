import { useState } from 'react'
import { useStore } from '../store.jsx'
import Consult from './Consult.jsx'

export default function Residents({ actor }) {
  const { state, update, audit } = useStore()
  const [open, setOpen] = useState(null)
  const paid = (id) => state.records.find((r) => r.patientId === id && r.date === new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))?.bill.status
  const callIn = (q) => {
    update((s) => ({ ...s, queue: s.queue.map((x) => x.id === q.id ? { ...x, status: 'In consultation' } : x), stage: s.activePatient === q.patientId ? 5 : s.stage }))
    audit(actor, 'Called patient in', q.name)
    setOpen(q)
  }
  return (
    <>
      <ul className="rows roster">
        {state.queue.map((p) => {
          const st = p.status || 'Waiting'
          const voice = state.calls.find((c) => c.who === p.name)?.symptoms || []
          return (
            <li key={p.id} className={st === 'Done' ? 'done' : ''}>
              <span className="token">{p.token}</span>
              <div><b>{p.name}</b><small>{p.age} years, {p.time}</small>{p.dept && <small>{p.dept}, {p.doctor}</small>}<span className={`tag ${st === 'Done' ? 'ok' : ''}`}>{st}</span></div>
              <div>
                <ul className="brief">{p.brief.map((b, i) => <li key={i} className={i === 2 && p.flag ? 'warn' : ''}>{b}</li>)}</ul>
                {voice.length > 0 && <small>Told Sahayak: {voice.join(', ')}</small>}
              </div>
              <div className="stack-end">
                {st === 'Done'
                  ? <><span className={`tag ${paid(p.patientId) === 'Paid' ? 'ok' : ''}`}>{paid(p.patientId) === 'Paid' ? 'Bill paid' : 'Bill unpaid'}</span>
                    <button type="button" className="ghost" onClick={() => setOpen(p)}>Write again</button></>
                  : <button type="button" className="primary" onClick={() => callIn(p)}>{st === 'In consultation' ? 'Continue' : 'Start visit'}</button>}
              </div>
            </li>
          )
        })}
      </ul>
      {open && <Consult entry={open} actor={actor} onClose={() => setOpen(null)} />}
    </>
  )
}
