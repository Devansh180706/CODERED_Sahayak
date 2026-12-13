import { Download, MessageCircle, Pill, FlaskConical, Receipt, CalendarClock, CreditCard } from 'lucide-react'
import { useStore } from '../store.jsx'

const total = (r) => r.bill.items.reduce((n, i) => n + i.amt, 0)
const text = (r, part) => ({
  rx: `${r.doctor}, ${r.date}\nDiagnosis: ${r.diagnosis}\n\n${r.meds.map((m) => `${m.name} - ${m.dose}`).join('\n')}\n\n${r.notes || ''}`,
  lab: r.tests.map((t) => `${t.name}: ${t.result || 'Result awaited'}`).join('\n'),
  bill: `${r.bill.items.map((i) => `${i.label}: Rs ${i.amt}`).join('\n')}\nTotal: Rs ${total(r)} (${r.bill.status})`,
}[part])

export default function Report({ who, patientId, onExplain }) {
  const { state, update, audit, notify } = useStore()
  const records = state.records.filter((r) => r.patientId === patientId)
  const download = (r, part, title) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([`SAHAYAK DEMO DOCUMENT (sample data)\n${title}\n\n${text(r, part)}\n`], { type: 'text/plain' }))
    a.download = `sahayak-${part}-${r.date.replace(/\s/g, '')}.txt`; a.click()
    audit(who, `Downloaded ${title.toLowerCase()}`, 'Own record')
  }
  const explain = (r, part, title) => onExplain({
    id: part + Date.now(), q: `Explain my ${title.toLowerCase()}`,
    ...(r.id === 'r0' ? { clip: `explain_${part}` } : { text: {
      rx: `Your prescription lists ${r.meds.map((m) => `${m.name}, ${m.dose}`).join('; ') || 'no medicines'}. Please follow it, and ask your doctor before changing anything.`,
      lab: `${r.tests.map((t) => `${t.name}: ${t.result || 'result awaited'}`).join('. ')}. Your doctor can tell you what this means.`,
      bill: `Your bill is ${total(r)} rupees. It is ${r.bill.status.toLowerCase()}.`,
    }[part] }),
  })
  const pay = (r) => {
    update((s) => ({ ...s, records: s.records.map((x) => x.id === r.id ? { ...x, bill: { ...x.bill, status: 'Paid' } } : x) }))
    audit(who, 'Paid bill (simulated)', 'Own record'); notify(patientId, 'Payment received. Thank you.')
  }

  if (!records.length) return <p className="quiet">No reports or bills yet. After your doctor finishes the visit, the prescription and bill appear here.</p>
  return (
    <div className="visit-list">
      {records.map((r, i) => (
        <article key={r.id} className="visit">
          <header>
            <div><h2>{r.diagnosis}</h2><p>{r.doctor} · {r.date}</p></div>
            {i === 0 && <span className="tag new">Latest visit</span>}
          </header>
          {r.followUp && <p className="followup"><CalendarClock size={18} />Follow-up around <b>{r.followUp}</b></p>}

          <section>
            <h3><Pill size={18} />Prescription</h3>
            <ul className="meds">{r.meds.map((m) => <li key={m.name}><b>{m.name}</b><span>{m.dose}</span></li>)}</ul>
            {r.notes && <p className="advice">{r.notes}</p>}
            <div className="actions">
              <button type="button" className="ghost" onClick={() => download(r, 'rx', 'Prescription')}><Download size={18} />Download</button>
              <button type="button" className="ghost" onClick={() => explain(r, 'rx', 'prescription')}><MessageCircle size={18} />Explain</button>
            </div>
          </section>

          {r.tests.length > 0 && (
            <section>
              <h3><FlaskConical size={18} />Tests</h3>
              <ul className="meds">{r.tests.map((t) => (
                <li key={t.name}><b>{t.name} <span className={`tag ${t.status === 'Ready' ? 'ok' : ''}`}>{t.status === 'Ready' ? 'Report ready' : 'Awaiting result'}</span></b>
                  <span>{t.status === 'Ready' ? t.result : 'Give a sample at the lab. The report shows here when ready.'}</span></li>
              ))}</ul>
              {r.tests.some((t) => t.status === 'Ready') && <div className="actions">
                <button type="button" className="ghost" onClick={() => download(r, 'lab', 'Lab report')}><Download size={18} />Download</button>
                <button type="button" className="ghost" onClick={() => explain(r, 'lab', 'test report')}><MessageCircle size={18} />Explain</button></div>}
            </section>
          )}

          <section>
            <h3><Receipt size={18} />Bill</h3>
            <ul className="meds">{r.bill.items.map((it) => <li key={it.label} className="line"><span>{it.label}</span><b>₹{it.amt}</b></li>)}
              <li className="line sum"><span>Total</span><b>₹{total(r)}</b></li></ul>
            <div className="actions">
              {r.bill.status === 'Paid'
                ? <span className="tag ok">Paid</span>
                : <button type="button" className="primary" onClick={() => pay(r)}><CreditCard size={18} />Pay ₹{total(r)}</button>}
              <button type="button" className="ghost" onClick={() => download(r, 'bill', 'Visit bill')}><Download size={18} />Download</button>
              <button type="button" className="ghost" onClick={() => explain(r, 'bill', 'visit bill')}><MessageCircle size={18} />Explain</button>
            </div>
          </section>
        </article>
      ))}
    </div>
  )
}
