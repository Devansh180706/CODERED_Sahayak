import { useStore } from '../store.jsx'

const mask = (name) => name.includes('•') || name === 'Own record' || name === 'Location requested' ? name : name.split(' ').map((w) => w[0] + '•••').join(' ')

export default function Evidence() {
  const { state } = useStore()
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Time</th><th>Who</th><th>What happened</th><th>Record</th></tr></thead>
        <tbody>
          {state.audit.map((a) => (
            <tr key={a.id} className={a.ok ? '' : 'refused'}><td>{a.at}</td><td>{a.actor}</td><td>{a.action}</td><td>{mask(a.subject)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
