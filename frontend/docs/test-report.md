# Website test report (Member 1)

Date: 1 December 2026. Local Supabase stack, Edge Functions served locally, OCR container (port 8001) and ML
container (port 8000). Built-in browser of the Claude desktop app, `npm run dev` on port 5173.
Synthetic accounts only: `synthetic.patient.ui1@`, `synthetic.doctor.ui1@`, `synthetic.nominee.ui1@medtrail.test`.
Login codes read from Mailpit (http://127.0.0.1:54324).

| # | Test | Result |
|---|---|---|
| 1 | Patient sign-up and login with a 6-digit code; log out | pass |
| 2 | Doctor sign-up saves registration number and hospital | pass |
| 3 | Profile form saves; BMI shown; missing-profile hint on the dashboard | pass |
| 4 | Upload `backend/postman/sample-synthetic-report.pdf` → 12 values (digital PDF, exact) → confirm | pass |
| 5 | Upload `ocr-service/test-data/generated/A-R09_photo.jpg` (phone photo) → 13 values, **3 rows highlighted** (Total Cholesterol, Potassium 48, Serum Creatinine) + warning "Potassium: 48 is far outside the printed range; please check the decimal point" | pass |
| 6 | Correct Potassium to 4.8 → row shows "Checked"; "✓ It's correct" on the other two; saving with unchecked rows asks "Save anyway?" (Cancel keeps the page) | pass; database holds 4.8 |
| 7 | Analysis: risks shown at once (diabetes Low 26% with SHAP bars; kidney/liver/heart "needs more data") | pass |
| 8 | Summary in English and in Hindi; `[R-…]` sources are links | pass |
| 9 | **Try again after a failed summary**: first request answered with the backend's real timeout format (504 `ml_timeout`, injected by a test hook in the page); message shown, risks stay; "Try again" → real backend → summary written | pass |
| 10 | **Try again after the page was closed mid-summary**: `pending` row found on reload → "Try again" → summary written | pass |
| 11 | "Analysis is older than your new report" hint | pass |
| 12 | Report file opens through a 5-minute link (HTTP 200, `application/pdf`) | pass |
| 13 | Visit record (condition) saved; a bad row shows the backend's message | pass |
| 14 | Repeat-test check: latest results, days since, "no reviewed rule", "The doctor decides…" | pass |
| 15 | Doctor without consent: `403 no_consent` message on record and planned tests; unverified doctor: `403 not_verified` | pass |
| 16 | QR consent: patient makes QR → doctor types the code → record opens; file and planned tests work; same code again → `invalid_token` | pass |
| 17 | **QR from a photo**: a 1600×1200 JPEG with the QR tilted on a noisy background → decoded → access granted → record opens | pass |
| 18 | **Camera scanning decoder**: the function the scanner runs on every camera frame decoded 20 of 20 camera-like frames (noise, tilt, movement) to the exact code | pass |
| 19 | Camera refused → "Camera permission was refused…"; photo without a QR → "No QR code was found…" | pass |
| 20 | Patient ends access → status "Cancelled" | pass |
| 21 | Emergency: turn on, add contact, contact confirms, doctor requests with reason, contact approves (4 h), doctor opens the record | pass |
| 22 | Access log shows doctor views (registration number, hospital), QR, emergency request/approval; own views hidden by default | pass |
| 23 | Phone width (375 px): no sideways scrolling on any of the 9 patient screens or the doctor screen | pass (after a fix) |
| 24 | Fresh reload, every screen as patient and doctor: no console errors | pass |
| 25 | `npm run build`; built site serves deep links; no service-role key in the built files | pass |

## Not tested here, and why

- **A real camera feed.** The browser pane has no camera, and the app window was not on screen, so the page
  could not paint video frames. Covered instead by tests 17–19 (same decoder, real photo path, camera error
  path). Check on a phone over https after the Vercel deploy: Doctor → "Scan with camera".
- **A real ML failure.** The shared ML container was not stopped because other team sessions use it; test 9
  uses the backend's exact error answer, and the retry is real.
- **Online (Vercel + live Supabase).** Not deployed yet (needs a Vercel account).

## Found for other members

- **Member 4 (OCR):** in `A-R09_photo.jpg` the HbA1c range was read as 4–56 (printed 4–5.6) and was **not**
  flagged. The patient can correct it on the confirm screen, but a range high that is 10× the value could be
  flagged like the lost-decimal check on values.
