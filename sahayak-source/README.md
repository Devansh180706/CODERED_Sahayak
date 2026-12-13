# Sahayak

## Run the website
    cd web
    npm install
    npm run dev          # http://localhost:5173

Use Google Chrome.

## Voice (no API keys)
- **Sahayak speaks** with recordings made by Kokoro, an open-source voice model. To change a line, edit
  `web/src/lib/phrases.json` and run `tools/make_voice.py` (instructions inside the file).
- **It listens** with Google Chrome's speech recognition. It needs internet, and Chrome sends the audio to
  Google to transcribe it, so use test data only. Edge, Firefox and others may not work.

## Gemini transcription and understanding
Put `GEMINI_API_KEY=...` in `sahayak-backend/.env` and start the backend. The call screen then says
"Transcribed by Gemini". The browser still draws the live captions; Gemini transcribes the recorded audio,
works out what the caller wants and adds to the emergency alert. Without it, the site uses the browser alone.

## Accounts (optional)
Start the Node backend on port 8000 to save sign-ups to its database. No keys are needed for that.

## Demo script
1. Open two tabs. Sign in as staff in one and as a patient in the other (same browser).
2. In the patient tab say "Seene mein dard ho raha hai". The red-flag card appears on the staff tab.
3. Ask "Show my neighbour's report". The refusal shows under Consent and audit.
4. Say "Kal subah appointment book karo", then "haan". The journey tracker and appointment card update.
5. Sign out, keep the staff tab open, and hold the SOS button. Say "Accident hua hai, khoon beh raha hai". The staff tab shows
   what to prepare. Press "Confirm we are preparing" there and the SOS screen updates.

## What is simulated
OTP, ABHA/FHIR lookup, staff sign-in, ambulance fleet, queue position, outbound waitlist calls,
medical documents. Sharing between portals uses localStorage, so it works across tabs of one
browser, not across devices. There is no real authentication: do not put real patient data in it.
The red-flag list is a short demo list and has not been clinically reviewed.


## Doctor and patient connection (added)
1. Staff tab: OPD roster, press **Start visit** on Asha Verma. The patient tab shows "The doctor is ready for you".
2. Fill the consultation (tap medicine chips, tick tests, set follow-up) and press **Send**.
3. Patient tab: a green notice appears, Reports and bills shows the prescription, test orders, bill and follow-up date.
4. Patient presses **Pay**. The staff roster flips to "Bill paid".
5. Staff: Visits and bills, type a test result, **Publish**. The patient gets "report ready" and can press Explain.
