import HoldButton from '../components/HoldButton.jsx'
import { useStore, uid } from '../store.jsx'

export default function SosButton({ onSos, who = 'Unknown caller', className }) {
  const { update, audit, now } = useStore()
  const trigger = () => {
    const id = uid()
    update((s) => ({ ...s, sos: [{ id, at: now(), who, gps: null, unit: null, km: null, eta: null, note: '', status: 'Locating' }, ...s.sos] }))
    audit(who, 'Raised SOS', 'Location requested')
    const place = (lat, lng) => {
      // Simulated fleet: distances from the caller, nearest unit within 5 km wins.
      const fleet = [{ unit: 'AMB-07', km: 1.8 }, { unit: 'AMB-12', km: 3.4 }, { unit: 'AMB-03', km: 6.1 }]
      const best = fleet.filter((a) => a.km <= 5).sort((a, b) => a.km - b.km)[0]
      update((s) => ({ ...s, sos: s.sos.map((a) => a.id === id ? { ...a, gps: lat == null ? null : `${lat.toFixed(4)}, ${lng.toFixed(4)}`, unit: best.unit, km: best.km, eta: Math.ceil(best.km * 3), status: 'Assigned' } : a) }))
    }
    if (navigator.geolocation) navigator.geolocation.getCurrentPosition((p) => place(p.coords.latitude, p.coords.longitude), () => place(null), { timeout: 6000 })
    else place(null)
    onSos(id)
  }
  return <HoldButton onComplete={trigger} className={className}>Hold for emergency SOS</HoldButton>
}
