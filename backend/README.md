# backend

MedTrail cloud backend (Member 2): Supabase database, login roles, storage, the upload pipeline
(Edge Functions) and the calls to the OCR and ML/AI services.

The ML/AI service is in [`../ai-ml-service`](../ai-ml-service). How to call it:
[`../ai-ml-service/docs/api.md`](../ai-ml-service/docs/api.md). The patient history format it expects:
[`../ai-ml-service/docs/history_format.md`](../ai-ml-service/docs/history_format.md).

## Folder layout

```
backend/
  .env.example                      shared environment-variable list (placeholders only)
  supabase/
    config.jsonc                    local Supabase settings (auth, storage, edge runtime)
    migrations/
      20261201000100_core_tables.sql        patients, doctors, reports, test_results, summaries, sign-up trigger
      20261201000200_history_tables.sql     conditions, medications, allergies, bp_readings (PROPOSAL)
      20261201000300_storage_reports_bucket.sql  private "reports" bucket
    functions/                      Edge Functions (TypeScript, Deno)
```

Member 3 adds Row Level Security policies, encryption, consent, emergency and audit
migrations in their own files in `supabase/migrations/`.

## Tables

| Table | Key | Purpose |
|---|---|---|
| `patients` | `id` = auth user id | age, sex, pregnant, height, weight, latest BP, blood group, emergency flag. No names/phones/addresses. |
| `doctors` | `id` = auth user id | name as registered, registration number, council, hospital, `verified` (false until an admin checks) |
| `reports` | `report_id` (text, `R-xxxxxxxxxxxx`) | one uploaded document; `file_path` in the bucket; `status` uploaded → processing → extracted → confirmed / failed |
| `test_results` | (`report_id`, `test_name`) | **exactly** the team data contract |
| `qualitative_results` | (`report_id`, `test_name`) | Positive / Negative tests (Malaria, Dengue NS1, Widal …): `result` positive / negative / equivocal as printed, `detail` (titre, species) |
| `family_links` | `id` | family mode: a patient lets a family member (own patient account) see, and if allowed upload, their records |
| `doctor_notes` | `id` | visit notes by a doctor with consent; append-only (no edit or delete), shown to the patient and doctors with consent, not to family |
| `admins` | `user_id` | MedTrail admins who verify doctors (added only with SQL) |
| `symptom_entries` | `id` | symptom diary: symptom, where, how bad, since, temperature, warning-sign result, optional photo (private `symptom-photos` bucket). Advice text is in `frontend/src/content/symptoms.json` (NHS/WHO) |
| `follow_ups` | `id` | "come back after N days": set by a doctor with consent or by the patient; reminder emails the day before and on the day |
| `app_settings` | `name` | server settings: `functions_url`, `reminder_cron_key` (random, made inside the database) |
| `doctor_visits` | `id` | doctor's visit log: MedTrail visits added automatically when access starts (date, how, age and sex that day; no name, no health data) and walk-in counts |
| `summaries` | `id` | ML analysis (jsonb), patient and doctor summaries, source report ids, grounding status, `summary_status` |
| `conditions`, `medications`, `allergies`, `bp_readings` | `id` | history items, each with its `report_id` (team proposal) |
| `access_grants`, `audit_log`, `nominees` | — | designed by Member 3 |

Every table has RLS enabled. Edge Functions check the caller's login and then use the
service role.

## Design decisions

- **Roles:** sign-up with email OTP. The website passes `role: 'doctor'` in the sign-up metadata for
  doctors; the `on_auth_user_created` trigger creates the `patients` or `doctors` row. Doctors start
  unverified.
- **Long calls:** Free-plan Edge Functions stop after 150 s (wall clock and request idle timeout,
  [Supabase limits](https://supabase.com/docs/guides/functions/limits)). `/analyze` with Gemini can take
  about 2 minutes, so the work is split: `analyze-record` calls `/analyze` with `include_summary: false`
  (fast) and saves the analysis with `summary_status = 'pending'`; `summarize-record` then calls
  `/ai/summary` and fills in the summaries. The website polls `summary_status`. (To agree with Member 5.)
- **Files:** the `reports` bucket is private. Uploads and downloads use short-lived signed links made by
  Edge Functions.

## Documents

| Document | For |
|---|---|
| [`../docs/system-api.md`](../docs/system-api.md) | the whole system's API (website, functions, services) |
| [`../docs/member3-interface.md`](../docs/member3-interface.md) | what Member 3 must provide (`doctor_has_access`, `log_access`, grants) |
| [`../docs/environment-variables.md`](../docs/environment-variables.md) | the shared variable list (names only) |
| [`../docs/integration-plan.md`](../docs/integration-plan.md) | 7–13 Dec plan to the milestone |
| [`../docs/demo-checklist.md`](../docs/demo-checklist.md) | before and during a demo (`node deploy/wake-up.mjs`) |
| [`docs/viva-notes.md`](docs/viva-notes.md) | explaining the backend in the viva |
| [`postman/README.md`](postman/README.md) | the team's Postman collection |
| [`../deploy/README.md`](../deploy/README.md) | hosting, secrets, releases, troubleshooting |

## Edge Functions

All functions take `POST` with `Authorization: Bearer <user access token>` and return JSON.
Errors look like `{"error": "<code>", "message": "<readable text>"}`.

| Function | Who | Request | Response | Status |
|---|---|---|---|---|
| `create-upload` | patient / family member with upload rights | `content_type` (`application/pdf` / `image/jpeg` / `image/png`); optional `report_date`, `report_type`, `facility`, `description`, `patient_id` (family) | `report_id`, `file_path`, `upload_token` | deployed |
| `process-report` | patient (own report) / family member with upload rights | `report_id`, `patient_id` (family) | `source` (`ocr`/`mock`), `method`, `report_date`, `lab_name`, `test_results` (+ `raw_name`, `confidence`, `needs_review`), `qualitative_results`, `diagnoses`, `unmatched_lines`, `warnings` (not saved yet) | deployed |
| `confirm-values` | patient (own report) / family member with upload rights | `report_id`, `test_results` (edited list), optional `qualitative_results`, `conditions`, `patient_id` (family) | `saved`, `qualitative_saved`, `conditions_saved`, `status: confirmed` | deployed |
| `manage-family` | patient | `action` list / invite / set_upload / end / accept / decline | `i_share`, `shared_with_me` | new (Dec 2026) |
| `doctor-dashboard` | doctor | `{}` | `verified`, `profile`, `patients` (access left, values outside the printed range, new since last visit), `requests` | new (Dec 2026) |
| `doctor-profile` | doctor | `{}` or `display_name`, `registration_number`, `council`, `hospital` | `profile`, `verification_reset` | new (Dec 2026) |
| `add-doctor-note` | verified doctor with consent | `patient_id`, `note` | `id`, `created_at` | new (Dec 2026) |
| `admin-doctors` | admins (`status` for anyone) | `action` status / list / verify / unverify | `is_admin`, `doctors`, `verified` | new (Dec 2026) |
| `doctor-visits` | verified doctor | `action` month / add_walk_in / remove_walk_in | `visits` (per-doctor code MT-xxxxxx), `summary`, 12-month `trend` | new (Dec 2026) |
| `manage-symptoms` | patient (write); family / doctor with consent (read, logged) | `action` list / add / photo_upload / photo_link / resolve / delete | `entries`, `entry`, upload token, 5-minute photo link | new (Dec 2026) |
| `manage-follow-ups` | doctor with consent (set, cancel own); patient (own); family (read) | `action` list / add (`days` or `due_date`) / done / cancel / set_email | `follow_ups` (doctor name) | new (Dec 2026) |
| `send-reminders` | the database scheduler only (`x-cron-key`) | `{}` or `{dry_run: true}` | counts; emails have no health details | new (Dec 2026); needs SMTP secrets |
| `my-data` | patient / doctor (own data only) | `action` export / delete (`confirm: "DELETE"`) | export: everything about you + 1-hour file links; delete: files, then the login account (database cascade) | new (Dec 2026, DPDP right to access and erasure) |
| `check-duplicates` | patient (own) / verified doctor with consent | `planned_tests`, `patient_id` (doctor) | checker answer, see `../ocr-service/README.md` | deployed; needs the hosted OCR service. Doctors need Member 3's `doctor_has_access(p_doctor, p_patient)`; refused until it exists |
| `update-profile` | patient | profile fields (any subset; `{}` only reads) | `profile` | deployed |
| `add-visit-record` | patient | `report_date`, `conditions`, `medications`, `allergies`, `bp_readings` | `report_id`, `saved` (all or nothing) | deployed |
| `get-records` | patient (own) / family member (active link) / verified doctor with consent + audit log | `patient_id` (doctor, family) | profile, reports (`has_file`), test results, `qualitative_results`, history, `latest_summary`, `viewer` | deployed |
| `load-demo-data` | patient (empty account only) | `{}` | fills the account with SYNTHETIC Patient B history (12 reports, 49 results; dates shifted so the newest is 30 days old); needs `MEDTRAIL_DEMO_DATA=true` | deployed |
| `get-report-file` | patient (own) / verified doctor with consent | `report_id`, optional `download` | `signed_url` (works **5 minutes**, one file only), `expires_in`, `file_name` | deployed |
| `analyze-record` | patient | `language` (`en`/`hi`) | `summary_id`, `summary_status: pending`, `analysis` (risks, trends, screening, …), `source_report_ids` | deployed; needs the hosted ML service |
| `summarize-record` | patient (own row) | `summary_id` | `patient_summary`, `doctor_summary`, `source_report_ids`, `grounding_status`, `summary_status: done` | deployed; needs the hosted ML service |

Website upload, two calls:

```js
const { data } = await supabase.functions.invoke("create-upload", {
  body: { content_type: file.type, report_date: "2026-10-20", facility: "City Diagnostics" },
});
await supabase.storage.from("reports").uploadToSignedUrl(data.file_path, data.upload_token, file);
```

Local tests (need `npx supabase start` and `npx supabase functions serve`):

| Test | Checks | Needs |
|---|---|---|
| `node tests/create-upload.test.mjs` | 12 | — |
| `node tests/pipeline.test.mjs` | 23 | `USE_MOCK_OCR=true` in `supabase/functions/.env` |
| `node tests/ocr-integration.test.mjs` | 16 | `USE_MOCK_OCR=false` and the OCR container on port 8001 |
| `node tests/ml-integration.test.mjs` | 19 | the ML container on port 8000 (loads synthetic Patient B) |
| `node tests/otp-login.test.mjs` | 12 | local Mailpit inbox (reads the code from the email) |
| `node tests/file-viewer.test.mjs` | 13 | `MEDTRAIL_PUBLIC_API_URL` in `supabase/functions/.env` |
| `node tests/records.test.mjs` | 35 | local DB with Member 3's real security functions |
| `node tests/security.test.mjs` | 73 | Member 3's consent, nominees, break-the-glass and audit log |
| `node tests/demo-data.test.mjs` | 11 | `MEDTRAIL_DEMO_DATA=true` in `supabase/functions/.env` |
| `node tests/diagnosis.test.mjs` | 10 | `USE_MOCK_OCR=false` and the OCR container on port 8001 |
| `node tests/words.test.mjs` | 19 | Positive/Negative tests; `USE_MOCK_OCR=false` and the OCR container on port 8001 |
| `node tests/family.test.mjs` | 33 | family mode; `USE_MOCK_OCR=false` and the OCR container on port 8001 |
| `node tests/doctor-tools.test.mjs` | 57 | doctor dashboard, profile, notes, admin verification; `MEDTRAIL_DEMO_DATA=true` |
| `node tests/doctor-visits.test.mjs` | 34 | visit log, walk-ins, monthly report |
| `node tests/symptoms-followups.test.mjs` | 57 | symptom diary and photos, follow-ups, reminder emails (local Mailpit), doctor upload with consent |
| `node tests/my-data.test.mjs` | 26 | download my data, delete my account (patient and doctor), nothing left behind |
| `node tests/online-doctor-tools.test.mjs` | 28 | the LIVE project: doctor tools (creates and deletes 3 synthetic accounts and a test admin row) |
| `node tests/online.test.mjs` | 44 | the LIVE project (creates and deletes 4 synthetic accounts; includes family mode and Positive/Negative) |

Local containers (from the repository root; the keys come from gitignored `.env` files):

```powershell
docker run -d --name medtrail-ocr --env-file backend/supabase/functions/.env -p 8001:7860 medtrail-ocr:dev
docker run -d --name medtrail-ml --env-file ai-ml-service/.env --env-file backend/supabase/functions/.env -p 8000:7860 medtrail-ml:dev
```

**Website flow for the analysis:** call `analyze-record` → show the analysis at once → call `summarize-record`
with the `summary_id` → show "summary being written" until it answers. If it fails (`summary_status: failed`),
offer "Try again" (the ML service caches checked answers, so a retry is fast).

**Privacy:** the history sent to the ML service holds no names, phones or addresses (the tables have none),
and the login id is replaced by a pseudonym `MT-` + 10 hex characters of SHA-256 (stable, not reversible).
Items missing a required date are left out with a note, never given a guessed date.

**OCR contract (agreed, Member 4 = ocr-service):** `POST /ocr/extract`, header `X-Service-Key`, multipart
`file`, `report_id`, `report_date`. The backend sends the file bytes, so the OCR service needs no storage access.
`USE_MOCK_OCR=true` returns fixed synthetic values without the OCR service.

## Assumptions to confirm with the team

1. `patient_id` is the auth user id (uuid), sent as a string in JSON.
2. `test_results` primary key is (`report_id`, `test_name`): one value per test per report.
3. Conditions, medicines, allergies and BP readings live in four small tables (open decision).
4. `sex` uses the ML service's values `male` / `female`.
