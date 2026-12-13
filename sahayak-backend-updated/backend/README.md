# Sahayak backend (Node.js)

Express API + realtime events for the Sahayak hospital portal: Patient / Caregiver / NGO portal, Hospital Staff
command centre and the pre-login Emergency SOS. Drop-in replacement for `server/main.py` (same four routes, same port).

```bash
npm install
npm start            # http://localhost:8000   (keys are already in .env)
npm test             # 18 end-to-end tests against mock OpenAI / Smallest servers
```
The website needs no change to get voice and AI: `cd web && npm run dev` (its Vite proxy already targets :8000).
See `INTEGRATION.md` to move the shared state from `localStorage` onto this server.

## What each screen gets

| Feature from the spec | Where it lives |
|---|---|
| Pre-login SOS: GPS, nearest ambulance within 5 km, hands-free voice triage | `POST /api/sos`, `/api/sos/:id/location`, anonymous `POST /api/calls/:id/turn` with `x-sos-id`; `services/dispatch.js` |
| Mobile + OTP, ABHA sign-in with FHIR hydration and basic-registration fallback | `POST /api/auth/patient/otp` + `/verify`; `fhir.js` |
| Self / Family caregiver / NGO volunteer + DPDP consent | `proxy` + `consent` on sign-in, stored in `consents`, withdrawable, erasable (`DELETE /api/patient/me`) |
| AI voice receptionist (English / Hindi / Hinglish), barge-in, captions | Smallest AI `/api/stt` + `/api/tts`; gpt-5-nano agent with tools at `POST /api/calls/:id/turn` |
| 7-stage journey tracker | `patient.stage` moves on login, booking, check-in, consultation; pushed as `journey:update` |
| Appointment, prep instructions, live queue position | `GET /api/patient/state`, `services/scheduling.js` |
| Reports, bills, "Ask Sahayak to explain" | `/api/patient/reports`, `/:id/download`, `/:id/explain` |
| Staff roles, HPR ID, On duty / Busy toggle feeding availability | `POST /api/auth/staff/login`, `PATCH /api/staff/duty` |
| Red-flag escalation + SOS queue (pinned alerts) | `GET /api/staff/dashboard` + events |
| Explainable escalation card (phrase, rule, confidence) + Take over call | `escalation {rule, phrase, match, confidence}`, `POST /api/staff/calls/:id/takeover`, `/say`, `/resolve` |
| Live voice receptionist monitor (entities + tool calls) | `liveCalls[].entities`, `.tools` |
| OPD roster with 3-bullet AI intake brief | `GET /api/staff/queue`, `POST /api/staff/appointments/:id/brief` |
| Slot recovery + waitlist refill calls | cancel frees slot -> `waitlist` item -> `POST /api/staff/waitlist/:id/approve` |
| DPDP consent and masked audit log (incl. AI refusals) | `GET /api/staff/audit`, `/audit.csv`, `/consents` |

## How the AI is used (your keys, server side only)

- **Smallest AI**: Pulse speech-to-text and Lightning text-to-speech.
- **gpt-5-nano**: the receptionist. It calls tools (`check_availability`, `book_slot`, `get_queue_position`,
  `get_visit_prep`, `cancel_appointment`, `list_my_reports`, `explain_report`, `hospital_info`, `escalate_to_human`),
  so bookings and queue numbers are real, never invented. It also writes SOS triage summaries and intake briefs.
- **text-embedding-3-small**: retrieval over the hospital knowledge base (`ai/kb.js`) and a semantic second net for
  red flags that the phrase list misses.
- **Safety order on every turn**: exact red-flag phrases -> semantic check -> other-person's-record refusal -> only then
  the model. The model never sees red-flag text, and any reply containing a dose (mg/ml) is replaced.
- If OpenAI is unreachable the call falls back to scripted replies that still book through the real scheduler.

## Patient sign-up
`POST /api/auth/patient/register` stores a first-time patient's details in `data/db.json` under `patients`.
The website's "New here? Create an account" form calls it. Without the server, details stay in the browser only.

## Demo accounts and data

- Patient: any 10-digit mobile + any 6-digit code (`OTP_MODE=demo`). `9876543210` is the seeded Asha Verma (ABHA `91123456789012`).
- Staff (password `sahayak123`): `dr.iyer@sahayak.demo` (Doctor), `dr.mehta@...` (Cardiology), `nurse.priya@...`, `desk.anil@...`
  (Reception supervisor), `dispatch.ravi@...` (Ambulance dispatcher). With `STAFF_OPEN_SIGNUP=true` any new ID registers on first sign-in.
  Roles come from the account, not from the sign-in form.
- The roster and waitlist are re-seeded around "now" every day, so the demo works at any hour. Staff `POST /api/staff/reset` restores it.
- Data persists in `data/db.json` (atomic JSON file; no database to install). Set `DATA_FILE=:memory:` to disable.

## Demo script (two browsers)
1. Staff tab: sign in as `dr.iyer@sahayak.demo`. Patient tab: sign in with any mobile.
2. Patient says "Seene mein dard ho raha hai": red-flag card with the rule, phrase and confidence appears on staff, with an audit entry.
3. Patient asks "Show my neighbour's report": refused, shown in the audit log as refused.
4. "Appointment book karo": the tracker advances, the appointment card fills, the doctor's roster gets the patient with a brief.
5. Sign out, hold SOS: nearest unit is assigned; the dispatcher sees location, ETA and the triage summary live.

## Honest limits (what is simulated)

- **OTP/SMS**: demo accepts any 6 digits. `OTP_MODE=strict` issues random codes and posts them to `SMS_WEBHOOK_URL` (MSG91, Twilio...).
- **ABHA/FHIR**: sample data keyed by ABHA number. A real integration needs ABDM sandbox credentials (swap `lookupAbha` in `fhir.js`).
- **Ambulance fleet and outbound waitlist calls**: simulated (set `OUTBOUND_CALL_WEBHOOK` to hand scripts to a real dialler).
  With `FLEET_RELATIVE=true` units sit 1.8 / 3.4 / 6.1 km from whoever calls, so the demo always has one in range.
- **Red-flag list** is a short demo list, not clinically reviewed. The semantic threshold (`SEMANTIC_THRESHOLD`, default 0.55)
  was not tuned against the live embeddings API, so test it with your own phrases.
- Not for real patient data: no encryption at rest, no HIPAA/DPDP certification, JSON file storage.

## Security notes

- Keys are read only from `.env` (git-ignored). **Rotate both keys after the hackathon**, since they were pasted into a chat.
- `helmet`, CORS allow-list, per-IP rate limits (SOS 10/min, AI 40/min, auth 20/min), scrypt password hashes, staff lockout
  after 5 bad passwords, 100 KB JSON body limit, JWT (secret auto-generated into `data/db.json`; set `JWT_SECRET` in production).
- Closed SOS ids and erased patients' tokens stop working immediately.
