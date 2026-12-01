# frontend

MedTrail website (Member 1): patients and doctors. React 19 + Vite 8 + `@supabase/supabase-js` 2.120.0,
`qrcode` (make QR codes) and `jsqr` (read them), exact versions in `package.json`; one plain CSS file, no UI kit.

Documents: [how the whole system works](docs/system-overview.md) · [test report](docs/test-report.md) ·
[viva notes](docs/viva-notes.md).

The website talks **only to Supabase** (login, Edge Functions, storage). It never calls the Python
OCR/ML services and never uses the service-role key. API reference: [`../docs/system-api.md`](../docs/system-api.md).

## Run it locally

Needs Node 20+ and the local backend (see [`../backend/README.md`](../backend/README.md)):
`npx supabase start` and `npx supabase functions serve` in `backend/`, plus the OCR (port 8001) and
ML (port 8000) containers for real reading and analysis.

```powershell
cd frontend
npm install
copy .env.example .env      # then fill in the two values (see below)
npm run dev                 # http://localhost:5173
```

Login codes for the local stack arrive in Mailpit: http://127.0.0.1:54324.

`npm run build` makes the production files in `dist/`; `npm run preview` serves them.

## Environment (`.env`, never committed)

| Variable | Local | Online |
|---|---|---|
| `VITE_SUPABASE_URL` | `API_URL` from `npx supabase status -o json` (in `backend/`) | `https://kmotcjgskbwdovseyzcz.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | `ANON_KEY` from the same command | Dashboard → Project Settings → API → anon / publishable key |

Everything in `VITE_*` ends up in the browser, so only the anon/publishable key goes here.
The site URL configured for login is `http://localhost:5173` (`npm run dev` uses that port).

## Screens

| Screen | What it does | Edge Functions |
|---|---|---|
| Login | email → 6-digit code; new accounts choose Patient or Doctor (doctor: registration number, hospital); Log out in the top bar | `auth.signInWithOtp`, `auth.verifyOtp` |
| Patient · Dashboard | profile (with BMI), reports (open the file), test results (out-of-range flagged), history; **analysis**: risk estimates at once (meter, SHAP "what pushed it up or down", model and limits), trend alerts + all tests over time with small charts, WHO screening; then "summary being written…"; "Try again" if the analysis or the summary fails or was left unfinished; hint when the analysis is older than the newest report; English / Hindi | `get-records`, `get-report-file`, `analyze-record`, `summarize-record` |
| Patient · My profile | age, sex, height, weight, BP, blood group (no names, phones, addresses) | `update-profile` |
| Patient · Upload report | PDF/JPEG/PNG → upload → read → **check your values** (editable table, `needs_review` rows highlighted with "✓ It's correct", warnings, unmatched lines, how it was read) → Confirm and save (asks first if flagged rows are unchecked) | `create-upload`, `storage.uploadToSignedUrl`, `process-report`, `confirm-values` |
| Patient · Add a visit | conditions, medicines, allergies, BP readings with dates | `add-visit-record` |
| Patient · Repeat-test check | "when was this test last done?" for planned tests | `check-duplicates` |
| Patient · Share with doctor | one-time QR code (scan within 15 min, 24 h access; also shown as text), list of everyone with access and their status, "End access" | `create-consent-qr`, `list-grants`, `revoke-grant` |
| Patient · Emergency access | turn emergency access on/off, up to 3 emergency contacts (verified or not) | `update-profile`, `manage-nominees` |
| Patient · Access log | who opened the record and every change to access, newest first, emergency views marked | `get-audit-log` |
| Emergency contact (patients and doctors) | "I am an emergency contact" once; approve (4 h) or deny a doctor's emergency request | `nominee-respond` |
| Doctor · Patients | scan the QR with the camera (jsQR, any modern browser over https/localhost), from a photo, or type the code → record opens; "Patients you can open now"; enter a patient ID → record and planned-tests box; emergency request (patient ID + reason); 403 `no_consent` / `not_verified` shown clearly | `redeem-consent-qr`, `list-grants`, `request-break-glass`, `get-records`, `get-report-file`, `check-duplicates` |

Display rules followed everywhere: "Screening estimates, not diagnoses. The doctor decides." is always shown
with results; `needs_more_data` risks show their message; `already_documented` diagnoses replace the estimate;
`source_report_ids` (and `[R-…]` references in summaries) are links that open the file (a 5-minute link from
`get-report-file`); errors show the backend's `message`.

## Files

```
src/api.js                       Supabase client + call() helper (turns {error, message} into readable errors)
src/App.jsx, src/Login.jsx       session handling, role switch, login
src/patient/*.jsx                Dashboard, ProfileForm, UploadReport, VisitForm
src/doctor/DoctorApp.jsx         doctor view
src/shared/RecordsView.jsx       records tables (patient and doctor)
src/shared/AnalysisView.jsx      risks, trends, screening, summaries
src/shared/DuplicateCheck.jsx    planned-tests box
src/security/ShareAccess.jsx     patient QR consent + access list (Member 3's functions)
src/security/Emergency.jsx       emergency access switch + emergency contacts
src/security/AuditLog.jsx        patient access log
src/security/NomineePanel.jsx    emergency contact: confirm, approve / deny
src/security/DoctorConsent.jsx   doctor: scan / type QR code, active patients, emergency request
src/security/qrScan.js           QR decoding from camera frames and photos (jsQR)
src/security/friendly.js         plain-English text for backend and security error codes
src/ui.jsx, src/styles.css       small shared pieces and styles
vercel.json                      Vercel settings (SPA routing)
```

## Waiting on others

- **Doctor verification:** new doctors get 403 `not_verified` until an admin runs
  `select public.verify_doctor('<doctor uuid>');` (see [`../docs/member3-interface.md`](../docs/member3-interface.md)).
- **Vercel:** not deployed. After creating a Vercel account: import the repository, set *Root Directory* to
  `frontend`, add the two `VITE_*` variables (online values), deploy, then add the Vercel URL to the
  Supabase Auth *Site URL / Redirect URLs*. Then test "Scan with camera" on a phone (camera needs https).
