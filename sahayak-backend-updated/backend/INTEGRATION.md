# Wiring the website to this backend

The four routes the site already calls (`/api/health`, `/api/stt`, `/api/tts`, `/api/chat`) work **unchanged**:
start this server on port 8000 and the Smallest AI voice and gpt-5-nano replies switch on with no website edits.

To share state across devices (instead of `localStorage`) copy `client/sahayakApi.js` to `web/src/lib/` and swap the
local logic for API calls, screen by screen:

| Screen | Replace | With |
|---|---|---|
| `Login.jsx` PatientForm | `setSent(true)` / `audit(...)` / `onSignIn(...)` | `await api.auth.requestOtp({method, value, proxy, consent})`, then `onSignIn(await api.auth.verifyOtp({method, value, otp, proxy, consent}))` |
| `Login.jsx` StaffForm | `onSignIn({kind:'staff',...})` | `onSignIn(await api.auth.staffLogin({id, password: pw, role, dept}))` (add the HPR field to the body as `hprId`) |
| `SosButton.jsx` `trigger` | the `update(...)`, fleet array and `place()` | `const a = await api.sos.raise({who})`, then `navigator.geolocation.getCurrentPosition(p => api.sos.location(a.id, {lat: p.coords.latitude, lng: p.coords.longitude}), () => api.sos.location(a.id, {unavailable: true}))`, then `onSos(a.id)` |
| `Sos.jsx` | `state.sos.find(...)` | `api.sos.get(id)` once, then `subscribe({sosId: id}, {'sos:update': setAlert, 'call:message': addStaffLine, 'call:taken': showJoined})` |
| `PatientCall.jsx` `handle` | `checkRedFlags`, `isOtherPersonsRecord`, `intent`, the `fetch('/api/chat')`, `publish`, `audit` | `const r = await api.calls.turn(callId.current, text, lang, sosId)`; show `r.text`, speak it, and read `r.appointment` / `r.stage` / `r.escalation`. The safety rules now run on the server, before the model. If `r.silent` is true a human has the call: show `r.notice` and stop speaking |
| `voice.js` | the two `fetch('/api/tts'|'/api/stt')` calls | `api.voice.tts(text, lang, sosId)` and `api.voice.stt(wavBlob, sosId)` (they add the token / SOS id) |
| `PatientPortal.jsx` | `state.stage`, `state.appointment`, the check-in `update` | `api.patient.state()` on mount, `subscribe({token}, {'appointment:update': ..., 'journey:update': ...})`, `api.patient.checkIn()` |
| `Report.jsx` | local `DOCS`, blob download, `explain` text | `api.patient.reports()`, `api.patient.download(id)`, `api.patient.explain(id, lang)` (returns `{q, a}` for `onExplain`) |
| `Dashboard.jsx` | `useStore()` | `api.staff.dashboard()` on mount, then `subscribe({token}, {...})` and merge or just re-fetch on any event. Actions: `duty`, `setSos`, `takeover`, `resolve`, `approveRefill` |
| `Residents.jsx` | `audit('You','Opened record',...)` | `api.staff.openRecord(p.id)` (returns the FHIR summary) |
| `Evidence.jsx` | `state.audit` | `dashboard().audit` plus the `audit:new` event (names are already masked server-side) |
| `Drawer.jsx` | `call.turns` | `api.staff.transcript(call.id)` |

Realtime events (`/api/events`): `sos:update`, `call:update`, `queue:update`, `waitlist:update`, `audit:new`, `duty:update`
(staff); `appointment:update`, `journey:update`, `call:update`, `call:taken`, `call:message` (the patient who owns them);
`sos:update`, `call:update`, `call:taken`, `call:message` (an anonymous SOS caller, own alert only).

Before going live set `REQUIRE_AUTH_FOR_AI=true` so only signed-in users or a live SOS can spend the API keys.
