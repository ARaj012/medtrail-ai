# MedTrail system API (all components)

Maintained by Member 2 (integration lead). Synthetic data only. Outputs are decision aids, not diagnoses.

```
Website (Member 1, Vercel)
   │  supabase-js: auth.signInWithOtp / verifyOtp, functions.invoke(...), storage.uploadToSignedUrl
   ▼
Supabase (Member 2) ── Auth (email OTP) · Postgres (RLS on every table) · private "reports" bucket
   │  Edge Functions (TypeScript). Check the login, filter by patient, never log bodies.
   │  X-Service-Key ──► OCR service (Member 4, Render)  POST /ocr/extract, /duplicates/check
   └─ X-Service-Key ──► ML service  (Member 5, Render)  POST /analyze, /ai/summary
```

## Website → Edge Functions

Every call: `POST https://kmotcjgskbwdovseyzcz.supabase.co/functions/v1/<name>` with the user's session
(`supabase.functions.invoke(name, { body })` does this). Errors: `{"error": "<code>", "message": "<text>"}`
with 400 (bad input, message names the field), 401 (log in again), 403 (not allowed), 404, 409, 502/504
(a Python service failed or was too slow: offer "try again").

| Function | Who | Body | Returns |
|---|---|---|---|
| `update-profile` | patient | profile fields (any subset) or `{}` | `profile` |
| `create-upload` | patient / family† / doctor* | `content_type`, optional `report_date`, `facility`, `description`, `patient_id`† | `report_id`, `file_path`, `upload_token` → then `storage.from('reports').uploadToSignedUrl(file_path, upload_token, file)` |
| `process-report` | patient / family† / doctor* | `report_id`, `patient_id`† | `test_results` (+ `confidence`, `needs_review`), `qualitative_results` (Positive/Negative tests; `result` null = not printed, the patient chooses), `diagnoses`, `report_date`, `lab_name`, `warnings`, `unmatched_lines` |
| `confirm-values` | patient / family† / doctor* | `report_id`, `test_results` (edited), optional `qualitative_results`, `conditions`, `patient_id`† | `saved`, `qualitative_saved`, `conditions_saved`, `status: confirmed` |
| `add-visit-record` | patient | `report_date`, `conditions`, `medications`, `allergies`, `bp_readings` | `report_id`, `saved` |
| `get-report-file` | patient / family† / doctor* | `report_id`, `download?` | `signed_url` (5 minutes) |
| `manage-family` | patient | `action`: `list` · `invite {email, can_upload}` · `set_upload {link_id, can_upload}` · `end {link_id}` · `accept {link_id, label}` · `decline {link_id}` | `i_share`, `shared_with_me` (see the function header) |
| `check-duplicates` | patient / doctor* | `planned_tests`, `patient_id` (doctor) | per test: latest result, days since, `still_valid`, message; note "The doctor decides…" |
| `analyze-record` | patient | `language` | `summary_id`, `analysis` (risks, trends, screening) |
| `summarize-record` | patient | `summary_id` | `patient_summary`, `doctor_summary`, `grounding_status` (can take ~2 min) |
| `load-demo-data` | patient (empty account) | `{}` | synthetic demo history for demos; 409 if the account has reports |
| `get-records` | patient / family† / doctor* | `patient_id` (doctor, family) | profile, reports, test results, `qualitative_results`, history, `latest_summary`, `viewer`, `doctor_notes` (empty for family), `last_visit` (doctor only) |
| `doctor-dashboard` | doctor | `{}` | `verified`, `profile`, `patients` (one per patient the doctor may open now: access type and end, age/sex, reports, latest values outside the printed range, new reports since the last visit, notes), `requests` (own emergency requests, 48 h). Each patient summary is in that patient's access log (`dashboard_summary`); unverified → no patient data |
| `doctor-profile` | doctor | `{}` (read) or `display_name`, `registration_number`, `council`, `hospital` | `profile` (+ `verified`), `verification_reset` — changing name, number or council of a verified doctor removes the verification |
| `add-doctor-note` | doctor* | `patient_id`, `note` (1-1000) | `id`, `created_at`. Append-only, ≤ 20 per patient per day, logged `note_added` in the same transaction |
| `doctor-visits` | verified doctor | `action`: `month {month?: "2026-12"}` · `add_walk_in {visit_date?, age_group?, sex?}` · `remove_walk_in {id}` (own, ≤ 24 h) | `visits` (date, source qr/break_glass/walk_in, `patient_code` MT-xxxxxx per doctor, age and sex on the day, `visit_number`, `note_written`), `summary` (totals, new/returning, by age group and sex), `trend` (12 months). Visits are recorded by a trigger when a QR is scanned or emergency access approved; no names or health data |
| `manage-symptoms` | patient; family† / doctor* read | `action`: `list {patient_id?}` · `add {symptom, triage, flags, body_part?, severity?, started_on?, temperature_c?, notes?, photo_path?, photo_kind?}` · `photo_upload {content_type}` → `storage.from('symptom-photos').uploadToSignedUrl` · `photo_link {id}` (5 min) · `resolve {id}` · `delete {id}` | symptom diary; advice comes from `frontend/src/content/symptoms.json` (NHS/WHO); a ticked warning sign can never be saved as self-care |
| `manage-follow-ups` | doctor* / patient / family† read | `action`: `list` · `add {days or due_date, reason?, email_reminder?, patient_id (doctor)}` · `done {id}` · `cancel {id}` · `set_email {id, email_reminder}` | `follow_ups` with `doctor_name`; reminder emails the day before and on the day (no health details) |
| `my-data` | patient / doctor | `action`: `export` · `delete {confirm: "DELETE"}` | export: `account`, `data` (every table about you), `files` (links valid 1 hour); delete: `deleted`, `files_removed`. Kept on purpose: a doctor's notes stay in the patient's record without the doctor; visit counts without a patient code; one anonymous `account_erased` line |
| `admin-doctors` | patient / doctor (admins only, except `status`) | `action`: `status` · `list` · `verify {doctor_id}` · `unverify {doctor_id}` | `is_admin` / `doctors` / `verified`. Admins are rows in `public.admins` (SQL only); no self-verify; verify needs name + number + council; logged with the admin as actor |

\* doctors: verified + patient's consent + audit log (Member 3, see `member3-interface.md`).
† family mode: a patient sends `patient_id` of a parent who invited them and whose invitation they accepted
(`manage-family`). Viewing needs an active link; uploading also needs `can_upload`. Every family action is
written to the parent's access log (`family_*` actions) or refused. Without `patient_id` the caller's own record is used.

Positive/Negative tests (Malaria, Dengue NS1/IgM/IgG, Widal, Typhidot, HBsAg, …) are stored in
`qualitative_results` (`result`: positive / negative / equivocal, exactly as printed; `detail`: titre or species).
The allowed names are one list in `backend/supabase/functions/_shared/qualitative.ts`, `ocr-service/app/qualitative.py`
and `frontend/src/content/test-groups.json` (group `infection`).

Screens (Member 1): highlight `needs_review` rows; show `already_documented` diagnoses instead of estimates;
show `needs_more_data` messages; always show "screening estimates, not diagnoses"; show `source_report_ids`
as links (open with `get-report-file`).

## Edge Functions → Python services (backend only)

| Service | Endpoint | Details |
|---|---|---|
| OCR (`https://medtrail-ocr.onrender.com`) | `POST /ocr/extract` (multipart file), `POST /duplicates/check` | `ocr-service/README.md` |
| ML (`https://medtrail-ml.onrender.com`) | `POST /analyze`, `POST /ai/summary`, `/ml/*` | `ai-ml-service/docs/api.md`, history: `ai-ml-service/docs/history_format.md` |

Both need `X-Service-Key`; `GET /health` is open.

## Data contract (frozen)

`{"report_id","patient_id","test_name","value","unit","ref_low","ref_high","test_date","lab_name"}` =
the columns of `test_results`. Standard test names: `ocr-service/app/standard_tests.py`. Word results do not
change this contract: they live in their own table, `qualitative_results`.

## Try it

Postman collection: `backend/postman/` (22 requests with checks). Backend details: `backend/README.md`.
Deployment and secrets: `deploy/README.md`.
