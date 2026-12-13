# Sahayak

A voice front desk for hospital visits. Patients speak in English, Hindi or Hinglish to hold a place in the queue, book appointments and raise urgent needs. Hospital staff see it all on their own screen.

Built by team QuadNova for a hackathon. This is a prototype: do not enter real patient data.

## Features

**Patients and caregivers**
- Sign up and sign in with a mobile number or ABHA ID
- Talk or type to Sahayak, with live captions and spoken replies
- Book for yourself or a family member, choosing a doctor or department
- Track the visit, see your place in the queue, and read reports, prescriptions and bills
- Hold the SOS button to tell the hospital what happened before you arrive

**Hospital staff**
- Red-flag and SOS alerts with what to prepare
- OPD roster, consultation notes, prescriptions and test orders
- Publish lab results and track bills
- Consent and audit log

## Tech stack

| Part | Tools |
|---|---|
| Website | React 19, Vite 6, plain CSS |
| Backend | Node.js, Express, Zod, JSON file storage |
| Speech to text | Browser speech recognition, plus Gemini when a key is set |
| Voice | Pre-recorded clips made with Kokoro, browser voice for other replies |

## Getting started

You need [Node.js](https://nodejs.org) 20 or newer and Google Chrome.

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm start                 # http://localhost:8000
```

To use Gemini, add your key to `backend/.env`:

```
GEMINI_API_KEY=your-key-here
```

Without a key, the website relies on the browser's speech recognition and built-in replies.

### 2. Website

In a second terminal:

```bash
cd web
npm install
npm run dev               # http://localhost:5173
```

## Demo sign-in

| Who | How |
|---|---|
| Patient | Mobile `9876543210`, any 6-digit code |
| Staff | Any staff ID (3 or more characters) and password (4 or more characters) |

## Demo script

Open two tabs in the same browser, one for staff and one for a patient.

1. As the patient, say "Mujhe appointment book karni hai". Answer who it is for and which doctor, then say "kar do". The booking appears on the staff roster.
2. Say "Seene mein dard ho raha hai". A red-flag alert appears for staff.
3. Say "Show my neighbour's report". Sahayak refuses, and the refusal is logged.
4. On the staff tab, start Asha Verma's visit and send the consultation. The patient sees the prescription and bill.
5. Sign the patient out and hold the SOS button. Describe the emergency, and the staff tab shows what to prepare.

## Project structure

```
backend/   API server and tests
web/       React website
tools/     Script that records Sahayak's voice lines
```

## Tests

```bash
cd backend
npm test
```

Some booking tests depend on the time of day and fail after clinic hours.

## What is simulated

- OTP messages, ABHA lookup, staff sign-in and ambulance dispatch
- Doctors, appointment times and most patient records are sample data
- Appointments, queue, visit records and bills are stored in the browser, so they do not sync between devices
- The emergency keyword list is short and has not been clinically reviewed
- Chrome's speech recognition and Gemini send audio to Google
