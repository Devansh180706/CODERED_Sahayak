import { useState } from 'react'
import { LogOut } from 'lucide-react'
import Login from './screens/Login.jsx'
import PatientPortal from './screens/PatientPortal.jsx'
import Dashboard from './screens/Dashboard.jsx'
import Sos from './screens/Sos.jsx'
import { Wordmark } from './components/Brand.jsx'
import { stopSpeaking } from './lib/voice.js'

const readSession = () => { try { return JSON.parse(sessionStorage.getItem('sahayak-session')) } catch { return null } }

export default function App() {
  const [session, setSession] = useState(readSession)
  const [door, setDoor] = useState('patient')
  const [sosId, setSosId] = useState(null)

  const signIn = (s) => { setSession(s); try { sessionStorage.setItem('sahayak-session', JSON.stringify(s)) } catch { /* ignore */ } }
  const signOut = () => { stopSpeaking(); signIn(null); setSosId(null) }
  const openSos = (id) => { stopSpeaking(); setSosId(id); window.scrollTo(0, 0) }

  return (
    <div className={`app ${session?.kind === 'staff' && !sosId ? 'dense' : ''}`}>
      <header className="top">
        <button type="button" className="home" onClick={() => setSosId(null)} aria-label="Sahayak home"><Wordmark /></button>
        {session && !sosId && (
          <div className="who">
            <span><b>{session.name}</b><small>{session.role}</small></span>
            <button type="button" className="icon" onClick={signOut} aria-label="Sign out"><LogOut size={20} /></button>
          </div>
        )}
      </header>

      <main>
        {sosId ? <Sos sosId={sosId} onClose={() => setSosId(null)} />
          : !session ? <Login door={door} setDoor={setDoor} onSignIn={signIn} onSos={openSos} />
          : session.kind === 'patient' ? <PatientPortal session={session} onSos={openSos} />
          : <Dashboard session={session} />}
      </main>

      <footer>Demo prototype. No real ambulance is dispatched. In an emergency call <a href="tel:108">108</a>.</footer>
    </div>
  )
}
