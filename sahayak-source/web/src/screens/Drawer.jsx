import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function Drawer({ call, onClose }) {
  const ref = useRef(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="drawer" onClose={onClose}>
      <header><h2>Call with {call.who}</h2><button type="button" className="icon" aria-label="Close" onClick={() => ref.current.close()}><X size={20} /></button></header>
      <div className="captions">{call.turns.map((t, i) => <p key={i} className={t.who}>{t.text}</p>)}</div>
    </dialog>
  )
}
