import { useEffect, useRef, useState } from 'react'
import { X, Plus, Send } from 'lucide-react'
import { useStore, uid } from '../store.jsx'

const MEDS = [['Paracetamol 500 mg', 'Up to 3 times a day after food', 3], ['Iron supplement', 'Once daily after lunch', 42], ['Amlodipine 5 mg', 'Once daily in the morning', 30], ['ORS sachet', 'After each loose stool', 3]]
const TESTS = [['Blood test', 250], ['ECG', 300], ['Chest X-ray', 450], ['Urine test', 150]]
const FOLLOW = ['None', '1 week', '2 weeks', '6 weeks']

// The doctor's whole visit in one sheet. Sending it writes the prescription, test orders and bill to the patient's portal.
export default function Consult({ entry, onClose, actor }) {
  const { state, update, audit, notify, now } = useStore()
  const ref = useRef(null)
  const me = entry.forOther ? null : state.patients.find((p) => (p.mobile || p.abha) === entry.patientId)
  const [dx, setDx] = useState('')
  const [notes, setNotes] = useState('')
  const [meds, setMeds] = useState([])
  const [tests, setTests] = useState([])
  const [fee, setFee] = useState(400)
  const [follow, setFollow] = useState('None')
  useEffect(() => { ref.current?.showModal() }, [])

  const caller = state.calls.find((c) => c.who === entry.name)
  const total = Number(fee || 0) + tests.reduce((n, t) => n + t.amt, 0)
  const toggleTest = ([name, amt]) => setTests((t) => t.some((x) => x.name === name) ? t.filter((x) => x.name !== name) : [...t, { name, amt }])
  const setMed = (i, patch) => setMeds((m) => m.map((x, j) => j === i ? { ...x, ...patch } : x))

  const send = () => {
    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    const due = follow === 'None' ? null : new Date(Date.now() + { '1 week': 7, '2 weeks': 14, '6 weeks': 42 }[follow] * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    const record = {
      id: uid(), patientId: entry.patientId, patient: entry.name, date, doctor: actor, diagnosis: dx || 'Not stated', notes,
      meds: meds.filter((m) => m.name), tests: tests.map((t) => ({ name: t.name, status: 'Ordered', result: '' })),
      bill: { items: [{ label: 'Consultation', amt: Number(fee || 0) }, ...tests.map((t) => ({ label: t.name, amt: t.amt }))], status: 'Unpaid' }, followUp: due,
    }
    update((s) => ({
      ...s, stage: s.activePatient === entry.patientId ? 6 : s.stage,
      records: [record, ...s.records],
      queue: s.queue.map((q) => q.id === entry.id ? { ...q, status: 'Done' } : q),
    }))
    notify(entry.patientId, `${actor} sent your prescription${tests.length ? ', test orders' : ''} and bill.`)
    audit(actor, 'Sent prescription and bill', entry.name)
    ref.current.close()
  }

  return (
    <dialog ref={ref} className="drawer wide" onClose={onClose}>
      <header><div><h2>{entry.name}</h2><small>{entry.age} years, token {entry.token}</small></div>
        <button type="button" className="icon" aria-label="Close" onClick={() => ref.current.close()}><X size={20} /></button></header>

      <section className="context">
        <h3>Before you start</h3>
        <ul className="brief">{entry.brief.map((b, i) => <li key={i}>{b}</li>)}</ul>
        {me && <p><b>On record:</b> {me.conditions?.join(', ') || 'no conditions'}. Allergies: <b className={me.allergies?.length ? 'warn-text' : ''}>{me.allergies?.join(', ') || 'none added'}</b>.</p>}
        {caller?.symptoms?.length > 0 && <p><b>Told Sahayak:</b> {caller.symptoms.join(', ')}</p>}
      </section>

      <form onSubmit={(e) => { e.preventDefault(); send() }}>
        <label className="field">Diagnosis<input value={dx} onChange={(e) => setDx(e.target.value)} placeholder="For example, viral fever" /></label>

        <fieldset><legend>Medicines</legend>
          <div className="chips quick">{MEDS.map(([n, d, days]) => <button type="button" key={n} className="chip" onClick={() => setMeds((m) => [...m, { name: n, dose: d, days }])}><Plus size={14} />{n}</button>)}</div>
          {meds.map((m, i) => (
            <div key={i} className="medrow">
              <input aria-label="Medicine" value={m.name} onChange={(e) => setMed(i, { name: e.target.value })} />
              <input aria-label="How to take it" value={m.dose} onChange={(e) => setMed(i, { dose: e.target.value })} />
              <button type="button" className="icon" aria-label="Remove" onClick={() => setMeds((x) => x.filter((_, j) => j !== i))}><X size={16} /></button>
            </div>
          ))}
        </fieldset>

        <fieldset><legend>Tests to order</legend>
          <div className="chips">{TESTS.map(([n, a]) => <label key={n}><input type="checkbox" checked={tests.some((t) => t.name === n)} onChange={() => toggleTest([n, a])} /><span>{n} · ₹{a}</span></label>)}</div>
        </fieldset>

        <div className="two">
          <label className="field">Consultation fee (₹)<input type="number" min="0" value={fee} onChange={(e) => setFee(e.target.value)} /></label>
          <label className="field">Follow-up<select value={follow} onChange={(e) => setFollow(e.target.value)}>{FOLLOW.map((f) => <option key={f}>{f}</option>)}</select></label>
        </div>
        <label className="field">Advice for the patient<input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Rest, fluids, warning signs" /></label>

        <div className="sendbar"><span>Bill total <b>₹{total}</b></span>
          <button type="submit" className="primary"><Send size={18} />Send to {entry.name.split(' ')[0]}</button></div>
        <small>The patient sees this on their phone straight away. {now()}</small>
      </form>
    </dialog>
  )
}
