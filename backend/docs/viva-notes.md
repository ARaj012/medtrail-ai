# Viva notes: MedTrail backend (Member 2)

## In one sentence

A Supabase backend (Postgres + Auth + Storage + Edge Functions) that stores each patient's records
privately, runs the upload → OCR → confirm → ML → summary pipeline, and gives doctors access only with consent.

## Architecture (say it in this order)

1. **Website → Supabase only.** The browser never talks to the OCR or ML service and never holds a secret key.
2. **Auth:** email OTP (6-digit code, 10 minutes, single use, one per minute). A trigger creates the `patients`
   or `doctors` row at sign-up; doctors start **unverified**.
3. **Database:** 9 tables; **RLS on every table, no policies** → direct access from the browser returns nothing.
   All reads/writes go through Edge Functions that check the login and **filter by the caller's patient id**.
4. **Storage:** private bucket. Upload = one-time signed upload token for one path (`<patient>/<report>.pdf`).
   View = signed link valid **5 minutes** for one file. No public URLs.
5. **Edge Functions (11, TypeScript/Deno):** each one checks the token, checks the role, validates input
   (400 names the field), calls services with **X-Service-Key** and a **timeout**, never logs bodies.
6. **Services:** OCR (Member 4) and ML (Member 5) are Docker containers on **Render free** (Singapore).

## The pipeline

`create-upload` → browser uploads → `process-report` (OCR; nothing saved) → patient checks →
`confirm-values` (saved in one transaction, `confirmed`) → `analyze-record` (risks at once) →
`summarize-record` (Gemini summaries) → `get-records` (dashboards).

## Design decisions you can defend

| Decision | Why |
|---|---|
| Patient confirms OCR values before saving | OCR makes mistakes (photo accuracy ~94% on our synthetic set); the human checks |
| `report_id` / `patient_id` set by the **server** | a patient cannot attach values to someone else's report (tested) |
| SQL functions for saving (`confirm_test_results`, `add_visit_record`) | all-or-nothing: one bad row → nothing saved |
| Two-step analysis | Free-plan Edge Functions stop at **150 s**; Gemini can take ~2 min |
| Pseudonym `MT-…` instead of the login id to the ML service | data minimisation; the summaries never contain the account id |
| Items without a required date are **left out with a note** | never invent medical information |
| Doctors: verified + consent + **audit log or refused** | "every view is audit-logged" is enforced, fail closed |
| Render instead of Hugging Face | HF Docker Spaces now need a paid plan (402); budget is Rs 0 |
| Gmail SMTP for login codes | free plan: custom email templates need your own sender |

## Problems found by testing (good viva stories)

1. **Online REST 503**: the project's Data API was switched off; found in the PostgREST logs, not fixable by restart.
2. **OCR restarted mid-job online**: CPU work blocked the health check (5 s) on the 0.1-CPU server → moved to a
   worker thread (OCR 1.1) + a test that `/health` answers during OCR.
3. **Summary crash for a new patient** without age/sex: found by the Postman run → fixed in ML 1.1 + test.
4. **Gemini wrote a wrong trend** ("went down from 171.1 to 178.9"): the fact check rejected it, template used.

## Testing

Local: 6 Node test files (12 + 16 + 19 + 13 + 12 + 32 checks), OCR 98 pytest, ML 137 pytest.
Online: `tests/online.test.mjs` 25/25 on the live system (creates and deletes synthetic accounts).
Postman: 22 requests, 30/30 checks (Newman).

## Likely questions

- *Where is the data encrypted?* In transit (HTTPS only) and at rest (Supabase); column encryption with
  pgcrypto/Vault is Member 3's part. The bucket is private; links expire in 5 minutes.
- *Can a patient see another patient's data?* No: functions filter by the logged-in id, RLS blocks direct reads,
  and asking for someone else's report returns 404 (no hint it exists). All tested.
- *What if the OCR/ML service is down?* The function returns 502/504 with a readable message; the report goes to
  `failed` and can be retried; nothing half-saved.
- *Is it a diagnosis?* No. Screening estimates and summaries are decision aids; the doctor decides.
- *How are Positive/Negative tests (Dengue NS1, Malaria, Widal) stored?* In `qualitative_results`, not in
  `test_results`, so the frozen number contract stays unchanged. The result is only the printed word; a Widal
  titre alone is never turned into Positive/Negative: the patient chooses from the paper.
- *Is family mode safe?* The parent invites by email; the child must log in with that email (OTP) and accept;
  a pending invitation shows no health data. View and upload are separate permissions; the parent can end it at
  any time and it stops at once. Every family view or upload is in the parent's access log, or it is refused.
  33 automatic checks (`tests/family.test.mjs`), including a stranger and a view-only member trying to upload.
- *Where do the doctor questions and test intervals come from?* `frontend/src/content/doctor-questions.json`:
  paraphrased from MedlinePlus "what to ask your doctor" pages and WHO fact sheets; only two cited intervals
  (ADA 2023 for HbA1c, MedlinePlus for cholesterol). Every other test shows only "last done". Questions, not advice.
- *How is a doctor verified?* The doctor enters their name as registered, registration number and council
  (the number is issued by the National Medical Commission or a State Medical Council, not by MedTrail).
  An admin (a row in `public.admins`, added only with SQL) checks it in the official register and presses
  Verify on the admin page. No self-verify; changing name, number or council removes the verification
  until it is checked again; withdrawing it closes every patient record at once. All in the audit log.
- *What does the doctor dashboard show, and is it logged?* Only patients who gave consent right now: time
  left, new reports since the doctor's previous visit, and how many latest values are outside the range
  PRINTED on the report (a plain comparison, not a diagnosis). Each patient summary is written to that
  patient's access log (`dashboard_summary`); if the log fails, the numbers are not shown.
- *Can a doctor change or delete a note?* No. `doctor_notes` is append-only (a trigger blocks UPDATE even for
  the database owner; the service role has no DELETE). A note needs active consent and is logged in the same
  transaction (`note_added`). The patient sees who wrote it (name, registration number, hospital, never the
  email); family members do not see notes. `tests/doctor-tools.test.mjs`: 57 checks.
- *Does the doctor keep a list of patients? Isn't that a privacy risk?* The visit log keeps no name and no
  health data: only the date, how the patient came (QR / emergency), and age and sex on that day. A trigger
  records it when the doctor's access starts, so the doctor cannot invent or edit MedTrail visits. The patient
  appears as a code (MT-xxxxxx = SHA-256 of doctor and patient) that is different for every doctor, so two
  doctors cannot match their lists, and it disappears if the patient deletes their account. Patients who do not
  use MedTrail are only counted (optional age group and sex), because storing their details would need their
  own consent (DPDP Act 2023). `tests/doctor-visits.test.mjs`: 34 checks.
- *Does MedTrail tell people which medicine to take?* No, on purpose. The symptom page asks the warning-sign
  questions from the NHS and WHO pages for that symptom (each source is linked). Any emergency sign -> "call
  112 / 108"; any urgent sign, or lasting longer than the page's limit (e.g. fever over 3 days) -> "see a doctor
  today"; otherwise the self-care steps from the same page. Medicines are mentioned only as those pages do (e.g.
  WHO: avoid ibuprofen and aspirin if dengue is possible), never with a dose, and always "ask a pharmacist". The
  server refuses to save a ticked warning sign as self-care. No ML is used: there is no trustworthy public data
  that maps symptoms to medicines, and a wrong answer could hurt someone.
- *Why does the injury or thermometer photo not decide anything?* Reading a 7-segment display or judging a wound
  from a photo is not reliable, and sending body photos to an outside AI would break our privacy rule. The
  photo is stored privately (5 MB images only, signed 5-minute links) for the doctor; the patient types the
  reading, and the questions decide the advice.
- *How do follow-up reminders work at Rs 0?* The doctor (with consent) or the patient saves a due date. The
  dashboard shows a countdown and offers a calendar file (.ics) with an alarm. Every day at 08:00 India time
  pg_cron calls send-reminders through pg_net with a key that was generated inside the database; it emails the
  day before and on the day (Gmail SMTP, port 465), once each, without any health details.
  `tests/symptoms-followups.test.mjs`: 57 checks, including real emails into the local test inbox.
- *Can a user get or delete their data (DPDP Act 2023)?* Yes, on the "My data" page. Download: one JSON file
  with every table about them plus 1-hour links to their files (QR token hashes and doctors' emails left out),
  logged as `data_exported`. Delete: type DELETE, then the files are removed and the login account is deleted;
  every linked row goes with it through ON DELETE CASCADE, including their own append-only access log (the
  trigger allows exactly this case). Kept on purpose: a doctor's notes stay with the patient after the doctor
  leaves, a doctor's visit stays as a count without a code, and one anonymous `account_erased` line.
  `tests/my-data.test.mjs`: 26 checks, including "no row about the patient is left in any table".
