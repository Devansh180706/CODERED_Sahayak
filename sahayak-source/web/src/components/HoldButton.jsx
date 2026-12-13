import { useRef, useState } from 'react'

const HOLD_MS = 1500

export default function HoldButton({ onComplete, children, className = '' }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef()
  const start = () => {
    if (holding) return
    setHolding(true)
    timer.current = setTimeout(() => { setHolding(false); onComplete() }, HOLD_MS)
  }
  const cancel = () => { clearTimeout(timer.current); setHolding(false) }
  return (
    <button type="button" className={`hold ${holding ? 'holding' : ''} ${className}`} style={{ '--hold': `${HOLD_MS}ms` }}
      onPointerDown={start} onPointerUp={cancel} onPointerLeave={cancel} onPointerCancel={cancel}
      onKeyDown={(e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); start() } }}
      onKeyUp={cancel} onBlur={cancel} onContextMenu={(e) => e.preventDefault()}>
      <span>{children}</span>
    </button>
  )
}
